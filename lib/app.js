'use strict';

const { Store } = require('./store');
const { Telegram } = require('./telegram');
const { computeDay, dateKeyInZone, addDays } = require('./prayer');
const { handleUpdate } = require('./handlers');
const { tick } = require('./scheduler');

const DEFAULTS = {
  apiBase: 'https://api.telegram.org',
  timeZone: 'Africa/Cairo',
  lat: 30.0444,
  lon: 31.2357,
  fajrAngle: 19.5,
  ishaAngle: 17.5,
  asrFactor: 1,
  nudgeMinutes: 30,
  pollSeconds: 25,
  tickSeconds: 20,
  publicUrl: '',
  cityName: 'القاهرة',
  devMode: false,
  devUsers: {},
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createApp(cfg) {
  const config = Object.assign({}, DEFAULTS, cfg);
  const store = new Store(config.dbPath, config.remote, { noFs: config.noFs });
  // المالك: من البيئة لو متسجل، وإلا بيفضل فاضي لحد ما يتحدد
  if (config.ownerId && !store.data.owner.id) {
    store.data.owner = { id: String(config.ownerId) };
    store.save();
  }
  const tg = new Telegram({ token: config.token, apiBase: config.apiBase });

  const app = {
    cfg: config,
    db: store,
    tg,
    running: false,
    startedAt: Date.now(),
    offset: 0,
    now: config.now || (() => new Date()),
    dateKey: (d) => dateKeyInZone(d.getTime(), config.timeZone),
    timesFor: (key) => computeDay(key, config),
    // نفس الحساب بس لمدينة معيّنة (إحداثياتها ومنطقتها الزمنية)
    timesForAt: (key, city) => computeDay(key, Object.assign({}, config, {
      lat: city && city.lat != null ? city.lat : config.lat,
      lon: city && city.lon != null ? city.lon : config.lon,
      timeZone: (city && city.tz) || config.timeZone,
    })),
    windowEndAt: (dateKey, prayerKey, city) => {
      const day = city ? computeDay(dateKey, Object.assign({}, config, { lat: city.lat, lon: city.lon, timeZone: city.tz })) : computeDay(dateKey, config);
      if (prayerKey === 'fajr') return day.times.sunrise;
      if (prayerKey === 'isha') {
        return (city
          ? computeDay(addDays(dateKey, 1), Object.assign({}, config, { lat: city.lat, lon: city.lon, timeZone: city.tz }))
          : computeDay(addDays(dateKey, 1), config)).times.fajr;
      }
      const order = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
      return day.times[order[order.indexOf(prayerKey) + 1]];
    },
    windowEnd: (dateKey, prayerKey) => app.windowEndAt(dateKey, prayerKey, null),
    tick: () => tick(app),
  };

  let pollTimer = null;
  let tickTimer = null;
  let server = null;

  async function pollLoop() {
    app.running = true;
    while (app.running) {
      try {
        const res = await tg.getUpdates(app.offset, config.pollSeconds);
        if (!res.ok) throw new Error(res.description || 'getUpdates فشل');
        for (const update of res.result) {
          app.offset = Math.max(app.offset, update.update_id + 1);
          await handleUpdate(app, update);
        }
      } catch (err) {
        console.error('[poll]', err.message);
        await sleep(3000);
      }
    }
  }

  async function safeTick() {
    try {
      await tick(app);
    } catch (err) {
      console.error('[tick]', err.message);
    }
  }

  app.start = async () => {
    await store.hydrate();
    if (config.webOnly) {
      console.log('[web] من غير بوت (وضع المعاينة)');
      if (config.port) {
        server = require('./http').createServer(app);
        server.listen(config.port, () => console.log(`[http] على البورت ${config.port}`));
      }
      await new Promise(() => {});
      return;
    }
    const me = await tg.getMe();
    if (!me.ok) throw new Error(`التوكن مش شغال: ${me.description || ''}`);
    app.botInfo = me.result;
    console.log(`[bot] شغال باسم @${me.result.username}`);

    await tg.setMyCommands([
      { command: 'start', description: 'البداية والمواقيت' },
      { command: 'today', description: 'مواقيت النهارده' },
      { command: 'board', description: 'لوحة المجموعة' },
      { command: 'code', description: 'كود المجموعة' },
      { command: 'rename', description: 'تغيير اسم المجموعة' },
      { command: 'leave', description: 'الخروج من المجموعة' },
      { command: 'web', description: 'كود دخول للموقع من المتصفح' },
      { command: 'stats', description: 'أرقام الموقع (لصاحب البوت)' },
    ]).catch(() => {});

    if (config.publicUrl) {
      await tg.setMenuButton(config.publicUrl, 'صلاتي')
        .then((r) => {
          if (r.ok) console.log(`[menu] زرار المنيو على ${config.publicUrl}`);
          else console.error('[menu]', r.description || '');
        })
        .catch((err) => console.error('[menu]', err.message));
    }

    if (config.port) {
      server = require('./http').createServer(app);
      server.listen(config.port, () => console.log(`[http] على البورت ${config.port}`));
    }

    pollTimer = setInterval(() => {}, 1 << 30); // مقبض بسيط عشان العملية تفضل عايشة
    safeTick();
    tickTimer = setInterval(safeTick, config.tickSeconds * 1000);
    await pollLoop();
  };

  app.stop = async () => {
    app.running = false;
    if (pollTimer) clearInterval(pollTimer);
    if (tickTimer) clearInterval(tickTimer);
    if (server) server.close();
    await store.flush();
  };

  return app;
}

module.exports = { createApp, DEFAULTS };
