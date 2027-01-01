'use strict';

// في Workers مفيش fs خالص، فبنحمّل الموديول وقت الحاجة بس.
function nodeFs() { return require('node:fs'); }
function nodePath() { return require('node:path'); }

function emptyDb() {
  return { version: 1, groups: {}, users: {}, marks: {}, sent: {}, codes: {}, sessions: {}, throttle: { ips: {}, codes: {} }, stats: { opens: 0, days: {}, lastAt: 0 }, owner: { id: null } };
}

function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

// دمج ثلاثي: الأساس اللي قارينا منه، نسختنا بعد التعديل، والنسخة اللي لقيناها على التخزين.
// أي حاجة اتغيرت عند طرف واحد بتتنقل زي ما هي، والتعارض الحقيقي بيكسب فيه اللي المستخدم عمله دلوقتي.
function merge3(base, mine, theirs) {
  if (same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;
  if (isObj(base) && isObj(mine) && isObj(theirs)) {
    const out = {};
    const keys = new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(theirs)]);
    for (const k of keys) out[k] = merge3(base[k], mine[k], theirs[k]);
    return out;
  }
  return mine;
}

function normalize(parsed) {
  const data = Object.assign(emptyDb(), parsed || {});
  data.groups = data.groups || {};
  data.users = data.users || {};
  data.marks = data.marks || {};
  data.sent = data.sent || {};
  data.codes = data.codes || {};
  data.sessions = data.sessions || {};
  data.throttle = data.throttle || {};
  data.throttle.ips = data.throttle.ips || {};
  data.throttle.codes = data.throttle.codes || {};
  data.stats = data.stats || { opens: 0, days: {}, lastAt: 0 };
  data.stats.days = data.stats.days || {};
  data.owner = data.owner || { id: null };
  // المستخدم بقى ممكن يكون في أكتر من مجموعة: groups قائمة، و group هي النشطة
  for (const id of Object.keys(data.users)) {
    const u = data.users[id];
    if (!u) continue;
    if (!Array.isArray(u.groups)) u.groups = [];
    if (u.group && !u.groups.includes(u.group)) u.groups.push(u.group);
    u.groups = u.groups.filter((c) => !!data.groups[c]);
    if (u.group && !data.groups[u.group]) u.group = u.groups[0] || null;
    if (!u.group && u.groups.length) u.group = u.groups[0];
  }
  return data;
}

class Store {
  // remote اختياري: كائن فيه get() و set(value) — التخزين البعيد هو المصدر لو موجود.
  constructor(file, remote, opts) {
    this.file = file;
    this.remote = remote || null;
    // noFs: مفيش ملف محلي خالص (Cloudflare Workers) — التخزين البعيد هو النسخة الوحيدة
    this.noFs = !!(opts && opts.noFs);
    this.data = emptyDb();
    this._timer = null;
    this._chain = Promise.resolve();
    this._base = null;   // آخر نسخة اتقريت أو اتكتبت بنجاح — أساس المقارنة
    this.load();
  }

  load() {
    if (this.noFs) return;
    try {
      const raw = nodeFs().readFileSync(this.file, 'utf8');
      this.data = normalize(JSON.parse(raw));
    } catch (err) {
      if (err.code !== 'ENOENT') console.error('[store] read failed:', err.message);
    }
  }

  // بيتنادى مرة واحدة عند التشغيل: يقرا النسخة البعيدة لو موجودة، وإلا يرفع اللي عنده.
  async hydrate() {
    if (!this.remote) return;
    try {
      const raw = await this.remote.get();
      if (raw) {
        this.data = normalize(JSON.parse(raw));
        this._base = raw;
        this.writeLocal();
        console.log('[store] البيانات اتحمّلت من التخزين البعيد');
      } else {
        const payload = JSON.stringify(this.data);
        const ok = await this.remote.compareAndSet(null, payload);
        this._base = ok ? payload : await this.remote.get();
        console.log('[store] مفيش نسخة بعيدة، رفعت النسخة المحلية');
      }
    } catch (err) {
      console.error('[store] hydrate:', err.message);
    }
  }

  writeLocal() {
    if (this.noFs) return;
    try {
      const dir = nodePath().dirname(this.file);
      const fs = nodeFs();
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error('[store] write failed:', err.message);
    }
  }

  save() {
    this.writeLocal();
    this.schedule();
  }

  schedule() {
    if (!this.remote) return;
    if (this._timer) clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      this._timer = null;
      this._chain = this._chain.then(() => this.push()).catch(() => {});
    }, 400);
  }

  // الحفظ بقارن واكتب. لو حد تاني كتب في نفس اللحظة، بنقرا نسخته وندمجها
  // بدل ما نكتب فوقها، فمفيش كتابة بتضيع.
  async push() {
    if (!this.remote) return;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const payload = JSON.stringify(this.data);
      let ok = false;
      try {
        ok = await this.remote.compareAndSet(this._base, payload);
      } catch (err) {
        console.error('[store] push:', err.message);
      }
      if (ok) { this._base = payload; return; }

      let fresh = null;
      try { fresh = await this.remote.get(); } catch (err) { console.error('[store] get:', err.message); }
      if (!fresh) { this._base = null; continue; }

      let freshDb = null;
      try { freshDb = normalize(JSON.parse(fresh)); } catch (_) { this._base = fresh; continue; }
      let baseDb = {};
      try { baseDb = this._base ? normalize(JSON.parse(this._base)) : {}; } catch (_) { baseDb = {}; }
      this.data = normalize(merge3(baseDb, this.data, freshDb));
      this._base = fresh;
      this.writeLocal();
    }
    console.error('[store] الحفظ فشل بعد ٥ محاولات');
  }

  // بيكتب أي حاجة لسه مستنية قبل الإغلاق.
  async flush() {
    if (!this.remote) return;
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
      this._chain = this._chain.then(() => this.push());
    }
    try { await this._chain; } catch (_) {}
  }
}

module.exports = { Store, emptyDb, normalize };
