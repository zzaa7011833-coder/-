'use strict';

// الموديولات دي موجودة على Node بس، فبنحمّلها وقت الحاجة.
// على Cloudflare Workers بنستخدم fetch بدالها.

// عميل صغير لـ Upstash Redis عبر REST. من غير أي مكتبات خارجية.
function request(urlStr, token, method, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(urlStr); } catch (err) { return reject(err); }
    const lib = u.protocol === 'http:' ? require('node:http') : require('node:https');
    const payload = body == null ? null : Buffer.from(String(body), 'utf8');
    const headers = { authorization: `Bearer ${token}` };
    if (payload) {
      headers['content-type'] = 'text/plain; charset=utf-8';
      headers['content-length'] = payload.length;
    }
    const req = lib.request({
      protocol: u.protocol,
      hostname: u.hostname,
      port: u.port || (u.protocol === 'http:' ? 80 : 443),
      path: u.pathname + u.search,
      method,
      headers,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode >= 400) return reject(new Error(`تخزين بعيد رد ${res.statusCode}: ${text.slice(0, 120)}`));
        resolve(text);
      });
    });
    req.on('error', reject);
    req.setTimeout(timeoutMs || 8000, () => req.destroy(new Error('انتهت مهلة التخزين البعيد')));
    if (payload) req.write(payload);
    req.end();
  });
}

// قارن واكتب: بيكتب بس لو القيمة الحالية هي نفس اللي قاريناها.
// ده اللي بيمنع إن كتابة من البوت تضيع كتابة من الموقع في نفس اللحظة.
const CAS_LUA = "local cur=redis.call('GET',KEYS[1]) if (cur or '')~=(ARGV[1] or '') then return 0 end redis.call('SET',KEYS[1],ARGV[2]) return 1";

class UpstashStore {
  constructor(cfg) {
    this.base = String(cfg.url).replace(/\/+$/, '');
    this.token = cfg.token;
    this.key = cfg.key || 'salah:db';
    // fetch اختياري: على Workers مفيش node:http، فبنبعت الطلب بـ fetch
    this.fetchImpl = cfg.fetch || null;
  }

  async call(urlStr, method, body) {
    if (!this.fetchImpl) return request(urlStr, this.token, method, body);
    const headers = { authorization: `Bearer ${this.token}` };
    if (body != null) headers['content-type'] = 'text/plain; charset=utf-8';
    const res = await this.fetchImpl(urlStr, { method, headers, body: body == null ? undefined : String(body) });
    const text = await res.text();
    if (!res.ok) throw new Error(`تخزين بعيد رد ${res.status}: ${text.slice(0, 120)}`);
    return text;
  }

  async command(arr) {
    const body = JSON.stringify(arr);
    if (!this.fetchImpl) {
      const text = await request(this.base, this.token, 'POST', body);
      try { return JSON.parse(text); } catch (_) { return null; }
    }
    const res = await this.fetchImpl(this.base, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
      body,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`تخزين بعيد رد ${res.status}: ${text.slice(0, 120)}`);
    try { return JSON.parse(text); } catch (_) { return null; }
  }

  async compareAndSet(base, value) {
    const r = await this.command(['EVAL', CAS_LUA, '1', this.key, base == null ? '' : String(base), String(value)]);
    return !!(r && Number(r.result) === 1);
  }

  async get() {
    const text = await this.call(`${this.base}/get/${encodeURIComponent(this.key)}`, 'GET');
    let parsed;
    try { parsed = JSON.parse(text); } catch (_) { return null; }
    if (!parsed || parsed.result == null) return null;
    return typeof parsed.result === 'string' ? parsed.result : JSON.stringify(parsed.result);
  }

  async set(value) {
    await this.call(`${this.base}/set/${encodeURIComponent(this.key)}`, 'POST', value);
    return true;
  }
}

module.exports = { UpstashStore, request };
