'use strict';
// اختبار محلي لنسخة Netlify: بنبني حدث زي اللي Netlify بيبعته ونتأكد إن
// الصفحة والـ API ودخول الكود شغالين من غير سيرفر شغال.
const fs = require('node:fs');

const dbPath = '/tmp/db.json';
const now = Date.now();
fs.writeFileSync(dbPath, JSON.stringify({
  version: 1,
  groups: { F3GM: { code: 'F3GM', name: 'أصحاب', members: ['111'], createdAt: now } },
  users: { 111: { id: '111', name: 'زياد', group: 'F3GM', awaiting: null, joinedAt: now } },
  marks: {}, sent: {},
  codes: { 123456: { userId: '111', exp: now + 600000 } },
  sessions: {},
}));

const { handler } = require('../netlify/functions/app');

function ev(method, path, body, cookie, rawQuery) {
  const headers = { host: 'salah.netlify.app', 'x-forwarded-proto': 'https' };
  if (cookie) headers.cookie = cookie;
  if (body) headers['content-type'] = 'application/json';
  return {
    httpMethod: method,
    path,
    rawQuery: rawQuery || '',
    rawUrl: `https://salah.netlify.app${path}${rawQuery ? `?${rawQuery}` : ''}`,
    headers,
    body: body ? JSON.stringify(body) : null,
    isBase64Encoded: false,
  };
}

let pass = 0; let fail = 0;
function check(cond, msg) { if (cond) { pass += 1; console.log('PASS', msg); } else { fail += 1; console.log('FAIL', msg); } }
const text = (r) => Buffer.from(r.body, 'base64').toString('utf8');

(async () => {
  const home = await handler(ev('GET', '/'));
  check(home.statusCode === 200 && text(home).includes('<title>صلاتي</title>'), 'الصفحة بتشتغل من غير سيرفر');

  const css = await handler(ev('GET', '/styles.css'));
  check(css.statusCode === 200, 'ملف الستايل');

  const health = await handler(ev('GET', '/healthz'));
  check(health.statusCode === 200 && JSON.parse(text(health)).ok === true, 'healthz');

  const anon = await handler(ev('GET', '/api/state'));
  check(anon.statusCode === 401, 'من غير جلسة 401');

  const bad = await handler(ev('POST', '/api/login', { code: '000000' }));
  check(bad.statusCode === 401, 'كود غلط 401');

  const login = await handler(ev('POST', '/api/login', { code: '123456' }));
  const cookie = (login.headers['set-cookie'] || '').split(';')[0];
  check(login.statusCode === 200 && cookie.startsWith('salah_sess='), 'دخول الكود بيرجّع كوكي جلسة');

  const state = await handler(ev('GET', '/api/state', null, cookie));
  const st = JSON.parse(text(state));
  check(state.statusCode === 200 && st.state && st.state.me && st.state.me.name === 'زياد', 'الجلسة بتقرا بياناتي');

  const replay = await handler(ev('POST', '/api/login', { code: '123456' }));
  check(replay.statusCode === 401, 'نفس الكود مش بيشتغل تاني');

  console.log(`\n${pass} pass / ${fail} fail`);
  process.exit(fail ? 1 : 0);
})();
