'use strict';

// زرار واحد بيفتح التطبيق. البوت مش بيسجّل حاجة بنفسه، هو بس بيبلّغ.
function appKeyboard(app, key) {
  if (!app.cfg.publicUrl) return undefined;
  const base = app.cfg.publicUrl.replace(/\/$/, '');
  const url = key ? `${base}/?s=${encodeURIComponent(key)}` : `${base}/`;
  return { inline_keyboard: [[{ text: 'افتح التطبيق', web_app: { url } }]] };
}

module.exports = { appKeyboard };
