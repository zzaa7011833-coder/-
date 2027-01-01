'use strict';

// أرقام الموقع: مصدر واحد يستخدمه البوت ولوحة المالك، أرقام مجمّعة بس.
const { addDays, weekdayName, monthName, dayNumber, formatTime } = require('./prayer');
const { isCounted } = require('./markstate');
const { PRAYERS } = require('./texts');

// لكل صلاة: كام واحد سجّلها، وآخر وقت حد سجّلها — أرقام مجمّعة، من غير أسماء
function prayersToday(app, dateKey) {
  const db = app.db.data;
  const tz = app.cfg.timeZone;
  const rows = PRAYERS.map((p) => ({ key: p.key, name: p.name, count: 0, qada: 0, lastAt: 0 }));
  const byKey = {};
  for (const r of rows) byKey[r.key] = r;
  for (const code of Object.keys(db.marks || {})) {
    const day = db.marks[code] && db.marks[code][dateKey];
    if (!day) continue;
    for (const uid of Object.keys(day)) {
      const m = day[uid] || {};
      for (const p of PRAYERS) {
        const rec = m[p.key];
        if (!rec) continue;
        const row = byKey[p.key];
        row.count += 1;
        if (rec.state === 'qada') row.qada += 1;
        if (rec.at && rec.at > row.lastAt) row.lastAt = rec.at;
      }
    }
  }
  return rows.map((r) => Object.assign({}, r, {
    lastLabel: r.lastAt ? formatTime(r.lastAt, tz) : '',
  }));
}

function collect(app, todayKey) {
  const db = app.db.data;
  const stats = db.stats || { opens: 0, days: {} };
  const days = stats.days || {};
  const yKey = addDays(todayKey, -1);
  let activeToday = 0;
  for (const code of Object.keys(db.marks || {})) {
    const day = db.marks[code] && db.marks[code][todayKey];
    if (!day) continue;
    for (const uid of Object.keys(day)) {
      const marks = day[uid] || {};
      if (Object.keys(marks).some((k) => marks[k] && isCounted(marks[k].state))) activeToday += 1;
    }
  }
  return {
    todayKey,
    opensToday: Number(days[todayKey] || 0),
    opensYesterday: Number(days[yKey] || 0),
    opensTotal: Number(stats.opens || 0),
    users: Object.keys(db.users || {}).length,
    groups: Object.keys(db.groups || {}).length,
    activeToday,
  };
}

// سطر واحد بس، وبيظهر لو في حاجة اتغيّرت بفرق واضح
function note(s) {
  if (s.opensYesterday && s.opensToday) {
    const pct = Math.round(((s.opensToday - s.opensYesterday) / s.opensYesterday) * 100);
    if (Math.abs(pct) >= 50) {
      return pct > 0 ? `الفتحات أعلى ${pct}% من امبارح.` : `الفتحات أقل ${Math.abs(pct)}% من امبارح.`;
    }
  } else if (!s.opensYesterday && s.opensToday) {
    return 'ده أول يوم فيه فتحات مسجّلة.';
  }
  if (s.users > 0 && s.activeToday === 0) return 'محدش سجّل صلاة النهارده لسه.';
  if (s.activeToday > 0 && s.groups === 0) return 'في تسجيل من غير مجموعة — يستاهل نظرة.';
  return '';
}

function dateLine(app, todayKey) {
  const tz = app.cfg.timeZone;
  const day = app.timesFor(todayKey);
  const base = day.times.dhuhr || Date.now();
  return `${weekdayName(base, tz)} ${dayNumber(base, tz)} ${monthName(base, tz)}`;
}

function message(app, todayKey) {
  const s = collect(app, todayKey);
  const n = note(s);
  const prayers = prayersToday(app, todayKey);
  return [
    `📊 <b>أرقام الموقع</b> — ${dateLine(app, todayKey)}`,
    '',
    '<b>الصلوات النهارده</b>',
    ...prayers.map((p) => (p.count
      ? `${p.name}: سجّلها <b>${p.count}</b> من الأعضاء${p.qada ? ` (منهم ${p.qada} قضاء)` : ''} · آخر واحد ${p.lastLabel}`
      : `${p.name}: لسه`)),
    '',
    '<b>الموقع</b>',
    `فتحة النهارده: <b>${s.opensToday}</b>`,
    `إجمالي الفتحات: ${s.opensTotal}`,
    `مستخدمين مسجلين: ${s.users}`,
    `مجموعات: ${s.groups}`,
    `سجّلوا صلاة واحدة على الأقل النهارده: <b>${s.activeToday}</b>`,
    n ? `\n${n}` : '',
  ].join('\n').trim();
}

module.exports = { collect, note, message, dateLine, prayersToday };
