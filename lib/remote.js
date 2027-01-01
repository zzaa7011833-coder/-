'use strict';

const https = require('node:https');
const http = require('node:http');

// عميل صغير لـ Upstash Redis عبر REST. من غير أي مكتبات خارجية.
function request(urlStr, token, method, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(urlStr); } catch (err) { return reject(err); }
    const lib = u.protocol === 'http:' ? http : https;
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

class UpstashStore {
  constructor(cfg) {
    this.base = String(cfg.url).replace(/\/+$/, '');
    this.token = cfg.token;
    this.key = cfg.key || 'salah:db';
  }

  async get() {
    const text = await request(`${this.base}/get/${encodeURIComponent(this.key)}`, this.token, 'GET');
    let parsed;
    try { parsed = JSON.parse(text); } catch (_) { return null; }
    if (!parsed || parsed.result == null) return null;
    return typeof parsed.result === 'string' ? parsed.result : JSON.stringify(parsed.result);
  }

  async set(value) {
    await request(`${this.base}/set/${encodeURIComponent(this.key)}`, this.token, 'POST', value);
    return true;
  }
}

module.exports = { UpstashStore, request };
