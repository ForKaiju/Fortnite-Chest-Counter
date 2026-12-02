/* Chest Counter — control panel logic.
 *
 * Three sources feed one counter:
 *   1. the key listener in the main process (press the interact key near a chest)
 *   2. the audio listener in this page (the chest's own break jingle — this is
 *      the only path that sees a chest destroyed by gunfire, because a destroyed
 *      chest never draws the "Search Chest" prompt OCR could read)
 *   3. the replay audit after a match ends
 *
 * Everything is listen-only: the panel reads state over SSE, writes settings
 * through the preload bridge, and posts nothing except an increment request
 * once a chest has actually been counted.
 */

'use strict';

// ── config ──────────────────────────────────────────────────────────────────

const CFG = {
  smartMode: true, keyVK: 69, keyName: 'E',
  tapMin: 80, tapMax: 900, holdMs: 3000, dedupeMs: 900,
  sfxOn: false, sfxVol: 60, promptGate: true,
  soundDetect: true, audioSens: 0.80,
};

const api = window.electronAPI || null;

function getConfig() {
  if (!api) return Promise.resolve({ ...CFG });
  return api.getConfig().then((c) => Object.assign(CFG, c)).catch(() => ({ ...CFG }));
}

function saveConfig(patch) {
  if (!api) return Promise.resolve({ ...CFG });
  return api.updateConfig(patch).then((c) => Object.assign(CFG, c)).catch(() => ({ ...CFG }));
}

const $ = (id) => document.getElementById(id);

// ── tabs ────────────────────────────────────────────────────────────────────

const TABS = ['live', 'treasure', 'replays', 'overlays', 'settings'];

function switchTab(name) {
  if (!TABS.includes(name)) name = 'live';
  for (const pane of document.querySelectorAll('.tabpane')) {
    pane.classList.toggle('active', pane.id === 'tab-' + name);
  }
  for (const btn of document.querySelectorAll('#railNav button')) {
    btn.classList.toggle('active', btn.dataset.tab === name);
  }
  try { localStorage.setItem('fct.tab', name); } catch (e) { /* private mode */ }
  // overlay previews measure their own width, which is 0 until the tab shows
  if (name === 'overlays') requestAnimationFrame(fitOverlayFrames);
}

for (const btn of document.querySelectorAll('#railNav button')) {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
}
switchTab((() => { try { return localStorage.getItem('fct.tab') || 'live'; } catch (e) { return 'live'; } })());

// ── toast ───────────────────────────────────────────────────────────────────

function toast(msg, cls) {
  const t = $('toast');
  if (!t) return;
  t.textContent = msg;
  t.className = 'show ' + (cls || '');
  clearTimeout(t._h);
  t._h = setTimeout(() => { t.className = ''; }, 2400);
}

// ── count sound ─────────────────────────────────────────────────────────────
// The panel plays the same jingle the detector listens for, so every playback
// has to be excluded from the matcher or one chest counts twice.

const sfxAudio = new Audio('/assets/chest-open.mp3');
sfxAudio.preload = 'auto';
let sfxLenMs = 900;

sfxAudio.addEventListener('loadedmetadata', () => {
  if (Number.isFinite(sfxAudio.duration)) sfxLenMs = Math.round(sfxAudio.duration * 1000);
});

function playSfx() {
  if (!CFG.sfxOn) return;
  try {
    sfxAudio.volume = Math.min(1, CFG.sfxVol / 100);
    sfxAudio.currentTime = 0;
    if (window.ChestAudio) window.ChestAudio.markSelfPlay(sfxLenMs + 350);
    sfxAudio.play().catch(() => {});
  } catch (e) { /* autoplay policy: the next click will unlock it */ }
}

function testSfx() {
  const keep = CFG.sfxOn;
  CFG.sfxOn = true;
  playSfx();
  CFG.sfxOn = keep;
}

// ── counters + hero animation ───────────────────────────────────────────────

let lastTotal = 0;
let lastToday = 0;
let firstState = true;

function bumpOnce(el) {
  if (!el) return;
  el.classList.remove('bump');
  void el.offsetWidth;
  el.classList.add('bump');
}

function fireChest() {
  const chest = $('heroChest');
  const ring = $('heroRing');
  const spark = $('heroSpark');
  if (chest) {
    chest.classList.remove('open');
    void chest.offsetWidth;
    chest.classList.add('open');
  }
  if (ring) {
    ring.classList.remove('fire');
    void ring.offsetWidth;
    ring.classList.add('fire');
  }
  if (spark) {
    spark.innerHTML = '';
    const colors = ['#f4c14b', '#ff9f1c', '#ff4d64', '#fff0b3', '#2fd47e', '#5aa9ff'];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      const d = 52 + Math.random() * 46;
      const p = document.createElement('i');
      const size = 4 + Math.random() * 5;
      p.style.width = size + 'px';
      p.style.height = size + 'px';
      p.style.background = colors[i % colors.length];
      p.style.setProperty('--tx', Math.cos(a) * d + 'px');
      p.style.setProperty('--ty', Math.sin(a) * d + 'px');
      p.style.animationDelay = i * 14 + 'ms';
      spark.appendChild(p);
      requestAnimationFrame(() => p.classList.add('go'));
    }
  }
}

function updateCounters(d) {
  const total = $('numTotal');
  const today = $('numToday');
  if (total) total.textContent = d.total ?? 0;
  if (today) today.textContent = d.today ?? 0;

  const grew = !firstState && ((d.total ?? 0) > lastTotal || (d.today ?? 0) > lastToday);
  if (grew) {
    bumpOnce(total);
    fireChest();
    playSfx();
  }
  lastTotal = d.total ?? 0;
  lastToday = d.today ?? 0;
  firstState = false;
}

// ── jackpot ─────────────────────────────────────────────────────────────────

