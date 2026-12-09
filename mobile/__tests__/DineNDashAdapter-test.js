const {
  getCampusLocations,
  getMealRecommendations,
  clearDineNDashCache,
} = require("../src/services/partners/DineNDashAdapter");
const { friendlyMessage } = require("../src/services/ApiService");

const respond = (status, body) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(typeof body === "string" ? body : JSON.stringify(body)),
  });

const LOCATIONS = {
  data_source: "sample",
  locations: [
    { id: "LABTEK_V", name: "Labtek V" },
    { id: "LABTEK_VIII", name: "Labtek VIII" },
    { id: "R001", name: "Warung A" },
    { id: "R003", name: "Warung C" },
  ],
};

const RECOMMENDATIONS = {
  success: true,
  recommendations: [
    {
      restaurant_id: "R003",
      restaurant_name: "Warung C",
      travel_to_restaurant_minutes: 11,
      waiting_minutes: 6,
      meal_duration_minutes: 18,
      travel_to_class_minutes: 5,
      departure_deadline: "12:20",
      remaining_minutes: 5,
    },
    { restaurant_id: "R009", restaurant_name: "Rusak" },
  ],
  unavailable_reasons: ["Warung B: does not support dine_in."],
};

const INPUT = {
  origin: "Labtek V",
  destination: "Labtek VIII",
  readyTime: "11:40",
  classStart: "12:30",
  bufferMinutes: 5,
  mode: "dine_in",
  mealMinutes: 18,
};

describe("DineNDashAdapter.getCampusLocations", () => {
  beforeEach(() => clearDineNDashCache());

  test("memanggil /mobility/locations dan memisahkan warung dari gedung", async () => {
    const fetchImpl = jest.fn(() => respond(200, LOCATIONS));
    const res = await getCampusLocations({ fetchImpl });
    expect(fetchImpl.mock.calls[0][0]).toBe("https://tandaihadir.stei.site/api/mobility/locations");
    expect(res.places.map((p) => p.name)).toEqual(["Labtek V", "Labtek VIII"]);
    expect(res.sample).toBe(true);
  });

  test("daftar lokasi di-cache", async () => {
    const fetchImpl = jest.fn(() => respond(200, LOCATIONS));
    await getCampusLocations({ fetchImpl });
    await getCampusLocations({ fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  test("tunnel Cloudflare error 530 (server mitra mati) -> pesan 'tidak tersedia'", async () => {
    const err = await getCampusLocations({ fetchImpl: () => respond(530, "<html>error code: 1033</html>") }).catch((e) => e);
    expect(err.code).toBe("UNAVAILABLE");
    expect(friendlyMessage(err)).toBe("Data Dine-N-Dash tidak tersedia: server mereka sedang tidak aktif.");
  });

  test("bentuk respons lain -> BAD_RESPONSE", async () => {
    const err = await getCampusLocations({ fetchImpl: () => respond(200, [{ id: "x" }]) }).catch((e) => e);
    expect(err.code).toBe("BAD_RESPONSE");
  });
});

describe("DineNDashAdapter.getMealRecommendations", () => {
  test("camelCase JamHijau diterjemahkan ke snake_case mereka, hasil diterjemahkan balik", async () => {
    const fetchImpl = jest.fn(() => respond(200, RECOMMENDATIONS));
    const res = await getMealRecommendations(INPUT, { fetchImpl });
    const [url, opt] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://tandaihadir.stei.site/api/meal-planning/recommendations");
    expect(opt.method).toBe("POST");
    expect(JSON.parse(opt.body)).toEqual({
      origin: "Labtek V",
      destination: "Labtek VIII",
      ready_time: "11:40",
      class_start: "12:30",
      buffer_minutes: 5,
      meal_mode: "dine_in",
      meal_duration_minutes: 18,
    });
    expect(res.options).toEqual([
      {
        id: "R003",
        name: "Warung C",
        walkToMinutes: 11,
        waitMinutes: 6,
        mealMinutes: 18,
        walkToClassMinutes: 5,
        spareMinutes: 5,
        leaveRestaurantBy: "12:20",
      },
    ]);
    expect(res.reasons).toEqual(["Warung B: does not support dine_in."]);
  });

  test("takeaway tidak mengirim meal_duration_minutes", async () => {
    const fetchImpl = jest.fn(() => respond(200, { success: false, recommendations: [], unavailable_reasons: [] }));
    const res = await getMealRecommendations({ ...INPUT, mode: "takeaway" }, { fetchImpl });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).not.toHaveProperty("meal_duration_minutes");
    expect(res.options).toEqual([]);
  });

  test("422 validasi -> INVALID_REQUEST", async () => {
    const err = await getMealRecommendations(INPUT, {
      fetchImpl: () => respond(422, { detail: [{ loc: ["body", "ready_time"], msg: "invalid" }] }),
    }).catch((e) => e);
    expect(err.code).toBe("INVALID_REQUEST");
  });

  test("503 dependensi mereka gagal -> UNAVAILABLE", async () => {
    const err = await getMealRecommendations(INPUT, { fetchImpl: () => respond(503, { detail: "Food service timeout" }) }).catch(
      (e) => e,
    );
    expect(err.code).toBe("UNAVAILABLE");
  });

  test("success false karena dependensi mereka gagal -> DEPENDENCY_ERROR", async () => {
    const reasons = ["Warung A", "Warung B"].map((w) => `${w}: Campus Mobility Service dependency error: HTTP 404 from the configured endpoint.`);
    const err = await getMealRecommendations(INPUT, {
      fetchImpl: () => respond(200, { success: false, recommendations: [], unavailable_reasons: reasons }),
    }).catch((e) => e);
    expect(err.code).toBe("DEPENDENCY_ERROR");
    expect(friendlyMessage(err)).toBe(
      "Data Dine-N-Dash tidak tersedia: layanan pendukung di server mereka sedang bermasalah. Coba lagi nanti.",
    );
  });

  test("success false karena alasan biasa tetap dikembalikan sebagai alasan", async () => {
    const res = await getMealRecommendations(INPUT, {
      fetchImpl: () =>
        respond(200, { success: false, recommendations: [], unavailable_reasons: ["Warung B: does not support dine_in."] }),
    });
    expect(res.options).toEqual([]);
    expect(res.reasons).toEqual(["Warung B: does not support dine_in."]);
  });

  test("200 tanpa field success -> BAD_RESPONSE", async () => {
    const err = await getMealRecommendations(INPUT, { fetchImpl: () => respond(200, { recommendations: [] }) }).catch((e) => e);
    expect(err.code).toBe("BAD_RESPONSE");
  });
});
