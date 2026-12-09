import { partnerRequest, PartnerError } from "./partnerRequest";

export const DINENDASH_NAME = "Dine-N-Dash";
export const DINENDASH_URL = (process.env.EXPO_PUBLIC_DINENDASH_URL || "https://tandaihadir.stei.site/api").replace(/\/+$/, "");
export const LOCATIONS_CACHE_MS = 300000;
const RESTAURANT_ID_RE = /^R\d+$/;

let locationsCache = null;

export function clearDineNDashCache() {
  locationsCache = null;
}

const badResponse = () => new PartnerError({ partner: DINENDASH_NAME, code: "BAD_RESPONSE", status: 200 });
const isCount = (v) => Number.isInteger(v) && v >= 0;
const DEPENDENCY_FAILURE_RE = /dependency error|HTTP [45]\d{2}|timed? ?out/i;

export async function getCampusLocations({ now = Date.now, fetchImpl } = {}) {
  if (locationsCache && now() - locationsCache.at < LOCATIONS_CACHE_MS) return locationsCache.value;

  const body = await partnerRequest(DINENDASH_NAME, `${DINENDASH_URL}/mobility/locations`, { fetchImpl });
  if (!Array.isArray(body.locations)) throw badResponse();

  const all = body.locations
    .filter((l) => l && typeof l.id === "string" && typeof l.name === "string" && l.name.trim())
    .map((l) => ({ id: l.id, name: l.name }));
  const places = all.filter((l) => !RESTAURANT_ID_RE.test(l.id));
  const value = { places: places.length ? places : all, sample: body.data_source === "sample" };
  locationsCache = { at: now(), value };
  return value;
}

export function toMealOption(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = raw.restaurant_name;
  const walkTo = raw.travel_to_restaurant_minutes;
  const wait = raw.waiting_minutes;
  const walkBack = raw.travel_to_class_minutes;
  const spare = raw.remaining_minutes;
  if (typeof name !== "string" || ![walkTo, wait, walkBack, spare].every(isCount)) return null;
  return {
    id: typeof raw.restaurant_id === "string" ? raw.restaurant_id : name,
    name,
    walkToMinutes: walkTo,
    waitMinutes: wait,
    mealMinutes: isCount(raw.meal_duration_minutes) ? raw.meal_duration_minutes : 0,
    walkToClassMinutes: walkBack,
    spareMinutes: spare,
    leaveRestaurantBy: typeof raw.departure_deadline === "string" ? raw.departure_deadline : null,
  };
}

export async function getMealRecommendations(input, { fetchImpl } = {}) {
  const body = {
    origin: input.origin,
    destination: input.destination,
    ready_time: input.readyTime,
    class_start: input.classStart,
    buffer_minutes: input.bufferMinutes,
    meal_mode: input.mode,
    ...(input.mode === "dine_in" ? { meal_duration_minutes: input.mealMinutes } : {}),
  };
  const res = await partnerRequest(DINENDASH_NAME, `${DINENDASH_URL}/meal-planning/recommendations`, {
    method: "POST",
    body,
    fetchImpl,
  });
  if (typeof res.success !== "boolean" || !Array.isArray(res.recommendations)) throw badResponse();

  const options = res.recommendations.map(toMealOption).filter(Boolean);
  const reasons = Array.isArray(res.unavailable_reasons) ? res.unavailable_reasons.filter((r) => typeof r === "string") : [];
  if (!options.length && reasons.length && reasons.every((r) => DEPENDENCY_FAILURE_RE.test(r))) {
    throw new PartnerError({ partner: DINENDASH_NAME, code: "DEPENDENCY_ERROR", status: 200 });
  }
  return { options, reasons };
}