function showJackpot(title, sub) {
  const jp = $('jackpot');
  if (!jp) return;
  $('jpTitle').textContent = title.toUpperCase();
  $('jpSub').textContent = sub;
  const conf = $('jpConfetti');
  conf.innerHTML = '';
  const colors = ['#f4c14b', '#ff8c00', '#ff4500', '#fff200', '#ffb300', '#2fd47e', '#ff4d64'];
  for (let i = 0; i < 70; i++) {
    const p = document.createElement('div');
    p.className = 'jp-conf';
    p.style.left = Math.random() * 100 + '%';
    p.style.width = 5 + Math.random() * 6 + 'px';
    p.style.height = 8 + Math.random() * 8 + 'px';
    p.style.background = colors[i % colors.length];
    p.style.animationDuration = 2.2 + Math.random() * 2 + 's';
    p.style.animationDelay = Math.random() * 0.8 + 's';
    conf.appendChild(p);
  }
  jp.classList.add('show');
  playSfx();
  setTimeout(() => jp.classList.remove('show'), 4200);
}

// ── treasure hour ───────────────────────────────────────────────────────────

const THR = {
  nextHourAt: null, hourEndsAt: null, hourMinutes: 60, hourSource: null,
  nextHours: [], weeks: [], week: { n: null, name: null }, lastLive: false,
};

const pad2 = (n) => String(n).padStart(2, '0');
const fmtN = (n) => Number(n || 0).toLocaleString('en-US');

// dry counters run into the thousands and the row has no room for separators
function fmtK(n) {
  const v = Math.round(Number(n) || 0);
  const a = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (a >= 1e6) return sign + (a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'm';
  if (a >= 1e4) return sign + Math.round(a / 1e3) + 'k';
  return sign + a.toLocaleString('en-US');
}

function fmtLeft(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return d + 'd ' + pad2(h) + ':' + pad2(m) + ':' + pad2(sec);
  return pad2(h) + ':' + pad2(m) + ':' + pad2(sec);
}

function fmtWhen(startMs, endMs) {
  const s = new Date(startMs);
  const e = new Date(endMs);
  const day = s.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const t = (x) => x.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const sameDay = s.toDateString() === e.toDateString();
  return day + ' · ' + t(s) + ' – ' + (sameDay ? '' : e.toLocaleDateString('en-US', { weekday: 'short' }) + ' ') + t(e);
}

function shortLeft(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return 'in ' + d + 'd ' + h + 'h';
  if (h > 0) return 'in ' + h + 'h ' + pad2(m) + 'm';
  return 'in ' + pad2(m) + 'm';
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function renderHourList() {
  const list = $('hourList');
  if (!list) return;
  const now = Date.now();
  if (!THR.nextHours.length) { list.innerHTML = ''; return; }
  list.innerHTML = THR.nextHours.map((w, i) => {
    const start = Date.parse(w.start);
    const end = Date.parse(w.end);
    const live = now >= start && now < end;
    const cls = live ? ' now' : (i === 0 ? ' next' : '');
    const tag = live ? 'live' : (i === 0 ? 'next' : 'soon');
    return '<div class="li' + cls + '">' +
      '<span class="tagcell">' + tag + '</span>' +
      '<span class="grow">' + esc(fmtWhen(start, end)) + '</span>' +
      '<span class="right">' + (live ? 'ends ' + fmtLeft(end - now) : shortLeft(start - now)) + '</span>' +
    '</div>';
  }).join('');
}

function renderWeeks() {
  const list = $('weekList');
  if (!list) return;
  const weeks = THR.weeks || [];
  const cur = THR.week && THR.week.n;
  list.innerHTML = weeks.map((w) => {
    const d1 = new Date(w.from + 'T12:00:00');
    const d2 = new Date(w.to + 'T12:00:00');
    const label = d1.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' – ' +
      (d2.getMonth() === d1.getMonth() ? d2.getDate() : d2.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
    const crew = w.crew
      ? '<img class="wk-crew" src="/img/treasure/' + esc(w.crew) + '" alt=""/>'
      : '<div class="wk-crew"></div>';
    const tiles = w.locked
      ? Array.from({ length: 6 }, () => '<div class="wk-item"><div class="wk-img empty">?</div><em>hidden</em></div>').join('')
      : (w.items || []).map((it) =>
          '<div class="wk-item" title="' + esc(it.type + ': ' + it.name) + '">' +
            '<div class="wk-img"><img src="/img/treasure/' + esc(it.img) + '" alt="' + esc(it.name) + '"/></div>' +
            '<em>' + esc(it.name) + '</em>' +
          '</div>').join('');
    return '<div class="wk' + (w.n === cur ? ' now' : '') + '">' +
      '<div class="wk-top">' + crew +
        '<div class="wk-meta">' +
          '<div class="wk-kicker">Week ' + w.n + (w.n === cur ? ' · live now' : '') + '</div>' +
          '<div class="wk-name">' + esc(w.name) + '</div>' +
          '<div class="wk-date">' + label + '</div>' +
        '</div>' +
        (w.locked ? '<span class="tag">locked</span>' : '') +
      '</div>' +
      '<div class="wk-items">' + tiles + '</div>' +
    '</div>';
  }).join('');
  const hint = $('weekNow');
  if (hint) hint.textContent = THR.week && THR.week.n ? 'week ' + THR.week.n + ' · ' + THR.week.name : 'between weeks';
}

function applyHourState(d) {
  if (!d) return;
  if (typeof d.hourMinutes === 'number') {
    THR.hourMinutes = d.hourMinutes;
    const sl = $('thrLenSlider');
    if (sl && +sl.value !== d.hourMinutes) { sl.value = d.hourMinutes; paintRange(sl); }
    const v = $('thrLenVal');
    if (v) v.textContent = d.hourMinutes + ' min';
  }
  if ('nextHourAt' in d) {
    THR.nextHourAt = d.nextHourAt || null;
    THR.hourEndsAt = d.hourEndsAt || null;
    THR.hourSource = d.hourSource || null;
    THR.nextHours = Array.isArray(d.nextHours) ? d.nextHours : THR.nextHours;

    const inp = $('thrWhen');
    if (inp && document.activeElement !== inp && THR.hourSource === 'override' && THR.nextHourAt) {
      const dt = new Date(THR.nextHourAt);
      inp.value = dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate()) +
        'T' + pad2(dt.getHours()) + ':' + pad2(dt.getMinutes());
    }
    if (inp && THR.hourSource !== 'override' && document.activeElement !== inp) inp.value = '';

    const badge = $('thrSchedBadge');
    if (badge) {
      const live = !!d.scheduledHour || !!d.treasureHour;
      badge.textContent = THR.hourSource === 'override' ? (live ? 'override · live' : 'override') : (live ? 'live now' : 'weekly');
      badge.className = 'tag' + (live ? ' gold' : '');
    }
    renderHourList();
  }
  if (d.week) {
    THR.weeks = d.week.weeks || THR.weeks;
    THR.week = { n: d.week.n || null, name: d.week.name || null };
    renderWeeks();
  }
  tickHourClock(true);
}

function tickHourClock(force) {
  const big = $('hourClockBig');
  const sub = $('hourClockSub');
  if (!big || !sub) return;
  const now = Date.now();
  if (!THR.nextHourAt || !THR.hourEndsAt) {
    big.textContent = '--:--:--';
    big.classList.remove('live');
    sub.textContent = 'no window scheduled';
    THR.lastLive = false;
    return;
  }
  const start = Date.parse(THR.nextHourAt);
  const end = Date.parse(THR.hourEndsAt);
  const live = now >= start && now < end;
  if (live) {
    big.textContent = fmtLeft(end - now);
    big.classList.add('live');
    sub.textContent = 'treasure hour live · ' + fmtWhen(start, end);
  } else if (now >= end) {
    big.textContent = '--:--:--';
    big.classList.remove('live');
    sub.textContent = 'hour finished · next window loads automatically';
  } else {
    big.textContent = fmtLeft(start - now);
    big.classList.remove('live');
    sub.textContent = fmtWhen(start, end);
  }
  if (!force && live !== THR.lastLive) {
    fetch('/api/state').then((r) => r.json()).then(renderTreasure).catch(() => {});
  }
  THR.lastLive = live;

  const bucket = Math.floor(now / 60000);
  if (force || bucket !== tickHourClock._bucket) {
    tickHourClock._bucket = bucket;
    renderHourList();
  }
}

async function scheduleHour() {
  const inp = $('thrWhen');
  if (!inp || !inp.value) { toast('pick a date and time first', 'err'); return; }
  const when = new Date(inp.value);
  if (!Number.isFinite(when.getTime())) { toast('that date is not valid', 'err'); return; }
  const r = await fetch('/api/treasure-hour', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nextAt: when.toISOString(), minutes: THR.hourMinutes }),
  }).then((x) => x.json()).catch(() => null);
  if (!r || r.error) { toast('could not save the schedule', 'err'); return; }
  const d = await fetch('/api/state').then((x) => x.json()).catch(() => null);
  if (d) applyHourState(d);
  toast('treasure hour override armed — odds flip automatically', 'ok');
}

