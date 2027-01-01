'use strict';
// بيانات عرض: مجموعة فيها زياد وأحمد، ٦ أيام كاملة ورا بعض، والنهارده نصه
const fs = require('node:fs');
const path = require('node:path');
const { computeDay, dateKeyInZone, addDays } = require('../lib/prayer');

const dir = process.argv[2] || '/tmp/site-data';
fs.mkdirSync(dir, { recursive: true });
const today = dateKeyInZone(Date.now(), 'Africa/Cairo');
const P = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const full = () => Object.fromEntries(P.map((k) => [k, { at: 0, state: 'prayed' }]));

const code = 'F3GM';
const db = {
  version: 1,
  groups: { [code]: { code, name: 'مجموعة زياد', adminId: '111', createdAt: Date.now(), members: ['111', '222'] } },
  users: {
    111: { id: '111', name: 'زياد', username: 'zeyad', group: code, awaiting: null, joinedAt: Date.now() },
    222: { id: '222', name: 'أحمد', username: 'ahmed', group: code, awaiting: null, joinedAt: Date.now() },
    333: { id: '333', name: 'سارة', username: 'sara', group: null, awaiting: null, joinedAt: Date.now() },
  },
  marks: { [code]: {} },
  sent: {},
};

for (let i = 1; i <= 6; i += 1) {
  const k = addDays(today, -i);
  db.marks[code][k] = { 111: full(), 222: full() };
}
db.marks[code][today] = {
  111: { fajr: { at: 0, state: 'prayed' }, dhuhr: { at: 0, state: 'prayed' }, asr: { at: 0, state: 'prayed' } },
  222: { fajr: { at: 0, state: 'prayed' } },
};

fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify(db, null, 2));
console.log('seeded', today, 'group', code);
