'use strict';

const T = require('./texts');
const L = require('./logic');
const { PRAYERS } = T;
const { addDays, dateKeyInZone, epochForLocal, formatTime } = require('./prayer');

const PROMPT_WINDOW_MS = 20 * 60 * 1000;
const EOD_HOUR = 23;
const EOD_MINUTE = 30;
const EOD_WINDOW_MS = 25 * 60 * 1000;

const { appKeyboard } = require('./keyboard');
const N = require('./notices');

async function safeSend(app, chatId, text, extra) {
  try {
    await app.tg.sendMessage(chatId, text, extra);
  } catch (err) {
    console.error('[send]', chatId, err.message);
  }
}

async function tick(app) {
  const db = app.db.data;
  const tz = app.cfg.timeZone;
  const nowMs = app.now().getTime();
  const today = dateKeyInZone(nowMs, tz);
  const day = app.timesFor(today);
  const tomorrow = app.timesFor(addDays(today, 1));
  const nudgeMs = (app.cfg.nudgeMinutes || 30) * 60000;
  const eodEpoch = epochForLocal(today, EOD_HOUR, EOD_MINUTE, tz);

  for (const code of Object.keys(db.groups)) {
    const group = db.groups[code];
    const members = group.members.filter((id) => db.users[id]);
    if (!members.length) continue;

    db.sent[code] = db.sent[code] || {};
    if (!db.sent[code][today]) db.sent[code][today] = { prompt: {}, nudge: {}, eod: false };
    const sent = db.sent[code][today];

    for (let i = 0; i < PRAYERS.length; i += 1) {
      const prayer = PRAYERS[i];
      const at = day.times[prayer.key];
      let end = null;
      if (prayer.key === 'isha') end = tomorrow.times.fajr;
      else if (prayer.key === 'fajr') end = day.times.sunrise;
      else end = day.times[PRAYERS[i + 1].key];
      if (!at || !end) continue;

      if (!sent.prompt[prayer.key] && nowMs >= at && nowMs < at + PROMPT_WINDOW_MS) {
        sent.prompt[prayer.key] = nowMs;
        app.db.save();
        for (const id of members) {
          const extra = app.cfg.publicUrl
            ? { reply_markup: appKeyboard(app, prayer.key) }
            : {
              reply_markup: {
                inline_keyboard: [[
                  { text: '✅ صليت', callback_data: `pray:${prayer.key}` },
                  { text: '🕐 لسه', callback_data: `later:${prayer.key}` },
                ]],
              },
            };
          await safeSend(app, id, T.prayerPrompt(prayer, formatTime(at, tz), formatTime(end, tz), { inApp: !!app.cfg.publicUrl }), extra);
        }
      }

      const nudgeAt = end - nudgeMs;
      if (!sent.nudge[prayer.key] && nowMs >= nudgeAt && nowMs < end) {
        sent.nudge[prayer.key] = nowMs;
        app.db.save();
        for (const id of members) {
          if (L.isPrayed(app, code, today, id, prayer.key)) continue;
          const minutesLeft = Math.max(1, Math.round((end - nowMs) / 60000));
          const nudgeExtra = app.cfg.publicUrl
            ? { reply_markup: appKeyboard(app, prayer.key) }
            : { reply_markup: { inline_keyboard: [[{ text: `✅ صليت ${prayer.name}`, callback_data: `pray:${prayer.key}` }]] } };
          await safeSend(app, id, T.nudge(prayer, minutesLeft, formatTime(end, tz), { inApp: !!app.cfg.publicUrl }), nudgeExtra);
        }
      }

      // عدّت مهلة الصلاة على حد من غير تسجيل؟ بلّغ المجموعة
      // لو حصل خطأ هنا، باقي الدورات لازم تكمل عادي.
      try {
        await N.maybeMissed(app, group, today, prayer, at, nowMs);
      } catch (err) {
        console.error('[miss]', group.code, prayer.key, err.message);
      }
    }

    if (!sent.eod && nowMs >= eodEpoch && nowMs < eodEpoch + EOD_WINDOW_MS) {
      sent.eod = nowMs;
      app.db.save();
      const lines = L.memberLines(app, code, today);
      const groupStreak = L.groupStreak(app, code, today);
      const dl = T.dateLine(day.times.dhuhr || nowMs, tz);
      for (const id of members) {
        await safeSend(app, id, T.eod({
          group,
          dateLine: dl,
          count: L.countFor(app, code, today, id),
          streak: L.personStreak(app, code, today, id),
          lines,
          groupStreak,
        }), app.cfg.publicUrl ? { reply_markup: appKeyboard(app, 'isha') } : undefined);
      }
    }
  }
}

module.exports = { tick, appKeyboard };