async function clearHour() {
  await fetch('/api/treasure-hour', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nextAt: null }),
  }).catch(() => null);
  const inp = $('thrWhen');
  if (inp) inp.value = '';
  const d = await fetch('/api/state').then((x) => x.json()).catch(() => null);
  if (d) applyHourState(d);
  toast('override cleared — weekly schedule back', 'ok');
}

function onHourLen(el) {
  THR.hourMinutes = parseInt(el.value, 10);
  const lab = $('thrLenVal');
  if (lab) lab.textContent = THR.hourMinutes + ' min';
  paintRange(el);
  if (THR.hourSource === 'override' && THR.nextHourAt) {
    fetch('/api/treasure-hour', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nextAt: THR.nextHourAt, minutes: THR.hourMinutes }),
    }).catch(() => {});
  }
  tickHourClock(true);
}

setInterval(() => tickHourClock(false), 1000);

// ── treasure table ──────────────────────────────────────────────────────────

function renderTreasure(d) {
  if (!d) return;
  const rate = $('thrRate');
  if (rate) rate.textContent = (d.chestsHour || 0) + ' chests/hr';

  const rows = d.treasure || [];
  const byId = {};
  for (const it of rows) byId[it.id] = it;

  // where the numbers came from — the tag is the honest answer, and it turns
  // red the moment the last pull failed
  const odds = d.odds || {};
  const srcTag = $('oddsTag');
  if (srcTag) {
    srcTag.textContent = odds.live ? 'fortnite.bot' : 'built-in odds';
    srcTag.className = 'tag' + (odds.live ? ' green' : odds.error ? ' red' : '');
    if (odds.error) srcTag.title = 'last refresh failed: ' + odds.error;
    else if (odds.url) srcTag.title = odds.url;
  }
  const when = $('oddsWhen');
  if (when) {
    if (odds.busy) when.textContent = 'refreshing…';
    else if (odds.live && odds.fetchedAt) when.textContent = 'synced ' + agoText(odds.fetchedAt) + ' · ' + (odds.count || 0) + ' tiers';
    else if (odds.error) when.textContent = 'site did not answer — using built-in rates';
    else when.textContent = 'not synced yet';
  }

  // the boost trio follows the scraped table too, so a reworked Treasure Hour
  // never leaves the old 7.5× / 1.5× / 10× printed on the panel
  const boosts = ['goldOutfit', 'shopAccess', 'vehicleDecal']
    .map((id) => (byId[id] && byId[id].boost) || null);
  if (boosts.some(Boolean)) {
    const desc = $('thrBoostDesc');
    if (desc) desc.textContent = 'Boosted odds (' + boosts.map((b) => (b || '—') + '×').join(' / ') + ')';
    const boxes = { mxOutfit: 'goldOutfit', mxShop: 'shopAccess', mxVehicle: 'vehicleDecal' };
    for (const [elId, id] of Object.entries(boxes)) {
      const el = $(elId);
      const b = byId[id] && byId[id].boost;
      if (el && b) el.textContent = b + '×';
    }
  }

  const hour = !!d.treasureHour;
  const sw = $('thrHourSwitch');
  if (sw) {
    const manual = typeof d.manualHour === 'boolean' ? d.manualHour : hour;
    if (sw.checked !== manual) sw.checked = manual;
  }
  const autoSw = $('thrAutoSwitch');
  if (autoSw && typeof d.autoFound === 'boolean' && autoSw.checked !== d.autoFound) autoSw.checked = d.autoFound;

  const badge = $('thrBadge');
  if (badge) {
    badge.style.display = hour ? 'inline-block' : 'none';
    badge.textContent = 'hour · boosted';
  }

  const list = $('thrRows');
  if (!list) return;
  list.innerHTML = rows.map((it) => {
    const boosted = hour && it.odds !== it.base;
    const recent = it.lastFound && Date.now() - new Date(it.lastFound).getTime() < 3600000;
    const left = it.expectedLeft;
    const overdue = left <= 0;
    return '<div class="prize' + (recent ? ' recent' : '') + '">' +
      '<div class="p-main">' +
        '<div class="p-name">' + esc(it.name) +
          (it.foundCount ? '<em>×' + it.foundCount + '</em>' : '') + '</div>' +
        '<div class="p-meta">1 in ' + fmtN(it.base) +
          (boosted ? ' → <b>1 in ' + fmtN(it.odds) + '</b>' : '') +
          (it.live ? ' <span class="live-dot" title="live odds"></span>' : '') + '</div>' +
      '</div>' +
      '<div class="p-stats">' +
        '<div><b class="dry">' + fmtK(it.chestsSince) + '</b><span>dry</span></div>' +
        '<div><b class="od' + (boosted ? ' boost' : '') + '">' + fmtK(Math.abs(left)) + '</b><span>' +
          (overdue ? 'overdue' : 'to go') + '</span></div>' +
      '</div>' +
      '<button class="btn sm gold" onclick="markFound(\'' + esc(it.id) + '\')">Found</button>' +
    '</div>';
  }).join('');
}

