'use strict';

const L = require('./logic');
const T = require('./texts');
const N = require('./notices');
const { PRAYERS } = T;
const { computeDay, addDays, dateKeyInZone, formatTime, weekdayName, monthName, dayNumber, hijriDate } = require('./prayer');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function newCode(app) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    let code = '';
    for (let i = 0; i < 4; i += 1) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    if (!app.db.data.groups[code]) return code;
  }
  throw new Error('code');
}

function ensureUser(app, tgUser) {
  const db = app.db.data;
  const id = String(tgUser.id);
  let user = db.users[id];
  if (!user) {
    user = {
      id,
      name: tgUser.first_name || tgUser.username || 'صاحبك',
      username: tgUser.username || null,
      group: null,
      awaiting: null,
      joinedAt: app.now().getTime(),
    };
    db.users[id] = user;
    app.db.save();
  } else if (tgUser.first_name && user.name !== tgUser.first_name) {
    user.name = tgUser.first_name;
  }
  return user;
}

function prayerWindowEnd(app, dateKey, key) {
  const day = app.timesFor(dateKey);
  if (key === 'fajr') return day.times.sunrise;
  if (key === 'isha') return app.timesFor(addDays(dateKey, 1)).times.fajr;
  const order = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  return day.times[order[order.indexOf(key) + 1]];
}

function buildState(app, userId) {
  const db = app.db.data;
  const tz = app.cfg.timeZone;
  const nowMs = app.now().getTime();
  const user = db.users[userId] || { id: userId, name: 'صاحبك', group: null };
  const today = dateKeyInZone(nowMs, tz);
  const day = app.timesFor(today);
  const group = user.group ? db.groups[user.group] || null : null;

  const times = {};
  for (const p of PRAYERS) {
    times[p.key] = {
      at: day.times[p.key],
      label: formatTime(day.times[p.key], tz),
      end: prayerWindowEnd(app, today, p.key),
      endLabel: formatTime(prayerWindowEnd(app, today, p.key), tz),
    };
  }

  const marks = group ? L.userMarks(app, group.code, today, user.id) : {};
  const marked = {};
  const states = {};
  for (const p of PRAYERS) {
    marked[p.key] = !!(marks[p.key] && marks[p.key].state === 'prayed');
    states[p.key] = (marks[p.key] && marks[p.key].state) || null;
  }

  let next = null;
  for (const p of PRAYERS) {
    if (day.times[p.key] && day.times[p.key] > nowMs) {
      next = { key: p.key, name: p.name, at: day.times[p.key], label: formatTime(day.times[p.key], tz) };
      break;
    }
  }
  if (!next) {
    const tomorrow = app.timesFor(addDays(today, 1));
    next = { key: 'fajr', name: 'الفجر', at: tomorrow.times.fajr, label: formatTime(tomorrow.times.fajr, tz), tomorrow: true };
  }

  const members = group
    ? group.members.map((id) => db.users[id]).filter(Boolean).map((u) => ({
      id: u.id,
      name: u.name,
      count: L.countFor(app, group.code, today, u.id),
      streak: L.personStreak(app, group.code, today, u.id),
      me: u.id === user.id,
      marks: (() => {
        const m = L.userMarks(app, group.code, today, u.id);
        const out = {};
        for (const p of PRAYERS) out[p.key] = !!(m[p.key] && m[p.key].state === 'prayed');
        return out;
      })(),
    }))
    : [];

  const week = [];
  for (let i = 6; i >= 0; i -= 1) {
    const key = addDays(today, -i);
    const d = app.timesFor(key);
    const row = {
      date: key,
      weekday: weekdayName(d.times.dhuhr || nowMs, tz),
      dayNumber: dayNumber(d.times.dhuhr || nowMs, tz),
      today: key === today,
      count: group ? L.countFor(app, group.code, key, user.id) : 0,
      marks: {},
      groupTotal: 0,
    };
    for (const p of PRAYERS) {
      const m = group ? L.userMarks(app, group.code, key, user.id) : {};
      row.marks[p.key] = !!(m[p.key] && m[p.key].state === 'prayed');
    }
    if (group) {
      row.groupTotal = group.members.reduce((sum, id) => sum + L.countFor(app, group.code, key, id), 0);
    }
    week.push(row);
  }

  return {
    serverNow: nowMs,
    me: {
      id: user.id,
      name: user.name,
      isAdmin: !!(group && group.adminId === user.id),
    },
    group: group ? {
      code: group.code,
      name: group.name,
      streak: L.groupStreak(app, group.code, today),
      members,
      isAdmin: group.adminId === user.id,
      settings: N.settingsFor(group),
      noticeDefaults: T.NOTICE_DEFAULTS,
    } : null,
    today: {
      date: today,
      weekday: weekdayName(day.times.dhuhr || nowMs, tz),
      dayNumber: dayNumber(day.times.dhuhr || nowMs, tz),
      month: monthName(day.times.dhuhr || nowMs, tz),
      hijri: hijriDate(day.times.dhuhr || nowMs, tz),
      times,
      marks: marked,
      states,
      count: L.countFor(app, group ? group.code : '-', today, user.id),
      streak: group ? L.personStreak(app, group.code, today, user.id) : 0,
      next,
    },
    week,
    qada: group ? L.qadaFor(app, group.code, today, user.id, 7) : { owed: [], owedCount: 0, doneCount: 0 },
    prayers: PRAYERS,
    city: app.cfg.cityName || 'القاهرة',
  };
}

