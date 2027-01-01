'use strict';

const L = require('./logic');
const T = require('./texts');
const N = require('./notices');
const { PRAYERS } = T;
const { computeDay, addDays, dateKeyInZone, formatTime, weekdayName, monthName, dayNumber, hijriDate } = require('./prayer');
const C = require('./cities');
const { cleanName } = require('./texts');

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
      groups: [],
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

function prayerWindowEnd(app, dateKey, key, city) {
  return app.windowEndAt(dateKey, key, city || null);
}

// آخر مرة سجّل الصلاة: النهارده / امبارح / بالتاريخ
function lastMarkLabel(app, at, todayKey) {
  const tz = app.cfg.timeZone;
  const day = dateKeyInZone(at, tz);
  const time = formatTime(at, tz);
  if (day === todayKey) return `النهارده ${time}`;
  if (day === addDays(todayKey, -1)) return `امبارح ${time}`;
  return `${dayNumber(at, tz)} ${monthName(at, tz)} · ${time}`;
}

function buildState(app, userId) {
  const db = app.db.data;
  const tz = app.cfg.timeZone;
  const nowMs = app.now().getTime();
  const user = db.users[userId] || { id: userId, name: 'صاحبك', group: null };
  const myGroups = (Array.isArray(user.groups) ? user.groups : []).filter((c) => db.groups[c]);
  let activeCode = user.group && db.groups[user.group] ? user.group : (myGroups[0] || null);
  const group = activeCode ? db.groups[activeCode] : null;
  const myCity = C.get(user.city);
  const groupCity = C.get(group ? group.city : null);
  // يوم المجموعة واحد للكل (عشان اللوحة والسلسلة)، وأوقات كل واحد من مدينته
  const today = dateKeyInZone(nowMs, groupCity.tz);
  const day = app.timesForAt(today, myCity);

  const times = {};
  for (const p of PRAYERS) {
    times[p.key] = {
      at: day.times[p.key],
      label: formatTime(day.times[p.key], tz),
      end: prayerWindowEnd(app, today, p.key, myCity),
      endLabel: formatTime(prayerWindowEnd(app, today, p.key, myCity), tz),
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
    const tomorrow = app.timesForAt(addDays(today, 1), myCity);
    next = { key: 'fajr', name: 'الفجر', at: tomorrow.times.fajr, label: formatTime(tomorrow.times.fajr, tz), tomorrow: true };
  }

  const members = group
    ? group.members.map((id) => db.users[id]).filter(Boolean).map((u) => ({
      id: u.id,
      name: cleanName(u.name) || 'صاحبك',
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
    const d = app.timesForAt(key, myCity);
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
    pledgeText: T.pledgeText(),
    groups: myGroups.map((c) => ({
      code: c,
      name: cleanName(db.groups[c].name) || 'مجموعة',
      isActive: c === activeCode,
      isAdmin: db.groups[c].adminId === user.id,
    })),
    me: {
      id: user.id,
      name: cleanName(user.name) || 'صاحبك',
      pledge: !!user.pledge,
      isAdmin: !!(group && group.adminId === user.id),
      isOwner: !!(db.owner && db.owner.id && String(db.owner.id) === String(user.id)),
    },
    group: group ? {
      code: group.code,
      name: cleanName(group.name) || 'مجموعة',
      streak: L.groupStreak(app, group.code, today),
      members,
      isAdmin: group.adminId === user.id,
      city: groupCity.name,
      cityId: groupCity.id,
      settings: N.settingsFor(group),
      noticeDefaults: T.NOTICE_DEFAULTS,
    } : null,
    // صلوات الشخص نفسه: كل صلاة بعدد أيامها في آخر ٣٠ يوم وآخر مرة
    myPrayers: (() => {
      if (!group) return [];
      const code = group.code;
      return PRAYERS.map((p) => {
        let count = 0;
        let lastAt = 0;
        for (let i = 0; i < 30; i += 1) {
          const dayKey = addDays(today, -i);
          const mine = ((db.marks[code] || {})[dayKey] || {})[user.id] || {};
          const rec = mine[p.key];
          if (!rec) continue;
          count += 1;
          if (rec.at && rec.at > lastAt) lastAt = rec.at;
        }
        return {
          key: p.key,
          name: p.name,
          count,
          lastLabel: lastAt ? lastMarkLabel(app, lastAt, today) : '',
        };
      });
    })(),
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
    qada: group ? L.qadaFor(app, group.code, today, user.id, 7, myCity) : { owed: [], owedCount: 0, doneCount: 0 },
    prayers: PRAYERS,
    city: myCity.name,
    cityId: myCity.id,
    cities: C.list(),
  };
}

async function doAction(app, userId, type, payload) {
  const db = app.db.data;
  const user = db.users[userId];
  if (!user) throw new Error('no-user');
  const today = app.dateKey(app.now());

  // الكلمة بتتقال مرة واحدة قبل أول مجموعة، وبعدها مفيش عرض تاني
  const needsPledge = !user.pledge && !user.group && !(Array.isArray(user.groups) && user.groups.length);

  if (type === 'pledge') {
    user.pledge = app.now().getTime();
    app.db.save();
    return { ok: true };
  }

  if (type === 'create') {
    if (needsPledge) return { ok: false, error: 'pledge' };
    if (user.group && db.groups[user.group]) return { ok: false, error: 'already' };
    const code = newCode(app);
    const name = (payload && payload.name ? String(payload.name) : '').trim().slice(0, 40) || `مجموعة ${user.name}`;
    db.groups[code] = { code, name, adminId: user.id, createdAt: app.now().getTime(), members: [user.id] };
    user.groups = Array.isArray(user.groups) ? user.groups : [];
    if (!user.groups.includes(code)) user.groups.push(code);
    user.group = code;
    user.awaiting = null;
    app.db.save();
    return { ok: true };
  }

  if (type === 'join') {
    if (needsPledge) return { ok: false, error: 'pledge' };
    const code = String((payload && payload.code) || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const group = db.groups[code];
    if (!group) return { ok: false, error: 'bad-code' };
    user.groups = Array.isArray(user.groups) ? user.groups.filter((c) => db.groups[c]) : [];
    if (!user.groups.includes(code)) user.groups.push(code);
    if (!group.members.includes(user.id)) group.members.push(user.id);
    user.group = code;   // بس بنبدّل النشطة، مش بنسيب اللي قبلها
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
    // القسم قبل ما التسجيل يتحسب: مفيش تسجيل من غير تأكيد صريح
    if (on && !(payload && payload.confirm)) return { ok: false, error: 'confirm' };
    const nowMs = app.now().getTime();
    const myCity = C.get(user.city);
    const at = app.timesForAt(today, myCity).times[key];
    const end = app.windowEndAt(today, key, myCity);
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

  if (type === 'city') {
    const id = String((payload && payload.id) || '');
    const c = C.CITIES.find((x) => x.id === id);
    if (!c) return { ok: false, error: 'bad-city' };
    user.city = c.id;
    app.db.save();
    return { ok: true };
  }

  if (type === 'group-city') {
    if (group.adminId !== user.id) return { ok: false, error: 'not-admin' };
    const id = String((payload && payload.id) || '');
    const c = C.CITIES.find((x) => x.id === id);
    if (!c) return { ok: false, error: 'bad-city' };
    group.city = c.id;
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
    user.groups = (Array.isArray(user.groups) ? user.groups : []).filter((c) => c !== group.code && db.groups[c]);
    user.group = user.groups[0] || null;
    app.db.save();
    return { ok: true };
  }

  if (type === 'switch') {
    const code = String((payload && payload.code) || '').toUpperCase();
    const list = Array.isArray(user.groups) ? user.groups : [];
    if (!code || !list.includes(code) || !db.groups[code]) return { ok: false, error: 'bad-group' };
    user.group = code;
    app.db.save();
    return { ok: true };
  }

  return { ok: false, error: 'unknown' };
}

module.exports = { buildState, doAction, ensureUser, newCode };