function agoText(ts) {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return m + 'm ago';
  const h = Math.round(m / 60);
  if (h < 36) return h + 'h ago';
  return Math.round(h / 24) + 'd ago';
}

async function refreshOdds(btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Refreshing…'; }
  try {
    const r = await fetch('/api/treasure/refresh', { method: 'POST' })
      .then((x) => x.json())
      .catch(() => null);
    if (r && r.live) toast('odds synced from fortnite.bot — ' + r.count + ' tiers', 'ok');
    else toast('fortnite.bot did not answer — rates unchanged', 'err');
    const d = await fetch('/api/state').then((x) => x.json()).catch(() => null);
    if (d) renderTreasure(d);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Refresh'; }
  }
}

async function toggleTreasureHour(on) {
  const c = await fetch('/api/config', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ treasureHour: on }),
  }).then((r) => r.json()).catch(() => null);
  const sw = $('thrHourSwitch');
  if (sw && c) sw.checked = !!c.treasureHour;
  toast(c && c.treasureHour ? 'treasure hour ON — boosted odds live' : 'treasure hour off', 'ok');
}

async function toggleAutoFound(on) {
  const c = await fetch('/api/config', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ autoFound: on }),
  }).then((r) => r.json()).catch(() => null);
  const sw = $('thrAutoSwitch');
  if (sw && c) sw.checked = !!c.autoFound;
  toast(c && c.autoFound ? 'prize banner reader ON — the reveal marks its tier' : 'prize banner reader off — mark prizes by hand', 'ok');
}

async function markFound(id) {
  await fetch('/api/treasure', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ item: id }),
  }).catch(() => {});
}

async function clearFinds() {
  if (!confirm('Clear every found treasure item? The Items overlay resets to empty.')) return;
  await fetch('/api/treasure/reset', { method: 'POST' }).catch(() => {});
  toast('found history cleared', 'ok');
}

// ── sliders ─────────────────────────────────────────────────────────────────

function paintRange(el) {
  if (!el || el.type !== 'range') return;
  const min = parseFloat(el.min) || 0;
  const max = parseFloat(el.max) || 100;
  const pct = ((parseFloat(el.value) - min) / (max - min || 1)) * 100;
  el.style.setProperty('--fill', Math.max(0, Math.min(100, pct)) + '%');
}

const debounce = {};
function onSlider(key, el) {
  const val = key === 'sfxOn' ? el.checked
    : key === 'audioSens' ? (parseInt(el.value, 10) || 80) / 100
    : parseInt(el.value, 10);

  const labels = {
    tapMin: ['tapMinVal', val + ' ms'],
    tapMax: ['tapMaxVal', val + ' ms'],
    holdMs: ['holdMsVal', val + ' ms'],
    dedupeMs: ['dedupeVal', val + ' ms'],
    sfxVol: ['sfxVolVal', val + '%'],
    audioSens: ['soundSensVal', (val * 100).toFixed(0) + '%'],
  };
  const lab = labels[key];
  if (lab) { const el2 = $(lab[0]); if (el2) el2.textContent = lab[1]; }

  paintRange(el);
  CFG[key] = val;
  if (key === 'sfxOn') {
    const tag = $('sfxTag');
    if (tag) {
      tag.textContent = val ? CFG.sfxVol + '%' : 'off';
      tag.className = 'tag' + (val ? ' green' : '');
    }
  }
  if (key === 'audioSens' && window.ChestAudio) window.ChestAudio.setSensitivity(val);

  clearTimeout(debounce[key]);
  debounce[key] = setTimeout(() => {
    saveConfig({ [key]: val }).then((c) => {
      if (key === 'tapMin' || key === 'tapMax' || key === 'holdMs') setSmartNote();
      if (key === 'dedupeMs') syncConfigUI();
      return c;
    });
  }, 220);
}

function setSmartNote() {
  const note = $('modeNote');
  if (!note) return;
  note.innerHTML = CFG.smartMode
    ? '<b>Smart Tap</b>: a quick press between ' + CFG.tapMin + ' and ' + CFG.tapMax +
      ' ms counts the moment you release. Longer presses are ignored, so looting menus never count.'
    : '<b>Legacy</b>: hold the key for ' + CFG.holdMs + ' ms to count. Release early to cancel.';
}

function setSmartBtn(on) {
  CFG.smartMode = on;
  const badge = $('modeBadge');
  if (badge) {
    badge.textContent = on ? 'Smart Tap' : 'Legacy Hold';
    badge.className = 'tag ' + (on ? 'gold' : 'red') + ' click';
  }
  setSmartNote();
}

