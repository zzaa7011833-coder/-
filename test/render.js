'use strict';
// يبني صفحات HTML شكل تلجرام من نفس رسائل البوت اللي اتسجلت في السيناريو
const fs = require('node:fs');
const path = require('node:path');
const T = require('../lib/texts');

const SRC = '/tmp/pb-test/frames.json';
const OUT = '/tmp/pb-render';
const EMOJI = '/tmp/emoji';

const MAP = {
  '👋': '1f44b', '🌅': '1f305', '☀️': '2600', '🌤️': '1f324', '🌇': '1f307',
  '🌙': '1f319', '🕌': '1f54c', '✅': '2705', '🕐': '1f550', '⏳': '23f3',
  '📋': '1f4cb', '🔑': '1f511', '➕': '2795', '🎉': '1f389', '🤍': '1f90d',
};

function emojify(html) {
  let out = html;
  for (const [ch, cp] of Object.entries(MAP)) {
    out = out.split(ch).join(`<img class="e" src="file://${EMOJI}/${cp}.png" alt="">`);
  }
  return out;
}

function body(html) {
  return emojify(html).replace(/\n/g, '<br>');
}

function bubble(item) {
  const dir = item.out ? 'out' : 'in';
  const kb = item.keyboard && item.keyboard.length
    ? `<div class="kb">${item.keyboard.map((row) => `<div class="kbrow">${row.map((b) => `<div class="kbbtn">${body(b.text)}</div>`).join('')}</div>`).join('')}</div>`
    : '';
  return `<div class="row ${dir}"><div class="bubble ${kb ? 'has-kb' : ''}"><span dir="auto">${body(item.text)}</span>${kb}</div></div>`;
}

