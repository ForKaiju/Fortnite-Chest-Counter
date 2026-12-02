'use strict';

// Live treasure odds, scraped from fortnite.bot/treasure.
//
// The page renders one row per prize tier — the tier name and Epic's printed
// per-chest rate ("1 in 1,562,500") — plus the Treasure Hour rows that carry
// the three boosted multipliers. Epic only changes these between seasons, so
// the cache is pulled at boot and refreshed every six hours; the panel's
// Refresh button forces one on demand.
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

function saveCache() {
  try {
    fs.writeFileSync(path.join(dataDir, CACHE_NAME), JSON.stringify({
      fetchedAt: state.fetchedAt,
      source: state.source,
      items: state.items,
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
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ChestCounter/1.3.0',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const html = await res.text();
    const items = parsePage(html);
    if (!items) throw new Error('page layout not recognised');
    state.items = items;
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
  if (age >= FRESH_MS) {
    // boot pull in the background: the app serves state immediately
    pull().then(() => schedule(state.error ? RETRY_MS : FRESH_MS));
  } else {
    schedule(FRESH_MS - age);
  }
}

module.exports = { init, start, refresh, oddsFor, status, parsePage, PAGE_URL };
