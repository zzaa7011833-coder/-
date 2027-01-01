'use strict';
// الأرقام لازم تبقى مفهومة: كل صلاة باسمها، وكل رقم معناه واضح، والناقص «لسه»
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../lib/app');
const { buildState } = require('../lib/api');
const Stats = require('../lib/stats');
const OwnerPage = require('../lib/owner-page');

let pass = 0; let fail = 0;
function check(c, m) { if (c) { pass += 1; console.log('PASS', m); } else { fail += 1; console.log('FAIL', m); } }

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salah-stats-'));
  const clock = new Date('2026-03-10T15:00:00+02:00').getTime();
  const app = createApp({ token: 'T', dbPath: path.join(dir, 'db.json'), tickSeconds: 3600, publicUrl: 'https://x', webOnly: true, now: () => new Date(clock) });
  const today = app.dateKey(app.now());
  const yday = require('../lib/prayer').addDays(today, -1);
  const t = app.timesFor(today).times;

  app.db.data.users['1'] = { id: '1', name: 'زياد', group: 'AAAA', groups: ['AAAA'], awaiting: null, joinedAt: clock };
  app.db.data.users['2'] = { id: '2', name: 'مريم', group: 'AAAA', groups: ['AAAA'], awaiting: null, joinedAt: clock };
  app.db.data.groups['AAAA'] = { code: 'AAAA', name: 'جروب', adminId: '1', createdAt: clock, members: ['1', '2'] };
  app.db.data.marks = {
    AAAA: {
      [today]: {
        1: { fajr: { at: t.fajr + 60000, state: 'prayed' }, dhuhr: { at: t.dhuhr + 90000, state: 'qada' } },
        2: { fajr: { at: t.fajr + 120000, state: 'prayed' } },
      },
      [yday]: { 1: { fajr: { at: t.fajr + 60000, state: 'prayed' }, asr: { at: t.asr + 60000, state: 'prayed' } } },
    },
  };
  app.db.save();

  // ١) أرقام الصلوات: الاسم + العدد + آخر وقت، والناقص لسه
  const rows = Stats.prayersToday(app, today);
  check(rows.length === 5, 'خمس صلوات دايمًا');
  check(rows.map((r) => r.name).join(',') === 'الفجر,الظهر,العصر,المغرب,العشاء', 'بأسمائهم بالترتيب');
  const fajr = rows[0]; const asr = rows[2];
  check(fajr.count === 2 && fajr.qada === 0, 'الفجر: اتنين سجّلوها');
  check(!!fajr.lastLabel, 'ومعاها آخر وقت');
  check(rows[1].count === 1 && rows[1].qada === 1, 'الظهر: واحد قضاء');
  check(asr.count === 0 && asr.lastLabel === '', 'العصر: مفيش بيانات');

  // ٢) رسالة /stats: كل سطر فيه اسم الصلاة، والناقص مكتوب جنبه لسه
  const msg = Stats.message(app, today);
  for (const name of ['الفجر', 'الظهر', 'العصر', 'المغرب', 'العشاء']) check(msg.includes(name), `الرسالة فيها ${name}`);
  check(/العصر: لسه/.test(msg), 'العصر مكتوب جنبه «لسه»');
  check(/الفجر: سجّلها <b>2<\/b> من الأعضاء/.test(msg), 'الفجر مكتوب كام سجّلها وبوضوح');
  check(/آخر واحد/.test(msg), 'ومكتوب معناها: آخر واحد سجّلها امتى');
  check(!msg.includes('زياد') && !msg.includes('مريم'), 'مفيش أسماء');

  // ٣) لوحة الموقع: صف لكل صلاة بالاسم والعدد وآخر وقت
  const html = OwnerPage.statsPage({ stats: { opensToday: 5, opensTotal: 9 }, groups: 1, users: 2, activeToday: 2, todayLabel: 'الثلاثاء', cityName: 'القاهرة', prayers: rows });
  for (const name of ['الفجر', 'الظهر', 'العصر', 'المغرب', 'العشاء']) check(html.includes(name), `اللوحة فيها ${name}`);
  check(/class="prow off"/.test(html), 'الصلاة اللي مفيش فيها بيانات لسه ظاهرة');
  check(html.includes('الصلوات النهارده') && html.includes('أرقام الموقع'), 'اللوحة فيها قسمين واضحين');

  // ٤) في التطبيق: صلواتك بعددها وآخر مرة
  const st = buildState(app, '1');
  check(st.myPrayers.length === 5, 'التطبيق: خمس صلوات');
  check(st.myPrayers[0].count === 2 && !!st.myPrayers[0].lastLabel, 'الفجر: يومين وآخر مرة');
  check(st.myPrayers[2].count === 1, 'العصر: يوم واحد (امبارح)');
  check(st.myPrayers[3].count === 0 && st.myPrayers[3].lastLabel === '', 'المغرب: لسه');
  check(/امبارح|النهارده/.test(st.myPrayers[0].lastLabel), 'آخر مرة مفهومة بالكلام مش رقم');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
