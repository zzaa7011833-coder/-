(() => {
  'use strict';

  let tg = (window.Telegram && window.Telegram.WebApp) || null;

  // مكتبة تلجرام بتتحمّل من نت خارجي؛ لو اتأخرت أو الشبكة قطعتها الصفحة لازم
  // تفضل شغالة، فبنحمّلها بعد ما نرسم وبمهلة قصيرة بدل ما نستناها في <head>.
  // تلجرام بتحط بيانات الفتح في اللينك نفسه (#tgWebAppData=...)، فبنقدر نبدأ
  // طلب البيانات من غير ما نستنى سكربت تلجرام ينزل. لو مش موجود بنستنى السكربت.
  function initDataFromHash() {
    try {
      const h = String(location.hash || '').replace(/^#/, '');
      if (!h) return '';
      const q = new URLSearchParams(h);
      const raw = q.get('tgWebAppData') || '';
      return /(^|&)user=/.test(raw) ? raw : '';
    } catch (_) { return ''; }
  }

  function loadTg(capMs) {
    if (window.Telegram && window.Telegram.WebApp) return Promise.resolve(window.Telegram.WebApp);
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearInterval(poll);
        clearTimeout(cap);
        resolve((window.Telegram && window.Telegram.WebApp) || null);
      };
      // سكربت تلجرام بقى في <head> فبيتنزّل من أول الصفحة، مش بعد app.js
      const tag = document.querySelector('script[src*="telegram-web-app.js"]');
      if (tag) {
        tag.addEventListener('load', done);
        tag.addEventListener('error', done);
      } else {
        const s = document.createElement('script');
        s.src = 'https://telegram.org/js/telegram-web-app.js';
        s.async = true;
        s.onload = done;
        s.onerror = done;
        document.head.appendChild(s);
      }
      const poll = setInterval(() => {
        if (window.Telegram && window.Telegram.WebApp) done();
      }, 40);
      const cap = setTimeout(done, capMs || 2500);
    });
  }
  const $ = (sel, root) => (root || document).querySelector(sel);
  const stage = $('#stage');
  const tabsEl = $('#tabs');
  const bootEl = $('#boot');
  const toastEl = $('#toast');

  const S = {
    data: null,
    screen: 'today',
    dev: null,
    skew: 0,
    busy: false,
    justDone: null,
    joinOpen: false,
    renameOpen: false,
    leaveOpen: false,
    noticeOpen: false,
    cityOpen: false,
    focusPrayer: null,
    guest: false,
    guestRaw: null,
    codeOpen: false,
    codeWhy: '',
    linkToken: null,
    linkUrl: '',
    linkWait: false,
    linkMsg: '',
    codeFallback: false,
    initData: '',
  };

  const ICONS = {
    today: '<svg viewBox="0 0 24 24"><path d="M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/><circle cx="12" cy="12" r="4"/></svg>',
    group: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><path d="M2.5 20c0-3.3 2.9-5.5 6.5-5.5s6.5 2.2 6.5 5.5"/><path d="M16 5.5a3 3 0 0 1 0 5.6M18 14.4c2.2.6 3.5 2.1 3.5 4.1"/></svg>',
    week: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>',
    qada: '<svg viewBox="0 0 24 24"><path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="8.2"/><path d="M4.5 4.5l2.2 2.2"/></svg>',
    me: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 20.5c0-3.8 3.4-6 7.5-6s7.5 2.2 7.5 6"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M4 12.5l5 5L20 6.5"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    lock: '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="9.5" rx="2.6"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5"/></svg>',
  };
  const P_ICON = {
    fajr: '<svg viewBox="0 0 24 24"><path d="M12 4v3M5.6 6.6l2 2M18.4 6.6l-2 2M3 15h18M6 15a6 6 0 0 1 12 0"/><path d="M2 19h20"/></svg>',
    dhuhr: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    asr: '<svg viewBox="0 0 24 24"><circle cx="8" cy="9" r="3.2"/><path d="M8 3v1.6M2.6 9H4M4 4.6l1.2 1.2"/><path d="M11.5 14.5h7a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.3 1.6"/><path d="M2 19h20"/></svg>',
    maghrib: '<svg viewBox="0 0 24 24"><path d="M3 16h18M6.5 16a5.5 5.5 0 0 1 11 0"/><path d="M12 3v4M12 16v5M4 21l3-3M20 21l-3-3"/></svg>',
    isha: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a7 7 0 1 0 10.5 10.5z"/><path d="M17 4.5l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6L15 6.7l1.6-.6z"/></svg>',
  };
  const CROWN = '<svg viewBox="0 0 24 24"><path d="M4 17h16l1.2-9.4-5 3.4L12 5 7.8 11 2.8 7.6 4 17z" fill="currentColor"/></svg>';
  const FLAME = '<svg viewBox="0 0 24 24"><path d="M12 2.6c.7 2.5-.4 3.8-1.8 5.3C8.7 9.5 7.2 11.2 7.2 13.6A4.8 4.8 0 0 0 12 18.4a4.8 4.8 0 0 0 4.8-4.8c0-1.7-.7-2.9-1.6-4.1-.4.9-1 1.6-1.9 1.8.6-2.7.4-6-1.3-8.7z"/></svg>';
  // الأيام بالكلام بدل الكسر: «لسه» / «يوم واحد» / «يومين» / «٦ أيام» / «٢٣ يوم»
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const arNum = (n) => String(n).replace(/\d/g, (d) => AR_DIGITS[Number(d)]);
  function daysWord(n) {
    const k = Number(n) || 0;
    if (k <= 0) return 'لسه';
    if (k === 1) return 'يوم واحد';
    if (k === 2) return 'يومين';
    if (k <= 10) return `${arNum(k)} أيام`;
    return `${arNum(k)} يوم`;
  }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------------- api ---------------- */
  function qs(extra) {
    const parts = [];
    if (extra) parts.push(extra);
    if (S.dev) parts.push('dev=' + encodeURIComponent(S.dev));
    return parts.length ? `?${parts.join('&')}` : '';
  }
  async function api(path, body, extra) {
    const headers = { 'content-type': 'application/json' };
    const init = S.initData || (tg && tg.initData);
    if (init) headers['x-init-data'] = init;
    const res = await fetch(path + qs(extra), {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(Object.assign({ dev: S.dev }, body)) : undefined,
    });
    if (!res.ok) {
      const err = new Error('http ' + res.status);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  async function load() {
    const j = await api('/api/state');
    apply(j.state);
  }

  // الشبكة في ويب-فيو تلجرام بتقطع لحظة، فبنحاول تاني قبل ما نستسلم.
  // 401 معناه التوثيق اترفض، وده مش بيتحل بإعادة المحاولة.
  async function loadWithRetry() {
    let last = null;
    for (let i = 0; i < 3; i++) {
      try { return await load(); } catch (e) {
        last = e;
        if (e && e.status === 401) throw e;
        if (i < 2) await new Promise((r) => setTimeout(r, 400 + i * 700));
      }
    }
    throw last;
  }

  function apply(next) {
    S.data = next;
    S.skew = next.serverNow - Date.now();
    render();
  }

  /* ---------------- وضع الضيف: من غير حساب، والتسجيل على الجهاز ---------------- */
  const GKEY = 'salah.guest';
  function loadGuest() {
    try {
      const g = JSON.parse(localStorage.getItem(GKEY) || '{}');
      return g && typeof g === 'object' ? g : {};
    } catch (_) { return {}; }
  }
  function saveGuest(g) { try { localStorage.setItem(GKEY, JSON.stringify(g)); } catch (_) {} }
  function addDaysKey(key, n) {
    const [y, m, d] = String(key).split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
    dt.setUTCDate(dt.getUTCDate() + n);
    return dt.toISOString().slice(0, 10);
  }
  function guestStreak(marks, todayKey, prayers) {
    const complete = (k) => {
      const day = marks[k] || {};
      return prayers.length > 0 && prayers.every((p) => day[p.key]);
    };
    let k = todayKey;
    if (!complete(k)) k = addDaysKey(k, -1);
    let n = 0;
    while (complete(k)) { n += 1; k = addDaysKey(k, -1); }
    return n;
  }
  function guestLastLabel(dateKey, todayKey) {
    if (dateKey === todayKey) return 'النهارده';
    if (dateKey === addDaysKey(todayKey, -1)) return 'امبارح';
    const [, m, d] = dateKey.split('-').map(Number);
    return `${arNum(d)}/${arNum(m)}`;
  }
  // بنحسب كل الأرقام من تسجيلات الجهاز، عشان الشاشة تقول الحقيقة مش رقم من السيرفر
  function applyGuest(raw) {
    const st = raw || S.guestRaw;
    if (!st) return;
    const g = loadGuest();
    const marks = g.marks || {};
    const prayers = st.prayers || [];
    const todayKey = st.today.date;
    const tm = marks[todayKey] || {};
    st.today.marks = st.today.marks || {};
    st.today.states = st.today.states || {};
    let count = 0;
    for (const p of prayers) {
      const on = !!tm[p.key];
      st.today.marks[p.key] = on;
      st.today.states[p.key] = on ? 'prayed' : null;
      if (on) count += 1;
    }
    st.today.count = count;
    st.today.streak = guestStreak(marks, todayKey, prayers);
    (st.week || []).forEach((row) => {
      const rm = marks[row.date] || {};
      row.marks = {};
      let c = 0;
      for (const p of prayers) {
        const on = !!rm[p.key];
        row.marks[p.key] = on;
        if (on) c += 1;
      }
      row.count = c;
    });
    st.myPrayers = prayers.map((p) => {
      let n = 0;
      let last = '';
      for (let i = 0; i < 30; i += 1) {
        const k = addDaysKey(todayKey, -i);
        if ((marks[k] || {})[p.key]) { n += 1; if (!last) last = k; }
      }
      return { key: p.key, name: p.name, count: n, lastLabel: last ? guestLastLabel(last, todayKey) : '' };
    });
    S.guest = true;
    S.guestRaw = st;
    S.data = st;
    S.skew = st.serverNow - Date.now();
    render();
  }
  async function startGuest() {
    const g = loadGuest();
    const j = await api('/api/guest', null, g.city ? `city=${encodeURIComponent(g.city)}` : '');
    if (!j || !j.state) throw new Error('guest');
    applyGuest(j.state);
  }
  function guestMark(key, on) {
    if (!S.data) return;
    const g = loadGuest();
    const date = S.data.today.date;
    g.marks = g.marks || {};
    g.marks[date] = g.marks[date] || {};
    if (on) g.marks[date][key] = 1;
    else delete g.marks[date][key];
    saveGuest(g);
    applyGuest(S.guestRaw);
  }
  function guestCity(id) {
    const g = loadGuest();
    g.city = id;
    saveGuest(g);
    api('/api/guest', null, `city=${encodeURIComponent(id)}`)
      .then((j) => { if (j && j.state) applyGuest(j.state); })
      .catch(() => {});
  }
  function guestBanner() {
    if (!S.guest) return '';
    return `<div class="gbanner rise" style="--i:0">
      <span class="gbt">بتجرب من غير حساب · تسجيلك هنا على الجهاز ده بس</span>
      <button class="gbb" data-act="askcode">احفظ حسابي</button>
    </div>`;
  }
  function guestPanel(title, sub) {
    return `<div class="card gpanel rise">
      <div class="gpttl">${esc(title)}</div>
      <div class="gpsub">${esc(sub)}</div>
      <button class="btn btn-primary" data-act="askcode">افتح حسابك</button>
    </div>`;
  }

  /* ---------------- دخول: زرار تلجرام + الكود كبديل ---------------- */
  function codeEl() {
    let el = document.getElementById('codelogin');
    if (!el) {
      el = document.createElement('div');
      el.className = 'oath';
      el.id = 'codelogin';
      document.body.appendChild(el);
    }
    return el;
  }
  function closeCode() {
    const el = document.getElementById('codelogin');
    if (el) el.classList.remove('open');
    S.codeOpen = false;
    stopLinkPoll();
  }
  function renderCode() {
    const el = codeEl();
    const why = S.codeWhy || 'عشان نحفظ صلواتك ونربطك بمجموعتك';
    el.innerHTML = `
      <div class="oath-card wide codecard">
        <div class="cdttl">افتح حسابك</div>
        <div class="cdwhy">${esc(why)}</div>
        <button class="btn btn-primary" data-act="startlink">افتح تلجرام</button>
        ${S.linkWait ? `<div class="cdwait">
          <span class="cdspin"></span>
          <span>افتح تلجرام واضغط <b>Start</b> — الصفحة هتدخّلك لوحدها</span>
        </div>` : ''}
        ${S.linkMsg ? `<div class="cdmsg">${esc(S.linkMsg)}</div>` : ''}
        ${S.codeFallback ? `
          <div class="cdor">أو اكتب الكود</div>
          <input id="gcode" class="field" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="كود الدخول">
          <button class="btn btn-ghost" data-act="gcode">دخول بالكود</button>
          <div class="cdhint">ابعت /web للبوت وهيوصلك الكود</div>
        ` : `<button class="cdlink" data-act="codefallback">مش عارف تفتح تلجرام؟ استخدم الكود</button>`}
        <button class="cdskip" data-mclose="1">كمّل من غير حساب</button>
      </div>`;
    requestAnimationFrame(() => el.classList.add('open'));
  }
  function openCode(why) {
    S.codeWhy = why || '';
    S.codeOpen = true;
    S.linkWait = false;
    S.linkMsg = '';
    S.codeFallback = false;
    renderCode();
  }
  let linkTimer = null;
  function stopLinkPoll() {
    if (linkTimer) { clearTimeout(linkTimer); linkTimer = null; }
    S.linkWait = false;
  }
  async function startLink() {
    try {
      const j = await api('/api/login/link', {});
      if (!j || !j.ok) { S.linkMsg = 'مش عارف أفتح اللينك دلوقتي. جرّب الكود.'; S.codeFallback = true; renderCode(); return; }
      S.linkToken = j.token;
      S.linkUrl = j.url;
      S.linkWait = true;
      S.linkMsg = '';
      renderCode();
      try {
        if (tg && tg.openTelegramLink) tg.openTelegramLink(j.url);
        else window.open(j.url, '_blank');
      } catch (_) { window.open(j.url, '_blank'); }
      pollLink(Date.now() + Math.min(180000, (j.ttlSec || 300) * 1000));
    } catch (_) {
      S.linkMsg = 'النت قطع. جرّب تاني.';
      renderCode();
    }
  }
  function pollLink(until) {
    if (!S.linkToken || !S.linkWait) return;
    if (Date.now() > until) {
      S.linkWait = false;
      S.linkMsg = 'ما وصلش تأكيد. جرّب تاني، أو استخدم الكود.';
      S.codeFallback = true;
      renderCode();
      return;
    }
    linkTimer = setTimeout(async () => {
      if (!S.linkToken || !S.linkWait) return;
      try {
        const j = await api('/api/login/link', null, `token=${encodeURIComponent(S.linkToken)}`);
        if (j && j.ok && j.state) {
          stopLinkPoll();
          closeCode();
          S.guest = false;
          S.linkToken = null;
          apply(j.state);
          return;
        }
        if (j && j.status === 'expired') {
          S.linkWait = false;
          S.linkMsg = 'اللينك خلص. جرّب تاني، أو استخدم الكود.';
          S.codeFallback = true;
          renderCode();
          return;
        }
      } catch (_) { /* الشبكة لحظة، بنكمل */ }
      pollLink(until);
    }, 2000);
  }
  async function doCodeLogin() {
    const input = document.getElementById('gcode');
    const code = ((input && input.value) || '').replace(/\D/g, '');
    if (code.length < 6) { S.linkMsg = 'الكود ٦ أرقام'; renderCode(); return; }
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      if (!res.ok) { S.linkMsg = 'الكود غلط أو خلص. ابعت /web تاني.'; renderCode(); return; }
      const j = await res.json();
      stopLinkPoll();
      closeCode();
      S.guest = false;
      apply(j.state);
    } catch (_) { S.linkMsg = 'النت قطع، جرّب تاني'; renderCode(); }
  }

  /* ---------------- القسم قبل التسجيل ---------------- */
  let oathKey = null;
  function prayerNameOf(key) {
    const p = ((S.data && S.data.prayers) || []).find((x) => x.key === key);
    return p ? p.name : '';
  }
  function oathEl() {
    let el = document.getElementById('oath');
    if (!el) {
      el = document.createElement('div');
      el.id = 'oath';
      el.className = 'oath';
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-oath]');
        if (!b) { if (e.target === el) closeOath(); return; }
        if (b.dataset.oath === 'yes') confirmMark();
        else if (b.dataset.oath === 'agree') agreePledge();
        else closeOath();
      });
      document.body.appendChild(el);
    }
    return el;
  }
  function openOath(key) {
    oathKey = key;
    const el = oathEl();
    el.innerHTML = `
      <div class="oath-card">
        <div class="oath-ic">${ICONS.check}</div>
        <div class="oath-q">صليت ${esc(prayerNameOf(key))} والله شاهد على ما أقول</div>
        <button class="btn btn-primary" data-oath="yes">أيوه، صليت</button>
        <button class="btn btn-ghost" data-oath="no">لأ</button>
      </div>`;
    requestAnimationFrame(() => el.classList.add('open'));
  }
  function closeOath() {
    const el = document.getElementById('oath');
    if (el) el.classList.remove('open');
    oathKey = null;
  }
  /* ---------------- تفاصيل عضو ---------------- */
  function memberEl() {
    let el = document.getElementById('member');
    if (!el) {
      el = document.createElement('div');
      el.className = 'oath';
      el.id = 'member';
      document.body.appendChild(el);
    }
    return el;
  }
  function closeMember() {
    const el = document.getElementById('member');
    if (el) el.classList.remove('open');
  }
  async function openMember(id) {
    if (!id) return;
    const el = memberEl();
    el.innerHTML = '<div class="oath-card wide membercard"><div class="mloading">لحظة…</div></div>';
    requestAnimationFrame(() => el.classList.add('open'));
    let j = null;
    try { j = await api('/api/member', null, 'id=' + encodeURIComponent(id)); } catch (_) { j = null; }
    if (!j || !j.ok || !j.member) {
      el.innerHTML = `<div class="oath-card wide membercard">
        <div class="mloading">مش عارف أفتح التفاصيل دلوقتي</div>
        <button class="btn btn-ghost" data-mclose="1">تمام</button></div>`;
      return;
    }
    const m = j.member;
    el.innerHTML = `
      <div class="oath-card wide membercard">
        <div class="mhead">
          <span class="bav big">${esc(initials(m.name))}</span>
          <span class="mhmid">
            <span class="mname">${esc(m.name)}${m.me ? ' <span class="dim">(انت)</span>' : ''}</span>
            <span class="msub">${m.count === 5 ? 'خلّص الخمسة النهارده' : `<b class="num">${m.count}</b> من ٥ النهارده`}${m.streak ? ` · سلسلة <b class="num">${m.streak}</b>` : ''}</span>
          </span>
        </div>
        <div class="mlist">
          ${m.prayers.map((p) => `
            <div class="mrow ${p.marked ? 'on' : ''} ${p.state === 'qada' ? 'late' : ''}">
              <span class="mri">${P_ICON[p.key] || ''}</span>
              <span class="mrmid">
                <span class="mrn">${esc(p.name)}</span>
                <span class="mrt">${p.lastLabel ? 'آخر مرة: ' + esc(p.lastLabel) : 'مفيش تسجيل قبل كده'}</span>
              </span>
              <span class="mrv">${p.marked ? 'سجلتها' : (p.state === 'qada' ? 'قضاء' : 'لسه')}</span>
            </div>`).join('')}
        </div>
        <button class="btn btn-ghost" data-mclose="1">تمام</button>
      </div>`;
  }

  /* ---------------- الكلمة قبل أول مجموعة ---------------- */
  let pledgeNext = null;
  function needsPledge() {
    return !!(S.data && S.data.me && !S.data.me.pledge && !S.data.group);
  }
  function openPledge(next) {
    pledgeNext = next || null;
    const el = oathEl();
    // آخر كلمة مع القلبين لازم يفضلوا على سطر واحد، مش يتقسموا
    const full = String(S.data.pledgeText || '');
    const cut = full.lastIndexOf(' ');
    const head = cut > 0 ? full.slice(0, cut + 1) : '';
    const tail = cut > 0 ? full.slice(cut + 1) : full;
    el.innerHTML = `
      <div class="oath-card wide">
        <div class="oath-ic">${ICONS.check}</div>
        <div class="oath-q pledge-q">${esc(head)}<span class="nb">${esc(tail)}</span></div>
        <button class="btn btn-primary" data-oath="agree">تمام، موافق</button>
      </div>`;
    requestAnimationFrame(() => el.classList.add('open'));
  }
  async function agreePledge() {
    const next = pledgeNext;
    closeOath();
    await act('pledge', {});
    if (!next) return;
    if (next.type === 'create') await act('create', {});
    if (next.type === 'join') await act('join', { code: next.code });
  }

  async function confirmMark() {
    const key = oathKey;
    if (!key) return;
    closeOath();
    haptic('ok');
    if (S.guest) {
      S.justDone = key;
      guestMark(key, true);
      show('today', true);
      S.justDone = null;
      toast('اتسجلت — على الجهاز ده');
      return;
    }
    S.justDone = key;
    S.data.today.marks[key] = true;
    S.data.today.count = Object.values(S.data.today.marks).filter(Boolean).length;
    renderToday();
    show('today', true);
    await act('mark', { key, on: true, confirm: true });
    S.justDone = null;
  }

  async function act(type, payload) {
    if (S.busy) return;
    S.busy = true;
    try {
      const j = await api('/api/action', { type, payload: payload || {} });
      if (j.state) apply(j.state);
      if (j.ok === false) {
        const map = {
          'bad-code': 'الكود مش موجود',
          already: 'انت في مجموعة بالفعل',
          'not-admin': 'المدير بس',
          empty: 'اكتب اسم',
          confirm: 'أكّد الأول إنك صليت',
          pledge: 'وافق على الكلمة الأول',
        };
        toast(map[j.error] || 'حصلت مشكلة');
      }
      return j;
    } catch (e) {
      toast('النت فصل. جرب تاني');
    } finally {
      S.busy = false;
    }
  }

  /* ---------------- helpers ---------------- */
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }
  function haptic(kind) {
    try {
      if (!tg || !tg.HapticFeedback) return;
      if (kind === 'ok') tg.HapticFeedback.notificationOccurred('success');
      else tg.HapticFeedback.impactOccurred('light');
    } catch (_) {}
  }
  function now() { return Date.now() + S.skew; }
  function fmtLeft(ms) {
    if (ms < 0) ms = 0;
    const s = Math.floor(ms / 1000);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
  }
  const SHORT_DAY = { 'الأحد': 'أحد', 'الإثنين': 'تنين', 'الاثنين': 'تنين', 'الثلاثاء': 'تلات', 'الأربعاء': 'أربع', 'الخميس': 'خميس', 'الجمعة': 'جمعة', 'السبت': 'سبت' };
  function shortDay(w) { return SHORT_DAY[w] || String(w || '').slice(0, 4); }
  function initials(name) { return (name || '؟').trim().charAt(0); }
  function windowLabel(m) {
    if (!m) return '—';
    if (m < 60) return `${m} د`;
    if (m === 60) return 'ساعة';
    if (m === 120) return 'ساعتين';
    if (m % 60 === 0) return `${m / 60} ساعات`;
    return `${Math.floor(m / 60)} ساعة و${m % 60} د`;
  }

  /* ---------------- شريط المجموعة الحالية ---------------- */
  function groupStrip() {
    const d = S.data;
    const g = d.group;
    if (!g) return '';
    const many = (d.groups || []).length > 1;
    return `
      <div class="gstrip rise" style="--i:0">
        <span class="gk">المجموعة</span>
        <b class="gn">${esc(g.name)}</b>
        <span class="gc num">${esc(g.code)}</span>
        ${many ? `<button class="gs" data-act="goGroup">تبديل</button>` : ''}
      </div>`;
  }

  /* ---------------- render ---------------- */
  function ensureScreen(id) {
    let el = document.getElementById('s-' + id);
    if (!el) {
      el = document.createElement('section');
      el.className = 'screen';
      el.id = 's-' + id;
      stage.appendChild(el);
    }
    return el;
  }

  function render() {
    const d = S.data;
    if (!d) return;
    bootEl.classList.add('hide');
    // شاشة الدخول كانت جوه #stage، لازم تتشال بعد ما ندخل
    const gate = stage.querySelector(':scope > .gate');
    if (gate) gate.remove();
    if (!d.group && !S.guest) {
      S.screen = 'gate';
      tabsEl.hidden = true;
      document.body.classList.remove('has-tabs');
      renderGate();
      show('gate', true);
      return;
    }
    tabsEl.hidden = false;
    document.body.classList.add('has-tabs');
    if (S.screen === 'gate') S.screen = 'today';
    if (S.screen === 'today') renderToday();
    if (S.screen === 'group') renderGroup();
    if (S.screen === 'week') renderWeek();
    if (S.screen === 'qada') renderQada();
    if (S.screen === 'me') renderMe();
    show(S.screen, true);
    markTabs();
  }

  function show(id, force) {
    const target = document.getElementById('s-' + id);
    if (!target) return;
    const current = $('.screen.active');
    if (current === target && !force) return;
    document.querySelectorAll('.screen').forEach((el) => {
      if (el !== target) { el.classList.remove('active'); el.classList.add('leave'); }
    });
    target.classList.remove('leave');
    // إعادة تشغيل أنيميشن الدخول
    void target.offsetWidth;
    target.classList.add('active');
    setTimeout(() => {
      document.querySelectorAll('.screen.leave').forEach((el) => el.classList.remove('leave'));
    }, 420);
  }

  function markTabs() {
    const order = ['today', 'group', 'week', 'qada', 'me'];
    tabsEl.querySelectorAll('.tab').forEach((b, i) => {
      b.classList.toggle('on', b.dataset.screen === S.screen);
      if (!b.dataset.icon) {
        b.dataset.icon = '1';
        $('.ico', b).innerHTML = ICONS[b.dataset.screen];
      }
    });
    // المؤشر بيتحط على التاب المفتوح بالظبط، بالقياس مش بحسابات
    const ind = $('#tabInd');
    const active = tabsEl.querySelector('.tab.on');
    if (ind && active) {
      const bar = tabsEl.getBoundingClientRect();
      const r = active.getBoundingClientRect();
      const w = Math.max(46, Math.round(r.width) - 18);
      ind.style.width = `${w}px`;
      ind.style.left = `${Math.round(r.left - bar.left + (r.width - w) / 2)}px`;
    }
  }

  /* ---------------- login (browser door) ---------------- */
  function renderLogin(msg) {
    bootEl.classList.add('hide');
    stage.innerHTML = `
      <div class="gate">
        <div class="brand rise" style="--i:0">
          <div class="mark"><span class="ring"></span><span class="ring"></span><span class="ring"></span><span class="core"></span></div>
          <h1>صلاتي</h1>
          <p>ابعت /web في البوت، هيجيلك كود تدخله هنا</p>
        </div>
        <div class="loginbox rise" style="--i:1">
          <input id="loginCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="كود الدخول">
          <button class="btn btn-primary" data-act="login">دخول</button>
          ${msg ? `<div class="loginerr">${esc(msg)}</div>` : ''}
        </div>
      </div>`;
  }

  async function doLogin() {
    const input = document.getElementById('loginCode');
    const code = (input && input.value || '').replace(/\D/g, '');
    if (code.length < 6) { renderLogin('الكود 6 أرقام'); return; }
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      if (res.status === 429) {
        const j2 = await res.json().catch(() => ({}));
        const mins = Math.max(1, Math.round((j2.retryAfterSec || 900) / 60));
        renderLogin(`جرّبت كتير. استنى ${mins} دقيقة وجرب تاني.`);
        return;
      }
      if (!res.ok) { renderLogin('الكود غلط أو خلص. ابعت /web تاني.'); return; }
      const j = await res.json();
      stage.innerHTML = '';   // شيل شاشة الدخول قبل ما نرسم التطبيق
      apply(j.state);
      render();
    } catch (e) {
      renderLogin('النت قطع، جرّب تاني');
    }
  }

  /* ---------------- gate ---------------- */
  function renderGate() {
    const el = ensureScreen('gate');
    el.innerHTML = `
      <div class="gate">
        <div class="brand rise" style="--i:0">
          <div class="mark"><span class="ring"></span><span class="ring"></span><span class="ring"></span><span class="core"></span></div>
          <h1>صلاتي</h1>
          <p>مواقيت وتتبّع، انت ومجموعتك</p>
        </div>

        <div class="choice rise" style="--i:1">
          <button class="big" data-act="create">
            <span class="tile">✦</span>
            <span><strong>اعمل مجموعة</strong><span>تبقى انت المدير وتاخد كود</span></span>
            <span class="arrow">‹</span>
          </button>
          <button class="big teal" data-act="toggleJoin">
            <span class="tile">#</span>
            <span><strong>عندي كود</strong><span>ادخل مجموعة أصحابك</span></span>
            <span class="arrow">‹</span>
          </button>
        </div>

        <div class="sheet ${S.joinOpen ? 'open' : ''}">
          <div class="sheet-inner">
            <div class="eyebrow" style="margin-bottom:10px">اكتب الكود</div>
            <div class="codes" id="codeRow">
              ${[0, 1, 2, 3].map((i) => `<input maxlength="1" inputmode="text" autocomplete="off" data-i="${i}">`).join('')}
            </div>
            <button class="btn btn-primary" style="margin-top:14px" data-act="join" id="joinBtn" disabled>ادخل المجموعة</button>
          </div>
        </div>
      </div>`;

    const inputs = [...el.querySelectorAll('#codeRow input')];
    inputs.forEach((inp, i) => {
      inp.addEventListener('input', () => {
        inp.value = inp.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 1);
        if (inp.value && i < 3) inputs[i + 1].focus();
        $('#joinBtn').disabled = inputs.map((x) => x.value).join('').length !== 4;
      });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !inp.value && i > 0) inputs[i - 1].focus();
        if (e.key === 'Enter') {
          const btn = $('#joinBtn');
          if (!btn.disabled) btn.click();
        }
      });
      inp.addEventListener('paste', (e) => {
        const t = (e.clipboardData.getData('text') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (t.length >= 4) {
          e.preventDefault();
          t.slice(0, 4).split('').forEach((ch, k) => { inputs[k].value = ch; });
          $('#joinBtn').disabled = false;
        }
      });
    });
    if (S.joinOpen) setTimeout(() => inputs[0] && inputs[0].focus(), 320);
  }

  /* ---------------- today ---------------- */
  function ringGradient(d, t, nextKey) {
    const n = d.prayers.length;
    const step = 360 / n;
    const gap = 4;
    const stops = [];
    d.prayers.forEach((p, i) => {
      const a0 = i * step + gap / 2;
      const a1 = (i + 1) * step - gap / 2;
      let col = 'rgba(255,255,255,.07)';
      if (t.marks[p.key]) col = i % 2 ? '#2fe3c4' : '#3ff0cf';
      else if (p.key === nextKey) col = 'rgba(167,146,255,.75)';
      stops.push(`${col} ${a0}deg ${a1}deg`);
    });
    return `conic-gradient(from -90deg, ${stops.join(',')})`;
  }

  function renderToday() {
    const d = S.data;
    const t = d.today;
    const el = ensureScreen('today');
    const pct = Math.round((t.count / 5) * 100);
    const nextKey = t.next ? t.next.key : 'fajr';

    el.innerHTML = `
      ${groupStrip()}
      ${guestBanner()}
      <div class="head rise" style="--i:0">
        <div class="avatar">${esc(initials(d.me.name))}</div>
        <div class="txt">
          <div class="hi">${esc(t.hijri || '')}</div>
          <div class="dt">${esc(t.weekday)} ${t.dayNumber} ${esc(t.month)}</div>
        </div>
        <div class="pill">${esc(d.city)}</div>
      </div>

      <div class="hero rise" style="--i:1">
        <div class="disc">
          <span class="ghost g3"></span><span class="ghost g2"></span><span class="ghost"></span>
          <div class="ringwrap" id="ring" style="background:${ringGradient(d, t, nextKey)}"></div>
          <div class="core">
            <div class="lbl">${t.next && t.next.tomorrow ? 'باقي على فجر بكرة' : 'باقي على'}</div>
            <div class="cd num" id="cd">--:--</div>
            <div class="nm">${esc(t.next ? t.next.name : '')}</div>
            <div class="tm">${esc(t.next ? t.next.label : '')}</div>
          </div>
        </div>
      </div>

      <div class="card streak rise" style="--i:2">
        <div class="flame">${FLAME}</div>
        <div><div class="v">${t.streak} ${t.streak === 1 ? 'يوم' : 'أيام'}</div><div class="k">سلسلتك ورا بعض</div></div>
        <div class="sp"></div>
        <div class="cnt"><b>${t.count}</b> من 5<br>النهارده</div>
      </div>

      <div class="plist">
        ${d.prayers.map((p, i) => {
          const done = t.marks[p.key];
          const st = (t.states && t.states[p.key]) || null;
          const at = t.times[p.key].at;
          const open = !!(at && at <= now());
          const late = st === 'qada';
          const madeUp = st === 'done';
          const isNext = p.key === nextKey && !done;
          let cls = '';
          let sub = 'يخلص ' + esc(t.times[p.key].endLabel);
          let act = 'mark';
          let icon = ICONS.plus;
          let attr = '';
          // القضاء صلاة برضه: بتتحسب في العدد والسلسلة، والشاشة بس بتقول إنها كانت بعد الوقت
          if (madeUp) { cls = 'done'; sub = 'قضيتها'; icon = ICONS.check; }
          else if (done && late) { cls = 'qada'; sub = 'تم التسجيل · قضاء'; icon = ICONS.check; }
          else if (done) { cls = 'done'; sub = 'تم التسجيل'; icon = ICONS.check; }
          else if (!late && !open) { cls = 'locked'; sub = 'لسه ما أذّنش'; attr = 'disabled'; }
          else if (late) { cls = 'qada'; sub = 'فاتت · سجّلها قضاء'; icon = ICONS.check; attr = `data-act="qada-done" data-date="${t.date}"`; }
          if (attr === 'disabled') {
            return `
          <div class="pray locked ${isNext ? 'now' : ''} rise" style="--i:${3 + i}">
            <span class="tile">${P_ICON[p.key]}</span>
            <span class="mid">
              <span class="nm">${esc(p.name)}</span>
              <span class="sub">${sub}</span>
            </span>
            <span class="tm num">${esc(t.times[p.key].label)}</span>
            <span class="go">${ICONS.lock}</span>
          </div>`;
          }
          return `
          <button class="pray ${cls} ${isNext ? 'now' : ''} rise" style="--i:${3 + i}" data-act="${act}" data-key="${p.key}" ${attr}>
            <span class="tile">${P_ICON[p.key]}</span>
            <span class="mid">
              <span class="nm">${esc(p.name)}</span>
              <span class="sub">${sub}</span>
            </span>
            <span class="tm num">${esc(t.times[p.key].label)}</span>
            <span class="go">${icon}</span>
          </button>`;
        }).join('')}
      </div>
      <div class="note">دوس على أي صلاة سجّلتها. التسجيل بيتنقل لمجموعتك على طول.</div>
    `;
    tickCountdown();
    if (S.focusPrayer) {
      const target = el.querySelector(`[data-key="${S.focusPrayer}"]`);
      if (target) {
        target.classList.add('flash');
        setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'center' }), 260);
        setTimeout(() => target.classList.remove('flash'), 1400);
      }
      S.focusPrayer = null;
    }
  }

  /* ---------------- قضاء ---------------- */
  function qadaLabel(r) {
    if (r.today) return 'النهارده · فاتت ' + r.endLabel;
    if (r.yesterday) return 'امبارح · خلصت ' + r.endLabel;
    const parts = String(r.date || '').split('-');
    return `${parts[2]}/${parts[1]} · خلصت ${r.endLabel}`;
  }

  function renderQada() {
    const d = S.data;
    const q = d.qada || { owed: [], owedCount: 0, doneCount: 0 };
    const el = ensureScreen('qada');
    if (!d.group) {
      el.innerHTML = `${guestBanner()}
        ${guestPanel('القضاء بعد ما تفتح حسابك', 'بنحسب اللي فاتك من يوم ما دخلت المجموعة، وتقدر تسجله صلاة صلاة.')}`;
      return;
    }
    el.innerHTML = `
      ${groupStrip()}
      <div class="head rise" style="--i:0">
        <div class="avatar">${esc(initials(d.me.name))}</div>
        <div class="txt">
          <div class="hi">قضاء</div>
          <div class="dt">${q.owedCount ? `${q.owedCount} ${q.owedCount === 1 ? 'صلاة عليك' : 'صلوات عليك'}` : 'مفيش عليك حاجة'}</div>
        </div>
        <div class="pill">${q.doneCount} قضيت</div>
      </div>

      ${q.owed.length ? `<div class="plist">
        ${q.owed.map((r, i) => `
          <div class="pray qrow rise" style="--i:${1 + i}">
            <span class="tile">${P_ICON[r.key]}</span>
            <span class="mid">
              <span class="nm">${esc(r.name)}</span>
              <span class="sub">${esc(qadaLabel(r))}</span>
            </span>
            <button class="btn btn-ghost small" data-act="qada-done" data-key="${r.key}" data-date="${r.date}">قضيتها</button>
          </div>`).join('')}
      </div>` : `
      <div class="card rise" style="--i:1">
        <div class="flame">${ICONS.check}</div>
        <div><div class="v">كله متقضّي</div><div class="k">مفيش صلوات فايتة عليك</div></div>
      </div>`}

      <div class="note">أي صلاة بتفوت من غير تسجيل بتتحوّل هنا قضاء، وبتفضل لحد ما تدوس «قضيتها». القضاء مش بيتحسب في عدّاد النهارده ولا في السلسلة.</div>
    `;
  }

  /* ---------------- group ---------------- */
  function renderGroup() {
    const d = S.data;
    const g = d.group;
    const el = ensureScreen('group');
    if (!g) {
      el.innerHTML = `${guestBanner()}
        ${guestPanel('المجموعة بعد ما تفتح حسابك', 'تشوف مين صلى ومين لسه، والبوت يذكّر اللي ما سجلش — كله في مكان واحد.')}
        <div class="note">من غير حساب، المجموعة مش هتعرف مين انت.</div>`;
      return;
    }
    el.innerHTML = `
      <div class="head rise" style="--i:0">
        <div class="txt"><div class="hi">المجموعة</div><div class="dt">${esc(g.name)}</div></div>
        ${g.isAdmin ? '<div class="pill">انت المدير</div>' : ''}
      </div>

      ${(d.groups || []).length > 1 ? `
      <div class="chiprow gswitch rise" style="--i:1">
        ${d.groups.map((gg) => `<button class="chip ${gg.isActive ? 'on' : ''}" data-act="switch" data-code="${gg.code}">${esc(gg.name)}</button>`).join('')}
      </div>` : ''}

      <div class="card ghero rise" style="--i:1">
        <div class="row1">
          <div>
            <div class="eyebrow">سلسلة المجموعة</div>
            <div class="big-num num">${g.streak}</div>
            <div class="dim" style="font-size:12px">${g.streak === 1 ? 'يوم' : 'أيام'} ورا بعض</div>
          </div>
          <div style="flex:1"></div>
          <div class="pill">${g.members.length} ${g.members.length === 1 ? 'عضو' : 'أعضاء'}</div>
        </div>
        <div class="codebox">
          <span class="c">${esc(g.code)}</span>
          <span class="cp" data-act="copy"><svg viewBox="0 0 24 24" style="width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M15 5.5A2.5 2.5 0 0 0 12.5 3H6a2.5 2.5 0 0 0-2.5 2.5V13A2.5 2.5 0 0 0 6 15.5"/></svg> نسخ</span>
        </div>
      </div>

      ${g.members.map((m, i) => `
        <button class="member ${m.me ? 'me' : ''} rise" style="--i:${2 + i}" data-act="member" data-id="${esc(m.id)}">
          <span class="av">${esc(initials(m.name))}</span>
          <span class="nm">${esc(m.name)}${m.me ? ' <span class="dim">(انت)</span>' : ''}
            <small>${m.count === 5 ? 'خلّص الخمسة النهارده' : m.streak ? 'سلسلة ' + m.streak : 'لسه مفيش سلسلة'}</small>
          </span>
          <span class="mini">${miniRing(m.count)}<b class="num">${m.count}/5</b></span>
          <span class="mchev"><svg viewBox="0 0 24 24"><path d="M14 6l-6 6 6 6"/></svg></span>
        </button>`).join('')}

      ${(g.board || []).length ? `
      <div class="wsec">ترتيب الأسبوع</div>
      <div class="card board rise" style="--i:${3 + g.members.length}">
        ${g.board.map((b) => `
          <div class="brow ${b.rank === 1 ? 'top' : ''} ${b.me ? 'me' : ''}">
            <span class="brk">${b.rank ? (b.rank === 1 ? CROWN : `<b class="num">${b.rank}</b>`) : ''}</span>
            <span class="bav">${esc(initials(b.name))}</span>
            <span class="bnm">${esc(b.name)}${b.me ? ' <span class="dim">(انت)</span>' : ''}</span>
            <span class="bpct">${b.none ? '<i>لسه</i>' : `<b class="num">${b.pct}%</b>`}</span>
          </div>`).join('')}
        <div class="bnote">النسبة على آخر ٧ أيام.</div>
      </div>` : ''}

      <button class="btn btn-ghost rise" style="--i:${4 + g.members.length};margin-top:6px" data-act="share">ابعت الكود لأصحابك</button>
      <div class="note">أي حد عنده الكود يقدر يدخل ويشوف يومه ويومك. المجموعات معزولة عن بعض تمامًا.</div>
    `;
  }

  const MINI_C = 2 * Math.PI * 15.5;
  function miniRing(n) {
    const len = Math.max(0, Math.min(5, n)) / 5 * MINI_C;
    return `<svg viewBox="0 0 38 38" aria-hidden="true">
      <circle cx="19" cy="19" r="15.5" fill="none" stroke="rgba(255,255,255,.10)" stroke-width="3.4"/>
      <circle cx="19" cy="19" r="15.5" fill="none" stroke="var(--teal)" stroke-width="3.4"
        stroke-linecap="${n > 0 ? 'round' : 'butt'}"
        stroke-dasharray="${len.toFixed(2)} ${MINI_C.toFixed(2)}"/>
    </svg>`;
  }

  /* ---------------- week ---------------- */
  function renderWeek() {
    const d = S.data;
    const el = ensureScreen('week');
    const week = d.week || [];
    const prayers = d.prayers || [];
    const total = week.reduce((a, r) => a + r.count, 0);
    const pct = Math.round((total / 35) * 100);
    const R = 52;
    const C = 2 * Math.PI * R;
    const mine = d.myPrayers || [];
    const g = d.group;
    const gPct = g && g.members.length
      ? Math.round((week.reduce((a, r) => a + (r.groupTotal || 0), 0) / (g.members.length * 35)) * 100)
      : 0;
    const HUE = { fajr: '#6aa8ff', dhuhr: '#f5c86b', asr: '#ff9d6b', maghrib: '#ff6b8a', isha: '#8b7bff' };
    // بدل الكسر: كلام واضح
    const AR = { 3: '٣', 4: '٤', 5: '٥', 6: '٦' };
    const daysWords = (n) => {
      if (n >= 7) return 'كل يوم';
      if (n === 2) return 'يومين';
      if (n === 1) return 'يوم واحد';
      if (n === 0) return 'لسه';
      return `${AR[n] || n} أيام`;
    };

    el.innerHTML = `
      ${groupStrip()}
      ${guestBanner()}
      <div class="whead rise" style="--i:0">
        <div class="wttl">أسبوعك في صورة</div>
      </div>

      <div class="whero rise" style="--i:1">
        <div class="wring">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <defs>
              <linearGradient id="wgrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#3ff0cf"/>
                <stop offset=".5" stop-color="#7c5cff"/>
                <stop offset="1" stop-color="#c07bff"/>
              </linearGradient>
            </defs>
            <circle class="rbg" cx="60" cy="60" r="${R}"/>
            ${pct > 0 ? `<circle class="rfg" cx="60" cy="60" r="${R}" stroke-dasharray="${(C * pct) / 100} ${C}" transform="rotate(-90 60 60)"/>` : ''}
          </svg>
          <div class="wmid"><div class="wp num">${pct}<span>%</span></div><div class="wk">التزام الأسبوع</div></div>
        </div>
        <div class="wtxt">
          <div class="wklab">سلسلتك</div>
          <div class="wstreak"><b class="num">${d.today.streak}</b><span>${d.today.streak === 1 ? 'يوم' : 'أيام'} ورا بعض</span></div>
          <div class="wsum"><b class="num">${total}</b> من 35 صلاة</div>
        </div>
      </div>

      <div class="wsec">كل صلاة لوحدها</div>
      <div class="plist">
        ${prayers.map((p, i) => {
          const n = week.filter((r) => r.marks[p.key]).length;
          const mp = mine.find((x) => x.key === p.key) || {};
          const hue = HUE[p.key] || '#7c5cff';
          return `
          <div class="prow2 ${n ? 'has' : 'off'} rise" style="--i:${2 + i};--h:${hue}">
            <span class="ptile">${P_ICON[p.key]}</span>
            <span class="pmid">
              <span class="pnm">${esc(p.name)}</span>
              <span class="psub">${n ? (mp.lastLabel ? 'آخر مرة ' + esc(mp.lastLabel) : 'مسجّلة') : 'ولا مرة الأسبوع ده'}</span>
            </span>
            <span class="pdays ${n ? '' : 'none'}">${daysWords(n)}</span>
          </div>`;
        }).join('')}
      </div>

      <div class="wnote">عدد الأيام اللي سجلت فيها الصلاة الأسبوع ده</div>

      <div class="wsec">الخريطة · صلاة × يوم</div>
      <div class="card wgrid rise" style="--i:8">
        <div class="grow ghead">
          <span class="gn"></span>
          ${week.map((r) => `<span class="gd ${r.today ? 'today' : ''}">${esc(shortDay(r.weekday))}</span>`).join('')}
        </div>
        ${prayers.map((p) => `
          <div class="grow">
            <span class="gn">${esc(p.name)}</span>
            ${week.map((r) => `<span class="gc ${r.marks[p.key] ? 'on' : ''} ${r.today ? 'today' : ''}"></span>`).join('')}
          </div>`).join('')}
        <div class="glegend">
          <span class="sw on"></span><span>مليان = سجلتها</span>
          <span class="sw"></span><span>فاضي = لسه</span>
        </div>
      </div>

      ${g ? `
      <div class="wsec">انت والمجموعة</div>
      <div class="card gcmp rise" style="--i:9">
        <div class="cmpline"><span>انت</span><b class="num">${pct}%</b></div>
        <div class="cmpbar"><i style="width:${Math.min(100, pct)}%"></i></div>
        <div class="cmpline dim2"><span>${esc(g.name)} · ${g.members.length} ${g.members.length === 1 ? 'عضو' : 'أعضاء'}</span><b class="num">${gPct}%</b></div>
        <div class="cmpbar g"><i style="width:${Math.min(100, gPct)}%"></i></div>
      </div>` : ''}

      <div class="note" style="margin-bottom:96px">الأرقام دي من آخر ٧ أيام.</div>
    `;
  }

  function renderMe() {
    const d = S.data;
    const g = d.group;
    const el = ensureScreen('me');
    el.innerHTML = `
      ${guestBanner()}
      ${S.guest ? guestPanel('انت بتجرب من غير حساب', 'صلواتك اللي سجلتها هنا محفوظة على الجهاز ده بس — مش على السيرفر، ومش بتتنقل معاك لجهاز تاني.') : ''}
      <div class="card mecard rise" style="--i:0">
        <div class="big-av">${esc(initials(d.me.name))}</div>
        <h2>${esc(d.me.name)}</h2>
        <p>${g ? 'في ' + esc(g.name) + ' · ' + esc(g.code) : 'من غير مجموعة'}</p>
      </div>

      <div class="list rise" style="--i:1">
        ${g ? `<div class="item"><span class="k">المجموعة</span><span class="v">${esc(g.name)}</span></div>
        <div class="item"><span class="k">الكود</span><span class="v num" style="letter-spacing:.2em">${esc(g.code)}</span></div>` : ''}
        <button class="item tap" data-act="toggleCity"><span class="k">المدينة</span><span class="v">${esc(d.city)} ›</span></button>
        <div class="item"><span class="k">طريقة الحساب</span><span class="v">الهيئة المصرية</span></div>
      </div>

      ${(d.myPrayers || []).length ? `
      <div class="eyebrow" style="margin:16px 6px 8px">صلواتك · آخر ٣٠ يوم</div>
      ${d.myPrayers.map((p) => `
        <div class="pstat ${p.count ? '' : 'off'}">
          <span class="nm">${esc(p.name)}</span>
          <span class="d">${p.count
            ? `<b>${daysWord(p.count)}</b><i>آخر مرة ${esc(p.lastLabel)}</i>`
            : 'لسه'}</span>
        </div>`).join('')}` : ''}

      <div class="sheet tall ${S.cityOpen ? 'open' : ''}" style="margin-top:10px">
        <div class="sheet-inner">
          <div class="eyebrow" style="margin-bottom:10px">مدينتك</div>
          <div class="chiprow cities">
            ${(d.cities || []).map((c) => `<button class="chip ${c.id === d.cityId ? 'on' : ''}" data-act="city" data-id="${c.id}">${esc(c.name)}</button>`).join('')}
          </div>
          <div class="hint">الأوقات بتتحسب من إحداثيات المدينة، فاختار مرة واحدة وخلاص.${g && g.isAdmin ? ' ومدينة المجموعة تحت بتظبط لوحة المجموعة والسلسلة.' : ''}</div>
          ${g && g.isAdmin ? `
          <div class="eyebrow" style="margin:16px 0 10px">مدينة المجموعة</div>
          <div class="chiprow cities">
            ${(d.cities || []).map((c) => `<button class="chip ${c.id === g.cityId ? 'on' : ''}" data-act="group-city" data-id="${c.id}">${esc(c.name)}</button>`).join('')}
          </div>
          <div class="hint">دي اللي بتحسب عليها لوحة المجموعة والسلسلة، عشان تفضل واحدة للكل.</div>` : ''}
        </div>
      </div>

      ${(d.groups || []).length > 1 ? `
      <div class="list rise" style="--i:2;margin-top:10px">
        <div class="eyebrow" style="margin:0 6px 8px">مجموعاتك</div>
        ${d.groups.map((gg) => `<button class="item tap ${gg.isActive ? 'on' : ''}" data-act="switch" data-code="${gg.code}">
          <span class="k">${esc(gg.name)}</span>
          <span class="v num">${esc(gg.code)}${gg.isActive ? ' · الحالية' : ''}</span>
        </button>`).join('')}
      </div>` : ''}

      ${d.me && d.me.isOwner ? `<a class="btn btn-ghost rise" style="--i:2;margin-top:10px;text-align:center;text-decoration:none" href="/owner">لوحة الموقع</a>` : ''}

      ${g && g.isAdmin ? `
      <div class="sheet ${S.renameOpen ? 'open' : ''}" style="margin-top:10px">
        <div class="sheet-inner">
          <div class="eyebrow" style="margin-bottom:10px">اسم المجموعة</div>
          <input class="field" id="gname" value="${esc(g.name)}" maxlength="40">
          <button class="btn btn-primary" style="margin-top:12px" data-act="rename">احفظ</button>
        </div>
      </div>
      <button class="btn btn-ghost rise" style="--i:2;margin-top:10px" data-act="toggleRename">غيّر اسم المجموعة</button>

      <div class="sheet tall ${S.noticeOpen ? 'open' : ''}" style="margin-top:10px">
        <div class="sheet-inner">
          <div class="eyebrow" style="margin-bottom:10px">مهلة التذكير</div>
          <div class="chiprow">
            ${[30, 60, 120, 180].map((m) => `<button class="chip ${Number(g.settings.missWindowMin) === m ? 'on' : ''}" data-act="window" data-min="${m}">${windowLabel(m)}</button>`).join('')}
          </div>
          <div class="hint">المهلة دلوقتي: ${windowLabel(Number(g.settings.missWindowMin))} بعد وقت الصلاة</div>

          <div class="eyebrow" style="margin:16px 0 8px">رسالة الختم</div>
          <textarea class="ta" id="nComplete" rows="2" maxlength="200">${esc(g.settings.completeText)}</textarea>
          <div class="hint">متاح: {name} · {streak}</div>

          <div class="eyebrow" style="margin:16px 0 8px">رسالة التذكير</div>
          <textarea class="ta" id="nMiss" rows="2" maxlength="200">${esc(g.settings.missText)}</textarea>
          <div class="hint">متاح: {name} · {prayer} · {streak}</div>

          <button class="btn btn-primary" style="margin-top:14px" data-act="saveNotice">احفظ</button>
          <div class="hint" style="text-align:center;margin-top:8px">سيب الخانة فاضية ترجع للنص الأصلي</div>
        </div>
      </div>
      <button class="btn btn-ghost rise" style="--i:3;margin-top:10px" data-act="toggleNotice">رسائل المجموعة</button>` : ''}

      <div class="sheet ${S.leaveOpen ? 'open' : ''}" style="margin-top:10px">
        <div class="sheet-inner">
          <div style="font-size:14px;margin-bottom:12px">تخرج من «${esc(g ? g.name : '')}»؟ تقدر ترجع بالكود.</div>
          <button class="btn btn-danger" data-act="leave">اخرج</button>
        </div>
      </div>
      ${g ? '<button class="btn btn-danger rise" style="--i:3;margin-top:10px" data-act="toggleLeave">اخرج من المجموعة</button>' : ''}

      <div class="note">المواقيت محسوبة للقاهرة بطريقة الهيئة المصرية العامة للمساحة، من غير إنترنت.<br>صلاتي · نسخة 1.0</div>

      ${installBlock()}

      <div class="sigcard rise" style="--i:4">
        <div class="sigcard-in">
          <div class="signame">زياد أحمد</div>
          <div class="sigline">مش محتاج منكم فلوس، بس ادعوا لي دعوة</div>
        </div>
      </div>
    `;
  }

  /* ---------------- تثبيت على الشاشة الرئيسية ---------------- */
  let installEvent = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
    if (S.data) render();
  });
  window.addEventListener('appinstalled', () => { installEvent = null; });
  function isStandalone() {
    try {
      return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
        || window.navigator.standalone === true;
    } catch (_) { return false; }
  }
  function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  }
  function installBlock() {
    if (isStandalone()) return '';
    if (installEvent) {
      return `<div class="installbox rise" style="--i:3">
        <button class="btn btn-ghost" data-act="install">ثبّت صلاتي على شاشتك</button>
        <div class="insthint">هتفتح زي أي تطبيق، من غير ما تفتح المتصفح كل مرة.</div>
      </div>`;
    }
    if (isIOS()) {
      return `<div class="installbox rise" style="--i:3">
        <div class="insthint">على الآيفون: اضغط زر المشاركة <b>↥</b> تحت، وبعدين <b>إضافة إلى الشاشة الرئيسية</b>.</div>
      </div>`;
    }
    return '';
  }

  /* ---------------- countdown ---------------- */
  let cdTimer = null;
  function tickCountdown() {
    const el = document.getElementById('cd');
    if (!el || !S.data || !S.data.today.next) return;
    const at = S.data.today.next.at;
    el.textContent = fmtLeft(at - now());
    if (cdTimer) return;
    cdTimer = setInterval(() => {
      const node = document.getElementById('cd');
      if (!node) { clearInterval(cdTimer); cdTimer = null; return; }
      const left = at - now();
      node.textContent = fmtLeft(left);
      if (left <= 0) { load().catch(() => {}); }
    }, 1000);
  }

  /* ---------------- events ---------------- */
  document.addEventListener('click', (e) => {
    const closer = e.target.closest('[data-mclose]');
    const card = e.target.closest('.membercard');
    const overlay = document.getElementById('member');
    if (closer || (overlay && overlay.classList.contains('open') && !card)) closeMember();
    const codeCard = e.target.closest('.codecard');
    const codeOv = document.getElementById('codelogin');
    if ((closer || (codeOv && codeOv.classList.contains('open') && !codeCard)) && codeOv && codeOv.classList.contains('open')) closeCode();
  });

  stage.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const a = btn.dataset.act;

    if (a === 'login') { haptic(); await doLogin(); return; }
    if (a === 'create') {
      haptic();
      if (S.guest) { openCode('عشان تعمل مجموعة وتاخد كود تدّيه لأصحابك'); return; }
      if (needsPledge()) { openPledge({ type: 'create' }); return; }
      await act('create', {});
      return;
    }
    if (a === 'toggleJoin') { S.joinOpen = !S.joinOpen; renderGate(); show('gate', true); return; }
    if (a === 'join') {
      if (S.guest) { openCode('عشان تدخل مجموعة أصحابك بالكود'); return; }
      const code = [...document.querySelectorAll('#codeRow input')].map((i) => i.value).join('');
      if (code.length === 4) {
        haptic();
        if (needsPledge()) { openPledge({ type: 'join', code }); return; }
        await act('join', { code });
      }
      return;
    }
    if (a === 'mark') {
      const key = btn.dataset.key;
      const on = !S.data.today.marks[key];
      haptic(on ? 'ok' : undefined);
      if (S.guest) {
        if (on) { openOath(key); return; }
        S.justDone = null;
        guestMark(key, false);
        show('today', true);
        return;
      }
      // التسجيل بيعدي على القسم الأول، والإلغاء على طول
      if (on) { openOath(key); return; }
      S.justDone = key;
      S.data.today.marks[key] = false;
      S.data.today.count = Object.values(S.data.today.marks).filter(Boolean).length;
      renderToday();
      show('today', true);
      await act('mark', { key, on: false });
      S.justDone = null;
      return;
    }
    if (a === 'toggleCity') {
      S.cityOpen = !S.cityOpen;
      renderMe(); show('me', true);
      return;
    }
    if (a === 'member') { haptic(); openMember(btn.dataset.id); return; }
    if (a === 'install') {
      if (installEvent) {
        const ev = installEvent;
        installEvent = null;
        try { ev.prompt(); } catch (_) {}
      }
      return;
    }
    if (a === 'askcode') { haptic(); openCode(S.codeWhy || 'عشان نحفظ صلواتك ونربطك بمجموعتك'); return; }
    if (a === 'startlink') { haptic(); startLink(); return; }
    if (a === 'codefallback') { S.codeFallback = true; renderCode(); return; }
    if (a === 'gcode') { doCodeLogin(); return; }
    if (a === 'goGroup') {
      haptic();
      S.screen = 'group';
      render();
      return;
    }
    if (a === 'switch') {
      haptic();
      await act('switch', { code: btn.dataset.code });
      S.screen = 'today';
      render();
      return;
    }
    if (a === 'city' || a === 'group-city') {
      if (a === 'group-city' && S.guest) { openCode('مدينة المجموعة بتتظبط من حساب المجموعة'); return; }
      if (S.guest) { haptic(); S.cityOpen = false; guestCity(btn.dataset.id); return; }
      haptic();
      await act(a, { id: btn.dataset.id });
      S.cityOpen = false;
      renderMe(); show('me', true);
      return;
    }
    if (a === 'qada-done') {
      if (S.guest) { openCode('عشان تقضي اللي فاتك وتتحفظ في حسابك'); return; }
      haptic('ok');
      await act('qada-done', { key: btn.dataset.key, date: btn.dataset.date || S.data.today.date });
      return;
    }
    if (a === 'copy') {
      const code = S.data.group.code;
      try { await navigator.clipboard.writeText(code); toast('اتنسخ الكود'); }
      catch (_) { toast('الكود: ' + code); }
      haptic();
      return;
    }
    if (a === 'share') {
      if (S.guest) { openCode('الكود بيطلع بعد ما تعمل مجموعة'); return; }
      const code = S.data.group.code;
      const text = `ادخل معايا مجموعة «${S.data.group.name}» على صلاتي بكود ${code}`;
      const url = location.origin + '/';
      const share = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
      if (tg && tg.openTelegramLink) tg.openTelegramLink(share);
      else window.open(share, '_blank');
      return;
    }
    if (a === 'toggleRename') { S.renameOpen = !S.renameOpen; S.leaveOpen = false; renderMe(); show('me', true); return; }
    if (a === 'rename') {
      const name = ($('#gname') || {}).value || '';
      S.renameOpen = false;
      await act('rename', { name });
      return;
    }
    if (a === 'toggleNotice') {
      S.noticeOpen = !S.noticeOpen;
      S.renameOpen = S.leaveOpen = false;
      renderMe(); show('me', true);
      return;
    }
    if (a === 'window') {
      const c = $('#nComplete'); const m = $('#nMiss');
      const payload = { missWindowMin: Number(btn.dataset.min) };
      if (c) payload.completeText = c.value;
      if (m) payload.missText = m.value;
      haptic();
      const j = await act('settings', payload);
      if (j && j.ok !== false) toast('المهلة بقت ' + windowLabel(Number(btn.dataset.min)));
      return;
    }
    if (a === 'saveNotice') {
      const c = $('#nComplete'); const m = $('#nMiss');
      const j = await act('settings', { completeText: c ? c.value : '', missText: m ? m.value : '' });
      if (j && j.ok !== false) { toast('الرسايل اتحفظت'); haptic('ok'); }
      return;
    }
    if (a === 'toggleLeave') { S.leaveOpen = !S.leaveOpen; S.renameOpen = false; renderMe(); show('me', true); return; }
    if (a === 'leave') { S.leaveOpen = false; await act('leave', {}); return; }
  });

  function burst(el) {
    const b = document.createElement('span');
    b.className = 'burst';
    for (let i = 0; i < 7; i += 1) {
      const p = document.createElement('i');
      const ang = (-40 + Math.random() * 80) * Math.PI / 180;
      const dist = 26 + Math.random() * 34;
      p.style.setProperty('--dx', `${-Math.cos(ang) * dist}px`);
      p.style.setProperty('--dy', `${Math.sin(ang) * dist - 10}px`);
      p.style.animationDelay = `${i * 18}ms`;
      p.style.background = i % 2 ? '#3ff0cf' : '#7c5cff';
      b.appendChild(p);
    }
    el.appendChild(b);
    setTimeout(() => b.remove(), 900);
  }

  tabsEl.addEventListener('click', (e) => {
    const b = e.target.closest('.tab');
    if (!b) return;
    const target = b.dataset.screen;
    if (target === S.screen) return;
    haptic();
    S.screen = target;
    S.joinOpen = S.renameOpen = S.leaveOpen = S.noticeOpen = false;
    render();
  });

  window.addEventListener('resize', () => { if (S.data && S.data.group) markTabs(); });

  /* ---------------- boot ---------------- */
  async function boot() {
    // عدّاد فتح الموقع: مرة عند كل تحميل صفحة، قبل الدخول كمان
    try { fetch('/api/open', { method: 'POST', keepalive: true }).catch(() => {}); } catch (_) {}
    const params = new URLSearchParams(location.search);
    const devParam = params.get('dev');
    if (devParam) localStorage.setItem('salah.dev', devParam);
    S.dev = devParam || localStorage.getItem('salah.dev') || null;
    S.focusPrayer = params.get('s') || null;
    if (params.get('join') === '1') S.joinOpen = true;
    if (params.get('set') === '1') {
      S.noticeOpen = true;
      setTimeout(() => {
        const sh = document.querySelector('.sheet.tall');
        if (sh) sh.scrollIntoView({ block: 'start' });
      }, 700);
    }
    if (params.get('shot') === '1') document.body.classList.add('shot');
    if (params.get('scroll') === '1') {
      setTimeout(() => {
        const sc = document.querySelector('.screen.active');
        if (sc) sc.scrollTop = sc.scrollHeight;
      }, 900);
    }
    if (S.focusPrayer) S.screen = 'today';
    const tabParam = params.get('t');
    if (tabParam && ['today', 'group', 'week', 'qada', 'me'].includes(tabParam)) S.screen = tabParam;

    // بنبدأ طلب البيانات في نفس لحظة فتح الصفحة لو تلجرام حطّها في اللينك
    S.initData = S.initData || window.__salahInit || initDataFromHash();
    const early = window.__salahEarly || (S.initData ? api('/api/state').catch(() => null) : null);

    // جوه تلجرام اللينك فيه بيانات الفتح، فبنستنى السكربت براحته. بره تلجرام
    // مفيش داعي نستناه أصلاً — مهلة قصيرة وبعدها نكمل.
    const inTg = !!S.initData || !!(window.TelegramWebviewProxy || window.TelegramWebviewProxyProto);
    if (!tg) tg = await loadTg(inTg ? 2500 : 400);
    const browserDoor = !(tg && tg.initData) && !S.dev && !S.initData;

    try {
      if (tg) {
        tg.ready();
        tg.expand();
        try { tg.setHeaderColor('#05060c'); tg.setBackgroundColor('#05060c'); } catch (_) {}
        try { tg.disableVerticalSwipes && tg.disableVerticalSwipes(); } catch (_) {}
      }
    } catch (_) {}

    if (browserDoor) {
      // لو عنده جلسة محفوظة من قبل، بندخله على طول من غير كود
      try {
        await load();
        return;
      } catch (_) { /* مفيش جلسة صالحة */ }
      // مفيش حساب: بندخله ضيف يشوف ويجرب، والتسجيل على جهازه
      try {
        await startGuest();
        return;
      } catch (_) { renderLogin(null); return; }
    }

    try {
      const quick = early ? await early : null;
      if (quick && quick.state) {
        apply(quick.state);
        return;
      }
      await loadWithRetry();
    } catch (e) {
      bootEl.classList.add('hide');
      const noAuth = !(tg && tg.initData) && !S.dev;
      const stale = e && e.status === 401;
      // الجلسة بقت منتهية: بدل شاشة مقفولة، بندخله بكود على طول.
      if (stale && !noAuth) {
        renderLogin('الجلسة القديمة بقت منتهية — ابعت /web في البوت وهات كود جديد');
        return;
      }
      const why = '<p>اقفل التطبيق وافتحه تاني من البوت.</p>';
      const code = e && e.status ? `<p style="opacity:.45;font-size:12px;margin-top:6px">كود ${esc(String(e.status))}</p>` : '';
      const head = noAuth ? '<h1>محتاج تفتحني من تلجرام</h1><p>افتح البوت ودوس على «افتح التطبيق».</p>' : `<h1>النت قطع</h1>${why}`;
      stage.innerHTML = `<div class="gate"><div class="brand">${head}${noAuth ? '' : code}</div>
        <div class="loginbox"><button class="btn btn-primary" onclick="location.reload()">حاول تاني</button></div></div>`;
    }
  }

  boot();

  // قشرة التطبيق: تفتح بسرعة من الشاشة الرئيسية، وأي نشر جديد بيوصل مع أول فتحة
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      setTimeout(() => { navigator.serviceWorker.register('/sw.js').catch(() => {}); }, 1200);
    });
  }
})();
