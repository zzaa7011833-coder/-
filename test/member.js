'use strict';
// تفاصيل العضو + ترتيب الأسبوع: خمس صلوات باسمها، آخر وقت، وتعادل بيتفصل بالسلسلة وبعدين بالبدري
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../lib/app');
const { buildState, memberDetail } = require('../lib/api');
const { addDays } = require('../lib/prayer');

let pass = 0; let fail = 0;
function check(c, m) { if (c) { pass += 1; console.log('PASS', m); } else { fail += 1; console.log('FAIL', m); } }

const P = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const full = (at) => Object.fromEntries(P.map((k) => [k, { at, state: 'prayed' }]));

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salah-member-'));
  const clock = new Date('2026-03-10T15:00:00+02:00').getTime();
  const app = createApp({ token: 'T', dbPath: path.join(dir, 'db.json'), tickSeconds: 3600, publicUrl: 'https://x', webOnly: true, now: () => new Date(clock) });
  const today = app.dateKey(app.now());
  const t = app.timesFor(today).times;
  const day = (n) => addDays(today, -n);

  const db = app.db.data;
  for (const id of ['1', '2', '3', '4', '5']) {
    db.users[id] = { id, name: 'عضو' + id, group: 'AAAA', groups: ['AAAA'], awaiting: null, joinedAt: clock };
  }
  db.users['9'] = { id: '9', name: 'بره', group: 'BBBB', groups: ['BBBB'], awaiting: null, joinedAt: clock };
  db.groups['AAAA'] = { code: 'AAAA', name: 'جروب', adminId: '1', createdAt: clock, members: ['1', '2', '3', '4', '5'] };
  db.groups['BBBB'] = { code: 'BBBB', name: 'تاني', adminId: '9', createdAt: clock, members: ['9'] };

  const marks = { AAAA: {}, BBBB: { [today]: { 9: full(t.fajr + 1000) } } };
  for (let i = 0; i <= 7; i += 1) marks.AAAA[day(i)] = {};
  // ١: أسبوع كامل + النهارده كامل
  for (let i = 1; i <= 6; i += 1) marks.AAAA[day(i)][1] = full(clock - 4 * 3600e3);
  marks.AAAA[today][1] = full(t.fajr + 30000);
  // ٢: ٥ أيام كاملة + صلاة واحدة النهارده (سلسلة ٥)
  for (let i = 1; i <= 5; i += 1) marks.AAAA[day(i)][2] = full(clock - 4 * 3600e3);
  marks.AAAA[today][2] = { fajr: { at: t.fajr + 60000, state: 'prayed' } };
  // ٣ و٤: نفس نسبة ٢ بالظبط، بس فيهم فجوة (سلسلة ٢)، والفرق بينهم في مين سجّل بدري
  for (const id of ['3', '4']) {
    for (const i of [1, 2, 4, 5, 6]) marks.AAAA[day(i)][id] = full(clock - 4 * 3600e3);
  }
  marks.AAAA[today][3] = { fajr: { at: t.fajr + 60000, state: 'prayed' } };
  marks.AAAA[today][4] = { fajr: { at: t.fajr + 120000, state: 'prayed' } };
  // ٥: مفيش أي حاجة
  app.db.data.marks = marks;
  db.marks = marks;
  app.db.save();

  // ١) تفاصيل عضو: خمس صلوات بأسمائهم
  const d1 = memberDetail(app, '1', '1');
  check(d1.ok === true, 'التفاصيل بتفتح لصاحبها');
  check(d1.member.me === true, 'بيعرف إن دي تفاصيله');
  check(d1.member.prayers.length === 5, 'خمس صلوات');
  check(d1.member.prayers.map((p) => p.name).join(',') === 'الفجر,الظهر,العصر,المغرب,العشاء', 'بأسماء الصلوات زي شاشة الأرقام');
  check(d1.member.prayers.every((p) => p.marked && p.state === 'prayed'), 'الخمسة مسجلين النهارده');
  check(d1.member.prayers.every((p) => p.lastLabel), 'كل واحدة ليها آخر وقت');
  check(d1.member.count === 5, 'العدد خمسة');

  // ٢) اللي لسه: «لسه» من غير وقت
  const d5 = memberDetail(app, '1', '5');
  check(d5.ok === true, 'بيشوف عضو تاني في نفس المجموعة');
  check(d5.member.me === false, 'ومش بيعتبره نفسه');
  check(d5.member.prayers.every((p) => !p.marked && p.state === null && p.lastLabel === ''), 'اللي مسجلش: لسه ومفيش وقت');
  check(d5.member.count === 0, 'عدده صفر');

  // ٣) القضاء بيتفرق عن التسجيل
  marks.AAAA[today][2] = { fajr: { at: t.fajr + 60000, state: 'qada' } };
  app.db.save();
  const d2 = memberDetail(app, '1', '2');
  check(d2.member.prayers[0].state === 'qada' && d2.member.prayers[0].marked === true, 'المتأخرة بتتقري قضاء ومحسوبة مسجلة');
  check(d2.member.prayers[0].lastLabel !== '', 'وبرضه ليها آخر وقت');
  // نرجّعها مسجّلة عشان اختبار الترتيب يتحسب على نفس الأرقام
  marks.AAAA[today][2] = { fajr: { at: t.fajr + 60000, state: 'prayed' } };
  app.db.save();

  // ٤) مفيش تسريب من مجموعة تانية
  const outside = memberDetail(app, '1', '9');
  check(outside.ok === false && outside.error === 'not-member', 'عضو من مجموعة تانية مش بيتفتح');
  check(memberDetail(app, '1', 'نص') .ok === false, 'معرّف غلط مش بيتفتح');

  // ٥) ترتيب الأسبوع
  const st = buildState(app, '1');
  const board = st.group.board;
  check(Array.isArray(board) && board.length === 5, 'كل الأعضاء في الترتيب');
  check(board.map((b) => b.id).join(',') === '1,2,3,4,5', 'الترتيب: النسبة، وبعدين السلسلة، وبعدين اللي سجّل بدري');
  check(board[0].rank === 1 && board[0].pct === 100, 'الأول متعلم ونسبته ١٠٠٪');
  check(board.slice(1, 4).every((b) => b.pct === board[1].pct), 'التعادل في النسبة اتكسر بالسلسلة والبدري');
  check(board[1].streak === 5 && board[2].streak === 2 && board[3].streak === 2, 'السلسلة هي أول فصل للتعادل');
  const last = board[4];
  check(last.id === '5' && last.none === true && last.rank === 0, 'اللي مالوش بيانات في الآخر بـ«لسه» مش ٠٪');
  check(board.every((b) => b.id !== '9'), 'مفيش حد من مجموعة تانية في الترتيب');

  // ٦) عضو مش في أي مجموعة: مفيش ترتيب ومفيش تفاصيل
  db.users['7'] = { id: '7', name: 'لوحده', group: null, groups: [], awaiting: null, joinedAt: clock };
  const lonely = buildState(app, '7');
  check(lonely.group === null, 'اللي مش في مجموعة مفيش له ترتيب');
  check(memberDetail(app, '7', '1').ok === false, 'واللي مش في مجموعة مش بيشوف تفاصيل حد');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
