'use strict';

const crypto = require('node:crypto');

// التحقق من initData اللي بيبعته تلجرام للتطبيق المصغّر.
// التوثيق: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
function verifyInitData(initData, botToken, maxAgeSec = 86400) {
  if (!initData || !botToken) return null;
  let params;
  try {
    params = new URLSearchParams(initData);
  } catch (_) {
    return null;
  }
  const hash = params.get('hash');
  if (!hash) return null;

  // تلجرام بيحسب الهاش على كل الحقول اللي وصلت، ومنها الحقل الجديد signature.
  // بعض العملاء القديمة مش بتبعت signature خالص، فبنجرب الشكلين بدل ما نكسر
  // أي واحد منهم. الاتنين HMAC بنفس سر البوت، فمفيش أي ضعف في التحقق.
  const all = [...params.entries()].filter(([k]) => k !== 'hash');
  const attempts = [all, all.filter(([k]) => k !== 'signature')];

  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  let matched = false;
  for (const pairs of attempts) {
    const dataCheckString = pairs
      .map(([k, v]) => `${k}=${v}`)
      .sort()
      .join('\n');
    const computed = crypto.createHmac('sha256', secret).update(dataCheckString).digest('hex');
    if (computed.length !== hash.length) continue;
    try {
      if (crypto.timingSafeEqual(Buffer.from(computed, 'hex'), Buffer.from(hash, 'hex'))) { matched = true; break; }
    } catch (_) { /* هاش مش hex */ }
  }
  if (!matched) return null;

  const authDate = Number(params.get('auth_date') || 0) * 1000;
  if (!authDate || Date.now() - authDate > maxAgeSec * 1000) return null;

  let user = null;
  try {
    user = JSON.parse(params.get('user') || 'null');
  } catch (_) {
    return null;
  }
  if (!user || !user.id) return null;
  return user;
}

// وضع التطوير المحلي بس: بيسمح بفتح الموقع من غير تلجرام.
// ممنوع يتفعّل في النشر (DEV_MODE لازم يفضل فاضي).
function devUser(app, devKey) {
  if (!app.cfg.devMode || !devKey) return null;
  const map = app.cfg.devUsers || {};
  const entry = map[devKey];
  if (!entry) return null;
  return { id: entry.id, first_name: entry.name, username: devKey };
}

module.exports = { verifyInitData, devUser };
