import { partnerRequest, PartnerError } from "./partnerRequest";

export const PARKIRIN_NAME = "ParkirIn";
export const PARKIRIN_URL = (process.env.EXPO_PUBLIC_PARKIRIN_URL || "https://sebatskuy.stei.site/api").replace(/\/+$/, "");
export const PARKIRIN_CACHE_MS = 60000;
const WALK_KM_PER_HOUR = 4.5;

const cache = new Map();

export function clearParkirInCache() {
  cache.clear();
}

const isNumber = (v) => typeof v === "number" && Number.isFinite(v);

export function toParkingZone(raw) {
  if (!raw || typeof raw !== "object") return null;
  const { zoneId, name, lat, lng, totalSlots, freeSlots, tariffPerHour, distanceKm } = raw;
  if (typeof zoneId !== "string" || typeof name !== "string") return null;
  if (![lat, lng, totalSlots, freeSlots, distanceKm].every(isNumber)) return null;
  return {
    id: zoneId,
    name,
    lat,
    lon: lng,
    freeSlots: Math.max(0, Math.min(freeSlots, totalSlots)),
    totalSlots,
    tariffPerHour: isNumber(tariffPerHour) ? tariffPerHour : null,
    currency: typeof raw.currency === "string" ? raw.currency : "IDR",
    distanceKm,
    walkMinutes: Math.max(1, Math.round((distanceKm / WALK_KM_PER_HOUR) * 60)),
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : null,
  };
}

export async function getNearbyParking({ lat, lon, radiusKm = 1 }, { now = Date.now, fetchImpl } = {}) {
  const key = `${lat.toFixed(4)},${lon.toFixed(4)},${radiusKm}`;
  const hit = cache.get(key);
  if (hit && now() - hit.at < PARKIRIN_CACHE_MS) return hit.value;

  const url = `${PARKIRIN_URL}/public/availability?near=${lat},${lon}&radiusKm=${radiusKm}`;
  const body = await partnerRequest(PARKIRIN_NAME, url, { fetchImpl });
  if (!Array.isArray(body.data)) throw new PartnerError({ partner: PARKIRIN_NAME, code: "BAD_RESPONSE", status: 200 });

  const zones = body.data
    .map(toParkingZone)
    .filter(Boolean)
    .sort((a, b) => a.distanceKm - b.distanceKm);
  const value = { zones, source: PARKIRIN_NAME, fetchedAt: new Date(now()).toISOString() };
  cache.set(key, { at: now(), value });
  return value;
}

export function worstLevel(hours) {
  const levels = (hours ?? []).map((h) => h.level);
  if (levels.includes("MERAH")) return "MERAH";
  if (levels.includes("KUNING")) return "KUNING";
  if (levels.includes("HIJAU")) return "HIJAU";
  return null;
}

export function recommendParking(zones, level) {
  const available = zones.filter((z) => z.freeSlots > 0);
  if (available.length === 0) return null;
  if (level === "HIJAU") {
    const cheapest = [...available].sort(
      (a, b) => (a.tariffPerHour ?? Infinity) - (b.tariffPerHour ?? Infinity) || a.distanceKm - b.distanceKm,
    )[0];
    return { zone: cheapest, reason: "Semua jam rencana aman, jadi dipilih tarif termurah yang masih ada slot." };
  }
  const nearest = [...available].sort((a, b) => a.distanceKm - b.distanceKm)[0];
  if (level === "MERAH" || level === "KUNING") {
    return { zone: nearest, reason: "Ada jam berisiko di rencana ini, jadi dipilih jalan kaki terpendek yang masih ada slot." };
  }
  return { zone: nearest, reason: "Tingkat risiko belum diketahui, jadi dipilih jalan kaki terpendek yang masih ada slot." };
}
