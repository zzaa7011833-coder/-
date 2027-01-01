'use strict';
// تذكير المجموعة: تذكيرين بالكتير، والتاني تحذير، ويسكت لو سجّل قضاء أو في وقتها
const N = require('../lib/notices');
const T = require('../lib/texts');

let pass = 0; let fail = 0;
function check(c, m) { if (c) { pass += 1; console.log('PASS', m); } else { fail += 1; console.log('FAIL', m); } }

// الافتراضي: زياد سجّل في وقتها، مريم سجّلت قضاء، وأحمد لسه مسجّلش
const DEFAULT_MARKS = () => ({ '1': { dhuhr: { at: 1, state: 'prayed' } }, '2': { dhuhr: { at: 2, state: 'qada' } } });

function makeApp(marks) {
  const sent = [];
  const app = {
    cfg: { timeZone: 'Africa/Cairo', webOnly: false, publicUrl: '' },
    now: () => new Date('2027-01-01T15:05:00+02:00'),
    db: { data: {
      users: { '1': { id: '1', name: 'زياد' }, '2': { id: '2', name: 'مريم' }, '3': { id: '3', name: 'أحمد' } },
      groups: { GGGG: { code: 'GGGG', name: 'جروب', adminId: '1', members: ['1', '2', '3'] } },
      marks: { GGGG: { '2027-01-01': marks || DEFAULT_MARKS() } },
      sent: {},
    }, save() {} },
    tg: { sendMessage: async (id, text) => { sent.push({ id: String(id), text }); } },
  };
  return { app, sent };
}

(async () => {
  const at = new Date('2027-01-01T12:05:00+02:00').getTime();
  const H = 60 * 60000;
  const prayer = { key: 'dhuhr', name: 'الظهر' };
  const G = (a) => a.app.db.data.groups.GGGG;

  // ١) قبل الساعة: مفيش حاجة
  let a = makeApp();
  await N.maybeMissed(a.app, G(a), '2027-01-01', prayer, at, at + 30 * 60000);
  check(a.sent.length === 0, 'قبل المهلة مفيش تذكير');

  // ٢) عند الساعة: تذكير واحد لكل الأعضاء
  await N.maybeMissed(a.app, G(a), '2027-01-01', prayer, at, at + H);
  const first = [...new Set(a.sent.map((m) => m.text))];
  check(first.length === 1 && first[0] === 'أحمد، الظهر لسه من غير تسجيل — سجّلها عشان السلسلة تكمل', 'التذكير الأول بنصه');
  check(a.sent.length === 3, 'وصل لكل أعضاء المجموعة');

  // ٣) بعد ٩٠ دقيقة: لسه مفيش تاني
  a.sent.length = 0;
  await N.maybeMissed(a.app, G(a), '2027-01-01', prayer, at, at + 90 * 60000);
  check(a.sent.length === 0, 'مفيش تكرار قبل الساعة التانية');

  // ٤) بعد ساعتين: تحذير أخير
  await N.maybeMissed(a.app, G(a), '2027-01-01', prayer, at, at + 2 * H);
  const second = [...new Set(a.sent.map((m) => m.text))];
  check(second.length === 1 && second[0].includes('آخر تنبيه'), 'التاني تحذير مش تكرار');
  check(second[0] === 'أحمد، الظهر لسه من غير تسجيل — دي آخر تنبيه مني، وبعدها مفيش تذكير تاني.', 'نص التحذير');

  // ٥) بعد كده مفيش حاجة خالص
  a.sent.length = 0;
  await N.maybeMissed(a.app, G(a), '2027-01-01', prayer, at, at + 3 * H);
  await N.maybeMissed(a.app, G(a), '2027-01-01', prayer, at, at + 5 * H);
  check(a.sent.length === 0, 'مفيش تالت');

  // ٦) سجّل قضاء قبل المهلة: مفيش ولا تذكير
  a = makeApp(Object.assign(DEFAULT_MARKS(), { '3': { dhuhr: { at: 3, state: 'qada' } } }));
  await N.maybeMissed(a.app, G(a), '2027-01-01', prayer, at, at + H);
  check(!a.sent.some((m) => m.text.startsWith('أحمد')), 'اللي سجّل قضاء مبيتبعتلوش');

  // ٧) سجّل بعد التذكير الأول: التحذير التاني مبيوصلهوش
  a = makeApp();
  await N.maybeMissed(a.app, G(a), '2027-01-01', prayer, at, at + H);
  a.app.db.data.marks.GGGG['2027-01-01']['3'] = { dhuhr: { at: at + H + 1, state: 'qada' } };

  a.sent.length = 0;
  await N.maybeMissed(a.app, G(a), '2027-01-01', prayer, at, at + 2 * H);
  check(!a.sent.some((m) => m.text.startsWith('أحمد')), 'سجّل في النص فسكتوا عنه');

  // ٨) البوت كان واقف ورجع بعد ساعتين: تحذير واحد بس مش اتنين
  a = makeApp();
  await N.maybeMissed(a.app, G(a), '2027-01-01', prayer, at, at + 2 * H + 60000);
  const uniq = [...new Set(a.sent.map((m) => m.text))];
  check(uniq.length === 1 && uniq[0].includes('آخر تنبيه'), 'رجع متأخر: تحذير واحد بس');

  // ٩) الشكل القديم المخزّن (رقم) بيتقرأ كتذكير واحد
  a = makeApp();
  a.app.db.data.sent.GGGG = { '2027-01-01': { prompt: {}, nudge: {}, eod: false, done: {}, miss: { '3': { dhuhr: at + H } } } };
  await N.maybeMissed(a.app, G(a), '2027-01-01', prayer, at, at + H + 60000);
  check(!a.sent.some((m) => m.text.startsWith('أحمد')), 'القديم المخزّن مش بيبعت تاني في نفس المرحلة');

  // ١٠) رسالة الخمسة محايدة
  const s = N.settingsFor(G(a));
  check(!/سلسلته/.test(s.completeText), 'رسالة الخمسة مبقاش فيها «سلسلته»');
  check(T.fillTemplate(s.completeText, { name: 'مريم', streak: '3 أيام' }) === 'مريم خلّص الخمسة النهارده — السلسلة بقت 3 أيام', 'تطلع صح لاسم بنت');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
