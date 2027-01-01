'use strict';
// مقارنة حسابنا بمواقيت Aladhan (طريقة الهيئة المصرية، method=5) لشهرين كاملين
const fs = require('node:fs');
const { computeDay, formatTime } = require('../lib/prayer');

const MAP = { fajr: 'Fajr', sunrise: 'Sunrise', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' };

function minutesOf(hhmm) {
  const m = String(hhmm).match(/(\d{1,2}):(\d{2})/);
  return +m[1] * 60 + +m[2];
}

let worst = 0;
const rows = [];
for (const file of process.argv.slice(2)) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8')).data;
  for (const day of data) {
    const [dd, mm, yyyy] = day.date.gregorian.date.split('-');
    const key = `${yyyy}-${mm}-${dd}`;
    const ours = computeDay(key).times;
    for (const [k, ref] of Object.entries(MAP)) {
      const shown = formatTime(ours[k]);
      let [h, mi] = shown.split(' ')[0].split(':').map(Number);
      if (shown.includes('م') && h !== 12) h += 12;
      if (shown.includes('ص') && h === 12) h = 0;
      const diff = h * 60 + mi - minutesOf(day.timings[ref]);
      if (Math.abs(diff) > Math.abs(worst)) worst = diff;
      if (Math.abs(diff) > 1) rows.push(`${key} ${k}: ours ${formatTime(ours[k])} vs ${day.timings[ref]} (${diff} min)`);
    }
  }
}
console.log('أكبر فرق بالدقايق:', worst);
console.log('اختلافات أكبر من دقيقة:', rows.length);
console.log(rows.slice(0, 15).join('\n'));
