'use strict';
// القسم قبل التسجيل: مفيش صلاة بتتحسب غير بعد تأكيد، على الموقع وفي البوت
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../lib/app');
const { buildState, doAction } = require('../lib/api');
const { handleCallback } = require('../lib/handlers');
const L = require('../lib/logic');

let pass = 0; let fail = 0;
function check(c, m) { if (c) { pass += 1; console.log('PASS', m); } else { fail += 1; console.log('FAIL', m); } }

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salah-oath-'));
  let clock = new Date('2026-03-10T15:00:00+02:00').getTime();
  const app = createApp({ token: 'T', dbPath: path.join(dir, 'db.json'), tickSeconds: 3600, publicUrl: 'https://x', webOnly: true, now: () => new Date(clock) });
  const today = app.dateKey(app.now());
  const t = app.timesFor(today).times;
  app.db.data.users['1'] = { id: '1', name: 'زياد', group: 'AAAA', groups: ['AAAA'], awaiting: null, joinedAt: clock };
  app.db.data.groups['AAAA'] = { code: 'AAAA', name: 'جروب', adminId: '1', createdAt: clock, members: ['1'] };
  app.db.save();

  // ١) الموقع: تسجيل من غير تأكيد مرفوض ومش بيتحسب
  clock = t.asr + 10 * 60000;
  let r = await doAction(app, '1', 'mark', { key: 'asr' });
  check(r.ok === false && r.error === 'confirm', 'الموقع: تسجيل من غير تأكيد مرفوض');
  check(!L.isPrayed(app, 'AAAA', today, '1', 'asr'), 'ومفيش حاجة اتسجلت');
  check(buildState(app, '1').today.count === 0, 'والعدّ لسه صفر');

  // ٢) الموقع: بعد التأكيد بيتحسب
  r = await doAction(app, '1', 'mark', { key: 'asr', confirm: true });
  check(r.ok === true, 'الموقع: بعد التأكيد اتسجل');
  check(buildState(app, '1').today.count === 1, 'والعدّ بقى واحد');

  // ٣) إلغاء التسجيل مش محتاج تأكيد
  r = await doAction(app, '1', 'mark', { key: 'asr', on: false });
  check(r.ok === true && !L.isPrayed(app, 'AAAA', today, '1', 'asr'), 'إلغاء التسجيل شغال من غير تأكيد');

  // ٤) البوت: الزرار بيسأل القسم الأول
  const sent = [];
  const edits = [];
  app.tg = {
    sendMessage: async (chatId, text, extra) => { sent.push({ chatId: String(chatId), text, extra }); return { ok: true, result: { message_id: 900 + sent.length } }; },
    editMessageText: async (chatId, id, text, extra) => { edits.push({ chatId: String(chatId), id, text, extra }); return { ok: true }; },
    answerCallbackQuery: async () => ({ ok: true }),
  };
  const cq = (data, messageId) => ({ id: 'c1', data, from: { id: 1, first_name: 'زياد' }, message: { message_id: messageId || 500, chat: { id: 1 } } });

  await handleCallback(app, cq('pray:dhuhr'));
  const oath = sent.find((m) => /والله شاهد/.test(m.text));
  check(!!oath, 'البوت: الزرار بيبعت القسم');
  check(oath.text === 'صليت الظهر والله شاهد على ما أقول', 'نص القسم بالحرف');
  const btns = oath.extra.reply_markup.inline_keyboard[0].map((b) => b.callback_data);
  check(btns.includes('prayok:dhuhr') && btns.includes('prayno:dhuhr'), 'فيه زرار تأكيد وزرار رفض');
  check(!L.isPrayed(app, 'AAAA', today, '1', 'dhuhr'), 'البوت: لسه مفيش تسجيل قبل التأكيد');

  // ٥) الرفض: مفيش تسجيل
  await handleCallback(app, cq('prayno:dhuhr'));
  check(!L.isPrayed(app, 'AAAA', today, '1', 'dhuhr'), 'البوت: الرفض مش بيسجّل');
  check(edits.some((e) => /مش هتتسجل/.test(e.text)), 'ورسالة القسم بتتغيّر لرسالة رفض');

  // ٦) التأكيد: بيتسجل
  await handleCallback(app, cq('prayok:dhuhr'));
  check(L.isPrayed(app, 'AAAA', today, '1', 'dhuhr'), 'البوت: التأكيد بيسجّل');
  check(buildState(app, '1').today.count === 1, 'والعدّ اتحدّث');

  // ٧) نفس الصلاة مرتين: مفيش رسالة تانية، بيستخدم اللي موجودة
  sent.length = 0;
  edits.length = 0;
  await handleCallback(app, cq('pray:maghrib'));
  const firstMaghrib = sent.filter((m) => /والله شاهد/.test(m.text)).length;
  await handleCallback(app, cq('pray:maghrib'));
  const secondMaghrib = sent.filter((m) => /والله شاهد/.test(m.text)).length;
  check(firstMaghrib === 1 && secondMaghrib === 1, 'ضغطتين على نفس الصلاة = رسالة تأكيد واحدة');
  check(edits.some((e) => /والله شاهد/.test(e.text)), 'وبيرجّع رسالة التأكيد اللي موجودة');

  // ٧ب) قسم مختلف لكل صلاة
  sent.length = 0;
  await handleCallback(app, cq('pray:fajr'));
  check(sent.some((m) => m.text === 'صليت الفجر والله شاهد على ما أقول'), 'القسم بيذكر اسم الصلاة الصح');

  // ٨) القضاء مش اتغيّر: تسجيل متأخر لسه بيروح قضاء زي الأول
  clock = t.maghrib + 5 * 60000;
  r = await doAction(app, '1', 'mark', { key: 'asr', confirm: true });
  check(r.ok === true && r.late === true, 'القضاء زي ما هو');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
