'use strict';
// المدينة لكل مستخدم + مدينة المجموعة + عدّاد فتح الموقع + لوحة المالك
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../lib/app');
const { buildState, doAction } = require('../lib/api');
const { handleApi } = require('../lib/api-handler');
const Login = require('../lib/login');

let pass = 0; let fail = 0;
function check(c, m) { if (c) { pass += 1; console.log('PASS', m); } else { fail += 1; console.log('FAIL', m); } }

// طلب وهمي بسيط
function call(app, method, url, { body, cookie, headers } = {}) {
  return new Promise((resolve) => {
    const listeners = {};
    const req = {
      method, url,
      headers: Object.assign({ host: 'x', cookie: cookie || '' }, headers || {}),
      socket: { encrypted: true },
      on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return req; },
      destroy() {},
    };
    setTimeout(() => {
      if (body) for (const fn of listeners.data || []) fn(Buffer.from(JSON.stringify(body)));
      for (const fn of listeners.end || []) fn();
    }, 0);
    const chunks = [];
    const hdrs = {};
    const res = {
      statusCode: 200,
      writeHead(code, h) { this.statusCode = code; if (h) for (const [k, v] of Object.entries(h)) hdrs[k.toLowerCase()] = v; },
      setHeader(k, v) { hdrs[k.toLowerCase()] = v; },
      write(c) { chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c))); },
      end(c) { if (c) this.write(c); resolve({ status: this.statusCode, headers: hdrs, body: Buffer.concat(chunks).toString('utf8') }); },
    };
    handleApi(app, req, res).then((handled) => { if (!handled) resolve({ status: 404, headers: {}, body: '' }); });
  });
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salah-feat-'));
  let clock = new Date('2026-03-10T21:30:00Z').getTime();
  const app = createApp({ token: 'T', dbPath: path.join(dir, 'db.json'), tickSeconds: 3600, publicUrl: 'https://x', webOnly: true, now: () => new Date(clock) });
  app.db.data.users['1'] = { id: '1', name: 'زياد', group: 'AAAA', awaiting: null, joinedAt: clock };
  app.db.data.users['2'] = { id: '2', name: 'أحمد', group: 'AAAA', awaiting: null, joinedAt: clock };
  app.db.data.groups['AAAA'] = { code: 'AAAA', name: 'جروب', adminId: '1', createdAt: clock, members: ['1', '2'] };
  app.db.save();

  // 1) المدينة بتغيّر الأوقات
  const before = buildState(app, '1');
  let r = await doAction(app, '1', 'city', { id: 'alex' });
  check(r.ok === true, 'تغيير مدينة المستخدم');
  const after = buildState(app, '1');
  check(after.city === 'الإسكندرية', 'الاسم ظاهر في الحالة');
  check(after.today.times.dhuhr.at !== before.today.times.dhuhr.at, 'مواقيت الإسكندرية مختلفة عن القاهرة');
  check(after.cityId === 'alex' && after.cities.length > 30, 'قائمة المدن موجودة في الحالة');

  // 2) مدينة غلط مرفوضة
  r = await doAction(app, '1', 'city', { id: 'atlantis' });
  check(r.ok === false && r.error === 'bad-city', 'مدينة مش موجودة مرفوضة');

  // 3) مدينة المجموعة للأدمن بس
  r = await doAction(app, '2', 'group-city', { id: 'dubai' });
  check(r.ok === false && r.error === 'not-admin', 'غير الأدمن مايغيّرش مدينة المجموعة');
  r = await doAction(app, '1', 'group-city', { id: 'dubai' });
  check(r.ok === true, 'الأدمن بيغيّر مدينة المجموعة');
  const dubai = buildState(app, '1');
  check(dubai.group.city === 'دبي', 'مدينة المجموعة ظاهرة');
  // الساعة 21:30 UTC = 23:30 القاهرة (١٠ مارس) لكن 01:30 دبي (١١ مارس)
  check(dubai.today.date === '2026-03-11', 'يوم المجموعة اتحسب بتوقيت دبي');

  // 4) عدّاد الفتح
  const o1 = await call(app, 'POST', '/api/open');
  const o2 = await call(app, 'POST', '/api/open');
  check(o1.status === 200 && o2.status === 200, 'عدّاد الفتح بيرد');
  check(app.db.data.stats.opens === 2, 'العدّاد زاد مرتين');
  const dayKey = Object.keys(app.db.data.stats.days)[0];
  check(app.db.data.stats.days[dayKey] === 2, 'عدّاد اليوم زاد كمان');

  // 5) لوحة المالك
  let res = await call(app, 'GET', '/owner');
  check(res.status === 200 && res.body.includes('مش متفعّلة'), 'من غير مالك: الصفحة مقفولة');

  app.db.data.owner = { id: '1' };
  app.db.save();
  app.db.data.marks['AAAA'] = { [dubai.today.date]: { '2': { fajr: { at: 1, state: 'prayed' } } } };
  app.db.save();

  res = await call(app, 'GET', '/owner');
  check(res.status === 403, 'من غير جلسة: ممنوع');

  const token = Login.issueCode(app, '2');
  const session = Login.redeem(app, token);
  res = await call(app, 'GET', '/owner', { cookie: 'salah_sess=' + session });
  check(res.status === 403, 'مستخدم تاني: ممنوع');

  const ownerToken = Login.issueCode(app, '1');
  const ownerSession = Login.redeem(app, ownerToken);
  res = await call(app, 'GET', '/owner', { cookie: 'salah_sess=' + ownerSession });
  check(res.status === 200, 'المالك بيدخل');
  check(res.body.includes('لوحة الموقع'), 'الصفحة فيها العنوان');
  check(res.body.includes('فتحة النهارده') && res.body.includes('مجموعة') && res.body.includes('سجّلوا صلاة النهارده'), 'الأرقام المطلوبة كلها موجودة');
  check(!res.body.includes('أحمد') && !res.body.includes('زياد'), 'مفيش أي اسم في الصفحة');
  const st = buildState(app, '1');
  check(st.me.isOwner === true, 'الحالة بتقول إنه المالك');
  check(buildState(app, '2').me.isOwner === false, 'والتاني مش مالك');

  console.log(`\n${pass} pass / ${fail} fail`);
  process.exit(fail ? 1 : 0);
})();
