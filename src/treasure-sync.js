'use strict';

// Live treasure odds, scraped from fortnite.bot/treasure.
//
// The page renders one row per prize tier — the tier name and Epic's printed
// per-chest rate ("1 in 1,562,500") — plus every Treasure Hour with its own
// boost trio. Boosts are per hour now (a Special can print 20x where the
// regular weekly window prints 7.5x), so the schedule rides along with the
// rates: the cache is pulled at boot and refreshed every six hours, and the
// panel's Refresh button forces one on demand.
//
// Everything degrades to the built-in table in server.js: a failed fetch, a
// page redesign, or no network leaves the last good cache in place and the
// app keeps counting with the rates it already had.

const fs = require('fs');
const path = require('path');

const PAGE_URL = 'https://fortnite.bot/treasure';
const CACHE_NAME = 'treasure-odds.json';
const FRESH_MS = 6 * 60 * 60 * 1000;   // normal refresh cadence
const RETRY_MS = 30 * 60 * 1000;       // after a failure
const FETCH_TIMEOUT_MS = 15000;
const MIN_ROWS = 4;                    // fewer parsed rows = page changed, keep the cache

// the page's chunk carries the announced hours as literal objects:
//   {start:"2026-12-05T16:20:00Z",end:"...",boosts:{goldOutfit:20,...},special:!0}
// Weekly windows are generated from a helper and are not literals, so this
// picks up the one-off/Special hours the season schedule never lists.
const HOUR_RE = /\{start:"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)",end:"([^"]+)",boosts:\{([^}]*)\}(,special:!0)?\}/g;
const BOOST_IDS = {
  goldOutfit: 'goldOutfit',
  pirateShop: 'shopAccess',
  shopAccess: 'shopAccess',
  vehicle: 'vehicleDecal',
  vehicleDecal: 'vehicleDecal',
};

// page order, and the fallback when a row's name cannot be read
const ROW_IDS = [
  'goldOutfit', 'shopAccess', 'vehicleDecal', 'pickBack',
  'jamTrack', 'loadingScreen', 'gizmo',
];

// name fragments → internal id, longest/most specific first
const NAME_IDS = [
  ['gold outfit', 'goldOutfit'],
  ['shop access', 'shopAccess'],
  ['shop token', 'shopAccess'],
  ['item shop', 'shopAccess'],
  ['vehicle', 'vehicleDecal'],
  ['decal', 'vehicleDecal'],
  ['pickaxe', 'pickBack'],
  ['back bling', 'pickBack'],
  ['jam track', 'jamTrack'],
  ['loading screen', 'loadingScreen'],
  ['gizmo', 'gizmo'],
];

let dataDir = __dirname;
let state = {
  fetchedAt: 0,      // epoch ms of the last successful pull
  source: null,      // 'fortnite.bot' once a pull has landed
  items: {},         // id → { base, boost }
  hours: [],         // [{ start, end, boosts, special }] in epoch ms
  error: null,       // last failure, kept for the panel's status line
  busy: false,
};
let timer = null;

const num = (v) => (Number.isFinite(v) ? v : 0);

function cleanText(s) {
  return String(s || '')
    .replace(/<!--.*?-->/gs, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#x27;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function idForName(name) {
  const n = cleanText(name).toLowerCase();
  if (!n) return null;
  for (const [needle, id] of NAME_IDS) if (n.includes(needle)) return id;
  return null;
}

// One <li> per tier. The name sits in the art group's aria-label on the
// multi-tile rows and in the visible span on the single-tile ones.
function readRows(html) {
  const rows = [];
  const chunks = html.split(/<li\b/i).slice(1);
  for (const chunk of chunks) {
    const li = chunk.split(/<\/li>/i)[0];
    const m = /1 in\s*([\d,]{1,12})/i.exec(li);
    if (!m) continue;
    const odds = parseInt(m[1].replace(/,/g, ''), 10);
    if (!Number.isFinite(odds) || odds < 2) continue;
    const aria = /role="group"[^>]*aria-label="([^"]+)"/i.exec(li);
    const vis = /<span class="hidden sm:inline">([^<]+)<\/span>/i.exec(li)
      || /<span class="sm:hidden">([^<]+)<\/span>/i.exec(li);
    const name = aria ? cleanText(aria[1]) : vis ? cleanText(vis[1]) : '';
    rows.push({ name, odds });
  }
  return rows;
}

