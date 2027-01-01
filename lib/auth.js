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
  params.delete('hash');
  params.delete('signature');

  const dataCheckString = [...params.entries()]
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join('\n');

  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computed = crypto.createHmac('sha256', secret).update(dataCheckString).digest('hex');
  if (computed.length !== hash.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(computed, 'hex'), Buffer.from(hash, 'hex'))) return null;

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
