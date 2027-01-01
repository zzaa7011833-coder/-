'use strict';
// اختبار سباق الكتابة: البوت والموقع بيكتبوا في نفس اللحظة، مفيش كتابة تضيع.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../lib/store');

let pass = 0; let fail = 0;
function check(c, m) { if (c) { pass += 1; console.log('PASS', m); } else { fail += 1; console.log('FAIL', m); } }

// تخزين وهمي بنفس سلوك Upstash: GET و EVAL للمقارنة والكتابة
function fakeRemote(initial) {
  const r = { value: initial == null ? null : initial, writes: 0, conflicts: 0 };
  r.get = async () => r.value;
  r.set = async (v) => { r.value = String(v); r.writes += 1; };
  r.compareAndSet = async (base, value) => {
    if ((r.value || '') !== (base == null ? '' : String(base))) { r.conflicts += 1; return false; }
    r.value = String(value); r.writes += 1; return true;
  };
  return r;
}

function store(remote, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salah-cas-'));
  return new Store(path.join(dir, name + '.json'), remote);
}

(async () => {
  const remote = fakeRemote(null);

  // البوت بيبدأ ويقرا (التخزين فاضي، فهيرفع نسخته)
  const bot = store(remote, 'bot');
  await bot.hydrate();
  bot.data.groups['6MJD'] = { code: '6MJD', name: 'جروب', adminId: '1', createdAt: 1, members: ['1'] };
  bot.data.users['1'] = { id: '1', name: 'زياد', group: '6MJD' };
  bot.save(); await bot.flush();
  check(remote.value && JSON.parse(remote.value).users['1'], 'البوت رفع أول نسخة');

  // الموقع بيقرا نفس النسخة
  const site = store(remote, 'site');
  await site.hydrate();
  check(site.data.users['1'].name === 'زياد', 'الموقع قرا نسخة البوت');

  // البوت بيكتب إشعار (sent) بعد ما الموقع قارا
  bot.data.sent['6MJD'] = { '2027-01-01': { prompt: { fajr: 1 }, nudge: {}, eod: false } };
  bot.save(); await bot.flush();

  // الموقع بيسجّل صلاة على نسخته القديمة (من غير ما يقرا تاني)
  site.data.marks['6MJD'] = { '2027-01-01': { '1': { dhuhr: { at: 5, state: 'prayed' } } } };
  site.save(); await site.flush();

  const merged = JSON.parse(remote.value);
  check(!!merged.marks['6MJD']['2027-01-01']['1'].dhuhr, 'تسجيل الصلاة من الموقع وصل');
  check(!!merged.sent['6MJD']['2027-01-01'].prompt.fajr, 'إشعار البوت اللي كان في نفس اللحظة ما ضاعش');
  check(remote.conflicts >= 1, 'الكتابة اتأجلت واتعملت مقارنة (تعارض واحد على الأقل)');
  check(merged.users['1'].name === 'زياد', 'بيانات المستخدم زي ما هي');

  // كتابتين في نفس اللحظة على نفس المفتاح: الأخيرة تكسب والتعارض مايكسرش حاجة
  const a = store(remote, 'a'); await a.hydrate();
  const b = store(remote, 'b'); await b.hydrate();
  a.data.codes['111111'] = { userId: '1', exp: 9 };
  b.data.codes['222222'] = { userId: '1', exp: 9 };
  a.save(); await a.flush();
  b.save(); await b.flush();
  const last = JSON.parse(remote.value);
  check(!!last.codes['111111'] && !!last.codes['222222'], 'الكودين اللي اتكتبوا في نفس اللحظة موجودين');
  check(!!last.marks['6MJD'], 'وسجلات الصلاة القديمة لسه موجودة');

  // الجلسات كمان
  a.data.sessions['tok-a'] = { userId: '1', exp: 9 };
  a.save(); await a.flush();
  check(!!JSON.parse(remote.value).sessions['tok-a'], 'الجلسة اتكتبت');

  console.log(`\n${pass} pass / ${fail} fail`);
  process.exit(fail ? 1 : 0);
})();
