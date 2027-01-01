'use strict';

// حساب مواقيت الصلاة محليًا (طريقة الهيئة المصرية العامة للمساحة: الفجر 19.5، العشاء 17.5)
// من غير أي اتصال بالنت، وبيتعامل مع التوقيت الصيفي المصري عن طريق Intl.

const DEG = Math.PI / 180;
const sin = (d) => Math.sin(d * DEG);
const cos = (d) => Math.cos(d * DEG);
const tan = (d) => Math.tan(d * DEG);
const asin = (x) => Math.asin(x) / DEG;
const acos = (x) => Math.acos(x) / DEG;
const atan2 = (y, x) => Math.atan2(y, x) / DEG;
const acot = (x) => Math.atan(1 / x) / DEG;

const PRAYER_KEYS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

function julianDay(y, m, d) {
  if (m <= 2) { y -= 1; m += 12; }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
}

function sunPosition(jd) {
  const D = jd - 2451545.0;
  const g = 357.529 + 0.98560028 * D;
  const q = 280.459 + 0.98564736 * D;
  const L = q + 1.915 * sin(g) + 0.020 * sin(2 * g);
  const e = 23.439 - 0.00000036 * D;
  const RA = atan2(cos(e) * sin(L), cos(L)) / 15;
  let eqt = q / 15 - RA;
  eqt = ((eqt % 24) + 24) % 24;
  if (eqt > 12) eqt -= 24;
  const decl = asin(sin(e) * sin(L));
  return { decl, eqt };
}

function hourAngle(altitude, lat, decl) {
  const c = (sin(altitude) - sin(lat) * sin(decl)) / (cos(lat) * cos(decl));
  if (c > 1 || c < -1) return null;
  return acos(c) / 15;
}

function partsInZone(epochMs, timeZone, opts) {
  const dtf = new Intl.DateTimeFormat('en-US', Object.assign({ timeZone, hour12: false }, opts));
  const out = {};
  for (const p of dtf.formatToParts(new Date(epochMs))) {
    if (p.type !== 'literal') out[p.type] = p.value;
  }
  if (out.hour === '24') out.hour = '00';
  return out;
}

function dateKeyInZone(epochMs, timeZone) {
  const p = partsInZone(epochMs, timeZone, { year: 'numeric', month: '2-digit', day: '2-digit' });
  return `${p.year}-${p.month}-${p.day}`;
}

function offsetMinutes(epochMs, timeZone) {
  const p = partsInZone(epochMs, timeZone, {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return (asUtc - epochMs) / 60000;
}

function epochForLocal(dateKey, hour, minute, timeZone = 'Africa/Cairo') {
  const [y, m, d] = dateKey.split('-').map(Number);
  let guess = Date.UTC(y, m - 1, d, hour, minute);
  for (let i = 0; i < 3; i += 1) {
    const off = offsetMinutes(guess, timeZone);
    const next = Date.UTC(y, m - 1, d, hour, minute) - off * 60000;
    if (next === guess) break;
    guess = next;
  }
  return guess;
}

function addDays(dateKey, n) {
  const d = new Date(dateKey + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function computeDay(dateKey, opts = {}) {
  const {
    lat = 30.0444,
    lon = 31.2357,
    fajrAngle = 19.5,
    ishaAngle = 17.5,
    asrFactor = 1,
    timeZone = 'Africa/Cairo',
  } = opts;

  const [y, m, d] = dateKey.split('-').map(Number);
  const { decl, eqt } = sunPosition(julianDay(y, m, d));
  const noon = 12 - eqt - lon / 15; // بالساعات UTC
  const H = (alt) => hourAngle(alt, lat, decl);
  const asrAlt = acot(asrFactor + tan(Math.abs(lat - decl)));

  const hSunrise = H(-0.833);
  const raw = {
    fajr: (() => { const h = H(-fajrAngle); return h == null ? null : noon - h; })(),
    sunrise: hSunrise == null ? null : noon - hSunrise,
    dhuhr: noon,
    asr: (() => { const h = H(asrAlt); return h == null ? null : noon + h; })(),
    maghrib: hSunrise == null ? null : noon + hSunrise,
    isha: (() => { const h = H(-ishaAngle); return h == null ? null : noon + h; })(),
  };

  const base = Date.UTC(y, m - 1, d);
  const times = {};
  for (const key of Object.keys(raw)) {
    const h = raw[key];
    times[key] = h == null ? null : Math.round((base + h * 3600 * 1000) / 60000) * 60000;
  }

  return { dateKey, times, meta: { lat, lon, fajrAngle, ishaAngle, asrFactor, timeZone } };
}

function formatTime(epochMs, timeZone = 'Africa/Cairo') {
  if (epochMs == null) return '—';
  const s = new Intl.DateTimeFormat('en-US', {
    timeZone, hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(new Date(epochMs));
  return s.replace(/\s?AM/i, ' ص').replace(/\s?PM/i, ' م');
}

function weekdayName(epochMs, timeZone = 'Africa/Cairo') {
  try {
    return new Intl.DateTimeFormat('ar-EG', { timeZone, weekday: 'long' }).format(new Date(epochMs));
  } catch (_) {
    return '';
  }
}

function monthName(epochMs, timeZone = 'Africa/Cairo') {
  try {
    return new Intl.DateTimeFormat('ar-EG', { timeZone, month: 'long' }).format(new Date(epochMs));
  } catch (_) {
    return '';
  }
}

function dayNumber(epochMs, timeZone = 'Africa/Cairo') {
  return Number(partsInZone(epochMs, timeZone, { day: 'numeric' }).day);
}

function hijriDate(epochMs, timeZone = 'Africa/Cairo') {
  try {
    const s = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
      timeZone, day: 'numeric', month: 'long', year: 'numeric',
    }).format(new Date(epochMs));
    return s.replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
  } catch (_) {
    return '';
  }
}

module.exports = {
  PRAYER_KEYS,
  computeDay,
  addDays,
  epochForLocal,
  dateKeyInZone,
  offsetMinutes,
  formatTime,
  weekdayName,
  monthName,
  dayNumber,
  hijriDate,
};