function toggleSmart() {
  saveConfig({ smartMode: !CFG.smartMode }).then((c) => {
    setSmartBtn(!!c.smartMode);
    toast(c.smartMode ? 'Smart Tap — quick presses only' : 'Legacy Hold — hold to count', 'ok');
  });
}

// ── audio listener ──────────────────────────────────────────────────────────

const AUDIO = { status: null, running: false, level: 0 };

function audioDot(state) {
  const dot = $('sSoundDot');
  if (!dot) return;
  dot.className = state;
}

function setSoundText(text, dim) {
  const el = $('sSound');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('dim', !!dim);
}

function paintAudio() {
  const st = (window.ChestAudio && window.ChestAudio.status()) || { running: false, score: 0, reason: 'stopped' };
  AUDIO.status = st;

  const chip = $('chipSoundDot');
  const on = !!st.running && !!st.enabled;
  if (chip) chip.className = 'dot' + (on ? ' live' : st.error ? ' error' : '');

  const dot = $('sSoundDot');
  if (dot) dot.className = st.running ? (on ? 'live' : 'on') : (st.error ? 'error' : '');

  const num = $('meterNum');
  const fill = $('meterFill');
  const hint = $('meterHint');
  const score = st.score || 0;
  if (num) {
    num.textContent = score.toFixed(2);
    num.classList.toggle('hit', score >= (CFG.audioSens || 0.8));
  }
  if (fill) fill.style.width = Math.round(score * 100) + '%';
  if (hint) {
    hint.textContent = st.running
      ? 'listening to the playback device · threshold ' + Math.round((CFG.audioSens || 0.8) * 100) + '%'
      : st.error || 'audio loopback unavailable';
  }
  setSoundText(st.running ? (on ? 'live' : 'paused') : 'idle', !st.running);
}

function wireAudio() {
  const a = window.ChestAudio;
  if (!a) return;
  a.on('level', (p) => {
    const num = $('meterNum');
    const fill = $('meterFill');
    if (num) num.textContent = (p.score || 0).toFixed(2);
    if (fill) fill.style.width = Math.round((p.score || 0) * 100) + '%';
  });
  a.on('hit', (p) => {
    toast('chest heard · ' + p.score.toFixed(2), 'ok');
    postBump('audio');
  });
  a.on('state', () => paintAudio());
}

async function startAudio() {
  if (!window.ChestAudio) return;
  await getConfig();
  window.ChestAudio.setSensitivity(CFG.audioSens || 0.8);
  window.ChestAudio.setEnabled(true);
  const st = await window.ChestAudio.start();
  paintAudio();
  if (st && st.error) toast('audio listener: ' + st.error, 'err');
}

function stopAudio() {
  if (window.ChestAudio) window.ChestAudio.stop();
  paintAudio();
}

function onSoundDetect(on) {
  CFG.soundDetect = !!on;
  saveConfig({ soundDetect: !!on });
  if (!api) {
    toast(on ? 'the break listener needs the desktop app' : 'chest break listener off', on ? 'err' : 'ok');
    return;
  }
  if (on) startAudio(); else stopAudio();
  const chip = $('chipSoundDot');
  if (chip) chip.className = 'dot' + (on ? ' live' : '');
  toast(on ? 'chest break listener ON — gunfire breaks count too' : 'chest break listener off', 'ok');
}

async function runSoundTest() {
  if (!window.ChestAudio) { toast('audio listener unavailable', 'err'); return; }
  const btn = $('btnSoundTest');
  if (btn) { btn.disabled = true; btn.textContent = 'testing…'; }
  let res = { ok: false, score: 0, error: 'no result' };
  try { res = await window.ChestAudio.test(); } catch (e) { res = { ok: false, score: 0, error: String(e) }; }
  if (btn) { btn.disabled = false; btn.textContent = 'Test listener'; }
  const score = (res.score || 0).toFixed(2);
  if (res.ok) toast('listener hears the jingle · match ' + score, 'ok');
  else toast('no match (' + score + ') — turn the volume up or pick another output device', 'err');
}

// ── key listener ────────────────────────────────────────────────────────────

let hookOn = true;
let captureMode = false;

function setHookUI(on) {
  hookOn = on;
  const sw = $('listenerSwitch');
  if (sw) sw.checked = on;
  const dot = $('sKeyDot');
  if (dot) dot.className = on ? 'on' : '';
  const chip = $('chipListenerDot');
  if (chip) chip.className = 'dot' + (on ? 'on' : '');
  const txt = $('chipListenerText');
  if (txt) txt.textContent = on ? 'Listener' : 'Panel only';
  const key = $('keyStatus');
  if (key) key.innerHTML = on
    ? 'Global listener active — press <b>' + esc(CFG.keyName) + '</b> in game'
    : 'Listener off — panel-focused mode only';
  const cap = $('keyStatusKey');
  if (cap) cap.textContent = CFG.keyName;
}

async function toggleHook(on) {
  if (!api) { setHookUI(on); return; }
  const st = await api.keyhookToggle(on).catch(() => ({ want: on }));
  setHookUI(!!st.want);
}

async function onPromptGate(on) {
  CFG.promptGate = !!on;
  await saveConfig({ promptGate: !!on });
  toast(on ? 'chest prompt gate ON — E counts only near chests' : 'prompt gate off — every E tap counts', 'ok');
}

async function captureKey() {
  if (captureMode) { endCapture(); return; }
  captureMode = true;
  const d = $('keyDisplay');
  const btn = $('keyCapBtn');
  if (d) { d.classList.add('listening'); d.textContent = 'press a key…'; }
  if (btn) btn.textContent = 'Cancel';
}

function endCapture() {
  captureMode = false;
  const d = $('keyDisplay');
  const btn = $('keyCapBtn');
  if (d) { d.classList.remove('listening'); d.textContent = CFG.keyName; }
  if (btn) btn.textContent = 'Change key';
}

document.addEventListener('keydown', (e) => {
  if (captureMode) {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') { endCapture(); return; }
    const vk = e.keyCode;
    if (vk < 8 || vk > 254) return;
    const name = e.key.length === 1 ? e.key.toUpperCase() : e.key;
    saveConfig({ keyVK: vk, keyName: name }).then(() => {
      endCapture();
      setHookUI(hookOn);
      toast('keybind set to ' + name + ' — listener restarted', 'ok');
    });
  }
});

