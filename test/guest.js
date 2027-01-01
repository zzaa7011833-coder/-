'use strict';
// وضع الضيف + الدخول من غير كود: توكن مرة واحدة، صالح ٥ دقايق، ومربوط بنفس المتصفح
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../lib/app');
const { guestState } = require('../lib/api');
const Login = require('../lib/login');

let pass = 0; let fail = 0;
function check(c, m) { if (c) { pass += 1; console.log('PASS', m); } else { fail += 1; console.log('FAIL', m); } }

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salah-guest-'));
  let clock = new Date('2026-03-10T15:00:00+02:00').getTime();
  const app = createApp({ token: 'T', dbPath: path.join(dir, 'db.json'), tickSeconds: 3600, publicUrl: 'https://x', webOnly: true, now: () => new Date(clock) });

  // ١) حالة الضيف: مواقيت وشكل الشاشات، ومن غير أي بيانات حد
  const g = guestState(app, 'cairo');
  check(g.guest === true, 'الحالة معلّمة إنها ضيف');
  check(g.group === null && g.groups.length === 0, 'مفيش مجموعة ولا قوايم مجموعات');
  check(g.prayers.length === 5, 'خمس صلوات بأسمائهم');
  check(g.today.count === 0 && g.today.streak === 0, 'العدّاد صفر من غير تسجيل');
  check(!!g.today.next && !!g.today.next.name, 'فيه الصلاة الجاية ووقتها');
  check(g.week.length === 7 && g.week.every((r) => r.count === 0), 'أسبوع كامل فاضي');
  check(g.myPrayers.length === 0, 'السيرفر مش بيبعت آخر ٣٠ يوم — الواجهة بتحسبها من تسجيلات الجهاز');
  check(JSON.stringify(g).indexOf('"id":"1"') < 0 && Object.keys(g.me).length > 0, 'مفيش معرّفات ناس جوه الحالة');
  check(g.city === 'القاهرة', 'المدينة الافتراضية القاهرة');
  const g2 = guestState(app, 'alex');
  check(g2.city !== g.city && g2.today.times.fajr.at !== g.today.times.fajr.at, 'لو غيّر المدينة المواقيت بتتغير');

  // ٢) توكن الدخول: مرة واحدة ومربوط بالمتصفح اللي طلبه
  app.db.data.users['42'] = { id: '42', name: 'صاحب الحساب', group: null, groups: [], awaiting: null, joinedAt: clock };
  app.db.save();
  const bind = 'browser-a';
  const tok = Login.issueLink(app, bind);
  check(typeof tok === 'string' && tok.length > 10, 'التوكن اتطلع');
  check(Login.pollLink(app, tok, bind).status === 'pending', 'قبل ما يدوس Start: مستني');
  check(Login.pollLink(app, tok, 'browser-b').status === 'expired', 'متصفح تاني مش يقدر يستخدمه');
  check(Login.claimLink(app, tok, '42') === true, 'البوت اعتمده لصاحبه');
  const ok = Login.pollLink(app, tok, bind);
  check(ok.status === 'ok' && !!ok.token, 'الموقع خد جلسة');
  check(!!Login.userForToken(app, ok.token), 'الجلسة شغالة');
  check(Login.pollLink(app, tok, bind).status === 'expired', 'التوكن اتحرق — مش بيتستخدم تاني');

  // ٣) صلاحية قصيرة
  const tok2 = Login.issueLink(app, bind);
  clock += Login.LINK_TTL_MS + 1000;
  check(Login.pollLink(app, tok2, bind).status === 'expired', 'بعد ٥ دقايق التوكن بيخلص');
  check(Login.claimLink(app, tok2, '42') === false, 'وتوكن خلص مش بيتعمد');

  // ٤) اعتماد مرتين لنفس الشخص مقبول، ولشخص تاني مرفوض
  const tok3 = Login.issueLink(app, bind);
  check(Login.claimLink(app, tok3, '42') === true, 'أول اعتماد');
  check(Login.claimLink(app, tok3, '42') === true, 'نفس الشخص تاني: مقبول');
  check(Login.claimLink(app, tok3, '99') === false, 'شخص تاني: مرفوض');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
