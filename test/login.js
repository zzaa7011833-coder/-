'use strict';
// دخول المتصفح: كود من البوت -> جلسة -> API بيقبلها زي initData.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { createApp } = require('../lib/app');
const Login = require('../lib/login');

let pass = 0; let fail = 0;
function check(cond, msg) {
  if (cond) { pass += 1; console.log('PASS', msg); } else { fail += 1; console.log('FAIL', msg); }
}

function req(port, method, p, body, cookie) {
  return new Promise((resolve, reject) => {
    const payload = body ? Buffer.from(JSON.stringify(body)) : null;
    const headers = {};
    if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = payload.length; }
    if (cookie) headers.cookie = cookie;
    const r = http.request({ host: '127.0.0.1', port, path: p, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    r.on('error', reject);
    if (payload) r.write(payload);
    r.end();
  });
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salah-login-'));
  const dbPath = path.join(dir, 'db.json');
  const app = createApp({ token: 'T', dbPath, port: 0, tickSeconds: 3600, publicUrl: 'https://salah.example' });
  app.db.data.users['111'] = { id: '111', name: 'زياد', group: null, awaiting: null, joinedAt: 0 };
  app.db.save();

  const code = Login.issueCode(app, '111');
  check(/^\d{6}$/.test(code), 'الكود 6 أرقام');
  check(Login.redeem(app, '000000') === null, 'كود غلط مش بيدخل');
  const token = Login.redeem(app, code);
  check(typeof token === 'string' && token.length >= 32, 'الكود الصح بيرجّع جلسة');
  check(Login.redeem(app, code) === null, 'نفس الكود مش بيشتغل تاني');
  check(Login.userForToken(app, token).id === '111', 'الجلسة بترجّع صاحبها');

  const old = Login.issueCode(app, '111');
  app.db.data.codes[old].exp = Date.now() - 1000;
  check(Login.redeem(app, old) === null, 'الكود المنتهي مش بيدخل');

  app.db.data.sessions[token].exp = Date.now() - 1000;
  check(Login.userForToken(app, token) === null, 'الجلسة المنتهية مش شغالة');

  // على مستوى HTTP: من غير كوكي 401، وبعد /api/login بنفس الكوكي 200
  const port = 8099;
  const app2 = createApp({ token: 'T', dbPath, port, tickSeconds: 3600, publicUrl: 'https://salah.example', webOnly: true });
  app2.start().catch(() => {});
  await new Promise((r) => setTimeout(r, 500));
  const code2 = Login.issueCode(app2, '111');
  const before = await req(port, 'GET', '/api/state');
  check(before.status === 401, 'من غير جلسة الـ API بيرفض (401)');
  const login = await req(port, 'POST', '/api/login', { code: code2 });
  check(login.status === 200, 'الدخول بالكود بيرجّع 200');
  const rawCookie = login.headers['set-cookie'];
  const cookie = (rawCookie && rawCookie[0] ? rawCookie[0] : '').split(';')[0];
  check(/^salah_sess=/.test(cookie), 'بيحطّ كوكي جلسة');
  const after = await req(port, 'GET', '/api/state', null, cookie);
  check(after.status === 200, 'بنفس الكوكي الـ API بيرد 200');
  const state = JSON.parse(after.body).state;
  check(state && state.me && state.me.id === '111', 'الحالة راجعة لصاحب الكود');
  const bad = await req(port, 'POST', '/api/login', { code: '000000' });
  check(bad.status === 401, 'كود غلط بيرجّع 401');

  app2.stop();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${pass} نجح · ${fail} فشل`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
