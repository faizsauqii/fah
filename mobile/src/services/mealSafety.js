export const CAMPUS = { name: "ITB Ganesha", lat: -6.8915, lon: 107.6107 };

const SEVERITY = { HIJAU: 0, KUNING: 1, MERAH: 2 };
const pad = (n) => String(n).padStart(2, "0");

export const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
export const toClock = (minutes) => `${pad(Math.floor(minutes / 60))}.${pad(minutes % 60)}`;

export function timeline(option, readyTime) {
  const leave = toMinutes(readyTime);
  const arrive = leave + option.walkToMinutes;
  const served = arrive + option.waitMinutes + option.mealMinutes;
  const atClass = served + option.walkToClassMinutes;
  return { leave, arrive, served, atClass, walks: [[leave, arrive], [served, atClass]] };
}

function hoursOf([from, to]) {
  const last = Math.floor(Math.max(from, to - 1) / 60);
  const hours = [];
  for (let h = Math.floor(from / 60); h <= last; h += 1) hours.push(h);
  return hours;
}

export function hourIndex(risk) {
  const today = String(risk?.generatedAt ?? "").slice(0, 10);
  const index = new Map();
  for (const h of risk?.hours ?? []) {
    if (typeof h?.time === "string" && h.time.slice(0, 10) === today) index.set(Number(h.time.slice(11, 13)), h);
  }
  return index;
}

function reasonsOf(hours) {
  const reasons = new Set();
  for (const h of hours) {
    const f = h.factors ?? {};
    if (f.air && f.air.level !== "HIJAU") reasons.add(`udara ${String(f.air.category ?? "").toLowerCase()} (ISPU ${f.air.ispu})`);
    if (f.uv && f.uv.level !== "HIJAU") reasons.add(`UV ${f.uv.uvIndex}`);
    if (f.heat && f.heat.level !== "HIJAU") reasons.add(`heat index ${f.heat.heatIndex}°C`);
  }
  return [...reasons];
}

function adviceFor(level, reasons, walkMinutes) {
  if (level === null) return "Tingkat risiko jam ini belum bisa dinilai, jadi tidak ditebak.";
  if (level === "HIJAU") return `Jalan kaki ${walkMinutes} menit pergi-pulang aman.`;
  const tips = [];
  if (reasons.some((r) => r.startsWith("UV"))) tips.push("pakai topi atau payung");
  if (reasons.some((r) => r.startsWith("udara"))) tips.push("pakai masker");
  if (reasons.some((r) => r.startsWith("heat"))) tips.push("bawa air minum");
  const tip = tips.length ? ` Sebaiknya ${tips.join(", ")}.` : "";
  return level === "MERAH"
    ? `Jalan kaki ${walkMinutes} menit di jam berisiko tinggi. Pilih warung dengan jalan kaki terpendek.${tip}`
    : `Waspada saat jalan kaki ${walkMinutes} menit.${tip}`;
}

export function assessOption(option, readyTime, index) {
  const t = timeline(option, readyTime);
  const hours = [...new Set(t.walks.flatMap(hoursOf))].map((h) => index.get(h));
  const known = hours.every((h) => h && h.level);
  const level = known
    ? hours.reduce((worst, h) => (SEVERITY[h.level] > SEVERITY[worst] ? h.level : worst), "HIJAU")
    : null;
  const reasons = known ? reasonsOf(hours) : [];
  const walkMinutes = option.walkToMinutes + option.walkToClassMinutes;
  return {
    ...option,
    leaveAt: toClock(t.leave),
    arriveAt: toClock(t.arrive),
    classArrival: toClock(t.atClass),
    walkMinutes,
    level,
    reasons,
    advice: adviceFor(level, reasons, walkMinutes),
  };
}

export function pickSafest(options) {
  if (options.length === 0) return null;
  const rank = (o) => (o.level === null ? 3 : SEVERITY[o.level]);
  const best = Math.min(...options.map(rank));
  const candidates = options.filter((o) => rank(o) === best);
  if (best === 0) return candidates[0];
  return [...candidates].sort((a, b) => a.walkMinutes - b.walkMinutes || b.spareMinutes - a.spareMinutes)[0];
}

export function assessMealPlan(options, readyTime, risk) {
  const index = hourIndex(risk);
  const assessed = options.map((o) => assessOption(o, readyTime, index));
  return { options: assessed, safest: pickSafest(assessed) };
}
