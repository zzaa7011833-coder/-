'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { handleApi } = require('./api-handler');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const filePath = path.join(PUBLIC_DIR, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end('forbidden'); return; }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      // أي مسار تاني بيروح للصفحة الرئيسية (التطبيق صفحة واحدة)
      if (!path.extname(rel)) {
        fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (e2, html) => {
          if (e2) { res.writeHead(404); res.end('not found'); return; }
          res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' });
          res.end(html);
        });
        return;
      }
      res.writeHead(404); res.end('not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'content-type': MIME[ext] || 'application/octet-stream',
      'cache-control': ext === '.woff2' ? 'public, max-age=604800' : 'no-cache',
      'content-length': data.length,
    });
    res.end(data);
  });
}


// نفس المعالج بيشتغل على سيرفر Node عادي وعلى الاستضافات السحابية (serverless/workers).
async function handle(app, req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (await handleApi(app, req, res)) {
    // الدالة بتتجمد بعد الرد على الاستضافات السحابية، فلازم نتأكد إن أي كتابة وصلت.
    if (req.method === 'POST' || req.method === 'PUT') {
      try { await app.db.flush(); } catch (_) {}
    }
    return;
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    serveStatic(req, res, url);
    return;
  }

  res.writeHead(405); res.end('method not allowed');
}

function createServer(app) {
  return require('node:http').createServer((req, res) => handle(app, req, res));
}

module.exports = { createServer, handle };
