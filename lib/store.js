'use strict';

// في Workers مفيش fs خالص، فبنحمّل الموديول وقت الحاجة بس.
function nodeFs() { return require('node:fs'); }
function nodePath() { return require('node:path'); }

function emptyDb() {
  return { version: 1, groups: {}, users: {}, marks: {}, sent: {}, codes: {}, sessions: {} };
}

function normalize(parsed) {
  const data = Object.assign(emptyDb(), parsed || {});
  data.groups = data.groups || {};
  data.users = data.users || {};
  data.marks = data.marks || {};
  data.sent = data.sent || {};
  data.codes = data.codes || {};
  data.sessions = data.sessions || {};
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
        this.writeLocal();
        console.log('[store] البيانات اتحمّلت من التخزين البعيد');
      } else {
        await this.remote.set(JSON.stringify(this.data));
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

  async push() {
    if (!this.remote) return;
    const payload = JSON.stringify(this.data);
    try {
      await this.remote.set(payload);
    } catch (err) {
      console.error('[store] push:', err.message);
      try { await this.remote.set(payload); } catch (err2) {
        console.error('[store] push تاني فشل:', err2.message);
      }
    }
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
