'use strict';

const { formatTime, weekdayName, monthName, dayNumber, hijriDate } = require('./prayer');
const { isCounted } = require('./markstate');

const PRAYERS = [
  { key: 'fajr', name: 'الفجر', emoji: '🌅' },
  { key: 'dhuhr', name: 'الظهر', emoji: '☀️' },
  { key: 'asr', name: 'العصر', emoji: '🌤️' },
  { key: 'maghrib', name: 'المغرب', emoji: '🌇' },
  { key: 'isha', name: 'العشاء', emoji: '🌙' },
];
const byKey = Object.fromEntries(PRAYERS.map((p) => [p.key, p]));

// حروف مخفية أو تحكّم بتيجي في أسماء تلجرام (مسافات وهمية زي U+3164) —
// بنشيلها من العرض بس، الاسم المخزّن ما بيتغيّرش.
const INVISIBLE = /[\u0000-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u2028-\u202E\u2060-\u2064\u2066-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0]/g;

function cleanName(s) {
  return String(s == null ? '' : s).replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
}

// أي اسم بيتعرض بيتنضّف الأول من الحروف المخفية، وبعدين بيتعمله escape.
// كده اسم زي «ㅤㅤㅤZEㅤYㅤAD» يطلع «ZEYAD» في كل الرسايل، مش بس في اللوحة.
function esc(s) {
  return cleanName(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// الاسم اللي بيتعرض في رسايل المجموعة: الاسم، وجنبه اليوزرنيم لو موجود
// عشان أي حد يقرأ يقدر يدوس عليه ويفتح شات. لو مفيش يوزرنيم، الاسم لوحده.
function personName(user) {
  const name = esc(user && user.name);
  const raw = user && user.username ? String(user.username) : '';
  const uname = raw.replace(/[^A-Za-z0-9_]/g, '');
  return uname ? `${name} (@${uname})` : name;
}

function daysAr(n) {
  if (n === 1) return 'يوم';
  if (n === 2) return 'يومين';
  if (n >= 3 && n <= 10) return `${n} أيام`;
  if (n > 10) return `${n} يومًا`;
  return '0';
}

function streakPhrase(n) {
  return n === 0 ? 'لسه مفيش سلسلة' : `سلسلتك ${daysAr(n)}`;
}

function dateLine(epochMs, tz) {
  const wd = weekdayName(epochMs, tz);
  const d = dayNumber(epochMs, tz);
  const mo = monthName(epochMs, tz);
  return `${wd} ${d} ${mo}`.trim();
}

function welcome(name) {
  return [
    `أهلًا ${esc(name)} 👋`,
    'أنا بوت الصلاة: بفكّرك بمواعيد الصلوات، وبنسجّل مع بعض اللي صليته.',
    '',
    'عشان نبدأ: عندك كود مجموعة؟',
  ].join('\n');
}

function appWelcome(name) {
  return [
    `أهلًا ${esc(name)} 👋`,
    'كل حاجة بقت في التطبيق: مواقيت النهارده، تسجيل صلاتك، سلسلتك، ومجموعتك.',
    'عندك كود مجموعة؟ ابعتهولي هنا وأنا بدخّلك.',
  ].join('\n');
}

// كلمة المجموعة، بنصّها زي ما هو، بتتعرض قبل الانضمام أو إنشاء مجموعة
const PLEDGE_TEXT = 'إحنا جايين هنا عشان نفوّق بعض ونلحق بعض، مش عشان نعاير بعض. لو شفت إن صاحبك فوّت صلاة، فوّقه والحقه — مش تعايره بيها.❤️❤️';

function pledgeText() {
  return PLEDGE_TEXT;
}

// قسم قبل ما التسجيل يتحسب: نصه زي ما هو مطلوب، من غير أي تصرّف
function oathConfirm(prayer) {
  return `صليت ${prayer.name} والله شاهد على ما أقول`;
}

function oathDeclined(prayer) {
  return `تمام، ${prayer.name} مش هتتسجل.`;
}

function askCode() {
  return 'ابعت كود المجموعة (٤ حروف أو أرقام) زي <code>A7K3</code>.';
}

function badCode() {
  return 'الكود ده مش موجود. اتأكد منه وجرب تاني، أو ابعت /start لو حبيت تعمل مجموعة جديدة.';
}

function created(group) {
  return [
    `اتعملت مجموعة «${esc(group.name)}» ✅`,
    '',
    `كود المجموعة: <b>${group.code}</b>`,
    'ابعت الكود ده لأصحابك، أي حد يبعتهولي هيدخل معاك.',
    '',
    'انت المدير، وتقدر تغيّر الاسم بـ /rename.',
  ].join('\n');
}

function joined(group, names) {
  return [
    `دخلت «${esc(group.name)}» ✅`,
    `معاك في المجموعة: ${names}`,
  ].join('\n');
}

function memberJoined(name) {
  return `${name} دخل المجموعة 🤍`;
}

function todayCard({ day, count, streak, group, marks, tz }) {
  const lines = PRAYERS.map((p) => {
    const done = marks[p.key] && isCounted(marks[p.key].state);
    return `${p.emoji} ${p.name} ${formatTime(day.times[p.key], tz)}${done ? ' ✅' : ''}`;
  });
  const hij = hijriDate(day.times.dhuhr || Date.now(), tz);
  return [
    '🕌 <b>مواقيت النهارده — القاهرة</b>',
    `${dateLine(day.times.dhuhr || Date.now(), tz)}${hij ? ` · ${hij}` : ''}`,
    '',
    lines.join('\n'),
    '',
    `النهارده: ${count}/5 · ${streakPhrase(streak)}`,
    group ? `المجموعة: ${esc(group.name)}` : '',
  ].join('\n');
}

// inApp: التنبيه جواه زرار بيفتح الموقع، فمفيش حاجة تحت تتدوس في الشات
function webLogin(code, url) {
  return [
    '<b>كود الدخول للموقع</b>',
    `<code>${code}</code>`,
    `افتح ${url} واكتبه في خانة «كود الدخول».`,
    'الكود بيشتغل مرة واحدة وبيخلص بعد 10 دقايق.',
  ].join('\n');
}

function prayerPrompt(prayer, time, endTime, opts) {
  const inApp = !!(opts && opts.inApp);
  return [
    `${prayer.emoji} حان الآن وقت <b>${prayer.name}</b> — ${time}`,
    `الوقت بيخلص ${endTime}`,
    '',
    inApp ? 'سجّلها من التطبيق' : 'لو صليت دوس تحت.',
  ].join('\n');
}

function prayedConfirm(prayer, time, count, streak) {
  const tail = count === 5 ? 'النهارده 5/5 🎉' : `النهارده ${count}/5`;
  return [
    `✅ ${prayer.name} — ${time}`,
    `${tail} · ${streakPhrase(streak)}`,
  ].join('\n');
}

function laterConfirm(prayer, endTime) {
  return `🕐 تمام، ${prayer.name} لسه. هفكّرك قبل ما يخلص الوقت (${endTime}).`;
}

function nudge(prayer, minutesLeft, endTime, opts) {
  const inApp = !!(opts && opts.inApp);
  return [
    `⏳ فاضل ${minutesLeft} دقيقة ويخرج وقت <b>${prayer.name}</b> (${endTime})`,
    inApp ? 'صليت؟ سجّلها من التطبيق' : 'صليت؟',
  ].join('\n');
}

function board({ group, dateLine: dl, lines, groupStreak }) {
  return [
    `📋 <b>${esc(group.name)}</b> — ${dl}`,
    `كود ${group.code}`,
    '',
    lines.join('\n'),
    '',
    `سلسلة المجموعة: ${groupStreak === 0 ? 'لسه' : daysAr(groupStreak)}`,
  ].join('\n');
}

function eod({ group, dateLine: dl, count, streak, lines, groupStreak }) {
  return [
    `🌙 خلص النهارده — ${dl}`,
    '',
    `انت: ${count}/5 · ${streakPhrase(streak)}`,
    '',
    `<b>${esc(group.name)}</b>`,
    lines.join('\n'),
    `سلسلة المجموعة: ${groupStreak === 0 ? 'لسه' : daysAr(groupStreak)}`,
  ].join('\n');
}

function codeMessage(group) {
  return [
    `كود مجموعة «${esc(group.name)}»: <b>${group.code}</b>`,
    'ابعت الكود لأصحابك، وأي حد يبعتهولي هيدخل معاك.',
  ].join('\n');
}

function helpText() {
  return [
    '<b>الأوامر</b>',
    '/start — المواقيت وحالتك',
    '/today — مواقيت النهارده',
    '/board — لوحة المجموعة',
    '/code — كود المجموعة',
    '/rename — تغيير اسم المجموعة (للمدير)',
    '/leave — الخروج من المجموعة',
  ].join('\n');
}

function leftGroup(groupName) {
  return `خرجت من «${esc(groupName)}». كودها لسه معاك لو حبيت ترجع.`;
}


// ---------- رسايل المجموعة (قابلة للتعديل من المدير) ----------
const NOTICE_DEFAULTS = {
  missWindowMin: 60,
  completeText: '{name} خلّص الخمسة النهارده — السلسلة بقت {streak}',
  missText: '{name}، {prayer} لسه من غير تسجيل — سجّلها عشان السلسلة تكمل',
  missWarnText: '{name}، {prayer} لسه من غير تسجيل — دي آخر تنبيه مني، وبعدها مفيش تذكير تاني.',
};

function streakWords(n) {
  if (!n || n <= 0) return 'لسه';
  if (n === 1) return 'يوم واحد';
  if (n === 2) return 'يومين';
  if (n <= 10) return `${n} أيام`;
  return `${n} يوم`;
}

function fillTemplate(tpl, vars) {
  const v = vars || {};
  return String(tpl == null ? '' : tpl)
    .replace(/\{(name|prayer|streak)\}/g, (m, k) => (v[k] == null ? '' : String(v[k])))
    .trim();
}

module.exports = {
  cleanName,
  webLogin,
  PRAYERS,
  byKey,
  esc,
  dateLine,
  pledgeText,
  oathConfirm,
  oathDeclined,
  personName,
  welcome,
  appWelcome,
  askCode,
  badCode,
  created,
  joined,
  memberJoined,
  daysAr,
  streakPhrase,
  NOTICE_DEFAULTS,
  streakWords,
  fillTemplate,
  todayCard,
  prayerPrompt,
  prayedConfirm,
  laterConfirm,
  nudge,
  board,
  eod,
  codeMessage,
  helpText,
  leftGroup,
};
