import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { clockFromIso } from "../utils/time";

export const LEAD_MINUTES = 15;
export const CHANNEL_ID = "rencana";
const MINUTE = 60000;

export function reminderPlan(plan, recommendation, now = Date.now()) {
  const target = recommendation?.start ?? plan.startAt;
  const targetMs = Date.parse(target);
  if (Number.isNaN(targetMs) || targetMs - MINUTE <= now) return null;
  const at = Math.max(targetMs - LEAD_MINUTES * MINUTE, now + MINUTE);
  const clock = clockFromIso(target).replace(":", ".");
  return {
    at,
    content: {
      title: recommendation ? `Jam hijau untuk "${plan.title}"` : `Rencana "${plan.title}"`,
      body: recommendation
        ? `Jam hijau mulai pukul ${clock}${plan.locationName ? ` di ${plan.locationName}` : ""}. Siapkan diri sekarang.`
        : `Kegiatan dimulai pukul ${clock}. Tidak ada jam hijau di rentang ini, cek risikonya dulu.`,
      data: { planId: plan.id },
    },
  };
}

export async function findReminder(planId) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  return scheduled.find((n) => n.content?.data?.planId === planId) ?? null;
}

export async function cancelReminder(planId) {
  const existing = await findReminder(planId);
  if (existing) await Notifications.cancelScheduledNotificationAsync(existing.identifier);
}

export async function scheduleReminder(plan, recommendation) {
  const next = reminderPlan(plan, recommendation);
  if (!next) throw new Error("Waktu rencana sudah lewat, pengingat tidak bisa dipasang.");

  const current = await Notifications.getPermissionsAsync();
  const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
  if (!permission.granted) throw new Error("Izin notifikasi ditolak. Aktifkan di pengaturan HP untuk memakai pengingat.");

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Pengingat rencana",
      importance: Notifications.AndroidImportance.HIGH,
    });
  }

  await cancelReminder(plan.id);
  await Notifications.scheduleNotificationAsync({
    content: next.content,
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: next.at, channelId: CHANNEL_ID },
  });
  return next.at;
}