async function doAction(app, userId, type, payload) {
  const db = app.db.data;
  const user = db.users[userId];
  if (!user) throw new Error('no-user');
  const today = app.dateKey(app.now());

  if (type === 'create') {
    if (user.group && db.groups[user.group]) return { ok: false, error: 'already' };
    const code = newCode(app);
    const name = (payload && payload.name ? String(payload.name) : '').trim().slice(0, 40) || `مجموعة ${user.name}`;
    db.groups[code] = { code, name, adminId: user.id, createdAt: app.now().getTime(), members: [user.id] };
    user.group = code;
    user.awaiting = null;
    app.db.save();
    return { ok: true };
  }

  if (type === 'join') {
    const code = String((payload && payload.code) || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const group = db.groups[code];
    if (!group) return { ok: false, error: 'bad-code' };
    if (user.group === code) return { ok: true };
    if (user.group && db.groups[user.group]) {
      const old = db.groups[user.group];
      old.members = old.members.filter((id) => id !== user.id);
      if (old.adminId === user.id) old.adminId = old.members[0] || null;
      if (!old.members.length) delete db.groups[user.group];
    }
    group.members.push(user.id);
    user.group = code;
    user.awaiting = null;
    app.db.save();
    return { ok: true };
  }

  if (!user.group || !db.groups[user.group]) return { ok: false, error: 'no-group' };
  const group = db.groups[user.group];

  if (type === 'mark') {
    const key = payload && payload.key;
    if (!PRAYERS.some((p) => p.key === key)) return { ok: false, error: 'bad-prayer' };
    const on = payload.on !== false;
    const nowMs = app.now().getTime();
    const at = app.timesFor(today).times[key];
    const end = app.windowEnd(today, key);
    // مينفعش تسجّل صلاة قبل ما وقتها يدخل
    if (on && nowMs < at) return { ok: false, error: 'early' };
    const marks = L.ensureMarks(app, group.code, today);
    marks[user.id] = marks[user.id] || {};
    let late = false;
    if (on) {
      late = nowMs > end;
      marks[user.id][key] = { at: nowMs, state: late ? 'qada' : 'prayed' };
    } else delete marks[user.id][key];
    app.db.save();
    if (on && !late) await N.afterMark(app, group, user, today, key);
    return { ok: true, late };
  }

  // قضيت صلاة فاتت
  if (type === 'qada-done') {
    const key = payload && payload.key;
    const date = String((payload && payload.date) || '');
    if (!PRAYERS.some((p) => p.key === key) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) {
      return { ok: false, error: 'bad-prayer' };
    }
    const marks = L.ensureMarks(app, group.code, date);
    marks[user.id] = marks[user.id] || {};
    marks[user.id][key] = { at: app.now().getTime(), state: 'done' };
    app.db.save();
    return { ok: true };
  }

  if (type === 'rename') {
    if (group.adminId !== user.id) return { ok: false, error: 'not-admin' };
    const name = String((payload && payload.name) || '').trim().slice(0, 40);
    if (!name) return { ok: false, error: 'empty' };
    group.name = name;
    app.db.save();
    return { ok: true };
  }

  if (type === 'settings') {
    if (group.adminId !== user.id) return { ok: false, error: 'not-admin' };
    const p = payload || {};
    group.settings = group.settings || {};
    if (p.missWindowMin != null) {
      const win = N.clampWindow(p.missWindowMin);
      if (win == null) return { ok: false, error: 'bad-window' };
      group.settings.missWindowMin = win;
    }
    if ('completeText' in p) group.settings.completeText = N.cleanText(p.completeText);
    if ('missText' in p) group.settings.missText = N.cleanText(p.missText);
    app.db.save();
    return { ok: true };
  }

  if (type === 'leave') {
    group.members = group.members.filter((id) => id !== user.id);
    if (group.adminId === user.id) group.adminId = group.members[0] || null;
    if (!group.members.length) delete db.groups[group.code];
    user.group = null;
    app.db.save();
    return { ok: true };
  }

  return { ok: false, error: 'unknown' };
}

module.exports = { buildState, doAction, ensureUser, newCode };
