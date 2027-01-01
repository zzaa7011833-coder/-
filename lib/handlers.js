'use strict';

const T = require('./texts');
const Stats = require('./stats');
const L = require('./logic');
const { PRAYERS, byKey } = T;
const { formatTime, addDays, dateKeyInZone } = require('./prayer');
const { appKeyboard } = require('./scheduler');
const { appLink } = require('./keyboard');
const Login = require('./login');
const N = require('./notices');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function newCode(app) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    let code = '';
    for (let i = 0; i < 4; i += 1) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    if (!app.db.data.groups[code]) return code;
  }
  throw new Error('مش قادر أولّد كود جديد');
}

function ensureUser(app, from) {
  const db = app.db.data;
  const id = String(from.id);
  let user = db.users[id];
  if (!user) {
    user = {
      id,
      name: from.first_name || 'صاحبك',
      username: from.username || null,
      group: null,
      awaiting: null,
      joinedAt: app.now().getTime(),
    };
    db.users[id] = user;
    app.db.save();
  } else {
    let dirty = false;
    if (from.first_name && user.name !== from.first_name) { user.name = from.first_name; dirty = true; }
    const uname = from.username || null;
    if (user.username !== uname) { user.username = uname; dirty = true; }
    if (dirty) app.db.save();
  }
  return user;
}

function getGroup(app, user) {
  if (!user || !user.group) return null;
  return app.db.data.groups[user.group] || null;
}

// الكلمة لازم تتقال مرة واحدة قبل أول مجموعة
function needsPledge(user) {
  return !user.pledge && !user.group && !(Array.isArray(user.groups) && user.groups.length);
}

function pledgeKeyboard(what) {
  return { inline_keyboard: [[{ text: '✅ تمام، موافق', callback_data: `pledge:${what}` }]] };
}

async function createGroupFor(app, user, chatId, cq) {
  const existing = getGroup(app, user);
  if (existing) {
    await app.tg.answerCallbackQuery(cq.id, 'انت في مجموعة بالفعل');
    return;
  }
  const code = newCode(app);
  const group = {
    code,
    name: `مجموعة ${user.name}`,
    adminId: user.id,
    createdAt: app.now().getTime(),
    members: [user.id],
  };
  app.db.data.groups[code] = group;
  user.groups = Array.isArray(user.groups) ? user.groups : [];
  if (!user.groups.includes(code)) user.groups.push(code);
  user.group = code;
  user.awaiting = null;
  app.db.save();
  await app.tg.answerCallbackQuery(cq.id, 'اتعملت ✅');
  await send(app, chatId, T.created(group));
  await sendToday(app, user, chatId);
}

async function joinGroupFor(app, user, chatId, code) {
  const group = app.db.data.groups[code];
  if (!group) { await send(app, chatId, T.badCode()); return; }
  if (user.group === code) {
    user.awaiting = null;
    app.db.save();
    await send(app, chatId, 'انت في المجموعة دي بالفعل.');
    await sendToday(app, user, chatId);
    return;
  }
  user.groups = Array.isArray(user.groups) ? user.groups.filter((c) => app.db.data.groups[c]) : [];
  if (!user.groups.includes(code)) user.groups.push(code);
  if (!group.members.includes(user.id)) group.members.push(user.id);
  user.group = code;
  user.awaiting = null;
  app.db.save();

  const names = group.members
    .map((id) => app.db.data.users[id])
    .filter(Boolean)
    .map((u) => T.personName(u))
    .join(' · ');
  await send(app, chatId, T.joined(group, names));
  await sendToday(app, user, chatId);

  for (const id of group.members) {
    if (id === user.id) continue;
    try {
      await send(app, id, T.memberJoined(T.personName(user)));
    } catch (err) { /* ignore */ }
  }
}

// زراير القسم: تأكيد ورفض
function oathKeyboard(prayer) {
  return {
    inline_keyboard: [[
      { text: `✅ أيوه، صليت ${prayer.name}`, callback_data: `prayok:${prayer.key}` },
      { text: 'لأ', callback_data: `prayno:${prayer.key}` },
    ]],
  };
}

function send(app, chatId, text, extra) {
  return app.tg.sendMessage(chatId, text, extra);
}

function prayerButtons(app, code, dateKey, userId, onlyUnmarked) {
  const rows = [];
  let row = [];
  for (const p of PRAYERS) {
    const done = L.isPrayed(app, code, dateKey, userId, p.key);
    if (onlyUnmarked && done) continue;
    row.push({ text: `${p.emoji} ${p.name}`, callback_data: `pray:${p.key}` });
    if (row.length === 2) { rows.push(row); row = []; }
  }
  if (row.length) rows.push(row);
  rows.push([{ text: '📋 لوحة المجموعة', callback_data: 'board' }]);
  return rows;
}