// Treasure Hour rows: each carries its boost trio before the countdown.
function readHourBoost(html) {
  const chunks = html.split(/<li\b/i).slice(1);
  const rowBoost = (li) => {
    const out = {};
    // React leaves `<!-- -->` between the label text and the span; the gap
    // pattern tolerates comments but not the start of another element.
    const re = /(Gold Outfit|Pirate Shop Access|Vehicle &amp; Decal|Vehicle & Decal)(?:(?:<!--.*?-->)|[^<]){0,40}<span class="tnum font-bold text-buff">([\d.]+)×/gi;
    let m;
    while ((m = re.exec(li))) {
      const id = idForName(m[1]);
      const mult = parseFloat(m[2]);
      if (id && Number.isFinite(mult) && mult > 1) out[id] = mult;
    }
    return out;
  };
  // the row with the live countdown is the hour they are pointing at
  for (const chunk of chunks) {
    const li = chunk.split(/<\/li>/i)[0];
    if (!/--:--:--/.test(li)) continue;
    const b = rowBoost(li);
    if (Object.keys(b).length) return b;
  }
  for (const chunk of chunks) {
    const b = rowBoost(chunk.split(/<\/li>/i)[0]);
    if (Object.keys(b).length) return b;
  }
  return {};
}

function parsePage(html) {
  const rows = readRows(html);
  if (rows.length < MIN_ROWS) return null;
  const items = {};
  rows.forEach((row, i) => {
    const id = idForName(row.name) || ROW_IDS[i] || null;
    if (!id) return;
    items[id] = { base: row.odds };
  });
  const boost = readHourBoost(html);
  for (const id of Object.keys(boost)) {
    if (items[id]) items[id].boost = boost[id];
  }
  return items;
}

// Literal schedule entries from the page's chunk. Only announced/Special
// hours are literals; the weekly cadence is generated in the same chunk and
// stays owned by treasure-schedule.js.
function parseSchedule(texts) {
  const out = new Map();
  for (const text of texts) {
    HOUR_RE.lastIndex = 0;
    let m;
    while ((m = HOUR_RE.exec(text))) {
      const start = Date.parse(m[1]);
      const end = Date.parse(m[2]);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
      const boosts = {};
      for (const pair of m[3].split(',')) {
        const [rawKey, rawVal] = pair.split(':');
        const id = BOOST_IDS[String(rawKey).trim()];
        const mult = Number(rawVal);
        if (id && Number.isFinite(mult) && mult > 1) boosts[id] = mult;
      }
      if (!Object.keys(boosts).length) continue;
      out.set(start, { start, end, boosts, special: !!m[4] });
    }
  }
  // keep recently finished hours so a live window still resolves on load
  const cutoff = Date.now() - 2 * 24 * 60 * 60 * 1000;
  return [...out.values()].filter((h) => h.end > cutoff).sort((a, b) => a.start - b.start);
}

// The schedule is not in the HTML or the RSC payload: it lives in the page's
// JS chunk. Fetch the static chunks in parallel and take the one carrying the
// literal hour objects. Bounded and best-effort — an empty result leaves the
// last good schedule in place.
async function fetchSchedule(html) {
  const srcs = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)]
    .map((m) => {
      try { return new URL(m[1], PAGE_URL).href; } catch (e) { return ''; }
    })
    .filter((u) => u.startsWith('https://fortnite.bot/_next/static/'));
  if (!srcs.length) return [];
  const texts = await Promise.all(srcs.map(async (url) => {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ChestCounter/1.5.2' },
      });
      if (!res.ok) return '';
      const text = await res.text();
      return text.includes('boosts:{') ? text : '';
    } catch (e) { return ''; }
  }));
  return parseSchedule(texts);
}

function saveCache() {
  try {
    fs.writeFileSync(path.join(dataDir, CACHE_NAME), JSON.stringify({
      fetchedAt: state.fetchedAt,
      source: state.source,
      items: state.items,
      hours: state.hours,
    }), 'utf8');
  } catch (e) { /* cache is an optimisation, never a requirement */ }
}

