'use strict';
// الكلمة قبل أول مجموعة: بتتعرض مرة واحدة، ومفيش إنشاء ولا دخول قبل الموافقة
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../lib/app');
const { buildState, doAction } = require('../lib/api');
const { handleMessage, handleCallback } = require('../lib/handlers');
const T = require('../lib/texts');

let pass = 0; let fail = 0;
function check(c, m) { if (c) { pass += 1; console.log('PASS', m); } else { fail += 1; console.log('FAIL', m); } }

const EXPECTED = 'إحنا جايين هنا عشان نفوّق بعض ونلحق بعض، مش عشان نعاير بعض. لو شفت إن صاحبك فوّت صلاة، فوّقه والحقه — مش تعايره بيها.❤️❤️';

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salah-pledge-'));
  const clock = new Date('2026-03-10T09:00:00+02:00').getTime();
  const app = createApp({ token: 'T', dbPath: path.join(dir, 'db.json'), tickSeconds: 3600, publicUrl: 'https://x', webOnly: true, now: () => new Date(clock) });
  app.db.data.users['1'] = { id: '1', name: 'زياد', group: 'AAAA', groups: ['AAAA'], awaiting: null, joinedAt: clock };
  app.db.data.groups['AAAA'] = { code: 'AAAA', name: 'جروب العيلة', adminId: '1', createdAt: clock, members: ['1'] };
  app.db.save();
  app.db.data.users['5'] = { id: '5', name: 'سارة', awaiting: null, joinedAt: clock };

  // ١) النص بالحرف
  check(T.pledgeText() === EXPECTED, 'النص زي ما هو بالحرف، والقلبين في آخر السطر');

  // ٢) الموقع: مفيش دخول ولا إنشاء قبل الموافقة
  let r = await doAction(app, '5', 'join', { code: 'AAAA' });
  check(r.ok === false && r.error === 'pledge', 'الموقع: الانضمام مرفوض قبل الموافقة');
  r = await doAction(app, '5', 'create', { name: 'مجموعة سارة' });
  check(r.ok === false && r.error === 'pledge', 'الموقع: الإنشاء مرفوض قبل الموافقة');
  check(!app.db.data.users['5'].group, 'ومفيش مجموعة اتعملت');

  // ٣) الموافقة بتفتح الطريق
  r = await doAction(app, '5', 'pledge', {});
  check(r.ok === true, 'الموقع: الموافقة بتتسجل');
  r = await doAction(app, '5', 'join', { code: 'AAAA' });
  check(r.ok === true, 'وبعدها الانضمام شغال');
  check(buildState(app, '5').me.pledge === true, 'والحالة بتبيّن إنه وافق');

  // ٤) مرة واحدة بس: مش بتتعرض تاني
  const st = buildState(app, '5');
  check(!(!st.me.pledge && !st.group), 'اللي في مجموعة مش هيتعرضله تاني');

  // ٥) اللي عنده مجموعة أصلاً مش بيتعرضله
  const st1 = buildState(app, '1');
  check(st1.me.pledge === false && st1.group, 'عضو قديم: عنده مجموعة، فمش محتاج كلمة');
  r = await doAction(app, '1', 'create', { name: 'تانية' });
  check(r.ok === false && r.error === 'already', 'وعضو قديم يقدر يكمل عادي من غير كلمة');

  // ٦) البوت: create بيعرض الكلمة الأول
  const sent = [];
  app.tg = { sendMessage: async (chatId, text) => { sent.push({ chatId: String(chatId), text }); return { ok: true, result: { message_id: 1 } }; }, answerCallbackQuery: async () => ({ ok: true }), editMessageText: async () => ({ ok: true }) };
  app.db.data.users['6'] = { id: '6', name: 'أحمد', awaiting: null, joinedAt: clock };
  const cq = (id, data) => ({ id: 'c1', data, from: { id, first_name: 'x' }, message: { message_id: 1, chat: { id } } });
  await handleCallback(app, cq(6, 'create'));
  check(sent.some((m) => m.text === EXPECTED), 'البوت: الكلمة بنصّها قبل الإنشاء');
  check(!app.db.data.users['6'].group, 'البوت: مفيش مجموعة قبل الموافقة');
  await handleCallback(app, cq(6, 'pledge:create'));
  check(!!app.db.data.users['6'].group, 'البوت: بعد الموافقة اتعملت مجموعة');

  // ٧) البوت: الدخول بكود بيعرض الكلمة الأول
  sent.length = 0;
  app.db.data.users['7'] = { id: '7', name: 'منى', awaiting: null, joinedAt: clock };
  await handleMessage(app, { text: 'AAAA', chat: { id: 7, type: 'private' }, from: { id: 7, first_name: 'منى' } });
  check(sent.some((m) => m.text === EXPECTED), 'البوت: الكلمة قبل الدخول بكود');
  check(!app.db.data.users['7'].group, 'البوت: مش داخل قبل الموافقة');
  await handleCallback(app, cq(7, 'pledge:join'));
  check(app.db.data.users['7'].group === 'AAAA', 'البوت: بعد الموافقة دخل');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
