'use strict';

const path = require('node:path');
const { createApp } = require('./lib/app');
const { UpstashStore } = require('./lib/remote');

const webOnly = process.env.WEB_ONLY === '1';
const token = process.env.TELEGRAM_BOT_TOKEN || (webOnly ? 'dev-token' : '');
if (!token) {
  console.error('TELEGRAM_BOT_TOKEN مش موجود في البيئة. حطه في المتغيرات وبعدين شغّل.');
  process.exit(1);
}

const remote = (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN)
  ? new UpstashStore({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
    key: process.env.UPSTASH_KEY || 'salah:db',
  })
  : null;

const app = createApp({
  token,
  apiBase: process.env.TELEGRAM_API_BASE || 'https://api.telegram.org',
  dbPath: path.join(process.env.DATA_DIR || './data', 'db.json'),
  port: Number(process.env.PORT || 0) || undefined,
  timeZone: process.env.TIMEZONE || 'Africa/Cairo',
  lat: Number(process.env.LAT || 30.0444),
  lon: Number(process.env.LON || 31.2357),
  nudgeMinutes: Number(process.env.NUDGE_MINUTES || 30),
  publicUrl: process.env.PUBLIC_URL || '',
  cityName: process.env.CITY_NAME || 'القاهرة',
  devMode: process.env.DEV_MODE === '1',
  webOnly,
  devUsers: (() => { try { return JSON.parse(process.env.DEV_USERS || '{}'); } catch (_) { return {}; } })(),
  remote,
});

const shutdown = async () => {
  try { await app.stop(); } catch (_) {}
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

app.start().catch((err) => {
  console.error('[start]', err.message);
  process.exit(1);
});
