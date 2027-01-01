'use strict';

const { PRAYERS, cleanName } = require('./texts');
const { isCounted } = require('./markstate');
const { addDays, dateKeyInZone, formatTime } = require('./prayer');

function ensureMarks(app, code, dateKey) {
  const db = app.db.data;
  db.marks[code] = db.marks[code] || {};
  db.marks[code][dateKey] = db.marks[code][dateKey] || {};
  return db.marks[code][dateKey];
}

function userMarks(app, code, dateKey, userId) {
  const all = app.db.data.marks[code];
  return (all && all[dateKey] && all[dateKey][userId]) || {};
}

// «اتصلّت» = في وقتها أو قضاء — القضاء صلاة برضه
function isPrayed(app, code, dateKey, userId, key) {
  const m = userMarks(app, code, dateKey, userId);
  return !!(m[key] && isCounted(m[key].state));
}

function stateOf(app, code, dateKey, userId, key) {
  const m = userMarks(app, code, dateKey, userId);
  const rec = m[key];
  return rec && rec.state ? rec.state : null;
}

// القضاء: كل صلاة فات وقتها ومتسجلتش في وقتها. بنحسب من يوم ما دخل الجروب.
function qadaFor(app, code, dateKey, userId, days, city) {
  const nowMs = app.now().getTime();
  const tz = app.cfg.timeZone;
  const g = app.db.data.groups[code];
  const user = app.db.data.users[userId];
  const joinMs = Math.max((user && user.joinedAt) || 0, (g && g.createdAt) || 0);
  const sinceKey = joinMs ? dateKeyInZone(joinMs, tz) : dateKey;
  const owed = [];
  let doneCount = 0;
  for (let i = days - 1; i >= 0; i -= 1) {
    const key = addDays(dateKey, -i);
    if (key < sinceKey) continue;
    const day = city ? app.timesForAt(key, city) : app.timesFor(key);
    for (const p of PRAYERS) {
      const at = day.times[p.key];
      const end = app.windowEndAt(key, p.key, city || null);
      const st = stateOf(app, code, key, userId, p.key);
      // أي حالة مسجّلة (في وقتها أو قضاء) مش بتتحسب دين تاني
      if (isCounted(st)) {
        if (st !== 'prayed') doneCount += 1;
        continue;
      }
      if (nowMs > end) {
        owed.push({
          date: key,
          key: p.key,
          name: p.name,
          at,
          end,
          endLabel: formatTime(end, tz),
          state: st,
          today: key === dateKey,
          yesterday: key === addDays(dateKey, -1),
        });
      }
    }
  }
  owed.sort((a, b) => (a.date === b.date ? a.at - b.at : (a.date < b.date ? 1 : -1)));
  return { owed, owedCount: owed.length, doneCount };
}

function countFor(app, code, dateKey, userId) {
  return PRAYERS.filter((p) => isPrayed(app, code, dateKey, userId, p.key)).length;
}

function isComplete(app, code, dateKey, userId) {
  return countFor(app, code, dateKey, userId) === PRAYERS.length;
}

function personStreak(app, code, dateKey, userId) {
  let key = dateKey;
  if (!isComplete(app, code, key, userId)) key = addDays(key, -1);
  let streak = 0;
  while (isComplete(app, code, key, userId)) {
    streak += 1;
    key = addDays(key, -1);
  }
  return streak;
}

function groupStreak(app, code, dateKey) {
  const g = app.db.data.groups[code];
  if (!g || !g.members.length) return 0;
  const allDone = (k) => g.members.every((id) => isComplete(app, code, k, id));
  let key = dateKey;
  if (!allDone(key)) key = addDays(key, -1);
  let streak = 0;
  while (allDone(key)) {
    streak += 1;
    key = addDays(key, -1);
  }
  return streak;
}

const DOTS = ['○', '◐', '●'];

function lastSeven(app, code, dateKey, userId) {
  const out = [];
  for (let i = 6; i >= 0; i -= 1) {
    const key = addDays(dateKey, -i);
    const c = countFor(app, code, key, userId);
    out.push({ key, count: c, dot: c === 0 ? DOTS[0] : c === PRAYERS.length ? DOTS[2] : DOTS[1] });
  }
  return out;
}

function memberLines(app, code, dateKey) {
  const g = app.db.data.groups[code];
  if (!g) return [];
  return g.members
    .map((id) => app.db.data.users[id])
    .filter(Boolean)
    .map((u) => {
      const c = countFor(app, code, dateKey, u.id);
      const st = personStreak(app, code, dateKey, u.id);
      const medal = c === PRAYERS.length ? ' 🎉' : '';
      const streakPart = st === 0 ? '' : ` · سلسلة ${st}`;
      return `• ${escapeName(u.name)} — ${c}/5${streakPart}${medal}`;
    });
}

function escapeName(n) {
  return cleanName(n).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

module.exports = {
  stateOf,
  isCounted,
  qadaFor,
  ensureMarks,
  userMarks,
  isPrayed,
  countFor,
  isComplete,
  personStreak,
  groupStreak,
  lastSeven,
  memberLines,
};
