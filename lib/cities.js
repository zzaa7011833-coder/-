'use strict';

// مدن جاهزة: الاسم والإحداثيات والمنطقة الزمنية.
// الأوقات بتتحسب من الإحداثيات، فالاختيار مرة واحدة بيكفي.
const CITIES = [
  { id: 'cairo', name: 'القاهرة', lat: 30.0444, lon: 31.2357, tz: 'Africa/Cairo' },
  { id: 'giza', name: 'الجيزة', lat: 30.0131, lon: 31.2089, tz: 'Africa/Cairo' },
  { id: 'alex', name: 'الإسكندرية', lat: 31.2001, lon: 29.9187, tz: 'Africa/Cairo' },
  { id: 'mansoura', name: 'المنصورة', lat: 31.0409, lon: 31.3785, tz: 'Africa/Cairo' },
  { id: 'tanta', name: 'طنطا', lat: 30.7865, lon: 31.0004, tz: 'Africa/Cairo' },
  { id: 'zagazig', name: 'الزقازيق', lat: 30.5877, lon: 31.5020, tz: 'Africa/Cairo' },
  { id: 'damanhour', name: 'دمنهور', lat: 31.0341, lon: 30.4682, tz: 'Africa/Cairo' },
  { id: 'kfs', name: 'كفر الشيخ', lat: 31.1107, lon: 30.9388, tz: 'Africa/Cairo' },
  { id: 'damietta', name: 'دمياط', lat: 31.4165, lon: 31.8133, tz: 'Africa/Cairo' },
  { id: 'portsaid', name: 'بورسعيد', lat: 31.2653, lon: 32.3019, tz: 'Africa/Cairo' },
  { id: 'ismailia', name: 'الإسماعيلية', lat: 30.5965, lon: 32.2715, tz: 'Africa/Cairo' },
  { id: 'suez', name: 'السويس', lat: 29.9668, lon: 32.5498, tz: 'Africa/Cairo' },
  { id: 'banha', name: 'بنها', lat: 30.4660, lon: 31.1848, tz: 'Africa/Cairo' },
  { id: 'shebin', name: 'شبين الكوم', lat: 30.5543, lon: 31.0090, tz: 'Africa/Cairo' },
  { id: 'fayoum', name: 'الفيوم', lat: 29.3084, lon: 30.8428, tz: 'Africa/Cairo' },
  { id: 'benisuef', name: 'بني سويف', lat: 29.0661, lon: 31.0994, tz: 'Africa/Cairo' },
  { id: 'minya', name: 'المنيا', lat: 28.0871, lon: 30.7618, tz: 'Africa/Cairo' },
  { id: 'asyut', name: 'أسيوط', lat: 27.1783, lon: 31.1859, tz: 'Africa/Cairo' },
  { id: 'sohag', name: 'سوهاج', lat: 26.5591, lon: 31.6957, tz: 'Africa/Cairo' },
  { id: 'qena', name: 'قنا', lat: 26.1551, lon: 32.7160, tz: 'Africa/Cairo' },
  { id: 'luxor', name: 'الأقصر', lat: 25.6872, lon: 32.6396, tz: 'Africa/Cairo' },
  { id: 'aswan', name: 'أسوان', lat: 24.0889, lon: 32.8998, tz: 'Africa/Cairo' },
  { id: 'hurghada', name: 'الغردقة', lat: 27.2579, lon: 33.8116, tz: 'Africa/Cairo' },
  { id: 'sharm', name: 'شرم الشيخ', lat: 27.9158, lon: 34.3300, tz: 'Africa/Cairo' },
  { id: 'matruh', name: 'مرسى مطروح', lat: 31.3543, lon: 27.2373, tz: 'Africa/Cairo' },
  { id: 'arish', name: 'العريش', lat: 31.1316, lon: 33.7984, tz: 'Africa/Cairo' },
  { id: 'riyadh', name: 'الرياض', lat: 24.7136, lon: 46.6753, tz: 'Asia/Riyadh' },
  { id: 'jeddah', name: 'جدة', lat: 21.4858, lon: 39.1925, tz: 'Asia/Riyadh' },
  { id: 'makkah', name: 'مكة', lat: 21.3891, lon: 39.8579, tz: 'Asia/Riyadh' },
  { id: 'dubai', name: 'دبي', lat: 25.2048, lon: 55.2708, tz: 'Asia/Dubai' },
  { id: 'doha', name: 'الدوحة', lat: 25.2854, lon: 51.5310, tz: 'Asia/Qatar' },
  { id: 'kuwait', name: 'الكويت', lat: 29.3759, lon: 47.9774, tz: 'Asia/Kuwait' },
  { id: 'amman', name: 'عمّان', lat: 31.9539, lon: 35.9106, tz: 'Asia/Amman' },
  { id: 'beirut', name: 'بيروت', lat: 33.8938, lon: 35.5018, tz: 'Asia/Beirut' },
  { id: 'istanbul', name: 'إستانبول', lat: 41.0082, lon: 28.9784, tz: 'Europe/Istanbul' },
  { id: 'london', name: 'لندن', lat: 51.5074, lon: -0.1278, tz: 'Europe/London' },
  { id: 'paris', name: 'باريس', lat: 48.8566, lon: 2.3522, tz: 'Europe/Paris' },
  { id: 'berlin', name: 'برلين', lat: 52.5200, lon: 13.4050, tz: 'Europe/Berlin' },
  { id: 'newyork', name: 'نيويورك', lat: 40.7128, lon: -74.0060, tz: 'America/New_York' },
  { id: 'toronto', name: 'تورونتو', lat: 43.6532, lon: -79.3832, tz: 'America/Toronto' },
];

const DEFAULT_ID = 'cairo';
const byId = new Map(CITIES.map((c) => [c.id, c]));

function get(id) {
  return byId.get(String(id || '')) || byId.get(DEFAULT_ID);
}

function list() {
  return CITIES.map((c) => ({ id: c.id, name: c.name }));
}

module.exports = { CITIES, DEFAULT_ID, get, list };