async function sendToday(app, user, chatId) {
  const g = getGroup(app, user);
  const tz = app.cfg.timeZone;
  const today = app.dateKey(app.now());
  const day = app.timesFor(today);
  const marks = L.userMarks(app, g ? g.code : '-', today, user.id);
  const count = g ? L.countFor(app, g.code, today, user.id) : 0;
  const streak = g ? L.personStreak(app, g.code, today, user.id) : 0;
  const text = T.todayCard({ day, count, streak, group: g, marks, tz });
  const keyboard = g ? prayerButtons(app, g.code, today, user.id, true) : [];
  await send(app, chatId, text, keyboard.length ? { reply_markup: { inline_keyboard: keyboard } } : {});
}

async function sendBoard(app, user, chatId) {
  const g = getGroup(app, user);
  if (!g) {
    await send(app, chatId, 'انت مش في مجموعة. ابعت /start واعمل واحدة أو ادخل بكود.');
    return;
  }
  const tz = app.cfg.timeZone;
  const today = app.dateKey(app.now());
  const day = app.timesFor(today);
  await send(app, chatId, T.board({
    group: g,
    dateLine: T.dateLine(day.times.dhuhr || app.now().getTime(), tz),
    lines: L.memberLines(app, g.code, today),
    groupStreak: L.groupStreak(app, g.code, today),
  }));
}

function leaveGroup(app, user) {
  const code = user.group;
  const g = code ? app.db.data.groups[code] : null;
  user.groups = (Array.isArray(user.groups) ? user.groups : []).filter((c) => c !== code);
  if (!g) { user.group = user.groups[0] || null; return null; }
  const name = g.name;
  g.members = g.members.filter((id) => id !== user.id);
  if (g.adminId === user.id) g.adminId = g.members[0] || null;
  if (!g.members.length) delete app.db.data.groups[code];
  user.groups = user.groups.filter((c) => !!app.db.data.groups[c]);
  user.group = user.groups[0] || null;
  app.db.save();
  return name;
}

async function handleUpdate(app, update) {
  try {
    if (update.callback_query) return await handleCallback(app, update.callback_query);
    if (update.message) return await handleMessage(app, update.message);
    return undefined;
  } catch (err) {
    console.error('[handler]', err && err.message);
    return undefined;
  }
}

