'use strict';
// أي حد جديد: يبعت كود المجموعة كرسالة عادية، يدخل، يظهر في اللوحة
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../lib/app');
const { buildState } = require('../lib/api');
const { handleMessage, handleCallback } = require('../lib/handlers');

let pass = 0; let fail = 0;
function check(c, m) { if (c) { pass += 1; console.log('PASS', m); } else { fail += 1; console.log('FAIL', m); } }

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salah-join-'));
  const clock = new Date('2026-03-10T09:00:00+02:00').getTime();
  const app = createApp({ token: 'T', dbPath: path.join(dir, 'db.json'), tickSeconds: 3600, publicUrl: 'https://x', webOnly: true, now: () => new Date(clock) });
  app.db.data.users['1'] = { id: '1', name: 'زياد', group: 'AAAA', groups: ['AAAA'], awaiting: null, joinedAt: clock };
  app.db.data.groups['AAAA'] = { code: 'AAAA', name: 'جروب العيلة', adminId: '1', createdAt: clock, members: ['1'] };
  app.db.save();

  const sent = [];
  app.tg = { sendMessage: async (chatId, text) => { sent.push({ chatId: String(chatId), text }); return { ok: true, result: { message_id: 1 } }; }, answerCallbackQuery: async () => ({ ok: true }), editMessageText: async () => ({ ok: true }) };
  const from = { id: 222, first_name: 'أحمد' };

  // ١) /start لحد جديد: رسالة التطبيق + سطر الكود
  await handleMessage(app, { text: '/start', chat: { id: 222, type: 'private' }, from });
  check(sent.some((m) => m.text.includes('ابعتهولي هنا')), '/start بيقول للجديد يبعت الكود');

  // ٢) يبعت الكود كرسالة عادية → البوت بيعرض الكلمة الأول
  sent.length = 0;
  await handleMessage(app, { text: 'aaaa', chat: { id: 222, type: 'private' }, from });
  check(sent.some((m) => m.text.includes('نفوّق بعض')), 'الكلمة بتتعرض قبل الدخول');
  check(!app.db.data.users['222'].group, 'ومش بيدخل قبل ما يوافق');

  // ٣) يوافق → يدخل
  sent.length = 0;
  await handleCallback(app, { id: 'c1', data: 'pledge:join', from: { id: 222, first_name: 'أحمد' }, message: { message_id: 1, chat: { id: 222 } } });
  const u = app.db.data.users['222'];
  check(u && u.group === 'AAAA', 'الكود كرسالة عادية بيدخّله');
  check(app.db.data.groups['AAAA'].members.includes('222'), 'بقى عضو في المجموعة');
  check(sent.some((m) => m.text.includes('دخلت «جروب العيلة»')), 'وصلته رسالة الدخول');

  // ٤) المدير عرف إن حد دخل
  check(sent.some((m) => m.chatId === '1' && m.text.includes('أحمد دخل المجموعة')), 'المدير اتبلّغ');

  // ٥) يظهر في اللوحة
  const st = buildState(app, '1');
  check(st.group.members.some((m) => m.id === '222' && m.name === 'أحمد'), 'ظهر في لوحة المجموعة');

  // ٦) كود مش موجود: مفيش دخول
  sent.length = 0;
  const from2 = { id: 333, first_name: 'سارة' };
  await handleMessage(app, { text: 'ZZZZ', chat: { id: 333, type: 'private' }, from: from2 });
  check(!app.db.data.users['333'] || !app.db.data.users['333'].group, 'كود مش موجود مش بيدخّل');

  // ٧) اللي عنده مجموعة مش بيتلخبط لو كتب كود مجموعة تانية من غير ما يطلب
  const before = app.db.data.users['1'].group;
  await handleMessage(app, { text: 'AAAA', chat: { id: 1, type: 'private' }, from: { id: 1, first_name: 'زياد' } });
  check(app.db.data.users['1'].group === before, 'صاحب المجموعة مش بيتنقل بكود عشوائي');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
