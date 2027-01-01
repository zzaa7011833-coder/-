'use strict';

// زرار واحد بيفتح التطبيق. البوت مش بيسجّل حاجة بنفسه، هو بس بيبلّغ.
function appKeyboard(app, key) {
  if (!app.cfg.publicUrl) return undefined;
  const base = app.cfg.publicUrl.replace(/\/$/, '');
  const url = key ? `${base}/?s=${encodeURIComponent(key)}` : `${base}/`;
  return { inline_keyboard: [[{ text: 'افتح التطبيق', web_app: { url } }]] };
}

// في الجروبات تلجرام مش بتسمح بزرار web_app، فبنبعت لينك يفتح البوت نفسه
// والتطبيق يتفتح من الشات الخاص.
function appLink(app) {
  const username = app.botInfo && app.botInfo.username;
  if (!username) return undefined;
  return { inline_keyboard: [[{ text: 'افتح التطبيق', url: `https://t.me/${username}?startapp` }]] };
}

module.exports = { appKeyboard, appLink };
