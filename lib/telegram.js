'use strict';

// الموديولات دي على Node بس؛ في وضع الموقع بس على Workers مش بنستخدم تلجرام أصلاً.

function post(url, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === 'https:' ? require('node:https') : require('node:http');
    const payload = Buffer.from(JSON.stringify(body || {}), 'utf8');
    const req = lib.request({
      protocol: u.protocol,
      hostname: u.hostname,
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: u.pathname + u.search,
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': payload.length,
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        try {
          resolve(JSON.parse(text));
        } catch (err) {
          reject(new Error(`رد غير مفهوم من تلجرام: ${text.slice(0, 200)}`));
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(timeoutMs || 70000, () => req.destroy(new Error('انتهت مهلة الاتصال بتلجرام')));
    req.write(payload);
    req.end();
  });
}

class Telegram {
  constructor({ token, apiBase }) {
    this.token = token;
    this.apiBase = (apiBase || 'https://api.telegram.org').replace(/\/$/, '');
  }

  call(method, params, timeoutMs) {
    return post(`${this.apiBase}/bot${this.token}/${method}`, params, timeoutMs);
  }

  getMe() { return this.call('getMe', {}); }

  sendMessage(chatId, text, extra) {
    return this.call('sendMessage', Object.assign({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
    }, extra || {}));
  }

  editMessageText(chatId, messageId, text, extra) {
    return this.call('editMessageText', Object.assign({
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
    }, extra || {}));
  }

  answerCallbackQuery(id, text) {
    return this.call('answerCallbackQuery', { callback_query_id: id, text: text || undefined });
  }

  setMyCommands(commands) {
    return this.call('setMyCommands', { commands });
  }

  // زرار المنيو لازم يشاور على نفس التطبيق، وإلا أي حد يدخل من هناك
  // بيلاقي عنوان قديم مش بتاعنا.
  setMenuButton(url, text) {
    return this.call('setChatMenuButton', {
      menu_button: { type: 'web_app', text: text || 'صلاتي', web_app: { url } },
    });
  }

  getUpdates(offset, timeoutSec) {
    return this.call('getUpdates', {
      offset,
      timeout: timeoutSec,
      allowed_updates: ['message', 'callback_query'],
    }, (timeoutSec + 20) * 1000);
  }
}

module.exports = { Telegram };