async function handleCallback(app, cq) {
  const user = ensureUser(app, cq.from);
  const chatId = cq.message && cq.message.chat ? cq.message.chat.id : cq.from.id;
  const data = cq.data || '';
  const tz = app.cfg.timeZone;

  if (data === 'create') {
    if (needsPledge(user)) {
      await app.tg.answerCallbackQuery(cq.id, '');
      await send(app, chatId, T.pledgeText(), { reply_markup: pledgeKeyboard('create') });
      return;
    }
    await createGroupFor(app, user, chatId, cq);
    return;
  }

  // وافق على الكلمة → نكمّل اللي كان بيعمله
  if (data.startsWith('pledge:')) {
    const what = data.slice(7);
    user.pledge = app.now().getTime();
    app.db.save();
    await app.tg.answerCallbackQuery(cq.id, 'تمام 🤍');
    if (what === 'create') { await createGroupFor(app, user, chatId, cq); return; }
    if (what === 'join') {
      const code = user.pendingCode;
      user.pendingCode = null;
      app.db.save();
      if (code) await joinGroupFor(app, user, chatId, code);
      else await send(app, chatId, T.askCode());
      return;
    }
    await sendToday(app, user, chatId);
    return;
  }

  if (data === 'join') {
    user.awaiting = 'code';
    app.db.save();
    await app.tg.answerCallbackQuery(cq.id, '');
    await send(app, chatId, T.askCode(), {
      reply_markup: { force_reply: true, input_field_placeholder: 'A7K3' },
    });
    return;
  }

  if (data === 'board') {
    await app.tg.answerCallbackQuery(cq.id, '');
    await sendBoard(app, user, chatId);
    return;
  }

  if (data === 'today') {
    await app.tg.answerCallbackQuery(cq.id, '');
    await sendToday(app, user, chatId);
    return;
  }

  // دوس «صليت» → القسم الأول، ومفيش أي تسجيل قبل ما يدوس تأكيد
  if (data.startsWith('pray:')) {
    const key = data.slice(5);
    const prayer = byKey[key];
    const g = getGroup(app, user);
    if (!prayer || !g) {
      await app.tg.answerCallbackQuery(cq.id, 'انت مش في مجموعة');
      return;
    }
    const today = app.dateKey(app.now());
    if (L.isPrayed(app, g.code, today, user.id, key)) {
      await app.tg.answerCallbackQuery(cq.id, `${prayer.name} مسجّل بالفعل ✅`);
      return;
    }
    // نفس الصلاة ليها رسالة تأكيد لسه مفتوحة؟ منبعتش واحدة تانية، بنرجّع اللي موجودة
    const prev = user.oath;
    const fresh = prev && prev.key === key && prev.mid
      && app.now().getTime() - (prev.at || 0) < 30 * 60000;
    if (fresh) {
      try {
        await app.tg.editMessageText(chatId, prev.mid, T.oathConfirm(prayer), { reply_markup: oathKeyboard(prayer) });
      } catch (err) { /* الرسالة ممكن تكون اتمسحت */ }
      await app.tg.answerCallbackQuery(cq.id, 'رسالة التأكيد فوق ☝️');
      return;
    }

    await app.tg.answerCallbackQuery(cq.id, '');
    const res = await send(app, chatId, T.oathConfirm(prayer), { reply_markup: oathKeyboard(prayer) });
    const mid = res && res.result && res.result.message_id;
    if (mid) {
      user.oath = { key, mid, at: app.now().getTime() };
      app.db.save();
    }
    return;
  }

  if (data.startsWith('prayno:')) {
    const key = data.slice(7);
    const prayer = byKey[key];
    if (user.oath && user.oath.key === key) { user.oath = null; app.db.save(); }
    await app.tg.answerCallbackQuery(cq.id, '');
    if (prayer && cq.message) {
      try {
        await app.tg.editMessageText(chatId, cq.message.message_id, T.oathDeclined(prayer), {
          reply_markup: { inline_keyboard: [] },
        });
      } catch (err) { /* ignore */ }
    }
    return;
  }

  if (data.startsWith('prayok:')) {
    const key = data.slice(7);
    const prayer = byKey[key];
    const g = getGroup(app, user);
    if (!prayer || !g) {
      await app.tg.answerCallbackQuery(cq.id, 'انت مش في مجموعة');
      return;
    }
    const today = app.dateKey(app.now());
    if (user.oath && user.oath.key === key) { user.oath = null; app.db.save(); }
    if (L.isPrayed(app, g.code, today, user.id, key)) {
      await app.tg.answerCallbackQuery(cq.id, `${prayer.name} مسجّل بالفعل ✅`);
      return;
    }
    const marks = L.ensureMarks(app, g.code, today);
    marks[user.id] = marks[user.id] || {};
    marks[user.id][key] = { at: app.now().getTime(), state: 'prayed' };
    app.db.save();

    const count = L.countFor(app, g.code, today, user.id);
    const streak = L.personStreak(app, g.code, today, user.id);
    await app.tg.answerCallbackQuery(cq.id, `تم ✅ ${prayer.name}`);

    if (cq.message) {
      const time = formatTime(app.timesFor(today).times[key], tz);
      try {
        await app.tg.editMessageText(chatId, cq.message.message_id,
          T.prayedConfirm(prayer, time, count, streak),
          { reply_markup: { inline_keyboard: [] } });
      } catch (err) {
        // الرسالة ممكن تكون قديمة أو اتعدلت، مش مشكلة
      }
    }

    // خلّص الخمسة؟ بلّغ المجموعة
    await N.afterMark(app, g, user, today, key);
    return;
  }

  if (data.startsWith('later:')) {
    const key = data.slice(6);
    const prayer = byKey[key];
    if (!prayer) { await app.tg.answerCallbackQuery(cq.id, ''); return; }
    const today = app.dateKey(app.now());
    const endTime = formatTime(app.windowEnd(today, key), tz);
    await app.tg.answerCallbackQuery(cq.id, 'تمام');
    if (cq.message) {
      try {
        await app.tg.editMessageText(chatId, cq.message.message_id, T.laterConfirm(prayer, endTime), {
          reply_markup: { inline_keyboard: [[{ text: `✅ صليت ${prayer.name}`, callback_data: `pray:${key}` }]] },
        });
      } catch (err) { /* ignore */ }
    }
    return;
  }

  await app.tg.answerCallbackQuery(cq.id, '');
}

