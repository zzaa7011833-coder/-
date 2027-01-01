// نسخة Cloudflare Workers: الملفات الثابتة من شبكة كلاودفلير، والـ API على الوركر.
// مفيش fs ومفيش عملية طويلة: كل حاجة على fetch + Upstash.
import appMod from '../lib/app.js';
import remoteMod from '../lib/remote.js';
import apiMod from '../lib/api-handler.js';

const { createApp } = appMod;
const { UpstashStore } = remoteMod;
const { handleApi } = apiMod;

let app = null;
let appKey = '';

function getApp(env) {
  const key = `${env.UPSTASH_REDIS_REST_URL || ''}|${env.PUBLIC_URL || ''}|${env.TIMEZONE || ''}`;
  if (app && appKey === key) return app;
  const remote = (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN)
    ? new UpstashStore({
      url: env.UPSTASH_REDIS_REST_URL,
      token: env.UPSTASH_REDIS_REST_TOKEN,
      key: env.UPSTASH_KEY || 'salah:db',
      fetch: globalThis.fetch.bind(globalThis),
    })
    : null;
  app = createApp({
    token: env.TELEGRAM_BOT_TOKEN || 'web-only',
    dbPath: '/tmp/db.json',
    noFs: true,
    timeZone: env.TIMEZONE || 'Africa/Cairo',
    lat: Number(env.LAT || 30.0444),
    lon: Number(env.LON || 31.2357),
    publicUrl: env.PUBLIC_URL || '',
    cityName: env.CITY_NAME || 'القاهرة',
    webOnly: true,
    remote,
  });
  appKey = key;
  return app;
}

// طلب Node وهمي: نفس الشكل اللي lib/api-handler.js بيتوقعه، من غير أي موديول Node.
function buildReq(request, body, url) {
  const headers = {};
  for (const [k, v] of request.headers) headers[k.toLowerCase()] = v;
  if (!headers['x-forwarded-proto']) headers['x-forwarded-proto'] = 'https';
  if (!headers.host) headers.host = url.host;

  const listeners = {};
  const req = {
    method: String(request.method || 'GET').toUpperCase(),
    url: url.pathname + url.search,
    headers,
    socket: { encrypted: true },
    on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return req; },
    destroy() {},
  };

  setTimeout(() => {
    try {
      if (body && body.length) {
        for (const fn of listeners.data || []) fn(body);
      }
      for (const fn of listeners.end || []) fn();
    } catch (_) {}
  }, 0);

  return req;
}

function buildRes() {
  let finish;
  const done = new Promise((resolve) => { finish = resolve; });
  const chunks = [];
  const headers = {};

  const res = {
    statusCode: 200,
    headersSent: false,
    writeHead(code, hdrs) {
      this.statusCode = code;
      if (hdrs) for (const [k, v] of Object.entries(hdrs)) this.setHeader(k, v);
      this.headersSent = true;
      return this;
    },
    setHeader(k, v) { headers[String(k).toLowerCase()] = v; },
    getHeader(k) { return headers[String(k).toLowerCase()]; },
    removeHeader(k) { delete headers[String(k).toLowerCase()]; },
    write(chunk) {
      if (chunk && chunk.length) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk);
      return true;
    },
    end(chunk) {
      if (chunk && chunk.length) this.write(chunk);
      this.headersSent = true;
      finish({ statusCode: this.statusCode, headers, body: Buffer.concat(chunks) });
    },
  };

  return { res, done };
}

async function runApi(env, request) {
  const url = new URL(request.url);
  const a = getApp(env);
  try { await a.db.hydrate(); } catch (_) {}

  let body = null;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const buf = await request.arrayBuffer();
    body = buf && buf.byteLength ? Buffer.from(buf) : null;
  }

  const req = buildReq(request, body, url);
  const { res, done } = buildRes();
  const work = handleApi(a, req, res);
  const out = await done;
  try { await work; } catch (_) {}
  try { await a.db.flush(); } catch (_) {}

  const headers = {};
  for (const [k, v] of Object.entries(out.headers)) {
    if (k === 'set-cookie') { headers[k] = v; continue; }
    headers[k] = Array.isArray(v) ? v.join(', ') : String(v);
  }
  return new Response(out.body.length ? out.body : null, { status: out.statusCode, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/healthz' || url.pathname === '/owner' || url.pathname.startsWith('/api/')) {
      return runApi(env, request);
    }
    if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      const res = await env.ASSETS.fetch(request);
      // الصفحة والملفات الأساسية ما تتفضلش في كاش المتصفح: أي نشر جديد يوصل على طول
      const p = url.pathname;
      const headers = new Headers(res.headers);
      if (p === '/' || p === '/index.html') headers.set('cache-control', 'no-store');
      else if (p === '/app.js' || p === '/styles.css' || p === '/sw.js' || p === '/manifest.webmanifest') {
        headers.set('cache-control', 'no-cache');
      }
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    }
    return new Response('not found', { status: 404 });
  },
};

export { getApp as __getApp };
