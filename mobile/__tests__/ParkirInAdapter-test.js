const {
  getNearbyParking,
  clearParkirInCache,
  recommendParking,
  worstLevel,
  toParkingZone,
  PARKIRIN_CACHE_MS,
} = require("../src/services/partners/ParkirInAdapter");
const { partnerRequest, PartnerError } = require("../src/services/partners/partnerRequest");
const { friendlyMessage } = require("../src/services/ApiService");

const respond = (status, body) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(typeof body === "string" ? body : JSON.stringify(body)),
  });

const zone = (over = {}) => ({
  zoneId: "Z-ITB",
  name: "Jl. Ganesha (ITB)",
  lat: -6.8933,
  lng: 107.6105,
  totalSlots: 16,
  freeSlots: 11,
  occupancyRate: 0.31,
  tariffPerHour: 3000,
  currency: "IDR",
  updatedAt: "2026-12-06T08:18:18.993Z",
  distanceKm: 0.2,
  ...over,
});

const ITB = { lat: -6.8915, lon: 107.6107 };

describe("ParkirInAdapter.getNearbyParking", () => {
  beforeEach(() => clearParkirInCache());

  test("memanggil /public/availability dan menerjemahkan field ke model JamHijau", async () => {
    const fetchImpl = jest.fn(() =>
      respond(200, {
        version: "v1",
        source: "ParkirIn",
        data: [zone({ zoneId: "Z-DAGO", name: "Dago", distanceKm: 0.75, tariffPerHour: 7500 }), zone()],
        count: 2,
      }),
    );
    const res = await getNearbyParking(ITB, { fetchImpl });
    expect(fetchImpl.mock.calls[0][0]).toBe("https://sebatskuy.stei.site/api/public/availability?near=-6.8915,107.6107&radiusKm=1");
    expect(res.source).toBe("ParkirIn");
    expect(res.zones.map((z) => z.id)).toEqual(["Z-ITB", "Z-DAGO"]);
    expect(res.zones[0]).toEqual({
      id: "Z-ITB",
      name: "Jl. Ganesha (ITB)",
      lat: -6.8933,
      lon: 107.6105,
      freeSlots: 11,
      totalSlots: 16,
      tariffPerHour: 3000,
      currency: "IDR",
      distanceKm: 0.2,
      walkMinutes: 3,
      updatedAt: "2026-12-06T08:18:18.993Z",
    });
  });

  test("hasil di-cache 60 detik per titik", async () => {
    let t = 1_000_000;
    const now = () => t;
    const fetchImpl = jest.fn(() => respond(200, { data: [zone()] }));
    await getNearbyParking(ITB, { fetchImpl, now });
    t += PARKIRIN_CACHE_MS - 1;
    await getNearbyParking(ITB, { fetchImpl, now });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    t += 2;
    await getNearbyParking(ITB, { fetchImpl, now });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  test("data kosong menghasilkan daftar kosong, bukan error", async () => {
    const res = await getNearbyParking(ITB, { fetchImpl: () => respond(200, { version: "v1", data: [], count: 0 }) });
    expect(res.zones).toEqual([]);
  });

  test("item yang tidak lengkap dibuang", async () => {
    const res = await getNearbyParking(ITB, {
      fetchImpl: () => respond(200, { data: [zone(), { zoneId: "Z-X", name: "Rusak" }, null] }),
    });
    expect(res.zones.map((z) => z.id)).toEqual(["Z-ITB"]);
  });

  test("503 HTML dari gateway mereka (batas 10 req/detik) -> PartnerError UNAVAILABLE", async () => {
    const err = await getNearbyParking(ITB, {
      fetchImpl: () => respond(503, "<html><body>503 Service Temporarily Unavailable</body></html>"),
    }).catch((e) => e);
    expect(err).toBeInstanceOf(PartnerError);
    expect(err.code).toBe("UNAVAILABLE");
    expect(friendlyMessage(err)).toBe("Data ParkirIn tidak tersedia: server mereka sedang tidak aktif.");
  });

  test("200 tetapi HTML -> BAD_RESPONSE", async () => {
    const err = await getNearbyParking(ITB, { fetchImpl: () => respond(200, "<html>ok</html>") }).catch((e) => e);
    expect(err.code).toBe("BAD_RESPONSE");
  });

  test("bentuk JSON lain (tanpa array data) -> BAD_RESPONSE", async () => {
    const err = await getNearbyParking(ITB, { fetchImpl: () => respond(200, { zones: [] }) }).catch((e) => e);
    expect(err.code).toBe("BAD_RESPONSE");
  });

  test("server mitra mati (fetch gagal) -> NETWORK_ERROR dengan pesan ramah", async () => {
    const err = await getNearbyParking(ITB, { fetchImpl: () => Promise.reject(new TypeError("Network request failed")) }).catch(
      (e) => e,
    );
    expect(err.code).toBe("NETWORK_ERROR");
    expect(friendlyMessage(err)).toBe("Data ParkirIn tidak tersedia: server mereka tidak dapat dihubungi.");
  });

  test("error tidak di-cache: panggilan berikutnya mencoba lagi", async () => {
    const fetchImpl = jest.fn().mockReturnValueOnce(respond(503, "<html/>")).mockReturnValueOnce(respond(200, { data: [zone()] }));
    await getNearbyParking(ITB, { fetchImpl }).catch(() => null);
    const res = await getNearbyParking(ITB, { fetchImpl });
    expect(res.zones).toHaveLength(1);
  });
});

describe("partnerRequest", () => {
  test("timeout -> PartnerError TIMEOUT", async () => {
    const hanging = (_url, { signal }) =>
      new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
    const err = await partnerRequest("ParkirIn", "https://x.test", { fetchImpl: hanging, timeoutMs: 20 }).catch((e) => e);
    expect(err.code).toBe("TIMEOUT");
    expect(err.message).toBe("Data ParkirIn tidak tersedia: server mereka terlalu lama merespons.");
  });

  test("429 -> RATE_LIMITED", async () => {
    const err = await partnerRequest("ParkirIn", "https://x.test", { fetchImpl: () => respond(429, "") }).catch((e) => e);
    expect(err.code).toBe("RATE_LIMITED");
  });
});

describe("aturan gabungan parkir + tingkat risiko", () => {
  const zones = [
    toParkingZone(zone({ zoneId: "DEKAT", distanceKm: 0.2, tariffPerHour: 7000 })),
    toParkingZone(zone({ zoneId: "MURAH", distanceKm: 0.7, tariffPerHour: 3000 })),
    toParkingZone(zone({ zoneId: "PENUH", distanceKm: 0.1, tariffPerHour: 1000, freeSlots: 0 })),
  ];

  test("worstLevel memilih tingkat terburuk dan null jika tidak ada data", () => {
    expect(worstLevel([{ level: "HIJAU" }, { level: "KUNING" }])).toBe("KUNING");
    expect(worstLevel([{ level: "HIJAU" }, { level: "MERAH" }, { level: null }])).toBe("MERAH");
    expect(worstLevel([{ level: null }])).toBeNull();
    expect(worstLevel(undefined)).toBeNull();
  });

  test("jam berisiko (KUNING/MERAH): jalan kaki terpendek yang masih ada slot", () => {
    expect(recommendParking(zones, "MERAH").zone.id).toBe("DEKAT");
    expect(recommendParking(zones, "KUNING").zone.id).toBe("DEKAT");
  });

  test("semua jam HIJAU: tarif termurah yang masih ada slot", () => {
    expect(recommendParking(zones, "HIJAU").zone.id).toBe("MURAH");
  });

  test("semua zona penuh -> tidak ada saran", () => {
    expect(recommendParking([zones[2]], "HIJAU")).toBeNull();
  });
});
