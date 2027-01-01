'use strict';
// سيرفر تلجرام وهمي للاختبار المحلي: نفس شكل Bot API
const http = require('node:http');

function createMock(port) {
  const outbox = [];
  const updates = [];
  let messageId = 100;
  const state = { outbox, updates };

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const bodyRaw = Buffer.concat(chunks).toString('utf8');
      let body = {};
      try { body = bodyRaw ? JSON.parse(bodyRaw) : {}; } catch (_) { body = {}; }

      if (req.url === '/_outbox') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(outbox));
        return;
      }
      if (req.url === '/_push') {
        updates.push(body);
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"ok":true}');
        return;
      }
      if (req.url === '/_reset') {
        outbox.length = 0; updates.length = 0;
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"ok":true}');
        return;
      }

      const match = req.url.match(/^\/bot([^/]+)\/(\w+)/);
      if (!match) { res.writeHead(404); res.end('{}'); return; }
      const method = match[2];

      const reply = (result) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, result }));
      };

      if (method === 'getMe') {
        reply({ id: 7777, is_bot: true, first_name: 'بوت الصلاة', username: 'salah_test_bot' });
        return;
      }
      if (method === 'getUpdates') {
        const offset = Number(body.offset || 0);
        const pending = updates.filter((u) => u.update_id >= offset);
        if (!pending.length) await new Promise((r) => setTimeout(r, 120));
        reply(pending.filter((u) => u.update_id >= offset));
        return;
      }
      if (method === 'sendMessage') {
        messageId += 1;
        const entry = {
          method,
          ts: Date.now(),
          params: body,
          result: { message_id: messageId, chat: { id: body.chat_id }, date: Math.floor(Date.now() / 1000), text: body.text },
        };
        outbox.push(entry);
        reply(entry.result);
        return;
      }
      if (method === 'editMessageText') {
        messageId += 1;
        const entry = { method, ts: Date.now(), params: body, result: { message_id: body.message_id } };
        outbox.push(entry);
        reply(entry.result);
        return;
      }
      outbox.push({ method, ts: Date.now(), params: body });
      reply(true);
    });
  });

  return new Promise((resolve) => {
    server.listen(port, () => resolve({ server, state, close: () => server.close() }));
  });
}

module.exports = { createMock };
