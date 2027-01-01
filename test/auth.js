'use strict';
// التحقق من initData بشكل تلجرام الحقيقي (فيه signature) وبالشكل القديم
const crypto = require('node:crypto');
const { verifyInitData } = require('../lib/auth');

let pass = 0; let fail = 0;
function check(c, m) { if (c) { pass += 1; console.log('PASS', m); } else { fail += 1; console.log('FAIL', m); } }

const TOKEN = '123456:TEST-TOKEN';
const secret = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();

function make(fields, includeSig) {
  const f = Object.assign({}, fields);
  const keys = Object.keys(f).filter((k) => k !== 'hash' && (includeSig || k !== 'signature')).sort();
  const dcs = keys.map((k) => `${k}=${f[k]}`).join('\n');
  f.hash = crypto.createHmac('sha256', secret).update(dcs).digest('hex');
  return new URLSearchParams(f).toString();
}

const user = JSON.stringify({ id: 6933596187, first_name: 'ZEYAD' });
const now = Math.floor(Date.now() / 1000);
const base = { auth_date: String(now), query_id: 'AAFq', user };

// 1. تلجرام الحالي: signature موجود وجزء من الهاش
const withSig = make(Object.assign({ signature: 'abcSIG==' }, base), true);
check(!!verifyInitData(withSig, TOKEN), 'initData with signature validates');
check(verifyInitData(withSig, TOKEN).id === 6933596187, 'user id comes back');

// 2. عميل قديم: مفيش signature خالص
const noSig = make(base, true);
check(!!verifyInitData(noSig, TOKEN), 'initData without signature validates');

// 3. توكن غلط
check(verifyInitData(withSig, '999:OTHER') === null, 'wrong bot token rejected');

// 4. هاش متلاعب فيه
check(verifyInitData(withSig.replace(/hash=[0-9a-f]+/, 'hash=' + 'a'.repeat(64)), TOKEN) === null, 'tampered hash rejected');

// 5. initData قديمة أكتر من 24 ساعة
const old = make(Object.assign({}, base, { auth_date: String(now - 90000), signature: 'abcSIG==' }), true);
check(verifyInitData(old, TOKEN) === null, 'stale initData rejected');

// 6. فاضي
check(verifyInitData('', TOKEN) === null, 'empty initData rejected');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
