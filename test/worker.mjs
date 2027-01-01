// اختبار محلي لنسخة Cloudflare Workers: بننده fetch handler زي ما الوركر بيشتغل.
import worker, { __getApp } from '../worker/index.mjs';

const env = { TIMEZONE: 'Africa/Cairo', PUBLIC_URL: 'https://salati.example.workers.dev' };
const a = __getApp(env);
a.db.data.users['111'] = { id: '111', name: 'زياد', group: 'F3GM', awaiting: null, joinedAt: 0 };
a.db.data.groups['F3GM'] = { code: 'F3GM', name: 'أصحاب', members: ['111'], createdAt: 0 };
a.db.data.codes['123456'] = { userId: '111', exp: Date.now() + 600000 };

let pass = 0; let fail = 0;
function check(cond, msg) { if (cond) { pass += 1; console.log('PASS', msg); } else { fail += 1; console.log('FAIL', msg); } }

const H = { 'content-type': 'application/json' };

const anon = await worker.fetch(new Request('https://salati.example.workers.dev/api/state'), env);
check(anon.status === 401, 'من غير جلسة 401');

const bad = await worker.fetch(new Request('https://salati.example.workers.dev/api/login', { method: 'POST', headers: H, body: JSON.stringify({ code: '000000' }) }), env);
check(bad.status === 401, 'كود غلط 401');

const login = await worker.fetch(new Request('https://salati.example.workers.dev/api/login', { method: 'POST', headers: H, body: JSON.stringify({ code: '123456' }) }), env);
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const lj = await login.json();
check(login.status === 200 && cookie.startsWith('salah_sess='), 'دخول الكود بيرجّع كوكي');
check(lj.state && lj.state.me && lj.state.me.name === 'زياد', 'الرد فيه حالة المستخدم');

const state = await worker.fetch(new Request('https://salati.example.workers.dev/api/state', { headers: { cookie } }), env);
const sj = await state.json();
check(state.status === 200 && sj.state.group && sj.state.group.code === 'F3GM', 'الجلسة بتقرا البيانات');

const replay = await worker.fetch(new Request('https://salati.example.workers.dev/api/login', { method: 'POST', headers: H, body: JSON.stringify({ code: '123456' }) }), env);
check(replay.status === 401, 'نفس الكود مش بيشتغل تاني');

const health = await worker.fetch(new Request('https://salati.example.workers.dev/healthz'), env);
const hj = await health.json();
check(health.status === 200 && hj.ok === true && hj.users === 1, 'healthz');

console.log(`\n${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
