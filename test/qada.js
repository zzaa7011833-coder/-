'use strict';
// القضاء + بوّابة الوقت: صلاة قبل وقتها مرفوضة، والي فات بيتسجل قضاء.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../lib/app');
const { buildState, doAction } = require('../lib/api');

let pass = 0; let fail = 0;
function check(c, m) { if (c) { pass += 1; console.log('PASS', m); } else { fail += 1; console.log('FAIL', m); } }

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salah-qada-'));
  let clock = new Date('2026-03-10T09:00:00+02:00').getTime(); // 9 الصبح
  const app = createApp({
    token: 'T', dbPath: path.join(dir, 'db.json'), tickSeconds: 3600,
    publicUrl: 'https://x.example', webOnly: true, now: () => new Date(clock),
  });
  const today = app.dateKey(new Date(clock));
  const t = app.timesFor(today).times;
  app.db.data.users['1'] = { id: '1', name: 'زياد', group: 'AAAA', awaiting: null, joinedAt: clock };
  app.db.data.groups['AAAA'] = { code: 'AAAA', name: 'جروب', adminId: '1', createdAt: clock, members: ['1'] };
  app.db.save();

  // 1) قبل الوقت مرفوض
  clock = t.dhuhr - 30 * 60000;
  let r = await doAction(app, '1', 'mark', { key: 'dhuhr', confirm: true });
  check(r.ok === false && r.error === 'early', 'مينفعش تسجّل الظهر قبل أذانه');

  // 2) بعد ما يدخل الوقت يتسجل prayed
  clock = t.dhuhr + 10 * 60000;
  r = await doAction(app, '1', 'mark', { key: 'dhuhr', confirm: true });
  check(r.ok === true && r.late === false, 'الظهر في وقته = prayed');

  // 3) العصر بعد ما يخلص وقته = قضاء
  clock = t.maghrib + 5 * 60000;
  r = await doAction(app, '1', 'mark', { key: 'asr', confirm: true });
  check(r.ok === true && r.late === true, 'العصر بعد وقته = قضاء');
  let st = buildState(app, '1');
  check(st.today.states.asr === 'qada', 'الحالة اتسجلت قضاء');
  // القضاء صلاة: بيتحسب في العدد، بس حالته تفضل «قضاء» عشان يبان إنها كانت بعد الوقت
  check(st.today.marks.asr === true, 'القضاء بيتحسب ضمن 5 من 5');
  check(st.today.count === 2, 'العدّ = 2 (الظهر + العصر قضاء)');

  // 4) الفجر فات من غير تسجيل -> في قائمة القضاء
  const owed = st.qada.owed.map((o) => o.key);
  check(owed.includes('fajr'), 'الفجر الفايت في قائمة القضاء');
  check(!owed.includes('asr'), 'العصر المسجّل قضاء خرج من القائمة — اتصلى خلاص');
  check(!owed.includes('dhuhr'), 'الظهر المتسجل مش في القائمة');
  check(!owed.includes('isha'), 'العشاء اللي وقته لسه مجاش مش في القائمة');

  // 5) قضيتها
  r = await doAction(app, '1', 'qada-done', { key: 'fajr', date: today });
  check(r.ok === true, 'تسجيل القضاء');
  st = buildState(app, '1');
  check(!st.qada.owed.some((o) => o.key === 'fajr' && o.date === today), 'الفجر خرج من القائمة بعد القضاء');
  check(st.qada.doneCount === 2, 'عدّاد اللي قضيته = 2 (الفجر + العصر قضاء)');

  // 5ب) القضاء بيبني السلسلة والأسبوع زي أي صلاة
  const db = app.db.data;
  const code = db.users['1'].group;
  const { PRAYERS } = require('../lib/texts');
  const { addDays } = require('../lib/prayer');
  const all = (state) => Object.fromEntries(PRAYERS.map((p) => [p.key, { at: 1, state }]));
  const yday = addDays(today, -1);
  db.marks[code][yday] = { '1': all('qada') };
  app.db.save();
  const L = require('../lib/logic');
  check(L.countFor(app, code, yday, '1') === 5, 'يوم كله قضاء = 5 من 5');
  check(L.personStreak(app, code, today, '1') >= 1, 'والسلسلة بتتحسب بالقضاء');

  // 6) تاريخ في المستقبل مرفوض
  r = await doAction(app, '1', 'qada-done', { key: 'fajr', date: '2099-01-01' });
  check(r.ok === false, 'مينفعش تسجّل قضاء بتاريخ في المستقبل');

  console.log(`\n${pass} pass / ${fail} fail`);
  process.exit(fail ? 1 : 0);
})();
