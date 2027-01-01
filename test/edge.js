'use strict';
// اختبارات: عزل المجموعات، كود غلط، خروج، حساب السلسلة، والاستمرار بعد إعادة التشغيل
const fs = require('node:fs');
const path = require('node:path');
const { createMock } = require('./mock-telegram');
const { createApp } = require('../lib/app');
const L = require('../lib/logic');
const { dateKeyInZone, addDays } = require('../lib/prayer');

const PORT = 8901;
const TMP = '/tmp/pb-edge';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0; let fail = 0;
function check(cond, label) {
  if (cond) { pass += 1; console.log('PASS', label); } else { fail += 1; console.log('FAIL', label); }
}

function fakeApp(marks, members) {
  const today = '2027-01-01';
  return {
    cfg: { timeZone: 'Africa/Cairo' },
    db: { data: { groups: { X: { code: 'X', name: 'ج', adminId: members[0], members } }, users: {}, marks: { X: marks } } },
    now: () => new Date(),
  };
}

function unitStreak() {
  const today = '2027-01-01';
  const full = (uid) => {
    const o = {};
    for (const k of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']) o[k] = { state: 'prayed' };
    return o;
  };
  const marks = { X: {} };
  // يومين كاملين ورا بعض، ويوم فاضي، ويوم كامل
  marks.X[addDays(today, -1)] = { a: full('a') };
  marks.X[addDays(today, -2)] = { a: full('a') };
  marks.X[addDays(today, -4)] = { a: full('a') };
  const app = fakeApp(marks.X, ['a']);
  check(L.personStreak(app, 'X', today, 'a') === 2, 'السلسلة بتتوقف عند أول يوم ناقص');
  marks.X[addDays(today, -3)] = { a: full('a') };
  check(L.personStreak(app, 'X', today, 'a') === 4, 'السلسلة بتوصل ٤ لما اليوم الناقص يتكمّل (اليوم اللي قبله كامل)');
  marks.X[today] = { a: { fajr: { state: 'prayed' } } };
  check(L.countFor(app, 'X', today, 'a') === 1, 'العدّاد بيحسب اللي اتسجل بس');
  check(L.personStreak(app, 'X', today, 'a') === 4, 'اليوم الناقص النهارده مش بيكسر السلسلة');
}

async function flow() {
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {}
  fs.mkdirSync(TMP, { recursive: true });
  const mock = await createMock(PORT);
  const dbPath = path.join(TMP, 'db.json');
  const app = createApp({ token: 'T', apiBase: `http://127.0.0.1:${PORT}`, dbPath, port: 0, tickSeconds: 3600 });
  app.start().catch(() => {});
  await sleep(400);

  let id = 1;
  const push = (u) => mock.state.updates.push(Object.assign({ update_id: id++ }, u));
  const user = (n, name) => ({ id: n, is_bot: false, first_name: name });
  const msg = (u, text) => push({ message: { message_id: id, from: u, chat: { id: u.id, type: 'private' }, date: 0, text } });
  const cb = (u, data) => push({ callback_query: { id: `c${id++}`, from: u, data, message: { message_id: 1, chat: { id: u.id } } } });
  const texts = () => mock.state.outbox.filter((e) => e.method === 'sendMessage').map((e) => e.params.text);
  const lastTo = (uid) => texts().filter((t, i) => mock.state.outbox.filter((e) => e.method === 'sendMessage')[i].params.chat_id === uid).pop();
  const settle = async () => {
    await sleep(200);
    let last = -1; let stable = 0;
    for (let i = 0; i < 40; i += 1) {
      const n = mock.state.outbox.length;
      stable = n === last ? stable + 1 : 0;
      if (stable >= 3) return;
      last = n;
      await sleep(100);
    }
  };

  const u1 = user(1, 'زياد'); const u2 = user(2, 'محمود'); const u3 = user(3, 'أحمد'); const u4 = user(4, 'سارة');

  msg(u1, '/start'); await settle(); cb(u1, 'create'); await settle(); cb(u1, 'pledge:create'); await settle();
  const codeA = Object.keys(app.db.data.groups)[0];
  msg(u2, '/start'); await settle(); cb(u2, 'create'); await settle(); cb(u2, 'pledge:create'); await settle();
  const codeB = Object.keys(app.db.data.groups).find((c) => c !== codeA);
  check(!!codeA && !!codeB && codeA !== codeB, 'كل مجموعة واخدة كود مختلف');

  msg(u3, '/start'); await settle(); cb(u3, 'join'); await settle(); msg(u3, codeA); await settle(); cb(u3, 'pledge:join'); await settle();
  check(app.db.data.users['3'].group === codeA, 'الدخول بالكود بيضيف العضو للمجموعة الصح');

  msg(u1, '/board'); await settle();
  const boardA = lastTo(1) || '';
  check(boardA.includes('زياد') && boardA.includes('أحمد') && !boardA.includes('محمود'), 'لوحة المجموعة أ فيها أعضاء أ بس');

  msg(u2, '/board'); await settle();
  const boardB = lastTo(2) || '';
  check(boardB.includes('محمود') && !boardB.includes('زياد'), 'لوحة المجموعة ب معزولة عن أ');

  msg(u4, '/start'); await settle(); cb(u4, 'join'); await settle(); msg(u4, 'ZZZZ'); await settle();
  check((lastTo(4) || '').includes('مش موجود'), 'الكود الغلط بيترفض برسالة مفهومة');
  check(!app.db.data.users['4'].group, 'الكود الغلط مش بيضم حد لمجموعة');

  // تسجيل صلاة قبل إعادة التشغيل
  const today = dateKeyInZone(Date.now(), 'Africa/Cairo');
  cb(u1, 'pray:fajr'); await settle();
  check(!L.isPrayed(app, codeA, today, '1', 'fajr'), 'الزرار لوحده مش بيسجّل قبل التأكيد');
  cb(u1, 'prayok:fajr'); await settle();
  check(L.isPrayed(app, codeA, today, '1', 'fajr'), 'تسجيل الصلاة شغال بعد التأكيد');

  msg(u3, '/leave'); await settle();
  check(!app.db.data.users['3'].group && !app.db.data.groups[codeA].members.includes('3'), 'الخروج بيشيل العضو من المجموعة');

  app.stop();
  // إعادة تشغيل على نفس الملف
  const app2 = createApp({ token: 'T', apiBase: `http://127.0.0.1:${PORT}`, dbPath, port: 0, tickSeconds: 3600 });
  app2.offset = id + 1;
  app2.start().catch(() => {});
  await sleep(500);
  check(!!app2.db.data.groups[codeA] && !!app2.db.data.groups[codeB], 'المجموعات موجودة بعد إعادة التشغيل');
  check(L.isPrayed(app2, codeA, today, '1', 'fajr'), 'التسجيلات موجودة بعد إعادة التشغيل');

  app2.stop();
  mock.close();
}


async function unitNotices() {
  const N = require('../lib/notices');
  const T = require('../lib/texts');
  const today = '2027-01-01';
  const code = 'NT1';
  const data = {
    groups: { [code]: { code, name: 'مجموعة', adminId: '1', members: ['1', '2'], settings: {} } },
    users: {
      1: { id: '1', name: 'زياد', group: code, joinedAt: 0 },
      2: { id: '2', name: 'أحمد', group: code, joinedAt: 0 },
    },
    marks: { [code]: { [today]: { 1: {}, 2: {} } } },
    sent: {},
  };
  const calls = [];
  const app = {
    cfg: { timeZone: 'Africa/Cairo', webOnly: false, publicUrl: '' },
    db: { data, save() {} },
    now: () => new Date(),
    tg: { sendMessage: async (id, text) => { calls.push({ id, text }); } },
  };
  const group = data.groups[code];
  const L2 = require('../lib/logic');

  // 1) الختم: ٤ صلوات مفيش رسالة، الخامسة بتبعت مرة واحدة
  for (const k of ['fajr', 'dhuhr', 'asr', 'maghrib']) L2.ensureMarks(app, code, today)[1][k] = { at: 1, state: 'prayed' };
  const before = calls.length;
  await N.afterMark(app, group, data.users[1], today, 'maghrib');
  check(calls.length === before, '٤ من ٥ مش بتبعت رسالة ختم');

  L2.ensureMarks(app, code, today)[1].isha = { at: 1, state: 'prayed' };
  await N.afterMark(app, group, data.users[1], today, 'isha');
  check(calls.length === before + 2, 'ختم الخمسة بيوصل لكل أعضاء المجموعة');
  check(calls.slice(before).every((c) => c.text.includes('زياد') && c.text.includes('خلّص')), 'رسالة الختم فيها اسم اللي خلّص');

  await N.afterMark(app, group, data.users[1], today, 'isha');
  check(calls.length === before + 2, 'رسالة الختم مش بتتكرر في نفس اليوم');

  // 2) التذكير: قبل المهلة مفيش، بعدها مرة واحدة، وبيتخطى اللي سجّل
  const at = Date.parse('2027-01-01T13:00:00+02:00');
  const prayer = T.byKey.asr;
  const beforeMiss = calls.length;
  await N.maybeMissed(app, group, today, prayer, at, at + 59 * 60000);
  check(calls.length === beforeMiss, 'قبل ما تعدي المهلة مفيش رسالة تذكير');

  await N.maybeMissed(app, group, today, prayer, at, at + 61 * 60000);
  const missed = calls.slice(beforeMiss);
  check(missed.length === 2 && missed.every((c) => c.text.includes('أحمد')), 'التذكير بيروح للمجموعة كلها وبينسّم اللي عدّت عليه');
  check(missed[0].text.includes('العصر') && missed.every((c) => c.text === missed[0].text), 'رسالة التذكير فيها الصلاة ونفس النص للكل');

  await N.maybeMissed(app, group, today, prayer, at, at + 62 * 60000);
  check(calls.length === beforeMiss + 2, 'رسالة التذكير مش بتتكرر لنفس الصلاة');

  // 3) المهلة قابلة للتعديل وبتتظبط
  group.settings.missWindowMin = 15;
  const before15 = calls.length;
  await N.maybeMissed(app, group, today, T.byKey.maghrib, at, at + 16 * 60000);
  check(calls.length > before15, 'تقليل المهلة بيقدّم وقت الرسالة');

  group.settings.missWindowMin = 9999;
  check(N.settingsFor(group).missWindowMin === 360, 'المهلة بتتقص عند ٦ ساعات');
  group.settings.missWindowMin = 1;
  check(N.settingsFor(group).missWindowMin === 5, 'المهلة مبتقلش عن ٥ دقايق');

  // 4) النص الافتراضي بيرجع لو الخانة فاضية
  group.settings.completeText = '   ';
  check(N.settingsFor(group).completeText === T.NOTICE_DEFAULTS.completeText, 'مسح النص بيرجع الافتراضي');
  group.settings.missText = 'بص يا {name}، {prayer} عدّت 🤍';
  const text = T.fillTemplate(N.settingsFor(group).missText, { name: 'أحمد', prayer: 'العصر' });
  check(text === 'بص يا أحمد، العصر عدّت 🤍', 'المتغيرات بتتبدل في النص المخصص');

  // 5) اللي دخل بعد المهلة مش بيتبعتله
  data.users[3] = { id: '3', name: 'متأخر', group: code, joinedAt: at + 90 * 60000 };
  group.members.push('3');
  group.settings.missWindowMin = 60;
  const beforeLate = calls.length;
  await N.maybeMissed(app, group, today, T.byKey.fajr, at, at + 61 * 60000);
  check(!calls.slice(beforeLate).some((c) => c.text.includes('متأخر')), 'اللي دخل بعد المهلة مش بيتذكر');
}

function unitGroupButton() {
  const { appKeyboard, appLink } = require('../lib/keyboard');
  const app = { cfg: { publicUrl: 'https://salah.example' }, botInfo: { username: 'SalahGroupBot' } };
  const priv = appKeyboard(app, 'fajr');
  check(priv.inline_keyboard[0][0].web_app.url === 'https://salah.example/?s=fajr', 'في الشات الخاص الزرار web_app على الصلاة نفسها');
  const link = appLink(app);
  check(link.inline_keyboard[0][0].url === 'https://t.me/SalahGroupBot?startapp', 'في الجروب الزرار لينك t.me?startapp');
  check(!link.inline_keyboard[0][0].web_app, 'مفيش web_app في الجروب');
  check(appLink({ cfg: { publicUrl: 'https://x' }, botInfo: null }) === undefined, 'من غير اسم بوت مفيش زرار جروب');
}

async function main() {
  unitStreak();
  unitGroupButton();
  await unitNotices();
  await flow();
  console.log(`\n${pass} نجح · ${fail} فشل`);
  process.exit(fail ? 1 : 0);
}
main();
