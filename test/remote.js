'use strict';
// اختبار التخزين البعيد (شكل Upstash REST) بمخدم محلي.
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../lib/store');
const { UpstashStore } = require('../lib/remote');

function assert(cond, msg) {
  if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; throw new Error(msg); }
  console.log('ok -', msg);
}

(async () => {
  let stored = null;
  let sets = 0;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.headers.authorization !== 'Bearer test-token') { res.writeHead(401); return res.end('no'); }
    if (req.method === 'GET' && url.pathname.startsWith('/get/')) {
      const key = decodeURIComponent(url.pathname.slice(5));
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ result: key === 'salah:db' ? stored : null }));
    }
    if (req.method === 'POST' && url.pathname.startsWith('/set/')) {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        stored = Buffer.concat(chunks).toString('utf8');
        sets += 1;
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ result: 'OK' }));
      });
      return;
    }
    res.writeHead(404); res.end('no');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const remote = new UpstashStore({ url: `http://127.0.0.1:${port}`, token: 'test-token', key: 'salah:db' });

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salah-remote-'));
  const first = new Store(path.join(dir, 'a.json'), remote);
  await first.hydrate();
  assert(sets === 1, 'أول تشغيل بيرفع النسخة المحلية لما مفيش نسخة بعيدة');

  first.data.marks['F3GM:2027-01-01:zeyad'] = { fajr: true };
  first.data.groups.F3GM = { code: 'F3GM', name: 'الشلة' };
  first.save();
  await first.flush();
  assert(stored && stored.includes('F3GM'), 'الحفظ بيرفع على التخزين البعيد');
  assert(JSON.parse(stored).marks['F3GM:2027-01-01:zeyad'].fajr === true, 'الشكل نفسه محفوظ');

  const second = new Store(path.join(dir, 'b.json'), remote);
  await second.hydrate();
  assert(second.data.groups.F3GM && second.data.groups.F3GM.name === 'الشلة', 'نسخة جديدة بتقرا البيانات من البعيد');
  assert(second.data.marks['F3GM:2027-01-01:zeyad'].fajr === true, 'الصلوات المسجلة رجعت زي ما هي');

  // مفيش remote: السلوك القديم زي ما هو
  const plain = new Store(path.join(dir, 'c.json'), null);
  await plain.hydrate();
  plain.data.users.u1 = { name: 'زياد' };
  plain.save();
  await plain.flush();
  assert(JSON.parse(fs.readFileSync(path.join(dir, 'c.json'), 'utf8')).users.u1.name === 'زياد', 'من غير تخزين بعيد بيفضل يكتب على الملف');

  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(process.exitCode ? 'فيه فشل' : 'كل اختبارات التخزين البعيد نجحت');
})().catch((err) => { console.error(err.message); process.exit(1); });
