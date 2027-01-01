'use strict';
// سيناريو كامل: إنشاء مجموعة، دخول بكود، الفجر والظهر والعصر، تنبيه قبل خروج الوقت، ملخص آخر اليوم، لوحة
const fs = require('node:fs');
const path = require('node:path');
const { createMock } = require('./mock-telegram');
const { createApp } = require('../lib/app');
const { computeDay, dateKeyInZone, epochForLocal, addDays } = require('../lib/prayer');

const PORT = 8899;
const TMP = '/tmp/pb-test';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function rmrf(p) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) {} }

async function main() {
  rmrf(TMP);
  fs.mkdirSync(TMP, { recursive: true });

  const mock = await createMock(PORT);
  const today = dateKeyInZone(Date.now(), 'Africa/Cairo');
  const day = computeDay(today);
  let fakeNow = epochForLocal(today, 7, 30, 'Africa/Cairo');

  const app = createApp({
    token: 'TESTTOKEN',
    apiBase: `http://127.0.0.1:${PORT}`,
    dbPath: path.join(TMP, 'db.json'),
    port: 0,
    tickSeconds: 3600,
    now: () => new Date(fakeNow),
  });

  const frames = [];
  let cursor = 0;

  async function settle() {
    await sleep(300);
    let last = -1;
    let stable = 0;
    for (let i = 0; i < 60; i += 1) {
      const n = mock.state.outbox.length;
      stable = n === last ? stable + 1 : 0;
      if (stable >= 3) return;
      last = n;
      await sleep(120);
    }
  }

  async function frame(label, note) {
    await settle();
    const entries = mock.state.outbox.slice(cursor);
    cursor = mock.state.outbox.length;
    frames.push({ label, note: note || '', entries });
  }

  let updateId = 1;
  const push = (u) => mock.state.updates.push(Object.assign({ update_id: updateId++ }, u));
  const userZeyad = { id: 111, is_bot: false, first_name: 'زياد', username: 'zeyad' };
  const userAhmed = { id: 222, is_bot: false, first_name: 'أحمد', username: 'ahmed' };
  const msg = (from, text) => push({ message: { message_id: updateId, from, chat: { id: from.id, type: 'private' }, date: 0, text } });
  const cb = (from, data, message) => push({ callback_query: { id: `cb${updateId++}`, from, data, message } });
  const lastMsg = (chatId, re) => mock.state.outbox
    .filter((e) => e.method === 'sendMessage' && String(e.params.chat_id) === String(chatId) && re.test(e.params.text))
    .pop();

  app.start().catch((e) => console.error('start failed', e.message));
  await sleep(400);

  msg(userZeyad, '/start');
  await frame('welcome', 'زياد بيفتح البوت أول مرة');

  cb(userZeyad, 'create', { message_id: 1, chat: { id: userZeyad.id } });
  await frame('pledge', 'البوت بيعرض الكلمة الأول');
  cb(userZeyad, 'pledge:create', { message_id: 3, chat: { id: userZeyad.id } });
  await frame('created', 'وافق على الكلمة، اتعملت مجموعة وخد الكود');
  const code = Object.keys(app.db.data.groups)[0];
  if (!code) throw new Error('المجموعة ماتعملتش');

  msg(userAhmed, '/start');
  await frame('join-start', 'أحمد بيفتح البوت');
  cb(userAhmed, 'join', { message_id: 2, chat: { id: userAhmed.id } });
  await frame('ask-code', 'البوت بيطلب الكود');
  msg(userAhmed, code.toLowerCase());
  await frame('pledge-join', 'أحمد بيشوف الكلمة قبل ما يدخل');
  cb(userAhmed, 'pledge:join', { message_id: 4, chat: { id: userAhmed.id } });
  await frame('joined', 'أحمد دخل بالكود');

  // ٦ أيام كاملة ورا بعض للاتنين (تاريخ للعرض)
  const db = app.db.data;
  db.marks[code] = db.marks[code] || {};
  for (let i = 1; i <= 6; i += 1) {
    const k = addDays(today, -i);
    db.marks[code][k] = db.marks[code][k] || {};
    for (const uid of ['111', '222']) {
      db.marks[code][k][uid] = {};
      for (const key of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']) {
        db.marks[code][k][uid][key] = { at: 0, state: 'prayed' };
      }
    }
  }
  app.db.save();

  // الفجر
  fakeNow = day.times.fajr + 60 * 1000;
  await app.tick();
  await frame('fajr-prompt', 'وقت الفجر');
  const fajrMsg = lastMsg(111, /الفجر/);
  cb(userZeyad, 'pray:fajr', { message_id: fajrMsg.result.message_id, chat: { id: userZeyad.id } });
  await frame('fajr-oath', 'زياد دوس صليت الفجر، البوت بيسأله القسم');
  const fajrOath = lastMsg(userZeyad.id, /والله شاهد/);
  cb(userZeyad, 'prayok:fajr', { message_id: fajrOath.result.message_id, chat: { id: userZeyad.id } });
  await frame('prayed-fajr', 'زياد سجّل الفجر');

  // الظهر
  fakeNow = day.times.dhuhr + 60 * 1000;
  await app.tick();
  await frame('dhuhr-prompt', 'وقت الظهر');
  const dhuhrMsg = lastMsg(111, /الظهر/);
  cb(userZeyad, 'pray:dhuhr', { message_id: dhuhrMsg.result.message_id, chat: { id: userZeyad.id } });
  await frame('dhuhr-oath', 'زياد دوس صليت الظهر');
  const dhuhrOath = lastMsg(userZeyad.id, /والله شاهد/);
  cb(userZeyad, 'prayok:dhuhr', { message_id: dhuhrOath.result.message_id, chat: { id: userZeyad.id } });
  await frame('prayed-dhuhr', 'زياد سجّل الظهر');

  // العصر
  fakeNow = day.times.asr + 60 * 1000;
  await app.tick();
  await frame('asr-prompt', 'وقت العصر، البوت بيسأل الاتنين');
  const asrMsg = lastMsg(111, /العصر/);
  cb(userZeyad, 'pray:asr', { message_id: asrMsg.result.message_id, chat: { id: userZeyad.id } });
  await frame('asr-oath', 'زياد دوس صليت العصر');
  const asrOath = lastMsg(userZeyad.id, /والله شاهد/);
  cb(userZeyad, 'prayok:asr', { message_id: asrOath.result.message_id, chat: { id: userZeyad.id } });
  await frame('prayed', 'زياد دوس صليت');

  // قبل خروج وقت العصر بـ ٢٩ دقيقة
  fakeNow = day.times.maghrib - 29 * 60 * 1000;
  await app.tick();
  await frame('nudge', 'فاضل نص ساعة على خروج الوقت، وأحمد لسه');
  const nudgeMsg = lastMsg(222, /فاضل/);
  cb(userAhmed, 'pray:asr', { message_id: nudgeMsg.result.message_id, chat: { id: userAhmed.id } });
  await frame('ahmed-oath', 'أحمد دوس صليت، البوت بيسأله القسم');
  const ahmedOath = lastMsg(userAhmed.id, /والله شاهد/);
  cb(userAhmed, 'prayok:asr', { message_id: ahmedOath.result.message_id, chat: { id: userAhmed.id } });
  await frame('prayed2', 'أحمد دوس صليت من رسالة التنبيه');

  // آخر اليوم
  fakeNow = epochForLocal(today, 23, 31, 'Africa/Cairo');
  await app.tick();
  await frame('eod', 'ملخص آخر اليوم');

  msg(userZeyad, '/board');
  await frame('board', 'لوحة المجموعة');
  msg(userAhmed, '/today');
  await frame('today', 'مواقيت النهارده');

  fs.writeFileSync(path.join(TMP, 'frames.json'), JSON.stringify({
    meta: { code, today, users: { 111: 'زياد', 222: 'أحمد' } },
    frames,
  }, null, 2));
  fs.copyFileSync(path.join(TMP, 'db.json'), path.join(TMP, 'db-after.json'));

  console.log('frames:', frames.map((f) => `${f.label}(${f.entries.length})`).join(' '));
  app.stop();
  mock.close();
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
