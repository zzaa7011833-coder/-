'use strict';
// أكتر من مجموعة للشخص + رسالة أرقام الموقع اليومية للمالك
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../lib/app');
const { buildState, doAction } = require('../lib/api');
const { normalize } = require('../lib/store');
const Stats = require('../lib/stats');
const { tick } = require('../lib/scheduler');
const { handleMessage } = require('../lib/handlers');
const { epochForLocal, dateKeyInZone } = require('../lib/prayer');

let pass = 0; let fail = 0;
function check(c, m) { if (c) { pass += 1; console.log('PASS', m); } else { fail += 1; console.log('FAIL', m); } }

(async () => {
  // ١) الترقية: مستخدم عنده group بس بيتحول لقائمة
  const migrated = normalize({
    groups: { AAAA: { code: 'AAAA', members: ['1'], adminId: '1' } },
    users: { '1': { id: '1', name: 'زياد', group: 'AAAA' } },
  });
  check(Array.isArray(migrated.users['1'].groups) && migrated.users['1'].groups[0] === 'AAAA', 'المستخدم القديم بقى عنده قائمة فيها مجموعته');
  check(migrated.users['1'].group === 'AAAA', 'ومجموعته النشطة زي ما هي');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salah-grp-'));
  let clock = new Date('2026-03-10T09:00:00+02:00').getTime();
  const app = createApp({ token: 'T', dbPath: path.join(dir, 'db.json'), tickSeconds: 3600, publicUrl: 'https://x', webOnly: true, now: () => new Date(clock) });
  app.db.data.users['1'] = { id: '1', name: 'زياد', group: 'AAAA', groups: ['AAAA'], awaiting: null, joinedAt: clock };
  app.db.data.groups['AAAA'] = { code: 'AAAA', name: 'جروب العيلة', adminId: '1', createdAt: clock, members: ['1'] };
  app.db.data.groups['BBBB'] = { code: 'BBBB', name: 'جروب الصحاب', adminId: '9', createdAt: clock, members: ['9'] };
  app.db.data.users['9'] = { id: '9', name: 'مريم', group: 'BBBB', groups: ['BBBB'], awaiting: null, joinedAt: clock };
  app.db.save();

  // ٢) الانضمام لمجموعة تانية من غير ما يسيب الأولى
  let r = await doAction(app, '1', 'join', { code: 'BBBB' });
  check(r.ok === true, 'انضم لمجموعة تانية');
  const st = buildState(app, '1');
  check(st.groups.length === 2, 'عنده مجموعتين');
  check(st.group.code === 'BBBB', 'النشطة بقت الجديدة');
  check(app.db.data.groups['AAAA'].adminId === '1', 'إدارته لمجموعته القديمة زي ما هي');
  check(app.db.data.groups['AAAA'].members.includes('1'), 'ولسه عضو فيها');

  // ٣) التبديل
  r = await doAction(app, '1', 'switch', { code: 'AAAA' });
  check(r.ok === true && buildState(app, '1').group.code === 'AAAA', 'التبديل رجّعه للمجموعة الأولى');
  r = await doAction(app, '1', 'switch', { code: 'ZZZZ' });
  check(r.ok === false && r.error === 'bad-group', 'مينفعش يبدّل لمجموعة مش فيها');

  // ٤) الخروج من النشطة بس
  await doAction(app, '1', 'switch', { code: 'BBBB' });
  r = await doAction(app, '1', 'leave', {});
  const st2 = buildState(app, '1');
  check(r.ok === true && st2.group.code === 'AAAA', 'بعد الخروج رجع للمجموعة التانية');
  check(!app.db.data.groups['BBBB'].members.includes('1'), 'خرج من اللي كان فيها');
  check(app.db.data.groups['AAAA'].members.includes('1'), 'ولسه في الأولى');
  check(app.db.data.groups['BBBB'].adminId === '9', 'إدارة المجموعة التانية ما اتغيّرتش');

  // ٥) أرقام الموقع
  const today = app.dateKey(new Date(clock));
  const y = dateKeyInZone(clock - 86400000, 'Africa/Cairo');
  app.db.data.stats = { opens: 50, days: { [today]: 20, [y]: 5 }, lastAt: clock };
  app.db.data.marks = { AAAA: { [today]: { '1': { fajr: { at: 1, state: 'prayed' } } } } };
  app.db.data.owner = { id: '9' };
  app.db.save();
  const s = Stats.collect(app, today);
  check(s.opensToday === 20 && s.opensTotal === 50 && s.users === 2 && s.groups === 2 && s.activeToday === 1, 'الأرقام الخمسة صح');
  const msg = Stats.message(app, today);
  check(['فتحة النهارده', 'إجمالي الفتحات', 'مستخدمين مسجلين', 'مجموعات', 'سجّلوا صلاة واحدة على الأقل النهارده'].every((k) => msg.includes(k)), 'الرسالة فيها الخمسة');
  check(['الفجر', 'الظهر', 'العصر', 'المغرب', 'العشاء'].every((k) => msg.includes(k)), 'والخمس صلوات بأسمائها');
  check((msg.match(/لسه/g) || []).length >= 1, 'الصلاة اللي مفيش فيها بيانات مكتوب جنبها «لسه»');
  check(msg.includes('أعلى') && msg.includes('%'), 'في سطر بيشرح الفرق الكبير');
  check(!msg.includes('زياد') && !msg.includes('مريم'), 'مفيش أسماء في الرسالة');

  // ٦) /stats: المالك بس، وعلى الخاص، ومفيش رسالة تلقائية
  const sent = [];
  app.tg = { sendMessage: async (chatId, text) => { sent.push({ chatId, text }); return { ok: true }; } };

  await handleMessage(app, { text: '/stats', chat: { id: 9, type: 'private' }, from: { id: 9, first_name: 'مريم' } });
  check(sent.length === 1 && sent[0].text.includes('أرقام الموقع'), '/stats بيرد للمالك بالأرقام');
  check(String(sent[0].chatId) === '9', 'الرد بيروح على الخاص بتاعها بس');
  check(['فتحة النهارده', 'إجمالي الفتحات', 'مستخدمين مسجلين', 'مجموعات', 'سجّلوا صلاة واحدة على الأقل النهارده'].every((k) => sent[0].text.includes(k)), 'الرد فيه الخمسة');
  check(['الفجر', 'الظهر', 'العصر', 'المغرب', 'العشاء'].every((k) => sent[0].text.includes(k)), 'والرد فيه الخمس صلوات بأسمائها');

  sent.length = 0;
  await handleMessage(app, { text: '/stats', chat: { id: 1, type: 'private' }, from: { id: 1, first_name: 'زياد' } });
  check(sent.length === 1 && sent[0].text.includes('صاحب البوت'), 'غير المالك بيترفض');

  sent.length = 0;
  clock = epochForLocal(today, 22, 1, 'Africa/Cairo');
  await tick(app);
  check(!sent.some((m) => m.text && m.text.includes('أرقام الموقع')), 'مفيش رسالة أرقام تلقائية');

  console.log(`\n${pass} pass / ${fail} fail`);
  process.exit(fail ? 1 : 0);
})();