// ── panel-focused fallback (only while the global listener is off) ──────────

let panelDown = false;
let panelStart = 0;

document.addEventListener('keydown', (e) => {
  if (captureMode || hookOn) return;
  if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.keyCode !== CFG.keyVK || panelDown) return;
  panelDown = true;
  panelStart = Date.now();
  const dot = $('sKeyDot');
  if (dot) dot.className = 'live';
});

document.addEventListener('keyup', (e) => {
  if (!panelDown || e.keyCode !== CFG.keyVK) return;
  panelDown = false;
  const dur = Date.now() - panelStart;
  const dot = $('sKeyDot');
  if (dot) dot.className = hookOn ? 'on' : 'on';
  if (CFG.smartMode && (dur < CFG.tapMin || dur > CFG.tapMax)) return;
  if (!CFG.smartMode && dur < CFG.holdMs) return;
  postBump('panel');
});

// ── bump ────────────────────────────────────────────────────────────────────

async function postBump(source) {
  try {
    await fetch('/api/bump', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: source || 'panel' }),
    });
  } catch (e) { /* the server is local; a miss is a lost tap, not a crash */ }
}

function doBump() { postBump('manual'); }

// ── replays ─────────────────────────────────────────────────────────────────

async function loadReplays() {
  try {
    const st = await (await fetch('/api/replays')).json();
    const dot = $('replayDot');
    const badge = $('replayBadge');
    const status = $('replayStatus');
    if (st.watching) {
      if (dot) dot.className = 'dot on';
      if (badge) { badge.textContent = 'watching'; badge.className = 'tag gold'; }
      if (status) status.textContent = 'Watching Fortnite\\Saved\\Demos — parses after each match ends';
    } else {
      if (dot) dot.className = 'dot error';
      if (badge) { badge.textContent = 'off'; badge.className = 'tag red'; }
      if (status) status.textContent = 'Replay folder not found — turn replays on in Fortnite settings';
    }
    const own = $('rpOwn');
    const added = $('rpAdded');
    const matches = $('rpMatches');
    if (own) own.textContent = st.totalOwn || 0;
    if (added) added.textContent = st.totalAdded || 0;
    if (matches) matches.textContent = st.matches || 0;

    const fails = (st.history || []).filter((m) => m.ok === false).length;
    const tabDot = $('dotReplays');
    if (tabDot) tabDot.style.display = fails ? 'block' : 'none';
    const navBtn = document.querySelector('#railNav button[data-tab="replays"]');
    if (navBtn) navBtn.classList.toggle('alert', !!fails);

    const list = $('replayList');
    if (!list) return;
    if (!st.history || !st.history.length) { list.innerHTML = ''; return; }
    const rows = st.history.filter((m) => m.ok).slice(0, 5).map((m) => {
      const t = new Date(m.parsedAt);
      const when = pad2(t.getHours()) + ':' + pad2(t.getMinutes());
      const pl = (m.playlist || '').replace('Playlist_', '') || 'match';
      return '<div class="li">' +
        '<span class="tagcell">' + when + '</span>' +
        '<span class="grow">' + esc(pl) + '</span>' +
        '<span class="right">' + m.ownChests + ' opened · +' + (m.added || 0) + '</span>' +
      '</div>';
    }).join('');
    const failRow = fails
      ? '<div class="li fail"><span class="tagcell">!</span><span class="grow">' + fails +
        ' replay' + (fails > 1 ? 's' : '') + ' unreadable</span><span class="right">retrying</span></div>'
      : '';
    list.innerHTML = rows + failRow;
  } catch (e) { /* server restarting */ }
}

loadReplays();
setInterval(loadReplays, 30000);

// ── TikTok bridge ───────────────────────────────────────────────────────────

function renderTunnel(t) {
  const badge = $('ttBadge');
  const status = $('ttStatus');
  const links = $('ttLinks');
  const sw = $('ttSwitch');
  t = t || {};
  if (t.on && t.url) {
    if (badge) { badge.textContent = 'ready'; badge.className = 'tag gold'; }
    if (status) status.textContent = 'Public link live — paste it into TikTok Live Studio › Add link';
    const map = { ttUrlTotal: 'total', ttUrlToday: 'today', ttUrlTreasure: 'treasure', ttUrlItems: 'items', ttUrlWeek: 'week' };
    for (const id of Object.keys(map)) {
      const el = $(id);
      if (el) el.textContent = t.url + '/overlay/' + map[id];
    }
    if (links) links.style.display = 'block';
    if (sw) sw.checked = true;
  } else if (t.on || t.starting) {
    if (badge) { badge.textContent = t.downloading ? 'setup' : 'starting'; badge.className = 'tag'; }
    if (status) {
      status.textContent = t.downloading
        ? 'Downloading the Cloudflare tunnel helper (one time, ~55 MB)…'
        : 'Starting the Cloudflare tunnel — the link lands here in a few seconds…';
    }
    if (links) links.style.display = 'none';
    if (sw) sw.checked = true;
  } else {
    if (badge) { badge.textContent = 'off'; badge.className = 'tag'; }
    if (status) status.textContent = t.error || 'Bridge off — flip it on for a TikTok-ready link';
    if (links) links.style.display = 'none';
    if (sw) sw.checked = false;
  }
}

async function onTunnel(on) {
  renderTunnel(on ? { on: true, starting: true } : { on: false });
  if (!api) return;
  try { renderTunnel(await api.tunnelToggle(on)); } catch (e) { /* bridge said no */ }
}

if (api) {
  api.tunnelState().then(renderTunnel).catch(() => {});
  try { api.onTunnelState((s) => renderTunnel(s)); } catch (e) { /* older preload */ }
  try { api.onTunnelUrl((url) => renderTunnel({ on: true, url })); } catch (e) { /* older preload */ }
}

// ── copy helpers ────────────────────────────────────────────────────────────

function copyUrl(id, btn) {
  const el = $(id);
  if (!el) return;
  navigator.clipboard.writeText(el.textContent).catch(() => {});
  const keep = btn.textContent;
  btn.textContent = 'Copied';
  btn.classList.add('done');
  setTimeout(() => { btn.textContent = keep; btn.classList.remove('done'); }, 1400);
}

