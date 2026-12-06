const { assessMealPlan, assessOption, hourIndex, timeline, pickSafest } = require("../src/services/mealSafety");

const hour = (hh, level, factors = {}) => ({ time: `2026-12-06T${hh}:00:00+07:00`, level, factors });
const RISK = {
  generatedAt: "2026-12-06T10:05:00+07:00",
  hours: [
    hour("10", "HIJAU"),
    hour("11", "KUNING", { uv: { level: "KUNING", uvIndex: 6 } }),
    hour("12", "MERAH", { uv: { level: "MERAH", uvIndex: 9 }, air: { level: "HIJAU" } }),
    hour("13", "HIJAU"),
    { time: "2026-12-07T11:00:00+07:00", level: "HIJAU", factors: {} },
  ],
};

const option = (over = {}) => ({
  id: "R003",
  name: "Warung C",
  walkToMinutes: 11,
  waitMinutes: 6,
  mealMinutes: 18,
  walkToClassMinutes: 5,
  spareMinutes: 5,
  ...over,
});

describe("mealSafety", () => {
  test("timeline mengikuti rumus Dine-N-Dash (contoh resmi: tiba di kelas 12.20)", () => {
    const t = timeline(option(), "11:40");
    expect(t.walks).toEqual([
      [700, 711],
      [735, 740],
    ]);
  });

  test("hourIndex hanya memakai jam hari ini", () => {
    const index = hourIndex(RISK);
    expect(index.get(11).time).toBe("2026-12-06T11:00:00+07:00");
    expect(index.size).toBe(4);
  });

  test("tingkat = terburuk dari jam-jam saat berjalan kaki, beserta penyebabnya", () => {
    const a = assessOption(option(), "11:40", hourIndex(RISK));
    expect(a.level).toBe("MERAH");
    expect(a.reasons).toEqual(["UV 6", "UV 9"]);
    expect(a.advice).toMatch(/topi atau payung/);
    expect([a.leaveAt, a.arriveAt, a.classArrival]).toEqual(["11.40", "11.51", "12.20"]);
  });

  test("jalan kaki hanya di jam HIJAU -> HIJAU", () => {
    const a = assessOption(option({ walkToMinutes: 5, waitMinutes: 0, mealMinutes: 10, walkToClassMinutes: 5 }), "13:00", hourIndex(RISK));
    expect(a.level).toBe("HIJAU");
    expect(a.reasons).toEqual([]);
  });

  test("jam di luar prakiraan -> null, tidak ditebak", () => {
    const a = assessOption(option(), "08:00", hourIndex(RISK));
    expect(a.level).toBeNull();
    expect(a.advice).toMatch(/tidak ditebak/);
  });

  test("tanpa data risiko (JamHijau gagal) semua tingkat null", () => {
    const { options } = assessMealPlan([option()], "11:40", null);
    expect(options[0].level).toBeNull();
  });

  test("pilihan teraman: tingkat terendah, lalu jalan kaki terpendek", () => {
    const picked = pickSafest([
      { id: "A", level: "MERAH", walkMinutes: 6, spareMinutes: 9 },
      { id: "B", level: "KUNING", walkMinutes: 16, spareMinutes: 5 },
      { id: "C", level: "KUNING", walkMinutes: 12, spareMinutes: 1 },
    ]);
    expect(picked.id).toBe("C");
  });

  test("kalau semua HIJAU, urutan Dine-N-Dash (sisa waktu terbanyak) dipertahankan", () => {
    const picked = pickSafest([
      { id: "A", level: "HIJAU", walkMinutes: 16, spareMinutes: 9 },
      { id: "B", level: "HIJAU", walkMinutes: 6, spareMinutes: 2 },
    ]);
    expect(picked.id).toBe("A");
  });

  test("daftar kosong -> tidak ada pilihan", () => {
    expect(pickSafest([])).toBeNull();
  });
});