function page(title, items, caption) {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${title}</title>
<style>
  html,body{margin:0;padding:0;background:#0a0e13}
  body{width:390px;font-family:"Noto Sans Arabic","DejaVu Sans",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
  .phone{width:390px;height:844px;display:flex;flex-direction:column;overflow:hidden;background:#0e1621;color:#fff;position:relative}
  .top{flex:0 0 58px;background:#17212b;display:flex;align-items:center;gap:10px;padding:0 12px;box-shadow:0 1px 0 #0b131b}
  .back{font-size:20px;color:#708499;width:16px}
  .ava{width:38px;height:38px;border-radius:50%;background:linear-gradient(135deg,#2b5278,#3f7fae);display:grid;place-items:center;font-size:19px}
  .ava img.e{width:22px;height:22px}
  .who{display:flex;flex-direction:column;line-height:1.15}
  .who b{font-size:16px;font-weight:600}
  .who span{font-size:12.5px;color:#708499}
  .chat{flex:1;display:flex;flex-direction:column;justify-content:flex-end;padding:8px 8px 6px;gap:3px;
    background-color:#0e1621;
    background-image:radial-gradient(circle at 18% 12%, rgba(90,140,190,.07), transparent 42%),
                     radial-gradient(circle at 82% 88%, rgba(90,140,190,.05), transparent 45%)}
  .chip{align-self:center;background:rgba(24,37,51,.9);color:#93a5b8;font-size:11.5px;padding:3px 10px;border-radius:11px;margin-bottom:6px}
  .row{display:flex;padding:1px 2px}
  .row.in{justify-content:flex-start}
  .row.out{justify-content:flex-end}
  .bubble{max-width:315px;padding:7px 10px 8px;border-radius:13px;font-size:14.5px;line-height:1.55;word-break:break-word;position:relative}
  .in .bubble{background:#182533;border-top-right-radius:4px}
  .out .bubble{background:#2b5278;border-top-left-radius:4px}
  .bubble.has-kb{padding-bottom:0;overflow:hidden;border-radius:13px}
  .b{font-weight:600}
  code{font-family:"DejaVu Sans Mono",monospace;background:rgba(255,255,255,.07);padding:0 4px;border-radius:4px;font-size:12.5px;letter-spacing:.5px}
  img.e{width:16px;height:16px;vertical-align:-3px;margin:0 1px;unicode-bidi:isolate;direction:ltr}
  .kb{margin:7px -10px 0;background:#101921;display:flex;flex-direction:column;gap:1px}
  .kbrow{display:flex;gap:1px}
  .kbbtn{flex:1;background:#202b36;color:#64b5ef;font-size:14px;padding:9px 4px;text-align:center;font-weight:500}
  .kbbtn img.e{width:15px;height:15px;vertical-align:-2px}
  .inputbar{flex:0 0 46px;background:#17212b;display:flex;align-items:center;gap:8px;padding:0 10px}
  .field{flex:1;height:32px;border-radius:16px;background:#242f3d;color:#708499;font-size:14px;display:flex;align-items:center;padding:0 12px}
  .mic{width:30px;height:30px;border-radius:50%;background:#242f3d}
  .caption{width:390px;box-sizing:border-box;padding:9px 12px 12px;font-size:11px;color:#5b6b7c;background:#0a0e13;text-align:center;line-height:1.5}
</style></head><body>
<div class="phone">
  <div class="top">
    <div class="ava">${emojify("🕌")}</div>
    <div class="who"><b>بوت الصلاة</b><span>بوت</span></div>
  </div>
  <div class="chat">
    <div class="chip">اليوم</div>
    ${items.map(bubble).join('\n')}
  </div>
  <div class="inputbar"><div class="mic"></div><div class="field">رسالة</div></div>
</div>
<div class="caption">${caption}</div>
</body></html>`;
}

function main() {
  const data = JSON.parse(fs.readFileSync(SRC, 'utf8'));
  const meta = data.meta || {};
  const byLabel = {};
  for (const f of data.frames) {
    byLabel[f.label] = f.entries.filter((e) => e.method === 'sendMessage' || e.method === 'editMessageText');
  }
  const pick = (label, i) => {
    const e = byLabel[label][i];
    return {
      text: e.params.text,
      keyboard: (e.params.reply_markup && e.params.reply_markup.inline_keyboard) || null,
    };
  };

  const screens = [
    {
      file: '01-start',
      items: [pick('welcome', 0), { out: true, text: '➕ إنشاء مجموعة' }, pick('created', 0)],
      caption: 'أول ما يفتح البوت: كود مجموعة أو مجموعة جديدة، وخد الكود',
    },
    {
      file: '02-card',
      items: [pick('created', 1)],
      caption: 'مواقيت النهارده في القاهرة + أزرار التسجيل',
    },
    {
      file: '03-join',
      items: [
        { out: true, text: '🔑 عندي كود' },
        pick('ask-code', 0),
        { out: true, text: meta.code || '' },
        pick('joined', 0),
      ],
      caption: 'الدخول بكود المجموعة من حساب تاني',
    },
    {
      file: '04-prompts',
      items: [pick('dhuhr-prompt', 0), pick('asr-prompt', 0)],
      caption: 'بعد كل صلاة البوت بيسأل كل واحد في المجموعة',
    },
    {
      file: '05-prayed',
      items: [pick('asr-prompt', 0), pick('prayed', 0)],
      caption: 'دوسة واحدة: التسجيل والعدّاد',
    },
    {
      file: '06-nudge',
      items: [pick('nudge', 0), pick('prayed2', 0)],
      caption: 'تنبيه قبل ما يخرج الوقت، مش بعده',
    },
    {
      file: '07-eod',
      items: [pick('eod', 0)],
      caption: 'ملخص آخر اليوم: عدّاد الشخص وسلسلته ولوحة المجموعة',
    },
    {
      file: '08-board',
      items: [{ out: true, text: '/board' }, pick('board', 0)],
      caption: 'لوحة المجموعة: كل واحد شايف يوم التاني',
    },
    {
      file: '09-complete',
      items: [
        { in: true, text: T.prayerPrompt(T.byKey.isha, '6:29 م', '5:18 ص') },
        { in: true, text: T.fillTemplate(T.NOTICE_DEFAULTS.completeText, { name: 'زياد', streak: T.streakWords(7) }) },
      ],
      caption: 'لما حد يخلّص الخمسة: رسالة قصيرة لكل المجموعة، والنص بيتعدّل من التطبيق',
    },
    {
      file: '11-notification',
      items: [
        { in: true, text: T.prayerPrompt(T.byKey.maghrib, '5:06 م', '6:29 م', { inApp: true }), keyboard: [[{ text: 'افتح التطبيق' }]] },
        { in: true, text: T.nudge(T.byKey.maghrib, 25, '6:29 م', { inApp: true }), keyboard: [[{ text: 'افتح التطبيق' }]] },
      ],
      caption: 'تنبيه الصلاة والتنبيه اللي قبله: مفيش حاجة بتتطلب دوسة في الشات، والزرار بيفتح الموقع على نفس الصلاة',
    },
    {
      file: '10-missed',
      items: [
        { in: true, text: T.prayerPrompt(T.byKey.asr, '2:47 م', '5:06 م') },
        { in: true, text: T.fillTemplate(T.NOTICE_DEFAULTS.missText, { name: 'أحمد', prayer: 'العصر' }) },
      ],
      caption: 'لما تعدي المهلة من غير تسجيل: بتنادي عليه بالاسم من غير عتاب',
    },
  ];

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const s of screens) {
    fs.writeFileSync(path.join(OUT, `${s.file}.html`), page(s.file, s.items, s.caption));
  }
  console.log('screens:', screens.map((s) => s.file).join(' '));
}

main();
