'use strict';

const crypto = require('node:crypto');

// دخول من المتصفح العادي: البوت بيطلع كود قصير، الموقع بيبدّله بجلسة موقّعة.
// ده بديل initData بتاع تلجرام، ومسار تلجرام نفسه ما اتغيرش.
const CODE_TTL_MS = 10 * 60 * 1000;        // الكود صالح 10 دقايق
const SESSION_TTL_MS = 30 * 24 * 3600 * 1000; // الجلسة شهر
const COOKIE = 'salah_sess';
const LINK_COOKIE = 'salah_link';
const LINK_TTL_MS = 5 * 60 * 1000;         // توكن الدخول من تلجرام: ٥ دقايق

// حد لمحاولات الدخول: مفيش حد يجرب أرقام بالملايين على كود ٦ أرقام.
const MAX_FAILS = 5;              // ٥ محاولات غلط
const FAIL_WINDOW_MS = 60 * 60 * 1000;  // خلال ساعة
const LOCK_MS = 15 * 60 * 1000;   // وبعدها قفل ربع ساعة
const MAX_CODE_TRIES = 3;         // نفس الكود الغلط ٣ مرات = مش كود حقيقي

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

// بينضّف السجل القديم ويرجّع حالة القفل للـ IP
function throttleState(app, ip) {
  const db = app.db.data;
  const t = db.throttle;
  const now = nowMs(app);
  for (const [key, rec] of Object.entries(t.ips)) {
    if (!rec || ((!rec.until || rec.until <= now) && (!rec.at || now - rec.at > FAIL_WINDOW_MS))) delete t.ips[key];
  }
  for (const [key, rec] of Object.entries(t.codes)) {
    if (!rec || !rec.at || now - rec.at > FAIL_WINDOW_MS) delete t.codes[key];
  }
  const rec = t.ips[ip];
  if (rec && rec.until && rec.until > now) {
    return { locked: true, retryAfterSec: Math.ceil((rec.until - now) / 1000) };
  }
  return { locked: false, fails: rec ? rec.n || 0 : 0 };
}

// كود غلط اتجرب كتير؟ مش محتاجين ندوّر عليه تاني
function codeBlocked(app, code) {
  const rec = app.db.data.throttle.codes[code];
  if (!rec) return false;
  if (nowMs(app) - rec.at > FAIL_WINDOW_MS) { delete app.db.data.throttle.codes[code]; return false; }
  return (rec.n || 0) >= MAX_CODE_TRIES;
}

function noteFail(app, ip, code) {
  const t = app.db.data.throttle;
  const now = nowMs(app);
  const rec = t.ips[ip] || { n: 0, at: now };
  if (!rec.at || now - rec.at > FAIL_WINDOW_MS) { rec.n = 0; rec.at = now; }
  rec.n = (rec.n || 0) + 1;
  if (rec.n >= MAX_FAILS) { rec.until = now + LOCK_MS; rec.n = 0; rec.at = now; }
  t.ips[ip] = rec;

  if (code) {
    const c = t.codes[code] || { n: 0, at: now };
    if (!c.at || now - c.at > FAIL_WINDOW_MS) { c.n = 0; c.at = now; }
    c.n = (c.n || 0) + 1;
    t.codes[code] = c;
  }
  app.db.save();
}

function noteOk(app, ip) {
  const t = app.db.data.throttle;
  let dirty = false;
  if (t.ips[ip]) { delete t.ips[ip]; dirty = true; }
  if (dirty) app.db.save();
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

// ---------- دخول من غير كود: توكن مرة واحدة، والبوت بيعتمده ----------
function pruneLinks(app) {
  const db = app.db.data;
  db.links = db.links || {};
  const t = nowMs(app);
  for (const [tok, rec] of Object.entries(db.links)) {
    if (!rec || !rec.exp || rec.exp <= t) delete db.links[tok];
  }
}

// الموقع بيطلب التوكن، وبيحتفظ بسرّ في كوكي عشان محدش تاني يستخدمه
function issueLink(app, bind) {
  const db = app.db.data;
  db.links = db.links || {};
  pruneLinks(app);
  const token = crypto.randomBytes(12).toString('base64url');
  db.links[token] = { bind: String(bind || ''), exp: nowMs(app) + LINK_TTL_MS, userId: null, at: nowMs(app) };
  app.db.save();
  return token;
}

// البوت بيعتمد التوكن لصاحب الرسالة — مرة واحدة بس
function claimLink(app, token, userId) {
  const db = app.db.data;
  db.links = db.links || {};
  pruneLinks(app);
  const rec = db.links[String(token || '')];
  if (!rec) return false;
  if (rec.userId) return String(rec.userId) === String(userId);
  rec.userId = String(userId);
  rec.claimedAt = nowMs(app);
  app.db.save();
  return true;
}

// الموقع بيسأل: اعتمد ولا لسه؟ ولما يعتمد بيدّيه جلسة، والتوكن بيتحرق
function pollLink(app, token, bind) {
  const db = app.db.data;
  pruneLinks(app);
  const key = String(token || '');
  const rec = db.links[key];
  if (!rec) return { status: 'expired' };
  if (String(rec.bind || '') !== String(bind || '')) return { status: 'expired' };
  if (!rec.userId) return { status: 'pending' };
  delete db.links[key];
  const user = db.users[rec.userId];
  if (!user) { app.db.save(); return { status: 'expired' }; }
  const sess = crypto.randomBytes(24).toString('hex');
  db.sessions[sess] = { userId: rec.userId, exp: nowMs(app) + SESSION_TTL_MS };
  app.db.save();
  return { status: 'ok', token: sess, userId: rec.userId };
}

module.exports = {
  issueLink, claimLink, pollLink, pruneLinks, LINK_COOKIE, LINK_TTL_MS,
  issueCode, redeem, userForToken, prune,
  throttleState, codeBlocked, noteFail, noteOk,
  COOKIE, CODE_TTL_MS, SESSION_TTL_MS, MAX_FAILS, MAX_CODE_TRIES, LOCK_MS,
};
