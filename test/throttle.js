'use strict';
// حد محاولات الدخول: IP بيتقفل بعد ٥ غلط، والكود الغلط نفسه بيتقفل بعد ٣،
// واللي بيغلط مرة واحدة مايتقفلش.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../lib/app');
const Login = require('../lib/login');

let pass = 0; let fail = 0;
function check(c, m) { if (c) { pass += 1; console.log('PASS', m); } else { fail += 1; console.log('FAIL', m); } }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salah-thr-'));
let clock = Date.now();
const app = createApp({ token: 'T', dbPath: path.join(dir, 'db.json'), tickSeconds: 3600, publicUrl: 'https://x', webOnly: true, now: () => new Date(clock) });
app.db.data.users['1'] = { id: '1', name: 'زياد', group: null, awaiting: null, joinedAt: 0 };
app.db.save();

const IP = '1.2.3.4';
function attempt(code, ip) {
  const gate = Login.throttleState(app, ip || IP);
  if (gate.locked) return { status: 429, retry: gate.retryAfterSec };
  if (code && Login.codeBlocked(app, code)) return { status: 401, blocked: true };
  const tok = Login.redeem(app, code);
  if (!tok) { Login.noteFail(app, ip || IP, code); return { status: 401 }; }
  Login.noteOk(app, ip || IP);
  return { status: 200, token: tok };
}

// غلطة واحدة ما تقفلش صاحبها
let r = attempt('000001');
check(r.status === 401, 'غلطة واحدة = 401');
const good = Login.issueCode(app, '1');
r = attempt(good);
check(r.status === 200, 'بعد غلطة واحدة الكود الصح بيدخل');

// ٥ غلط ورا بعض على نفس الـ IP
for (let i = 0; i < 5; i += 1) attempt(String(100000 + i));
const good2 = Login.issueCode(app, '1');
r = attempt(good2);
check(r.status === 429, 'بعد ٥ غلط الـ IP بيتقفل حتى بالكود الصح');
check(r.retry > 0 && r.retry <= 900, 'القفل بيقول كام ثانية باقية');

// IP تاني مش متأثر
const good3 = Login.issueCode(app, '1');
r = attempt(good3, '9.9.9.9');
check(r.status === 200, 'IP تاني بيدخل عادي');

// بعد ما القفل يخلص
clock += 16 * 60 * 1000;
const good4 = Login.issueCode(app, '1');
r = attempt(good4);
check(r.status === 200, 'بعد ربع ساعة الدخول رجع شغال');

// نفس الكود الغلط ٣ مرات
for (let i = 0; i < 3; i += 1) attempt('555555', '7.7.7.7');
check(Login.codeBlocked(app, '555555'), 'الكود الغلط اتقفل بعد ٣ محاولات');
check(!Login.codeBlocked(app, '123123'), 'كود تاني مش متأثر');

console.log(`\n${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
