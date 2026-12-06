import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db/index.js';
import { errors } from '../src/errors.js';

const HOUR = 3_600_000;
const OFFSET = 25200;
const MIDNIGHT_WIB = Date.UTC(2026, 11, 6, 0, 0, 0) - OFFSET * 1000;
const NOW = MIDNIGHT_WIB + 6 * HOUR + 20 * 60_000;

function buildHours({ gapAt } = {}) {
  return Array.from({ length: 48 }, (_, i) => {
    const localHour = i % 24;
    const dirtyNight = localHour < 7 || localHour >= 19;
    return {
      epochMs: MIDNIGHT_WIB + i * HOUR,
      pm25: dirtyNight ? 120 : 10,
      pm10: dirtyNight ? 120 : 20,
      uvIndex: i === gapAt ? null : localHour >= 10 && localHour <= 14 ? 9 : 1,
      temperature: 24,
      humidity: 70,
    };
  });
}

let server;
let baseUrl;
let db;
let fail;
let gapAt;

const fakeOpenMeteo = {
  async getHourlyConditions() {
    if (fail) throw errors.upstreamUnavailable();
    return { timezone: 'Asia/Jakarta', utcOffsetSeconds: OFFSET, hours: buildHours({ gapAt }) };
  },
};

before(async () => {
  db = openDatabase(':memory:');
  const app = createApp({ config: { nodeEnv: 'test' }, db, openMeteo: fakeOpenMeteo, now: () => NOW });
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  db.close();
});

beforeEach(() => {
  fail = false;
  gapAt = undefined;
  db.exec('DELETE FROM env_cache');
});

const get = async (path, headers = {}) => {
  const res = await fetch(`${baseUrl}${path}`, { headers });
  return { status: res.status, body: await res.json() };
};

test('GET /api/public/green-hours tanpa autentikasi: daftar jam di field data', async () => {
  const { status, body } = await get('/api/public/green-hours?lat=-6.8915&lon=107.6107');
  assert.equal(status, 200);
  assert.equal(body.profile, 'umum');
  assert.equal(body.data.length, 24);
  assert.deepEqual(body.data[0], {
    name: '06.00 WIB',
    level: 'KUNING',
    advice: 'Kurangi aktivitas berat di luar ruang',
    time: '2026-12-06T06:00:00+07:00',
  });
  assert.deepEqual(Object.keys(body.data[0]), ['name', 'level', 'advice', 'time']);
});

test('GET /api/public/green-hours: ringkasan jam hijau sama dengan /api/risk', async () => {
  const pub = await get('/api/public/green-hours?lat=-6.89&lon=107.61&profile=umum');
  const risk = await get('/api/risk?lat=-6.89&lon=107.61&profile=umum');
  assert.deepEqual(pub.body.greenWindow, risk.body.greenWindow);
  assert.equal(pub.body.summary, 'Jam hijau 15.00 WIB - 19.00 WIB');
  assert.deepEqual(
    pub.body.data.map((h) => h.level),
    risk.body.hours.map((h) => h.level),
  );
  const noon = pub.body.data.find((h) => h.name === '12.00 WIB');
  assert.deepEqual([noon.level, noon.advice], ['MERAH', 'Hindari aktivitas di luar ruang']);
});

test('GET /api/public/green-hours: jam tanpa data bernilai null, tidak ditebak', async () => {
  gapAt = 8;
  const { body } = await get('/api/public/green-hours?lat=-6.89&lon=107.61');
  const hour = body.data.find((h) => h.name === '08.00 WIB');
  assert.deepEqual([hour.level, hour.advice], [null, 'Data belum tersedia']);
});

test('GET /api/public/green-hours: validasi parameter', async () => {
  const { status, body } = await get('/api/public/green-hours?lat=abc&profile=atlet');
  assert.equal(status, 400);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
  assert.deepEqual(body.error.details, [
    { field: 'lat', issue: 'invalid_format' },
    { field: 'lon', issue: 'required' },
    { field: 'profile', issue: 'invalid_value' },
  ]);
});

test('GET /api/public/green-hours: Open-Meteo mati -> 503 UPSTREAM_UNAVAILABLE', async () => {
  fail = true;
  const { status, body } = await get('/api/public/green-hours?lat=-6.89&lon=107.61');
  assert.equal(status, 503);
  assert.equal(body.error.code, 'UPSTREAM_UNAVAILABLE');
});
