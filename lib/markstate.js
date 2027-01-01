'use strict';

// حالات التسجيل:
// prayed = اتسجلت في وقتها · qada = اتسجلت بعد ما وقتها خلص · done = قضاها بعدين
// كلهم صلاة اتصلّت، فكلهم بيتحسبوا في العدد والسلسلة والنسبة.
// الفرق بينهم للعرض بس: الشاشة بتقول «قضاء» عشان يبان إنها كانت بعد الوقت.
const COUNTED = { prayed: true, qada: true, done: true };

function isCounted(state) {
  return !!COUNTED[state];
}

module.exports = { isCounted, COUNTED };