function copySize(el) {
  const raw = el.textContent.trim().replace(/\s/g, '').replace('×', 'x');
  navigator.clipboard.writeText(raw).catch(() => {});
  const keep = el.textContent;
  el.textContent = 'copied';
  setTimeout(() => { el.textContent = keep; }, 1100);
}

function previewOverlay(type) {
  if (!api) { toast('preview is only available in the desktop app', 'err'); return; }
  api.openOverlay(type);
}

// ── overlay previews ────────────────────────────────────────────────────────
// The overlay pages are embedded as-is at their capture size, then scaled to
// the panel's column. Nothing is redrawn: what the card shows is exactly what
// OBS and Live Studio sample.

const OVERLAY_LIST = [
  { type: 'total',    label: 'Total chests',   w: 500, h: 148 },
  { type: 'today',    label: 'Today',          w: 500, h: 148 },
  { type: 'treasure', label: 'Treasure hour',  w: 460, h: 132 },
  { type: 'items',    label: 'Treasure items', w: 420, h: 386 },
  { type: 'week',     label: 'Weekly prizes',  w: 420, h: 410 },
];

function buildOverlayPreviews() {
  const grid = $('ovGrid');
  if (!grid || grid.childElementCount) return;
  grid.innerHTML = OVERLAY_LIST.map((o) => (
    '<div class="ovcard">' +
      '<div class="ovhead">' +
        '<b>' + esc(o.label) + '</b>' +
        '<span class="tag">' + o.w + '×' + o.h + '</span>' +
        '<span class="spacer"></span>' +
        '<button class="copy" onclick="previewOverlay(\'' + o.type + '\')">Pop out</button>' +
      '</div>' +
      '<div class="ovframe" data-w="' + o.w + '" data-h="' + o.h + '">' +
        '<div class="ovscale">' +
          '<iframe src="/overlay/' + o.type + '?preview=1" width="' + o.w + '" height="' + o.h + '"' +
            ' scrolling="no" tabindex="-1" title="' + esc(o.label) + ' overlay preview"></iframe>' +
        '</div>' +
      '</div>' +
    '</div>'
  )).join('');
  // the preview copy never opens its own event stream: the panel forwards the
  // state it already has, which keeps one connection for the whole window
  for (const frame of grid.querySelectorAll('iframe')) {
    frame.addEventListener('load', () => {
      if (lastState) postPreviewState(frame, lastState);
    });
  }
  requestAnimationFrame(fitOverlayFrames);
}

function postPreviewState(frame, d) {
  try { frame.contentWindow.postMessage({ fctState: d }, '*'); } catch (e) { /* frame restarting */ }
}

function pushPreviewState(d) {
  for (const frame of document.querySelectorAll('#ovGrid iframe')) postPreviewState(frame, d);
}

function fitOverlayFrames() {
  const PAD = 10;
  for (const frame of document.querySelectorAll('.ovframe')) {
    const w = parseInt(frame.dataset.w, 10) || 500;
    const h = parseInt(frame.dataset.h, 10) || 148;
    const box = frame.clientWidth - PAD * 2;
    if (box <= 0) continue;                    // hidden tab, measured when shown
    const s = Math.min(1, box / w);
    const inner = frame.querySelector('.ovscale');
    if (inner) {
      inner.style.width = w + 'px';
      inner.style.height = h + 'px';
      inner.style.left = Math.max(PAD, Math.round((frame.clientWidth - w * s) / 2)) + 'px';
      inner.style.transform = 'scale(' + s.toFixed(4) + ')';
    }
    frame.style.height = Math.round(h * s + PAD * 2) + 'px';
  }
}

window.addEventListener('resize', () => requestAnimationFrame(fitOverlayFrames));

// ── settings ────────────────────────────────────────────────────────────────

async function setField(field, inputId, confId) {
  const v = parseInt($(inputId).value, 10);
  if (Number.isNaN(v) || v < 0) return;
  await fetch('/api/set', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ field, value: v }),
  }).catch(() => {});
  $(inputId).value = '';
  flashConf(confId);
}

async function doAdj() {
  const v = parseInt($('iAdj').value, 10);
  if (Number.isNaN(v)) return;
  await fetch('/api/adjust', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: v }),
  }).catch(() => {});
  $('iAdj').value = '';
  flashConf('cAdj');
}

async function doReset(field) {
  const msg = field === 'all' ? 'Reset the total and today to zero?' : 'Reset today to zero?';
  if (!confirm(msg)) return;
  await fetch('/api/reset', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ field }),
  }).catch(() => {});
}

function flashConf(id) {
  const el = $(id);
  if (!el) return;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 1500);
}

// ── config → UI ─────────────────────────────────────────────────────────────

function syncConfigUI() {
  const key = $('keyDisplay');
  if (key) key.textContent = CFG.keyName;

  const set = (id, v) => { const el = $(id); if (el) { el.value = v; paintRange(el); } };
  set('tapMinSlider', CFG.tapMin);
  set('tapMaxSlider', CFG.tapMax);
  set('holdMsSlider', CFG.holdMs);
  set('dedupeSlider', CFG.dedupeMs);
  set('soundSensSlider', Math.round((CFG.audioSens || 0.8) * 100));
  set('sfxVolSlider', CFG.sfxVol);

  const txt = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  txt('tapMinVal', CFG.tapMin + ' ms');
  txt('tapMaxVal', CFG.tapMax + ' ms');
  txt('holdMsVal', CFG.holdMs + ' ms');
  txt('dedupeVal', CFG.dedupeMs + ' ms');
  txt('soundSensVal', Math.round((CFG.audioSens || 0.8) * 100) + '%');
  txt('sfxVolVal', CFG.sfxVol + '%');

  const sfx = $('sfxSwitch');
  if (sfx) sfx.checked = !!CFG.sfxOn;
  const sfxTag = $('sfxTag');
  if (sfxTag) { sfxTag.textContent = CFG.sfxOn ? CFG.sfxVol + '%' : 'off'; sfxTag.className = 'tag' + (CFG.sfxOn ? ' green' : ''); }

  const gate = $('promptSwitch');
  if (gate) gate.checked = !!CFG.promptGate;

  setSmartBtn(!!CFG.smartMode);
  setHookUI(hookOn);
}

