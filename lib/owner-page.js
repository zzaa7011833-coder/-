'use strict';

// صفحة المالك: أرقام مجمّعة بس، مفيش أسماء ولا تفاصيل حد.
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function shell(title, body) {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#05060c">
<title>${esc(title)}</title>
<link rel="stylesheet" href="/styles.css">
<style>
  body{min-height:100vh;background:#05060c}
  .owner{max-width:520px;margin:0 auto;padding:28px 18px 60px;position:relative;z-index:2}
  .owner h1{font-size:22px;font-weight:800;margin:6px 0 4px}
  .owner .sub{color:#8b8fa8;font-size:12.5px;margin-bottom:18px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .stat{padding:16px 14px;border-radius:18px;border:1px solid rgba(255,255,255,.09);
    background:linear-gradient(180deg,rgba(23,27,48,.72),rgba(11,14,26,.78))}
  .stat b{display:block;font-size:26px;font-weight:800;letter-spacing:-.5px}
  .stat span{display:block;font-size:12.5px;color:#c9cbe0;margin-top:2px}
  .stat i{display:block;font-style:normal;font-size:11px;color:#7e8299;margin-top:6px;line-height:1.5}
  .wide{grid-column:1 / -1}
  .note{font-size:11.5px;color:#7e8299;margin-top:16px;line-height:1.7}
  .sect{font-size:12px;font-weight:700;color:#b9a9ff;letter-spacing:.02em;margin:22px 4px 10px}
  .prow{display:flex;align-items:center;gap:10px;padding:13px 15px;border-radius:16px;margin-bottom:8px;
    border:1px solid rgba(255,255,255,.09);background:linear-gradient(180deg,rgba(23,27,48,.72),rgba(11,14,26,.78))}
  .prow .nm{font-size:15px;font-weight:700}
  .prow .d{margin-inline-start:auto;font-size:12.5px;color:#c9cbe0;text-align:left}
  .prow .d b{font-size:16px;color:#fff}
  .prow .d i{display:block;font-style:normal;font-size:11px;color:#7e8299;margin-top:2px}
  .prow.off{opacity:.55}
  .prow.off .d{color:#7e8299}
  .back{display:inline-block;margin-top:18px;font-size:12.5px;color:#b9a9ff;text-decoration:none}
</style>
</head>
<body>
<div class="sky"><span class="blob b1"></span><span class="blob b2"></span><span class="blob b3"></span><span class="grain"></span></div>
<main class="owner">${body}</main>
</body>
</html>`;
}

function statsPage({ stats, groups, users, activeToday, todayLabel, cityName, prayers }) {
  const rows = (prayers || []).map((p) => {
    const on = p.count > 0;
    const detail = on
      ? `<b>${p.count}</b> من الأعضاء سجّلوها${p.qada ? `<i>منهم ${p.qada} قضاء</i>` : ''}<i>آخر واحد ${esc(p.lastLabel)}</i>`
      : 'لسه';
    return `<div class="prow ${on ? '' : 'off'}"><span class="nm">${esc(p.name)}</span><span class="d">${detail}</span></div>`;
  }).join('');

  const body = `
    <h1>لوحة الموقع</h1>
    <div class="sub">${esc(todayLabel)} · ${esc(cityName)}</div>

    <div class="sect">الصلوات النهارده</div>
    ${rows || '<div class="prow off"><span class="nm">لسه</span></div>'}

    <div class="sect">أرقام الموقع</div>
    <div class="grid">
      <div class="stat"><b class="num">${stats.opensToday}</b><span>فتحة النهارده</span><i>مرات فتح الصفحة، حتى من غير دخول</i></div>
      <div class="stat"><b class="num">${stats.opensTotal}</b><span>إجمالي الفتحات</span><i>من أول ما العدّاد اشتغل</i></div>
      <div class="stat"><b class="num">${users}</b><span>مستخدم مسجّل</span><i>أي حد دخل البوت أو الموقع مرة</i></div>
      <div class="stat"><b class="num">${groups}</b><span>مجموعة</span><i>كل مجموعة بكودها</i></div>
      <div class="stat wide"><b class="num">${activeToday}</b><span>سجّلوا صلاة النهارده</span><i>عدد المستخدمين اللي عندهم صلاة واحدة على الأقل مسجّلة النهارده، من غير أسماء</i></div>
    </div>
    <div class="note">الأرقام دي مجمّعة بس: مفيش أسماء ولا تفاصيل عن حد. الفتحات بتتعدّ من المتصفح نفسه، فلو حد فتح الصفحة عشر مرات بتتحسب عشر مرات.</div>
    <a class="back" href="/">رجع للتطبيق</a>`;
  return shell('لوحة الموقع · صلاتي', body);
}

function lockedPage(message) {
  return shell('صلاتي', `
    <h1>مش مسموح</h1>
    <div class="sub">${esc(message)}</div>
    <a class="back" href="/">رجع للتطبيق</a>`);
}

module.exports = { statsPage, lockedPage };
