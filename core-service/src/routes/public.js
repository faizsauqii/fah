import { Router } from 'express';
import { parseRiskQuery } from './risk.js';

const ADVICE = {
  HIJAU: 'Aman untuk aktivitas luar ruang',
  KUNING: 'Kurangi aktivitas berat di luar ruang',
  MERAH: 'Hindari aktivitas di luar ruang',
};

const ZONES = { '+07:00': 'WIB', '+08:00': 'WITA', '+09:00': 'WIT' };

function clockLabel(iso) {
  const clock = `${iso.slice(11, 13)}.${iso.slice(14, 16)}`;
  const zone = ZONES[iso.slice(19)];
  return zone ? `${clock} ${zone}` : clock;
}

function windowLabel(window) {
  if (!window) return 'Tidak ada jam hijau pukul 05.00-21.00 dalam 24 jam ke depan';
  return `Jam hijau ${clockLabel(window.start)} - ${clockLabel(window.end)}`;
}

export function publicRouter({ riskService }) {
  const router = Router();

  router.get('/api/public/green-hours', async (req, res) => {
    const risk = await riskService.assess(parseRiskQuery(req.query));
    res.json({
      location: risk.location,
      profile: risk.profile,
      generatedAt: risk.generatedAt,
      summary: windowLabel(risk.greenWindow),
      greenWindow: risk.greenWindow,
      data: risk.hours.map((h) => ({
        name: clockLabel(h.time),
        level: h.level,
        advice: h.level ? ADVICE[h.level] : 'Data belum tersedia',
        time: h.time,
      })),
      source: risk.source,
    });
  });

  return router;
}
