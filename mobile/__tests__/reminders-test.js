jest.mock("expo-notifications", () => ({
  getAllScheduledNotificationsAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  AndroidImportance: { HIGH: 4 },
  SchedulableTriggerInputTypes: { DATE: "date" },
}));

const Notifications = require("expo-notifications");
const { reminderPlan, scheduleReminder, cancelReminder, LEAD_MINUTES } = require("../src/services/reminders");

const plan = {
  id: "p1",
  title: "Jalan pagi",
  locationName: "Taman Ganesha",
  startAt: "2026-12-07T06:00:00+07:00",
  endAt: "2026-12-07T09:00:00+07:00",
};
const recommendation = { start: "2026-12-07T07:00:00+07:00", end: "2026-12-07T09:00:00+07:00", hours: 2 };
const NOW = Date.parse("2026-12-06T20:00:00+07:00");

describe("reminderPlan", () => {
  test("15 menit sebelum jam hijau", () => {
    const r = reminderPlan(plan, recommendation, NOW);
    expect(r.at).toBe(Date.parse(recommendation.start) - LEAD_MINUTES * 60000);
    expect(r.content.title).toBe('Jam hijau untuk "Jalan pagi"');
    expect(r.content.body).toBe("Jam hijau mulai pukul 07.00 di Taman Ganesha. Siapkan diri sekarang.");
    expect(r.content.data).toEqual({ planId: "p1" });
  });

  test("tanpa jam hijau: mengingatkan sebelum kegiatan dimulai", () => {
    const r = reminderPlan(plan, null, NOW);
    expect(r.at).toBe(Date.parse(plan.startAt) - LEAD_MINUTES * 60000);
    expect(r.content.body).toMatch(/Tidak ada jam hijau/);
  });

  test("kurang dari 15 menit lagi: dijadwalkan 1 menit dari sekarang", () => {
    const now = Date.parse(recommendation.start) - 5 * 60000;
    expect(reminderPlan(plan, recommendation, now).at).toBe(now + 60000);
  });

  test("waktu sudah lewat -> null", () => {
    expect(reminderPlan(plan, recommendation, Date.parse(recommendation.start))).toBeNull();
  });
});

describe("scheduleReminder", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, "now").mockReturnValue(NOW);
    Notifications.getAllScheduledNotificationsAsync.mockResolvedValue([]);
  });
  afterEach(() => jest.restoreAllMocks());

  test("meminta izin bila belum ada, lalu menjadwalkan notifikasi tanggal", async () => {
    Notifications.getPermissionsAsync.mockResolvedValue({ granted: false });
    Notifications.requestPermissionsAsync.mockResolvedValue({ granted: true });
    const at = await scheduleReminder(plan, recommendation);
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalled();
    const arg = Notifications.scheduleNotificationAsync.mock.calls[0][0];
    expect(arg.trigger).toEqual({ type: "date", date: at, channelId: "rencana" });
    expect(arg.content.data.planId).toBe("p1");
  });

  test("izin ditolak -> error dengan pesan jelas, tidak menjadwalkan", async () => {
    Notifications.getPermissionsAsync.mockResolvedValue({ granted: false });
    Notifications.requestPermissionsAsync.mockResolvedValue({ granted: false });
    await expect(scheduleReminder(plan, recommendation)).rejects.toThrow(/Izin notifikasi ditolak/);
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  test("pengingat lama untuk rencana yang sama diganti", async () => {
    Notifications.getPermissionsAsync.mockResolvedValue({ granted: true });
    Notifications.getAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: "lama", content: { data: { planId: "p1" } } },
      { identifier: "lain", content: { data: { planId: "p2" } } },
    ]);
    await scheduleReminder(plan, recommendation);
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("lama");
    expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalledWith("lain");
  });

  test("cancelReminder tanpa pengingat tidak melakukan apa-apa", async () => {
    await cancelReminder("p9");
    expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
  });
});
