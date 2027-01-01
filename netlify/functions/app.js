'use strict';

// نسخة Netlify: الموقع والـ API بس. البوت بيفضل شغال على استضافة تانية
// وبيقرا ويكتب في نفس التخزين البعيد.
// الملف ده محوّل صغير بس: بياخد طلب Netlify ويحوّله لطلب Node عادي
// ويمرّره على نفس المدخل اللي أي استضافة سحابية بتستخدمه (api/index.js)،
// فالكود كله مسار واحد على كل استضافة.
const { Readable } = require('node:stream');
const entry = require('../../api/index');

function buildReq(event) {
  let pathname = event.path || '/';
  let search = '';
  const raw = event.rawUrl
    || `https://local${pathname}${event.rawQuery ? `?${event.rawQuery}` : ''}`;
  try {
    const u = new URL(raw);
    pathname = u.pathname;
    search = u.search;
  } catch (_) {
    if (event.rawQuery) search = `?${event.rawQuery}`;
  }

  const headers = {};
  for (const [k, v] of Object.entries(event.headers || {})) {
    headers[String(k).toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v);
  }
  if (!headers['x-forwarded-proto']) headers['x-forwarded-proto'] = 'https';
  if (!headers.host) headers.host = 'localhost';

  let body = Buffer.alloc(0);
  if (event.body) {
    body = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64')
      : Buffer.from(String(event.body), 'utf8');
  }

  const req = Readable.from(body.length ? [body] : []);
  req.method = String(event.httpMethod || 'GET').toUpperCase();
  req.url = pathname + search;
  req.headers = headers;
  req.socket = { encrypted: true };
  return req;
}

function buildRes() {
  let finish;
  const done = new Promise((resolve) => { finish = resolve; });
  const chunks = [];
  const headers = {};

  const res = {
    statusCode: 200,
    headersSent: false,
    writeHead(code, hdrs) {
      this.statusCode = code;
      if (hdrs) {
        for (const [k, v] of Object.entries(hdrs)) this.setHeader(k, v);
      }
      this.headersSent = true;
      return this;
    },
    setHeader(k, v) { headers[String(k).toLowerCase()] = v; },
    getHeader(k) { return headers[String(k).toLowerCase()]; },
    removeHeader(k) { delete headers[String(k).toLowerCase()]; },
    write(chunk) {
      if (chunk && chunk.length) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8'));
      }
      return true;
    },
    end(chunk) {
      if (chunk && chunk.length) this.write(chunk);
      this.headersSent = true;
      const body = Buffer.concat(chunks);
      const flat = {};
      const multi = {};
      let hasMulti = false;
      for (const [k, v] of Object.entries(headers)) {
        if (Array.isArray(v)) {
          flat[k] = v.join(', ');
          multi[k] = v.map(String);
          hasMulti = true;
        } else {
          flat[k] = String(v);
        }
      }
      const out = {
        statusCode: this.statusCode,
        headers: flat,
        body: body.toString('base64'),
        isBase64Encoded: true,
      };
      if (hasMulti) out.multiValueHeaders = multi;
      finish(out);
    },
  };

  return { res, done };
}

exports.handler = async (event) => {
  const req = buildReq(event);
  const { res, done } = buildRes();
  const work = entry(req, res);
  const out = await done;
  try { await work; } catch (_) {}
  return out;
};
