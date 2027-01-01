'use strict';

// مسارات الـ API والفحص بس، من غير أي اعتماد على fs أو http.
// السيرفر العادي (lib/http.js) والوركر على كلاودفلير بيستخدموا نفس الملف،
// فالسلوك واحد على كل استضافة.
const { verifyInitData, devUser } = require('./auth');
const { buildState, doAction, ensureUser } = require('./api');
const Login = require('./login');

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

// IP الزائر: كلاودفلير بيحطه في cf-connecting-ip، ورندر في x-forwarded-for
function clientIp(req) {
  const h = req.headers || {};
  const cf = h['cf-connecting-ip'];
  if (cf) return String(cf).split(',')[0].trim();
  const xf = h['x-forwarded-for'];
  if (xf) return String(xf).split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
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
  const secure = req.headers['x-forwarded-proto'] === 'https' || (req.socket && req.socket.encrypted);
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

// بيرجّع true لو المسار بتاعنا (API أو healthz)، وfalse لو مش بتاعنا.
async function handleApi(app, req, res) {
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
    return true;
  }

  if (url.pathname === '/api/login' && req.method === 'POST') {
    const ip = clientIp(req);
    const gate = Login.throttleState(app, ip);
    if (gate.locked) {
      sendJson(res, 429, { ok: false, error: 'too-many', retryAfterSec: gate.retryAfterSec });
      return true;
    }
    const body = await readBody(req);
    const typed = body ? String(body.code || '').replace(/\D/g, '') : '';
    if (typed && Login.codeBlocked(app, typed)) {
      sendJson(res, 401, { ok: false, error: 'bad-code' });
      return true;
    }
    const token = body ? Login.redeem(app, body.code) : null;
    if (!token) {
      Login.noteFail(app, ip, typed);
      sendJson(res, 401, { ok: false, error: 'bad-code' });
      return true;
    }
    Login.noteOk(app, ip);
    res.setHeader('set-cookie', sessionCookie(req, token, Math.round(Login.SESSION_TTL_MS / 1000)));
    const user = Login.userForToken(app, token);
    sendJson(res, 200, { ok: true, state: buildState(app, user.id) });
    return true;
  }

  if (url.pathname === '/api/logout' && req.method === 'POST') {
    res.setHeader('set-cookie', sessionCookie(req, '', 0));
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (url.pathname === '/api/state' && (req.method === 'GET' || req.method === 'POST')) {
    const body = req.method === 'POST' ? await readBody(req) : {};
    const user = resolveUser(app, req, url, body);
    if (!user) { sendJson(res, 401, { ok: false, error: 'unauthorized' }); return true; }
    sendJson(res, 200, { ok: true, state: buildState(app, user.id) });
    return true;
  }

  if (url.pathname === '/api/action' && req.method === 'POST') {
    const body = await readBody(req);
    if (!body) { sendJson(res, 400, { ok: false, error: 'bad-body' }); return true; }
    const user = resolveUser(app, req, url, body);
    if (!user) { sendJson(res, 401, { ok: false, error: 'unauthorized' }); return true; }
    let result;
    try {
      result = await doAction(app, user.id, body.type, body.payload || {});
    } catch (err) {
      result = { ok: false, error: err.message };
    }
    sendJson(res, 200, Object.assign({ state: buildState(app, user.id) }, result));
    return true;
  }

  return false;
}

module.exports = { handleApi, sendJson, readBody, readCookie, sessionCookie, resolveUser, clientIp };
