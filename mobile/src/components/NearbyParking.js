import { View, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import StateView from "./StateView";
import useApiData from "../hooks/useApiData";
import * as Api from "../services/ApiService";
import { getNearbyParking, recommendParking, PARKIRIN_NAME } from "../services/partners/ParkirInAdapter";
import { COLORS } from "../theme/colors";

const rupiah = (n) => `Rp${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
const km = (n) => String(n.toFixed(2)).replace(".", ",");
const pad = (n) => String(n).padStart(2, "0");

function updatedText(iso) {
  const d = new Date(iso ?? "");
  return Number.isNaN(d.getTime()) ? null : `${pad(d.getHours())}.${pad(d.getMinutes())}`;
}

async function loadParking(token, locationId) {
  const { locations } = await Api.getLocations(token);
  const location = (locations ?? []).find((l) => l.id === locationId);
  if (!location) {
    throw new Api.ApiError({ status: 404, code: "NOT_FOUND", message: "Lokasi rencana tidak ditemukan, jadi parkir terdekat tidak bisa dicari." });
  }
  return getNearbyParking({ lat: location.lat, lon: location.lon });
}

function ZoneRow({ zone, highlighted, reason }) {
  return (
    <View style={[styles.zone, highlighted && styles.zoneHighlighted]} testID={highlighted ? "parking-recommended" : undefined}>
      {highlighted ? <Text style={styles.badge}>Disarankan</Text> : null}
      <Text style={styles.zoneName}>{zone.name}</Text>
      <Text style={styles.zoneInfo}>
        {zone.freeSlots > 0 ? `${zone.freeSlots} slot kosong dari ${zone.totalSlots}` : "Penuh"}
        {zone.tariffPerHour !== null ? ` · ${rupiah(zone.tariffPerHour)}/jam` : ""}
      </Text>
      <View style={styles.walk}>
        <Ionicons name="walk-outline" size={16} color={COLORS.muted} />
        <Text style={styles.zoneInfo}>
          {km(zone.distanceKm)} km · ±{zone.walkMinutes} menit jalan kaki
        </Text>
      </View>
      {highlighted && reason ? <Text style={styles.reason}>{reason}</Text> : null}
    </View>
  );
}

export default function NearbyParking({ token, locationId, level, limit = 3 }) {
  const { data, loading, error, reload } = useApiData(() => loadParking(token, locationId), [token, locationId]);

  if (loading || error) {
    return (
      <View style={styles.stateBox}>
        <StateView loading={loading} loadingText="Mencari parkir terdekat..." error={error} onRetry={reload} />
      </View>
    );
  }

  const zones = data?.zones ?? [];
  if (zones.length === 0) {
    return (
      <View style={styles.stateBox}>
        <StateView empty emptyIcon="car-outline" emptyText="Tidak ada zona parkir ParkirIn dalam radius 1 km dari lokasi ini." />
      </View>
    );
  }

  const pick = recommendParking(zones, level);
  const others = zones.filter((z) => z.id !== pick?.zone.id).slice(0, pick ? limit - 1 : limit);
  const updated = updatedText(zones[0].updatedAt);

  return (
    <View style={styles.card}>
      {pick ? (
        <ZoneRow zone={pick.zone} highlighted reason={pick.reason} />
      ) : (
        <Text style={styles.muted}>Semua zona parkir terdekat sedang penuh.</Text>
      )}
      {others.map((z) => (
        <ZoneRow key={z.id} zone={z} />
      ))}
      <Text style={styles.source}>
        Data parkir: {PARKIRIN_NAME}
        {updated ? ` · diperbarui ${updated}` : ""}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stateBox: { minHeight: 200, backgroundColor: COLORS.card, borderRadius: 14 },
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 16, gap: 10 },
  zone: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 12, gap: 4 },
  zoneHighlighted: { borderColor: COLORS.primary, borderWidth: 2 },
  badge: {
    alignSelf: "flex-start",
    backgroundColor: COLORS.primary,
    color: COLORS.onPrimary,
    fontSize: 12,
    fontWeight: "600",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: "hidden",
  },
  zoneName: { fontSize: 16, fontWeight: "600", color: COLORS.text },
  zoneInfo: { color: COLORS.muted },
  walk: { flexDirection: "row", alignItems: "center", gap: 4 },
  reason: { color: COLORS.primaryDark, fontSize: 13, marginTop: 2 },
  muted: { color: COLORS.muted },
  source: { color: COLORS.muted, fontSize: 12, textAlign: "right" },
});
