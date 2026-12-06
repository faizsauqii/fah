import { useEffect, useState } from "react";
import { View, Text, ScrollView, KeyboardAvoidingView, Platform, StyleSheet } from "react-native";
import HeaderBar from "../components/HeaderBar";
import CustomInput from "../components/CustomInput";
import Button from "../components/Button";
import Chips from "../components/Chips";
import StateView from "../components/StateView";
import RiskBadge from "../components/RiskBadge";
import useForm from "../hooks/useForm";
import useApiData from "../hooks/useApiData";
import { useAuth } from "../context/AuthContext";
import * as Api from "../services/ApiService";
import { getCampusLocations, getMealRecommendations, DINENDASH_NAME } from "../services/partners/DineNDashAdapter";
import { assessMealPlan, CAMPUS } from "../services/mealSafety";
import { validateMeal } from "../utils/validators";
import { profileLabel } from "../utils/constants";
import { COLORS } from "../theme/colors";

const MODES = [
  { value: "dine_in", label: "Makan di tempat" },
  { value: "takeaway", label: "Bungkus" },
];

const pad = (n) => String(n).padStart(2, "0");

function defaultTimes(now = new Date()) {
  const start = Math.ceil((now.getHours() * 60 + now.getMinutes()) / 5) * 5;
  const ready = Math.min(start, 22 * 60);
  const classStart = Math.min(ready + 60, 23 * 60 + 55);
  const clock = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  return { ready: clock(ready), classStart: clock(classStart) };
}

async function loadProfile(isLoggedIn, token) {
  if (!isLoggedIn) return "umum";
  try {
    return (await Api.getHealthProfile(token))?.profile ?? "umum";
  } catch {
    return "umum";
  }
}

function OptionCard({ option, safest }) {
  return (
    <View style={[styles.option, safest && styles.optionSafest]} testID={safest ? "meal-safest" : undefined}>
      <View style={styles.optionHead}>
        <Text style={styles.optionName}>{option.name}</Text>
        <RiskBadge level={option.level} />
      </View>
      {safest ? <Text style={styles.safestTag}>Pilihan teraman</Text> : null}
      <Text style={styles.info}>
        Berangkat {option.leaveAt} → tiba {option.arriveAt} · antre {option.waitMinutes} mnt
        {option.mealMinutes ? ` · makan ${option.mealMinutes} mnt` : ""}
      </Text>
      <Text style={styles.info}>
        Tiba di kelas {option.classArrival} · sisa waktu {option.spareMinutes} mnt
      </Text>
      {option.reasons.length ? <Text style={styles.reason}>Penyebab: {option.reasons.join(", ")}</Text> : null}
      <Text style={styles.advice}>{option.advice}</Text>
    </View>
  );
}

