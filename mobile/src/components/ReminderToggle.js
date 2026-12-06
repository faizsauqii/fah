import { useEffect, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Button from "./Button";
import { findReminder, scheduleReminder, cancelReminder, reminderPlan, LEAD_MINUTES } from "../services/reminders";
import { COLORS } from "../theme/colors";

const pad = (n) => String(n).padStart(2, "0");
const clock = (ms) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}.${pad(d.getMinutes())}`;
};

function triggerMs(notification) {
  const t = notification?.trigger;
  const value = t?.value ?? t?.date ?? t?.timestamp;
  return typeof value === "number" ? value : typeof value === "string" ? Date.parse(value) : null;
}

export default function ReminderToggle({ plan, recommendation }) {
  const [activeAt, setActiveAt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    let alive = true;
    findReminder(plan.id)
      .then((n) => {
        if (alive && n) setActiveAt(triggerMs(n) ?? true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [plan.id]);

  const next = reminderPlan(plan, recommendation);

  const pasang = async () => {
    setBusy(true);
    setMessage(null);
    try {
      setActiveAt(await scheduleReminder(plan, recommendation));
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  };

  const batal = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await cancelReminder(plan.id);
      setActiveAt(null);
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!activeAt && !next) {
    return <Text style={styles.muted}>Waktu rencana sudah lewat, pengingat tidak tersedia.</Text>;
  }

  return (
    <View style={styles.box}>
      {activeAt ? (
        <View style={styles.row} testID="reminder-active">
          <Ionicons name="notifications" size={20} color={COLORS.primary} />
          <Text style={styles.text}>
            Pengingat aktif{typeof activeAt === "number" ? ` pukul ${clock(activeAt)}` : ""}
          </Text>
        </View>
      ) : (
        <Text style={styles.muted}>
          {recommendation
            ? `Dapatkan notifikasi ${LEAD_MINUTES} menit sebelum jam hijau dimulai.`
            : `Dapatkan notifikasi ${LEAD_MINUTES} menit sebelum kegiatan dimulai.`}
        </Text>
      )}
      <Button
        title={activeAt ? "Batalkan Pengingat" : "Ingatkan Saya"}
        variant="outline"
        onPress={activeAt ? batal : pasang}
        loading={busy}
      />
      {message ? <Text style={styles.error}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  text: { color: COLORS.text, fontWeight: "600" },
  muted: { color: COLORS.muted },
  error: { color: COLORS.danger, fontSize: 13 },
});
