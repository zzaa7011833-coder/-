'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { verifyInitData, devUser } = require('./auth');
const { buildState, doAction, ensureUser } = require('./api');
const Login = require('./login');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { req.destroy(); resolve(null); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (_) { resolve(null); }
    });
    req.on('error', () => resolve(null));
  });
}

function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return '';
}

function sessionCookie(req, token, maxAgeSec) {
  const secure = req.headers['x-forwarded-proto'] === 'https' || !!req.socket.encrypted;
  return `${Login.COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`;
}

function resolveUser(app, req, url, body) {
  const initData = req.headers['x-init-data'] || (body && body.initData) || url.searchParams.get('initData');
  let tgUser = verifyInitData(initData, app.cfg.token);
  if (!tgUser) tgUser = devUser(app, url.searchParams.get('dev') || (body && body.dev));
  if (tgUser) return ensureUser(app, tgUser);
  const session = Login.userForToken(app, readCookie(req, Login.COOKIE));
  if (session) return session;
  return null;
}

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const filePath = path.join(PUBLIC_DIR, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end('forbidden'); return; }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      // أي مسار تاني بيروح للصفحة الرئيسية (التطبيق صفحة واحدة)
      if (!path.extname(rel)) {
        fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (e2, html) => {
          if (e2) { res.writeHead(404); res.end('not found'); return; }
          res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' });
          res.end(html);
        });
        return;
      }
      res.writeHead(404); res.end('not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'content-type': MIME[ext] || 'application/octet-stream',
      'cache-control': ext === '.woff2' ? 'public, max-age=604800' : 'no-cache',
      'content-length': data.length,
    });
    res.end(data);
  });
}

// نفس المعالج بيشتغل على سيرفر Node عادي وعلى Vercel (serverless).
async function handle(app, req, res) {
  {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

    if (url.pathname === '/healthz') {
      sendJson(res, 200, {
        ok: true,
        uptimeSeconds: Math.round((Date.now() - app.startedAt) / 1000),
        groups: Object.keys(app.db.data.groups).length,
        users: Object.keys(app.db.data.users).length,
        bot: app.botInfo ? app.botInfo.username : null,
        app: !!app.cfg.publicUrl,
      });
      return;
    }

    if (url.pathname === '/api/login' && req.method === 'POST') {
      const body = await readBody(req);
      const token = body ? Login.redeem(app, body.code) : null;
      if (!token) { sendJson(res, 401, { ok: false, error: 'bad-code' }); return; }
      res.setHeader('set-cookie', sessionCookie(req, token, Math.round(Login.SESSION_TTL_MS / 1000)));
      const user = Login.userForToken(app, token);
      sendJson(res, 200, { ok: true, state: buildState(app, user.id) });
      return;
    }

    if (url.pathname === '/api/logout' && req.method === 'POST') {
      res.setHeader('set-cookie', sessionCookie(req, '', 0));
      sendJson(res, 200, { ok: true });
      return;
    }

    if (url.pathname === '/api/state' && (req.method === 'GET' || req.method === 'POST')) {
      const body = req.method === 'POST' ? await readBody(req) : {};
      const user = resolveUser(app, req, url, body);
      if (!user) { sendJson(res, 401, { ok: false, error: 'unauthorized' }); return; }
      sendJson(res, 200, { ok: true, state: buildState(app, user.id) });
      return;
    }

    if (url.pathname === '/api/action' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body) { sendJson(res, 400, { ok: false, error: 'bad-body' }); return; }
      const user = resolveUser(app, req, url, body);
      if (!user) { sendJson(res, 401, { ok: false, error: 'unauthorized' }); return; }
      let result;
      try {
        result = await doAction(app, user.id, body.type, body.payload || {});
      } catch (err) {
        result = { ok: false, error: err.message };
      }
      sendJson(res, 200, Object.assign({ state: buildState(app, user.id) }, result));
      return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(req, res, url);
      return;
    }

    res.writeHead(405); res.end('method not allowed');
  }
  // على Vercel الدالة بتتجمد بعد الرد، فلازم نتأكد إن أي كتابة وصلت للتخزين البعيد.
  if (req.method === 'POST' || req.method === 'PUT') {
    try { await app.db.flush(); } catch (_) {}
  }
}

function createServer(app) {
  return require('node:http').createServer((req, res) => handle(app, req, res));
}

module.exports = { createServer, handle };
