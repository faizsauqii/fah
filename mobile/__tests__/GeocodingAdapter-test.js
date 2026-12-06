const {
  searchPlaces,
  clearGeocodingCache,
  validateQuery,
  toPlace,
  GEOCODING_CACHE_MS,
  MIN_INTERVAL_MS,
} = require("../src/services/partners/GeocodingAdapter");
const { PartnerError } = require("../src/services/partners/partnerRequest");

const respond = (status, body) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(typeof body === "string" ? body : JSON.stringify(body)),
  });

const hasil = (over = {}) => ({
  place_id: 123,
  lat: "-6.8932215",
  lon: "107.6107421",
  name: "Taman Ganesha",
  display_name: "Taman Ganesha, Jalan Ganesa, Lebak Siliwangi, Coblong, Bandung, Jawa Barat, Indonesia",
  ...over,
});

const noWait = () => Promise.resolve();

describe("GeocodingAdapter.validateQuery", () => {
  test("menolak kurang dari 3 huruf dan merapikan spasi", () => {
    expect(validateQuery("  ab ").ok).toBe(false);
    expect(validateQuery(null).ok).toBe(false);
    expect(validateQuery("  taman   ganesha ")).toEqual({ ok: true, query: "taman ganesha" });
    expect(validateQuery("x".repeat(101)).ok).toBe(false);
  });
});

describe("GeocodingAdapter.toPlace", () => {
  test("menerjemahkan hasil Nominatim ke model JamHijau (4 desimal)", () => {
    expect(toPlace(hasil())).toEqual({
      id: "123",
      name: "Taman Ganesha",
      address: hasil().display_name,
      lat: -6.8932,
      lon: 107.6107,
    });
  });
  test("nama kosong diambil dari bagian pertama alamat; data rusak dibuang", () => {
    expect(toPlace(hasil({ name: "" })).name).toBe("Taman Ganesha");
    expect(toPlace(hasil({ lat: "bukan angka" }))).toBeNull();
    expect(toPlace(hasil({ lat: "95" }))).toBeNull();
    expect(toPlace(hasil({ display_name: "" }))).toBeNull();
    expect(toPlace(null)).toBeNull();
  });
});

describe("GeocodingAdapter.searchPlaces", () => {
  beforeEach(() => clearGeocodingCache());

  test("memanggil /search Nominatim dengan User-Agent dan batas Indonesia", async () => {
    const fetchImpl = jest.fn(() => respond(200, [hasil(), hasil({ place_id: 9, lat: "-6.9", lon: "107.6", name: "Sabuga" })]));
    const res = await searchPlaces(" Taman Ganesha ", { fetchImpl, wait: noWait });
    const [url, opt] = fetchImpl.mock.calls[0];
    expect(url).toBe(
      "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=id&accept-language=id&q=Taman%20Ganesha",
    );
    expect(opt.headers["User-Agent"]).toMatch(/^JamHijau\//);
    expect(opt.headers.Accept).toBe("application/json");
    expect(res.map((p) => p.name)).toEqual(["Taman Ganesha", "Sabuga"]);
  });

  test("hasil duplikat koordinat dibuang", async () => {
    const fetchImpl = jest.fn(() => respond(200, [hasil(), hasil({ place_id: 124 })]));
    const res = await searchPlaces("taman ganesha", { fetchImpl, wait: noWait });
    expect(res).toHaveLength(1);
  });

  test("hasil kosong mengembalikan array kosong, bukan error", async () => {
    const fetchImpl = jest.fn(() => respond(200, []));
    await expect(searchPlaces("tempat yang tidak ada", { fetchImpl, wait: noWait })).resolves.toEqual([]);
  });

  test("query yang sama memakai cache, kedaluwarsa setelah 10 menit", async () => {
    let t = 1_000_000;
    const now = () => t;
    const fetchImpl = jest.fn(() => respond(200, [hasil()]));
    await searchPlaces("Taman Ganesha", { fetchImpl, now, wait: noWait });
    await searchPlaces("taman ganesha", { fetchImpl, now, wait: noWait });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    t += GEOCODING_CACHE_MS + 1;
    await searchPlaces("taman ganesha", { fetchImpl, now, wait: noWait });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  test("menjaga jeda minimal antar permintaan (kebijakan 1 permintaan/detik)", async () => {
    let t = 5_000_000;
    const now = () => t;
    const wait = jest.fn((ms) => {
      t += ms;
      return Promise.resolve();
    });
    const fetchImpl = jest.fn(() => respond(200, [hasil()]));
    await searchPlaces("Sabuga", { fetchImpl, now, wait });
    t += 200;
    await searchPlaces("Alun-alun Bandung", { fetchImpl, now, wait });
    expect(wait).toHaveBeenCalledTimes(1);
    expect(wait.mock.calls[0][0]).toBe(MIN_INTERVAL_MS - 200);
  });

  test("query terlalu pendek ditolak tanpa memanggil server", async () => {
    const fetchImpl = jest.fn();
    await expect(searchPlaces("ab", { fetchImpl, wait: noWait })).rejects.toBeInstanceOf(PartnerError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test.each([
    ["server mati", () => Promise.reject(new TypeError("Network request failed")), "NETWORK_ERROR"],
    ["429 terlalu banyak permintaan", () => respond(429, "Too Many Requests"), "RATE_LIMITED"],
    ["503", () => respond(503, "<html>down</html>"), "UNAVAILABLE"],
    ["respons HTML 200", () => respond(200, "<html>bukan json</html>"), "BAD_RESPONSE"],
    ["objek, bukan array", () => respond(200, { error: "x" }), "BAD_RESPONSE"],
  ])("%s → PartnerError %s dengan pesan ramah", async (_label, impl, code) => {
    const err = await searchPlaces("Taman Ganesha", { fetchImpl: jest.fn(impl), wait: noWait }).catch((e) => e);
    expect(err).toBeInstanceOf(PartnerError);
    expect(err.code).toBe(code);
    expect(err.message).toMatch(/OpenStreetMap/);
  });
});