function loadCache() {
  try {
    const saved = JSON.parse(fs.readFileSync(path.join(dataDir, CACHE_NAME), 'utf8'));
    if (!saved || typeof saved !== 'object') return;
    if (saved.items && typeof saved.items === 'object') {
      for (const id of ROW_IDS) {
        const it = saved.items[id];
        if (it && Number.isFinite(it.base) && it.base >= 2) {
          state.items[id] = {
            base: Math.round(it.base),
            ...(Number.isFinite(it.boost) && it.boost > 1 ? { boost: it.boost } : {}),
          };
        }
      }
    }
    if (Array.isArray(saved.hours)) {
      const cutoff = Date.now() - 2 * 24 * 60 * 60 * 1000;
      state.hours = saved.hours.filter((h) => h && Number.isFinite(h.start) &&
        Number.isFinite(h.end) && h.end > cutoff && h.end > h.start &&
        h.boosts && typeof h.boosts === 'object')
        .map((h) => ({ start: h.start, end: h.end, boosts: h.boosts, special: !!h.special }));
    }
    if (Number.isFinite(saved.fetchedAt)) state.fetchedAt = saved.fetchedAt;
    state.source = saved.source || (Object.keys(state.items).length ? 'cache' : null);
  } catch (e) { /* first run */ }
}

async function pull() {
  state.busy = true;
  const ctrl = new AbortController();
  const timerId = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(PAGE_URL, {
      signal: ctrl.signal,
      headers: {
        // the page serves the same HTML to a plain request; the UA only keeps
        // the CDN from handing back a bot wall
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ChestCounter/1.5.2',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const html = await res.text();
    const items = parsePage(html);
    if (!items) throw new Error('page layout not recognised');
    state.items = items;
    // schedule fetch is separate: a chunk failure keeps the last good hours
    const hours = await fetchSchedule(html);
    if (hours.length) state.hours = hours;
    state.fetchedAt = Date.now();
    state.source = 'fortnite.bot';
    state.error = null;
    saveCache();
    return state;
  } catch (e) {
    state.error = e && e.message ? e.message : String(e);
    return state;
  } finally {
    clearTimeout(timerId);
    state.busy = false;
  }
}

function schedule(ms) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(async () => {
    await pull();
    schedule(state.error ? RETRY_MS : FRESH_MS);
  }, Math.max(60000, ms));
  if (timer.unref) timer.unref();
}

// Odds for one tier: the live value when a pull has landed, otherwise null
// and the caller keeps its built-in table.
function oddsFor(id) {
  const it = state.items[id];
  if (!it || !Number.isFinite(it.base)) return null;
  return { base: it.base, boost: Number.isFinite(it.boost) ? it.boost : null };
}

// Announced hours, oldest first. Numeric epoch ms so the server can compare
// against its own clock without reparsing ISO strings every tick.
function hours() {
  return state.hours.map((h) => ({
    start: h.start, end: h.end,
    boosts: { ...h.boosts }, special: !!h.special,
  }));
}

function status() {
  return {
    live: !!state.fetchedAt,
    source: state.source,
    fetchedAt: state.fetchedAt || null,
    error: state.error,
    busy: state.busy,
    count: Object.keys(state.items).length,
    url: PAGE_URL,
  };
}

function init(dir) {
  if (dir) dataDir = dir;
  loadCache();
  return state;
}

async function refresh() {
  const s = await pull();
  schedule(s.error ? RETRY_MS : FRESH_MS);
  return status();
}

function start() {
  const age = state.fetchedAt ? Date.now() - state.fetchedAt : Infinity;
  // a cache from before the schedule rode along has rates but no hours; pull
  // once so the first launch after the upgrade shows this week's boosts
  if (age >= FRESH_MS || !state.hours.length) {
    // boot pull in the background: the app serves state immediately
    pull().then(() => schedule(state.error ? RETRY_MS : FRESH_MS));
  } else {
    schedule(FRESH_MS - age);
  }
}

module.exports = { init, start, refresh, oddsFor, hours, status, parsePage, parseSchedule, PAGE_URL };
