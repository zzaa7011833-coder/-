'use strict';

// نسخة Vercel: الموقع والـ API بس. البوت بيفضل شغال على استضافة تانية
// وبيقرا ويكتب في نفس التخزين البعيد.
const path = require('node:path');
const { createApp } = require('../lib/app');
const { UpstashStore } = require('../lib/remote');
const { handle } = require('../lib/http');

let app = null;

function getApp() {
  if (app) return app;
  const remote = (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN)
    ? new UpstashStore({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
      key: process.env.UPSTASH_KEY || 'salah:db',
    })
    : null;
  app = createApp({
    token: process.env.TELEGRAM_BOT_TOKEN || 'web-only',
    apiBase: process.env.TELEGRAM_API_BASE || 'https://api.telegram.org',
    dbPath: path.join('/tmp', 'db.json'),
    timeZone: process.env.TIMEZONE || 'Africa/Cairo',
    lat: Number(process.env.LAT || 30.0444),
    lon: Number(process.env.LON || 31.2357),
    nudgeMinutes: Number(process.env.NUDGE_MINUTES || 30),
    publicUrl: process.env.PUBLIC_URL || '',
    cityName: process.env.CITY_NAME || 'القاهرة',
    webOnly: true,
    remote,
  });
  return app;
}

module.exports = async (req, res) => {
  const a = getApp();
  try { await a.db.hydrate(); } catch (_) {}
  await handle(a, req, res);
};
