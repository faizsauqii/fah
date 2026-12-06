import { useState } from "react";
import { View, Text, ScrollView, KeyboardAvoidingView, Platform, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import HeaderBar from "../components/HeaderBar";
import CustomInput from "../components/CustomInput";
import Button from "../components/Button";
import useForm from "../hooks/useForm";
import { validateLocation, parseCoordinate, NAME_MAX } from "../utils/validators";
import { getCurrentCoords } from "../utils/location";
import { useAuth } from "../context/AuthContext";
import * as Api from "../services/ApiService";
import { searchPlaces, validateQuery, ATTRIBUTION } from "../services/partners/GeocodingAdapter";
import { COLORS } from "../theme/colors";

const AWAL = { name: "", lat: "", lon: "" };

export default function TambahLokasiScreen({ navigation }) {
  const { token, handleAuthError } = useAuth();
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState(null);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [places, setPlaces] = useState(null);
  const [searchInfo, setSearchInfo] = useState(null);
  const { values, errors, setErrors, setValues, handleChange, handleSubmit } = useForm(AWAL, validateLocation);

  const pakaiLokasiSaatIni = async () => {
    setLocating(true);
    setMessage(null);
    try {
      const { lat, lon } = await getCurrentCoords();
      setValues((prev) => ({ ...prev, lat: String(lat), lon: String(lon) }));
      setErrors((prev) => ({ ...prev, lat: null, lon: null }));
    } catch (e) {
      setMessage(e.message);
    } finally {
      setLocating(false);
    }
  };

  const cariTempat = async () => {
    const v = validateQuery(query);
    if (!v.ok) {
      setPlaces(null);
      setSearchInfo(v.message);
      return;
    }
    setSearching(true);
    setSearchInfo(null);
    try {
      const hasil = await searchPlaces(v.query);
      setPlaces(hasil);
      if (!hasil.length) setSearchInfo("Tempat tidak ditemukan. Coba nama lain, atau isi koordinat secara manual.");
    } catch (e) {
      setPlaces(null);
      setSearchInfo(e.message);
    } finally {
      setSearching(false);
    }
  };

  const pilihTempat = (place) => {
    setValues((prev) => ({
      ...prev,
      name: prev.name.trim() ? prev.name : place.name,
      lat: String(place.lat),
      lon: String(place.lon),
    }));
    setErrors((prev) => ({ ...prev, name: null, lat: null, lon: null }));
    setPlaces(null);
    setSearchInfo(`Koordinat diisi dari: ${place.address}`);
  };

  const simpan = async (v) => {
    setSaving(true);
    setMessage(null);
    try {
      await Api.createLocation(token, {
        name: v.name.trim(),
        lat: parseCoordinate(v.lat),
        lon: parseCoordinate(v.lon),
      });
      navigation.goBack();
    } catch (e) {
      if (await handleAuthError(e)) return;
      setErrors(Api.fieldErrors(e));
      setMessage(Api.friendlyMessage(e));
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <HeaderBar title="Tambah Lokasi" subtitle="Simpan tempat yang sering dikunjungi" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        {message ? (
          <View style={styles.alert}>
            <Text style={styles.alertText}>{message}</Text>
          </View>
        ) : null}
        <CustomInput
          label="Cari nama tempat"
          placeholder="mis. Taman Ganesha, Sabuga, Alun-alun Bandung"
          value={query}
          onChangeText={setQuery}
          icon="search"
          returnKeyType="search"
          onSubmitEditing={cariTempat}
          maxLength={100}
        />
        <Button title="Cari" variant="outline" onPress={cariTempat} loading={searching} disabled={saving || locating} />
        {searchInfo ? <Text style={styles.searchInfo}>{searchInfo}</Text> : null}
        {places && places.length ? (
          <View style={styles.results}>
            {places.map((p) => (
              <Pressable
                key={p.id}
                onPress={() => pilihTempat(p)}
                style={({ pressed }) => [styles.resultRow, pressed && styles.resultPressed]}
                accessibilityRole="button"
                accessibilityLabel={`Pilih ${p.name}`}
              >
                <Ionicons name="location-outline" size={18} color={COLORS.primary} style={styles.resultIcon} />
                <View style={styles.resultText}>
                  <Text style={styles.resultName}>{p.name}</Text>
                  <Text style={styles.resultAddress} numberOfLines={2}>
                    {p.address}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Text style={styles.attribution}>{ATTRIBUTION}</Text>
        <View style={styles.divider} />
        <CustomInput
          label="Nama lokasi"
          placeholder="mis. Rumah, Kantor, Taman Kota"
          value={values.name}
          onChangeText={handleChange("name")}
          error={errors.name}
          maxLength={NAME_MAX + 20}
        />
        <CustomInput
          label="Latitude"
          placeholder="-6.8915"
          value={values.lat}
          onChangeText={handleChange("lat")}
          error={errors.lat}
          keyboardType="numbers-and-punctuation"
        />
        <CustomInput
          label="Longitude"
          placeholder="107.6107"
          value={values.lon}
          onChangeText={handleChange("lon")}
          error={errors.lon}
          keyboardType="numbers-and-punctuation"
          hint="Terisi otomatis dari pencarian di atas, atau dari GPS dengan tombol di bawah."
        />
        <Button title="Pakai lokasi saat ini" variant="outline" onPress={pakaiLokasiSaatIni} loading={locating} disabled={saving} />
        <View style={styles.gap} />
        <Button title="Simpan Lokasi" onPress={handleSubmit(simpan)} loading={saving} disabled={locating} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  form: { padding: 16, paddingBottom: 40 },
  alert: { backgroundColor: COLORS.warningBg, borderRadius: 10, padding: 12, marginBottom: 14 },
  alertText: { color: COLORS.warningText, lineHeight: 20 },
  gap: { height: 12 },
  searchInfo: { marginTop: 8, color: COLORS.muted, fontSize: 13, lineHeight: 18 },
  results: { marginTop: 10, backgroundColor: COLORS.card, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border },
  resultRow: { flexDirection: "row", padding: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: COLORS.border },
  resultPressed: { backgroundColor: COLORS.background },
  resultIcon: { marginRight: 8, marginTop: 2 },
  resultText: { flex: 1 },
  resultName: { fontWeight: "600", color: COLORS.text },
  resultAddress: { marginTop: 2, color: COLORS.muted, fontSize: 12 },
  attribution: { marginTop: 8, color: COLORS.muted, fontSize: 11 },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 16 },
});
