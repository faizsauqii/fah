// Pencarian nama tempat lewat API publik OpenStreetMap Nominatim (tanpa API key).
// Kebijakan pemakaian Nominatim: maks. 1 permintaan/detik, wajib identitas aplikasi,
// tidak boleh autocomplete per ketukan, dan atribusi "© OpenStreetMap contributors".
import { partnerRequest, PartnerError } from "./partnerRequest";

export const GEOCODING_NAME = "OpenStreetMap";
export const NOMINATIM_URL = (process.env.EXPO_PUBLIC_NOMINATIM_URL || "https://nominatim.openstreetmap.org").replace(/\/+$/, "");
export const GEOCODING_CACHE_MS = 10 * 60 * 1000;
export const MIN_INTERVAL_MS = 1100;
export const QUERY_MIN = 3;
export const QUERY_MAX = 100;
export const ATTRIBUTION = "Data lokasi © OpenStreetMap contributors";

const cache = new Map();
let lastRequestAt = -Infinity;

export function clearGeocodingCache() {
  cache.clear();
  lastRequestAt = -Infinity;
}

export function validateQuery(query) {
  const q = typeof query === "string" ? query.trim().replace(/\s+/g, " ") : "";
  if (q.length < QUERY_MIN) return { ok: false, message: `Ketik minimal ${QUERY_MIN} huruf nama tempat.` };
  if (q.length > QUERY_MAX) return { ok: false, message: `Nama tempat maksimal ${QUERY_MAX} karakter.` };
  return { ok: true, query: q };
}

const round4 = (n) => Number(n.toFixed(4));

export function toPlace(raw) {
  if (!raw || typeof raw !== "object") return null;
  const lat = Number(raw.lat);
  const lon = Number(raw.lon);
  const address = typeof raw.display_name === "string" ? raw.display_name.trim() : "";
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180 || !address) return null;
  const name = (typeof raw.name === "string" && raw.name.trim()) || address.split(",")[0].trim();
  return {
    id: String(raw.place_id ?? `${lat},${lon}`),
    name: name.slice(0, 80),
    address,
    lat: round4(lat),
    lon: round4(lon),
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function searchPlaces(query, { fetchImpl, now = Date.now, wait = sleep } = {}) {
  const v = validateQuery(query);
  if (!v.ok) throw new PartnerError({ partner: GEOCODING_NAME, code: "INVALID_REQUEST" });

  const key = v.query.toLowerCase();
  const hit = cache.get(key);
  if (hit && now() - hit.at < GEOCODING_CACHE_MS) return hit.value;

  const gap = now() - lastRequestAt;
  if (gap < MIN_INTERVAL_MS) await wait(MIN_INTERVAL_MS - gap);
  lastRequestAt = now();

  const url =
    `${NOMINATIM_URL}/search?format=jsonv2&limit=5&countrycodes=id&accept-language=id&q=` + encodeURIComponent(v.query);
  const body = await partnerRequest(GEOCODING_NAME, url, {
    fetchImpl,
    headers: { "User-Agent": "JamHijau/1.0 (tugas besar II3160 x II3140, https://github.com/faizsauqii/fah)" },
  });
  if (!Array.isArray(body)) throw new PartnerError({ partner: GEOCODING_NAME, code: "BAD_RESPONSE", status: 200 });

  const seen = new Set();
  const places = body.map(toPlace).filter((p) => {
    if (!p) return false;
    const k = `${p.lat},${p.lon}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  cache.set(key, { at: now(), value: places });
  return places;
}
