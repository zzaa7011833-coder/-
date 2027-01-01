'use strict';

// رسايل المجموعة: الختم (خلّص الخمسة) والتذكير (عدّت المهلة من غير تسجيل).
// الاتنين بيتبعتوا للمجموعة كلها، والمدير بيعدّل نصهم والمهلة من التطبيق.

const T = require('./texts');
const L = require('./logic');
const { appKeyboard } = require('./keyboard');

const MISS_STALE_MS = 3 * 60 * 60 * 1000;
const TEXT_MAX = 200;

function cleanText(v) {
  if (typeof v !== 'string') return null;
  const t = v.trim().slice(0, TEXT_MAX);
  return t || null;
}

function clampWindow(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.min(360, Math.max(5, Math.round(n)));
}

// بترجع القيم الفعّالة للمجموعة (النص الافتراضي لو المدير مسح الخانة)
function settingsFor(group) {
  const s = (group && group.settings) || {};
  return {
    missWindowMin: clampWindow(s.missWindowMin) || T.NOTICE_DEFAULTS.missWindowMin,
    completeText: cleanText(s.completeText) || T.NOTICE_DEFAULTS.completeText,
    missText: cleanText(s.missText) || T.NOTICE_DEFAULTS.missText,
    missWarnText: T.NOTICE_DEFAULTS.missWarnText,
  };
}

function sentFor(app, code, dateKey) {
  const db = app.db.data;
  db.sent[code] = db.sent[code] || {};
  const day = db.sent[code][dateKey] || (db.sent[code][dateKey] = { prompt: {}, nudge: {}, eod: false });
  day.prompt = day.prompt || {};
  day.nudge = day.nudge || {};
  day.done = day.done || {};
  day.miss = day.miss || {};
  return day;
}

async function post(app, group, text) {
  if (!text) return;
  if (app.cfg.webOnly) {
    console.log('[notice]', text);
    return;
  }
  const extra = app.cfg.publicUrl ? { reply_markup: appKeyboard(app, '') } : undefined;
  for (const id of group.members) {
    if (!app.db.data.users[id]) continue;
    try {
      await app.tg.sendMessage(id, text, extra);
    } catch (err) {
      console.error('[notice]', id, err.message);
    }
  }
}

// بعد أي تسجيل: لو العضو بقى 5/5 النهارده، بلّغ المجموعة مرة واحدة
async function afterMark(app, group, user, dateKey, prayerKey) {
  if (!group || !user) return false;
  if (!L.isComplete(app, group.code, dateKey, user.id)) return false;
  const sent = sentFor(app, group.code, dateKey);
  if (sent.done[user.id]) return false;
  sent.done[user.id] = app.now().getTime();
  app.db.save();

  const s = settingsFor(group);
  const text = T.fillTemplate(s.completeText, {
    name: T.personName(user),
    streak: T.streakWords(L.personStreak(app, group.code, dateKey, user.id)),
  });
  await post(app, group, text);
  return true;
}

// تذكيرين بالكتير لكل صلاة لكل عضو: واحد بعد المهلة، وواحد زياده بعدها
// بمهلة تانية وبيكون آخر تنبيه. اللي سجّل في النص مبيوصلهوش التاني.
const MAX_REMINDERS = 2;

function remindersSent(rec) {
  if (!rec) return 0;
  if (typeof rec === 'number') return 1; // الشكل القديم: وقت واحد = تذكير واحد
  return Number(rec.n) || 0;
}

// في كل دورة: لو عدّت مهلة الصلاة على حد من غير تسجيل، بلّغ المجموعة
async function maybeMissed(app, group, today, prayer, atMs, nowMs) {
  if (!group || !prayer || !atMs) return false;
  const s = settingsFor(group);
  const w = s.missWindowMin * 60000;
  const firstAt = atMs + w;
  const secondAt = atMs + 2 * w;
  if (nowMs < firstAt) return false;
  const due = nowMs >= secondAt ? 2 : 1;
  if (nowMs - (due === 2 ? secondAt : firstAt) > MISS_STALE_MS) return false;

  const sent = sentFor(app, group.code, today);
  let posted = false;
  for (const id of group.members) {
    const u = app.db.data.users[id];
    if (!u) continue;
    if (u.joinedAt && u.joinedAt > firstAt) continue;
    // اللي سجّل الصلاة خلاص — في وقتها أو قضاء — مش بيتبعتله تذكير عنها تاني
    if (L.stateOf(app, group.code, today, id, prayer.key)) continue;
    sent.miss[id] = sent.miss[id] || {};
    const done = remindersSent(sent.miss[id][prayer.key]);
    // بنبعت اللي وقته جه بس. لو البوت كان واقف وفات الأول، بنبعت التحذير لوحده
    // بدل ما نبعت اتنين ورا بعض.
    const next = Math.min(due, MAX_REMINDERS);
    if (done >= next) continue;
    sent.miss[id][prayer.key] = { n: next, at: nowMs };
    app.db.save();

    const text = T.fillTemplate(next >= 2 ? s.missWarnText : s.missText, {
      name: T.personName(u),
      prayer: prayer.name,
      streak: T.streakWords(L.personStreak(app, group.code, today, id)),
    });
    await post(app, group, text);
    posted = true;
  }
  return posted;
}

module.exports = { settingsFor, sentFor, afterMark, maybeMissed, cleanText, clampWindow, MISS_STALE_MS };