export default function MakanSiangScreen() {
  const { token, isLoggedIn } = useAuth();
  const places = useApiData(() => getCampusLocations(), []);
  const { values, errors, setValues, handleChange, handleSubmit } = useForm(
    { origin: null, destination: null, ...defaultTimes(), mode: "dine_in", meal: "20", buffer: "5" },
    validateMeal,
  );
  const [result, setResult] = useState(null);
  const [searching, setSearching] = useState(false);
  const [failure, setFailure] = useState(null);

  const list = places.data?.places ?? [];

  useEffect(() => {
    if (list.length >= 2 && !values.origin) {
      setValues((v) => ({ ...v, origin: list[0].name, destination: list[1].name }));
    }
  }, [list.length]);

  const cari = async (v) => {
    setSearching(true);
    setFailure(null);
    setResult(null);
    try {
      const profile = await loadProfile(isLoggedIn, token);
      const [meal, risk] = await Promise.all([
        getMealRecommendations({
          origin: v.origin,
          destination: v.destination,
          readyTime: v.ready,
          classStart: v.classStart,
          bufferMinutes: Number(v.buffer),
          mode: v.mode,
          mealMinutes: Number(v.meal),
        }),
        Api.getRisk({ lat: CAMPUS.lat, lon: CAMPUS.lon, profile }, token).catch((e) => ({ failed: e })),
      ]);
      const riskOk = !risk.failed && Array.isArray(risk.hours);
      setResult({
        profile,
        riskError: riskOk ? null : Api.friendlyMessage(risk.failed),
        reasons: meal.reasons,
        ...assessMealPlan(meal.options, v.ready, riskOk ? risk : null),
      });
    } catch (e) {
      setFailure({ message: Api.friendlyMessage(e), code: e?.code });
    } finally {
      setSearching(false);
    }
  };

  const header = (
    <HeaderBar title="Makan Siang Aman" subtitle={`Warung di kampus ${CAMPUS.name} · data ${DINENDASH_NAME}`} />
  );

  if (places.loading || places.error) {
    return (
      <View style={styles.container}>
        {header}
        <StateView
          loading={places.loading}
          loadingText={`Mengambil lokasi kampus dari ${DINENDASH_NAME}...`}
          error={places.error}
          onRetry={places.reload}
        />
      </View>
    );
  }

  const placeChips = list.map((p) => ({ value: p.name, label: p.name }));

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {header}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>Berangkat dari</Text>
        <Chips items={placeChips} selected={values.origin} onSelect={handleChange("origin")} />
        {errors.origin ? <Text style={styles.error}>{errors.origin}</Text> : null}

        <Text style={styles.label}>Kelas berikutnya di</Text>
        <Chips items={placeChips} selected={values.destination} onSelect={handleChange("destination")} />
        {errors.destination ? <Text style={styles.error}>{errors.destination}</Text> : null}
        <View style={styles.gap} />

        <View style={styles.row}>
          <View style={styles.half}>
            <CustomInput
              label="Siap berangkat"
              placeholder="11:40"
              value={values.ready}
              onChangeText={handleChange("ready")}
              error={errors.ready}
              keyboardType="numbers-and-punctuation"
            />
          </View>
          <View style={styles.half}>
            <CustomInput
              label="Kelas mulai"
              placeholder="12:30"
              value={values.classStart}
              onChangeText={handleChange("classStart")}
              error={errors.classStart}
              keyboardType="numbers-and-punctuation"
            />
          </View>
        </View>

        <Text style={styles.label}>Cara makan</Text>
        <Chips items={MODES} selected={values.mode} onSelect={handleChange("mode")} />
        <View style={styles.gap} />

        <View style={styles.row}>
          {values.mode === "dine_in" ? (
            <View style={styles.half}>
              <CustomInput
                label="Lama makan (menit)"
                value={values.meal}
                onChangeText={handleChange("meal")}
                error={errors.meal}
                keyboardType="number-pad"
              />
            </View>
          ) : null}
          <View style={styles.half}>
            <CustomInput
              label="Tiba lebih awal (menit)"
              value={values.buffer}
              onChangeText={handleChange("buffer")}
              error={errors.buffer}
              keyboardType="number-pad"
            />
          </View>
        </View>
        <Text style={styles.hint}>Jam memakai WIB, hari ini.</Text>

        <Button title="Cari Warung" onPress={handleSubmit(cari)} loading={searching} />

        {failure ? (
          <View style={styles.stateBox}>
            <StateView error={failure} onRetry={handleSubmit(cari)} />
          </View>
        ) : null}

        {result ? (
          <View style={styles.results}>
            <Text style={styles.label}>
              Hasil untuk profil {profileLabel(result.profile)}
            </Text>
            {result.riskError ? (
              <View style={styles.alert}>
                <Text style={styles.alertText}>Tingkat risiko tidak ditampilkan: {result.riskError}</Text>
              </View>
            ) : null}
            {result.options.length === 0 ? (
              <View style={styles.stateBox}>
                <StateView
                  empty
                  emptyIcon="restaurant-outline"
                  emptyText="Tidak ada warung yang sempat dikunjungi sebelum kelas. Coba berangkat lebih awal atau pilih bungkus."
                />
              </View>
            ) : (
              result.options.map((o) => <OptionCard key={o.id} option={o} safest={o.id === result.safest?.id} />)
            )}
            {result.reasons.length ? (
              <Text style={styles.muted}>Tidak disarankan: {result.reasons.join(" · ")}</Text>
            ) : null}
            <Text style={styles.source}>
              Warung dan waktu tempuh: {DINENDASH_NAME}
              {places.data?.sample ? " (data contoh)" : ""} · Risiko: JamHijau
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: 16, paddingBottom: 40 },
  label: { marginBottom: 6, marginTop: 4, fontWeight: "600", color: COLORS.text },
  error: { marginTop: 4, color: COLORS.danger, fontSize: 12 },
  gap: { height: 14 },
  row: { flexDirection: "row", gap: 12 },
  half: { flex: 1 },
  hint: { color: COLORS.muted, fontSize: 12, marginBottom: 14 },
  stateBox: { minHeight: 200, marginTop: 16 },
  results: { marginTop: 20, gap: 10 },
  alert: { backgroundColor: COLORS.warningBg, borderRadius: 10, padding: 12 },
  alertText: { color: COLORS.warningText, lineHeight: 20 },
  option: { backgroundColor: COLORS.card, borderRadius: 14, padding: 14, gap: 4, borderWidth: 1, borderColor: COLORS.border },
  optionSafest: { borderColor: COLORS.primary, borderWidth: 2 },
  optionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  optionName: { fontSize: 16, fontWeight: "600", color: COLORS.text, flex: 1 },
  safestTag: { color: COLORS.primary, fontWeight: "600", fontSize: 13 },
  info: { color: COLORS.muted },
  reason: { color: COLORS.warningText, fontSize: 13 },
  advice: { color: COLORS.text, marginTop: 2 },
  muted: { color: COLORS.muted, fontSize: 13 },
  source: { color: COLORS.muted, fontSize: 12, textAlign: "right" },
});
