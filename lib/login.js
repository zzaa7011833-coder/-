'use strict';

const crypto = require('node:crypto');

// دخول من المتصفح العادي: البوت بيطلع كود قصير، الموقع بيبدّله بجلسة موقّعة.
// ده بديل initData بتاع تلجرام، ومسار تلجرام نفسه ما اتغيرش.
const CODE_TTL_MS = 10 * 60 * 1000;        // الكود صالح 10 دقايق
const SESSION_TTL_MS = 30 * 24 * 3600 * 1000; // الجلسة شهر
const COOKIE = 'salah_sess';

function nowMs(app) {
  return app.now ? app.now().getTime() : Date.now();
}

function prune(app) {
  const db = app.db.data;
  const t = nowMs(app);
  let dirty = false;
  for (const [code, rec] of Object.entries(db.codes || {})) {
    if (!rec || !rec.exp || rec.exp <= t) { delete db.codes[code]; dirty = true; }
  }
  for (const [tok, rec] of Object.entries(db.sessions || {})) {
    if (!rec || !rec.exp || rec.exp <= t) { delete db.sessions[tok]; dirty = true; }
  }
  return dirty;
}

function issueCode(app, userId) {
  const db = app.db.data;
  prune(app);
  let code = '';
  for (let i = 0; i < 50; i += 1) {
    code = String(crypto.randomInt(100000, 1000000));
    if (!db.codes[code]) break;
  }
  db.codes[code] = { userId: String(userId), exp: nowMs(app) + CODE_TTL_MS };
  app.db.save();
  return code;
}

// بيحرق الكود ويرجّع توكن جلسة، أو null لو الكود غلط/قديم/مستخدم.
function redeem(app, rawCode) {
  const db = app.db.data;
  prune(app);
  const code = String(rawCode || '').replace(/\D/g, '');
  if (!code) return null;
  const rec = db.codes[code];
  if (!rec) return null;
  delete db.codes[code];
  const user = db.users[rec.userId];
  if (!user) { app.db.save(); return null; }
  const token = crypto.randomBytes(24).toString('hex');
  db.sessions[token] = { userId: rec.userId, exp: nowMs(app) + SESSION_TTL_MS };
  app.db.save();
  return token;
}

function userForToken(app, token) {
  if (!token) return null;
  const db = app.db.data;
  const rec = db.sessions[token];
  if (!rec) return null;
  if (!rec.exp || rec.exp <= nowMs(app)) {
    delete db.sessions[token];
    app.db.save();
    return null;
  }
  return db.users[rec.userId] || null;
}

module.exports = { issueCode, redeem, userForToken, prune, COOKIE, CODE_TTL_MS, SESSION_TTL_MS };