async function handleMessage(app, msg) {
  const text = (msg.text || '').trim();
  const chatId = msg.chat.id;
  const user = ensureUser(app, msg.from);
  const tz = app.cfg.timeZone;

  if (text.startsWith('/')) {
    const cmd = text.split(/[\s@]/)[0].toLowerCase();
    const startPayload = (text.trim().split(/\s+/)[1] || '').replace(/[^A-Za-z0-9_-]/g, '');
    if (cmd === '/start') {
      // جاي من زرار الموقع؟ نعتمد التوكن وندخّله على طول
      if (startPayload && Login.claimLink(app, startPayload, user.id)) {
        const markup = appLink(app) || null;
        await send(app, chatId, 'تمام، دخلتك على الموقع ✅\nارجع للصفحة اللي فتحتها وهتلاقيك جوه.', markup ? { reply_markup: markup } : {});
        return;
      }
      if (app.cfg.publicUrl) {
        const isGroup = msg.chat && msg.chat.type && msg.chat.type !== 'private';
        const markup = isGroup ? (appLink(app) || appKeyboard(app, '')) : appKeyboard(app, '');
        await send(app, chatId, T.appWelcome(user.name), markup ? { reply_markup: markup } : {});
        return;
      }
      const g = getGroup(app, user);
      if (g) {
        await sendToday(app, user, chatId);
      } else {
        await send(app, chatId, T.welcome(user.name), {
          reply_markup: {
            inline_keyboard: [[
              { text: '🔑 عندي كود', callback_data: 'join' },
              { text: '➕ إنشاء مجموعة', callback_data: 'create' },
            ]],
          },
        });
      }
      return;
    }
    if (cmd === '/web') {
      if (!app.cfg.publicUrl) {
        await send(app, chatId, 'الدخول من المتصفح مش متاح دلوقتي. افتح التطبيق من الزرار تحت.');
        return;
      }
      const code = Login.issueCode(app, user.id);
      await send(app, chatId, T.webLogin(code, app.cfg.publicUrl), { reply_markup: { inline_keyboard: [[{ text: 'افتح الموقع', url: app.cfg.publicUrl }]] } });
      return;
    }
    if (cmd === '/stats') {
      const db = app.db.data;
      const ownerId = db.owner && db.owner.id ? String(db.owner.id) : '';
      if (!ownerId || String(user.id) !== ownerId) { await send(app, chatId, 'الأمر ده لصاحب البوت بس.'); return; }
      await send(app, chatId, Stats.message(app, app.dateKey(app.now())));
      return;
    }
    if (cmd === '/today' || cmd === '/times') { await sendToday(app, user, chatId); return; }
    if (cmd === '/board') { await sendBoard(app, user, chatId); return; }
    if (cmd === '/code') {
      const g = getGroup(app, user);
      if (!g) { await send(app, chatId, 'انت مش في مجموعة. ابعت /start.'); return; }
      await send(app, chatId, T.codeMessage(g));
      return;
    }
    if (cmd === '/rename') {
      const g = getGroup(app, user);
      if (!g) { await send(app, chatId, 'انت مش في مجموعة.'); return; }
      if (g.adminId !== user.id) { await send(app, chatId, 'المدير بس هو اللي يغيّر اسم المجموعة.'); return; }
      user.awaiting = 'name';
      app.db.save();
      await send(app, chatId, 'ابعت الاسم الجديد للمجموعة.', {
        reply_markup: { force_reply: true, input_field_placeholder: g.name },
      });
      return;
    }
    if (cmd === '/leave') {
      const g = getGroup(app, user);
      if (!g) { await send(app, chatId, 'انت مش في مجموعة.'); return; }
      const name = leaveGroup(app, user);
      await send(app, chatId, T.leftGroup(name || ''));
      return;
    }
    await send(app, chatId, T.helpText());
    return;
  }

  // كود المجموعة بيتبعت كرسالة عادية: إما بعد ما البوت يطلبه، أو من حد
  // لسه مش في أي مجموعة — عشان أي حد يقول «ابعت الكود للبوت» يلاقيه بيشتغل.
  const typed = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const bareCode = !getGroup(app, user) && typed.length === 4 && !!app.db.data.groups[typed];
  if (user.awaiting === 'code' || bareCode) {
    const code = typed;
    const group = app.db.data.groups[code];
    if (!group) { await send(app, chatId, T.badCode()); return; }
    if (user.group === code) {
      user.awaiting = null;
      app.db.save();
      await send(app, chatId, 'انت في المجموعة دي بالفعل.');
      await sendToday(app, user, chatId);
      return;
    }
    // الكلمة الأول، وبعدها ندخّله
    if (needsPledge(user)) {
      user.pendingCode = code;
      app.db.save();
      await send(app, chatId, T.pledgeText(), { reply_markup: pledgeKeyboard('join') });
      return;
    }
    await joinGroupFor(app, user, chatId, code);
    return;
  }

  if (user.awaiting === 'name') {
    const g = getGroup(app, user);
    user.awaiting = null;
    app.db.save();
    if (!g || g.adminId !== user.id) { await send(app, chatId, 'مش مسموح.'); return; }
    const name = text.slice(0, 40);
    if (!name) { await send(app, chatId, 'ابعت اسم مكتوب.'); return; }
    g.name = name;
    app.db.save();
    await send(app, chatId, `تم ✅ اسم المجموعة بقى «${T.esc(name)}»`);
    return;
  }

  await send(app, chatId, 'ابعت /start عشان نبدأ، أو /board للوحة المجموعة.');
}

module.exports = { handleUpdate, handleMessage, handleCallback, ensureUser, getGroup, newCode, leaveGroup, sendToday };