// ── SSE ─────────────────────────────────────────────────────────────────────

// last state frame, replayed into every overlay preview iframe when it loads
let lastState = null;

function onState(d) {
  lastState = d;
  updateCounters(d);
  renderTreasure(d);
  pushPreviewState(d);
  applyHourState(d);
  const rate = $('numHour');
  if (rate) rate.textContent = d.chestsHour || 0;
  const wk = $('numWeek');
  if (wk) wk.textContent = d.week && d.week.n ? 'W' + d.week.n : '—';
  const tag = $('heroWeekTag');
  if (tag) tag.textContent = d.week && d.week.n ? 'week ' + d.week.n : 'week —';
  const thr = $('numThrHour');
  if (thr) {
    thr.textContent = d.treasureHour ? 'live' : (d.hourMinutes ? d.hourMinutes + 'm' : '—');
    thr.style.color = d.treasureHour ? 'var(--red)' : '';
  }
  const src = $('numRate');
  if (src) src.textContent = d.lastSource ? d.lastSource : 'key';
}

const es = new EventSource('/events');
es.addEventListener('state', (e) => {
  try { onState(JSON.parse(e.data)); } catch (err) { /* malformed frame */ }
});

es.addEventListener('treasure', (e) => {
  try {
    const d = JSON.parse(e.data);
    showJackpot('you found ' + d.name, d.repeatable ? 'Repeatable — it can happen again' : 'treasure logged — keep hunting');
  } catch (err) { /* ignore */ }
});

es.addEventListener('replay', (e) => {
  try {
    const m = JSON.parse(e.data);
    if (m.ok && m.ownChests > 0) {
      showJackpot('replay: ' + m.ownChests + ' chests', (m.ownBroken || 0) + ' broken · +' + (m.added || 0) + ' added');
    }
    loadReplays();
  } catch (err) { /* ignore */ }
});

es.addEventListener('hook', (e) => {
  try {
    const d = JSON.parse(e.data);
    setHookUI(!!d.on);
  } catch (err) { /* ignore */ }
});

es.addEventListener('prompt', (e) => {
  try {
    const d = JSON.parse(e.data);
    const dot = $('sPromptDot');
    const txt = $('sPrompt');
    if (d.failed) {
      if (dot) dot.className = 'error';
      if (txt) { txt.textContent = 'unavailable'; txt.classList.add('dim'); }
      return;
    }
    if (dot) dot.className = d.on || d.fresh ? 'live' : (d.up ? 'on' : '');
    if (txt) {
      txt.textContent = d.on || d.fresh ? 'chest in range' : (d.up ? 'watching' : 'idle');
      txt.classList.remove('dim');
    }
  } catch (err) { /* ignore */ }
});

es.addEventListener('fg', (e) => {
  try {
    const d = JSON.parse(e.data);
    const name = d.name || '';
    const fortnite = /fortnite/i.test(name);
    const chip = $('chipFocusDot');
    const txt = $('chipFocusText');
    if (chip) chip.className = 'dot' + (fortnite ? ' on' : '');
    if (txt) txt.textContent = fortnite ? 'Fortnite' : (name ? name.slice(0, 14) : 'Desktop');
    if (window.ChestAudio) window.ChestAudio.setForeground(fortnite);
  } catch (err) { /* ignore */ }
});

es.addEventListener('hold', (e) => {
  try {
    const d = JSON.parse(e.data);
    const dot = $('sKeyDot');
    const txt = $('sKey');
    if (d.phase === 'down' && dot) dot.className = 'live';
    if ((d.phase === 'up' || d.phase === 'blocked' || d.phase === 'counted') && dot) dot.className = hookOn ? 'on' : '';
    if (txt && d.phase === 'blocked') { txt.textContent = 'no prompt'; txt.classList.add('dim'); }
    if (txt && d.phase === 'counted') { txt.textContent = 'counted'; txt.classList.remove('dim'); }
  } catch (err) { /* ignore */ }
});

es.addEventListener('tunnel', (e) => {
  try { renderTunnel(JSON.parse(e.data)); } catch (err) { /* ignore */ }
});

es.onerror = () => {
  const dot = $('railChestDot');
  if (dot) dot.className = 'rail-dot attention';
};

// ── boot ────────────────────────────────────────────────────────────────────

(async function boot() {
  await getConfig();
  syncConfigUI();

  const sfxSwitch = $('sfxSwitch');
  if (sfxSwitch) {
    sfxSwitch.addEventListener('change', () => onSlider('sfxOn', sfxSwitch));
  }

  const soundSwitch = $('soundSwitch');
  if (soundSwitch) {
    soundSwitch.checked = CFG.soundDetect !== false;
    soundSwitch.addEventListener('change', () => onSoundDetect(soundSwitch.checked));
  }

  const rail = $('railChestDot');
  try {
    const d = await fetch('/api/state').then((r) => r.json());
    onState(d);
    if (rail) rail.className = 'rail-dot on';
  } catch (e) {
    if (rail) rail.className = 'rail-dot attention';
  }

  wireAudio();
  buildOverlayPreviews();
  // Loopback capture is an Electron capability: the desktop build answers the
  // display-media request itself. A plain browser would put a screen/audio
  // picker in front of the user, so the listener stays off there.
  if (CFG.soundDetect !== false && api) startAudio();
  else if (!api) {
    const dot = $('sSoundDot');
    if (dot) dot.className = '';
    setSoundText('desktop app only', true);
  }
  paintAudio();
  setSmartNote();
})();

// exposed for the inline handlers in index.html
Object.assign(window, {
  switchTab, doBump, doAdj, doReset, setField, flashConf,
  toggleHook, onPromptGate, captureKey, toggleSmart,
  onSlider, onHourLen, scheduleHour, clearHour,
  toggleTreasureHour, toggleAutoFound, markFound, clearFinds,
  copyUrl, copySize, previewOverlay,
  refreshOdds, buildOverlayPreviews, fitOverlayFrames,
  testSfx, runSoundTest, onSoundDetect, onTunnel,
});
