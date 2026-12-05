/* Chest Counter — control panel logic.
 *
 * One source feeds the counter: the replay watcher in the server. After each
 * match Fortnite writes a .replay file, replay.js parses it in a separate
 * process and credits the chests the recording player opened or broke. There
 * is no keyboard hook, no screen reader and no audio capture — the panel only
 * displays state over SSE and writes manual corrections.
 */

'use strict';

// ── config ──────────────────────────────────────────────────────────────────

const api = window.electronAPI || null;

const $ = (id) => document.getElementById(id);

// ── tabs ────────────────────────────────────────────────────────────────────

const TABS = ['live', 'treasure', 'overlays', 'settings'];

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

function toast(msg, cls, action) {
  const t = $('toast');
  if (!t) return;
  clearTimeout(t._h);
  t.textContent = msg;
  t.className = 'show ' + (cls || '');
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-act';
    b.textContent = action.label;
    b.addEventListener('click', () => {
      clearTimeout(t._h);
      t.className = '';
      action.fn();
    });
    t.appendChild(b);
    t.classList.add('has-act');
    t._h = setTimeout(() => { t.className = ''; }, action.ms || 6000);
  } else {
    t._h = setTimeout(() => { t.className = ''; }, 2400);
  }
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
    const cls = (live ? ' now' : (i === 0 ? ' next' : '')) + (w.special ? ' special' : '');
    const tag = live ? 'live' : (w.special ? 'special' : (i === 0 ? 'next' : 'soon'));
    const trio = w.boosts
      ? ['goldOutfit', 'shopAccess', 'vehicleDecal']
          .filter((id) => Number.isFinite(w.boosts[id]))
          .map((id) => ({ goldOutfit: 'Gold', shopAccess: 'Shop', vehicleDecal: 'Vehicle' }[id] + ' ' + w.boosts[id] + '×'))
          .join(' · ')
      : '';
    return '<div class="li' + cls + '"' + (trio ? ' title="' + esc(trio) + '"' : '') + '>' +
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
      const special = !!d.hourSpecial;
      badge.textContent = THR.hourSource === 'override'
        ? (live ? 'override · live' : 'override')
        : live ? (special ? 'special · live' : 'live now')
        : (special ? 'special' : 'weekly');
      badge.className = 'tag' + (live || special ? ' gold' : '');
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
    fetch('/api/state').then((r) => r.json()).then((d) => { renderTreasure(d); applyHourState(d); }).catch(() => {});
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

  // the boost trio belongs to the window on show: live when an hour is
  // running, otherwise the next one. A Special can print different numbers
  // than the weekly window, and a tier with no boost shows a dash.
  const hb = d.hourBoosts || {};
  const boosts = ['goldOutfit', 'shopAccess', 'vehicleDecal']
    .map((id) => (Number.isFinite(hb[id]) ? hb[id] : (byId[id] && byId[id].boost) || null));
  if (boosts.some(Boolean)) {
    const desc = $('thrBoostDesc');
    if (desc) {
      const prefix = d.hourSpecial ? (d.treasureHour ? 'Special hour live — ' : 'Special hour — ') : '';
      desc.textContent = prefix + 'Boosted odds (' + boosts.map((b) => (b ? b + '×' : '—')).join(' / ') + ')';
    }
    const boxes = { mxOutfit: 'goldOutfit', mxShop: 'shopAccess', mxVehicle: 'vehicleDecal' };
    for (const [elId, id] of Object.entries(boxes)) {
      const el = $(elId);
      const b = Number.isFinite(hb[id]) ? hb[id] : (byId[id] && byId[id].boost);
      if (el) el.textContent = b ? b + '×' : '—';
    }
  }

  const hour = !!d.treasureHour;
  const sw = $('thrHourSwitch');
  if (sw) {
    const manual = typeof d.manualHour === 'boolean' ? d.manualHour : hour;
    if (sw.checked !== manual) sw.checked = manual;
  }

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

// compact form for the hero stat cell
function agoShort(ts) {
  if (!ts) return '—';
  const t = typeof ts === 'number' ? ts : Date.parse(ts);
  if (!Number.isFinite(t)) return '—';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return 'now';
  const m = Math.round(s / 60);
  if (m < 60) return m + 'm';
  const h = Math.round(m / 60);
  if (h < 24) return h + 'h';
  return Math.round(h / 24) + 'd';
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

// ── replays ─────────────────────────────────────────────────────────────────
// Every panel surface that reports the counter is fed from one place: the
// state frame carries a `replay` summary, and /api/replays carries the match
// history. Both are rendered by the two functions below.

function renderReplaySummary(r) {
  r = r || {};
  const watching = !!r.watching;
  const matches = r.matches || 0;
  const chests = r.chests || 0;
  const avg = r.average || 0;
  const fails = r.failures || 0;

  const chip = $('chipReplayDot');
  if (chip) chip.className = 'dot' + (watching ? ' on' : ' error');
  const chipText = $('chipReplayText');
  if (chipText) chipText.textContent = watching ? 'Replays' : 'No replays';

  const rail = $('railChestDot');
  if (rail) rail.className = 'rail-dot ' + (watching ? 'on' : 'attention');

  const setBadge = (id) => {
    const el = $(id);
    if (!el) return;
    el.textContent = watching ? (fails ? fails + ' failed' : 'watching') : 'off';
    el.className = 'tag' + (watching ? (fails ? ' red' : ' gold') : ' red');
  };
  setBadge('replayBadge');

  const setDot = (id) => {
    const el = $(id);
    if (el) el.className = 'dot' + (watching ? (fails ? ' error' : ' on') : ' error');
  };
  setDot('replayDot');

  const statusText = watching
    ? 'Watching Fortnite\\Saved\\Demos — parses after each match ends'
    : 'Replay folder not found — turn replays on in Fortnite settings';
  const status = $('replayStatus');
  if (status) status.textContent = statusText;
  if (r.folder) {
    const f = $('replayFolder');
    if (f) f.textContent = r.folder;
  }

  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set('rpOwn', chests);
  set('rpMatches', matches);
  set('rpAvg', avg);
  set('numAvg', avg);
  set('numMatches', matches);
  set('numLast', r.lastMatchAt ? agoShort(r.lastMatchAt) : '—');
}

function renderReplayList(st) {
  const fails = (st.history || []).filter((m) => m.ok === false).length;
  const rows = (st.history || []).filter((m) => m.ok).slice(0, 5).map((m) => {
    const t = new Date(m.parsedAt);
    const when = pad2(t.getHours()) + ':' + pad2(t.getMinutes());
    const pl = (m.playlist || '').replace('Playlist_', '') || 'match';
    return '<div class="li">' +
      '<span class="tagcell">' + when + '</span>' +
      '<span class="grow">' + esc(pl) + '</span>' +
      '<span class="right">' + m.ownChests + ' opened' +
        (m.ownBroken ? ' · ' + m.ownBroken + ' broken' : '') + '</span>' +
    '</div>';
  }).join('');
  const failRow = fails
    ? '<div class="li fail"><span class="tagcell">!</span><span class="grow">' + fails +
      ' replay' + (fails > 1 ? 's' : '') + ' unreadable</span><span class="right">retrying</span></div>'
    : '';
  const html = rows + failRow;
  const el = $('replayList');
  if (el) el.innerHTML = html;
}

async function loadReplays() {
  try {
    const st = await (await fetch('/api/replays')).json();
    renderReplayList(st);
    renderReplaySummary(st);
  } catch (e) { /* server restarting */ }
}

// Re-read the Demos folder for .replay files the watcher has not parsed yet.
// The server answers with the fresh status, so the panel updates without a
// second round trip.
async function rescan(btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Scanning…'; }
  try {
    const st = await fetch('/api/replays/scan', { method: 'POST' })
      .then((r) => r.json())
      .catch(() => null);
    if (!st) { toast('rescan failed — the server is not answering', 'err'); return; }
    renderReplaySummary(st);
    renderReplayList(st);
    const q = st.queued || 0;
    if (!st.watching) toast('replay folder not found — turn replays on in Fortnite settings', 'err');
    else if (q) toast('queued ' + q + ' new replay' + (q > 1 ? 's' : '') + ' — parsing now', 'ok');
    else toast('no new replays in the folder', 'ok');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Rescan'; }
  }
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

// ── updates ─────────────────────────────────────────────────────────────────

let updState = null;

function cmpVersion(a, b) {
  const pa = String(a || '').match(/(\d+)\.(\d+)(?:\.(\d+))?/);
  const pb = String(b || '').match(/(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!pa || !pb) return 0;
  const x = [+pa[1], +pa[2], +(pa[3] || 0)];
  const y = [+pb[1], +pb[2], +(pb[3] || 0)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
}

function renderUpdate(s) {
  if (!s) return;
  updState = s;
  renderUpdateStrip(s);
  maybeShowNotes(s);

  const tag = $('updTag'), cur = $('updCurrent'), desc = $('updDesc');
  const wrap = $('updProgressWrap'), bar = $('updProgressBar');
  const val = $('updProgressVal'), lab = $('updProgressLabel');
  const checkBtn = $('updCheckBtn'), instBtn = $('updInstallBtn'), notesBtn = $('updNotesBtn');
  const dot = $('railUpdateDot');

  const newer = !!(s.latest && s.current && cmpVersion(s.latest, s.current) > 0);
  const busy = s.status === 'checking' || s.status === 'downloading' || s.status === 'installing';

  if (cur) cur.textContent = s.current ? 'v' + s.current : '—';
  if (dot) dot.classList.toggle('on', newer);

  if (tag) {
    const map = {
      dev:         ['dev build', ''],
      idle:        ['checking', ''],
      checking:    ['checking', ''],
      current:     ['up to date', 'green'],
      available:   ['v' + (s.latest || '?') + ' out', 'gold'],
      downloading: ['downloading', 'gold'],
      installing:  ['installing', 'gold'],
      error:       ['update error', 'red'],
    };
    const [text, cls] = map[s.status] || ['checking', ''];
    tag.textContent = text;
    tag.className = 'tag' + (cls ? ' ' + cls : '');
  }

  if (desc) {
    if (s.status === 'dev') desc.textContent = 'Running from source. Updates install in the packaged app.';
    else if (s.status === 'checking') desc.textContent = 'Checking GitHub for the latest release…';
    else if (s.status === 'current') desc.textContent = 'You are on the latest release.';
    else if (s.status === 'available') desc.textContent = 'v' + s.latest + ' is out — download and restart, your counters stay put.';
    else if (s.status === 'downloading') desc.textContent = 'Downloading the release zip and checking its SHA-256…';
    else if (s.status === 'installing') desc.textContent = 'Installing — Chest Counter closes and reopens by itself.';
    else if (s.status === 'error') desc.textContent = s.error || 'The update check failed.';
    else desc.textContent = 'Checking GitHub for the latest release…';
  }

  const showBar = s.status === 'downloading' || s.status === 'installing';
  if (wrap) wrap.hidden = !showBar;
  if (bar) bar.style.width = (showBar ? Math.max(2, s.progress || 0) : 0) + '%';
  if (val) val.textContent = (s.progress || 0) + '%';
  if (lab) lab.textContent = s.status === 'installing' ? 'Installing' : 'Downloading';

  if (checkBtn) {
    checkBtn.disabled = busy;
    checkBtn.textContent = s.status === 'checking' ? 'Checking…' : 'Check now';
  }
  if (instBtn) {
    instBtn.hidden = !(newer && s.canInstall);
    instBtn.disabled = busy;
    instBtn.textContent = s.status === 'installing' ? 'Restarting…' : 'Update & restart';
  }
  if (notesBtn) notesBtn.hidden = !s.url;
}

// ── topbar strip ────────────────────────────────────────────────────────────
// The same state that feeds the Settings card, rendered as one always-visible
// line: state, version, last check, a thin progress bar while it downloads.

function relChecked(ts) {
  if (!ts) return '';
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 20) return 'checked just now';
  if (s < 90) return 'checked 1 min ago';
  const m = Math.round(s / 60);
  if (m < 60) return 'checked ' + m + ' min ago';
  const h = Math.round(m / 60);
  if (h < 36) return 'checked ' + h + 'h ago';
  return 'checked ' + Math.round(h / 24) + 'd ago';
}

function fmtMb(bytes) {
  if (!bytes) return '0';
  return String(Math.round(bytes / (1024 * 1024)));
}

function fmtEta(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '';
  if (sec < 60) return Math.max(1, Math.round(sec)) + 's';
  return Math.round(sec / 60) + 'm';
}

function renderUpdateStrip(s) {
  const strip = $('updStrip');
  if (!strip || !s) return;

  const dot = $('updStripDot'), state = $('updStripState'), ver = $('updStripVer');
  const time = $('updStripTime'), bar = $('updStripBar');
  const btn = $('updStripBtn'), notes = $('updStripNotes');

  const newer = !!(s.latest && s.current && cmpVersion(s.latest, s.current) > 0);
  const busy = s.status === 'checking' || s.status === 'downloading' || s.status === 'installing';

  strip.classList.toggle('available', s.status === 'available');
  strip.classList.toggle('error', s.status === 'error');
  strip.classList.toggle('busy', s.status === 'downloading' || s.status === 'installing');
  strip.classList.toggle('has-notes', !!s.url);

  const map = {
    dev:         ['Dev build', ''],
    idle:        ['Checking', 'busy'],
    checking:    ['Checking', 'busy'],
    current:     ['Up to date', 'ok'],
    available:   ['Update available', 'gold'],
    downloading: ['Downloading', 'busy'],
    installing:  ['Installing', 'busy'],
    error:       ['Update check failed', 'red'],
  };
  const [text, dotCls] = map[s.status] || ['Checking', 'busy'];
  if (state) state.textContent = text;
  if (dot) dot.className = 'updstrip-dot' + (dotCls ? ' ' + dotCls : '');

  if (ver) {
    if (s.status === 'downloading') ver.textContent = (s.progress || 0) + '%';
    else if (s.status === 'installing') ver.textContent = '100%';
    else if (s.status === 'available' && s.latest) ver.textContent = 'v' + s.current + ' → v' + s.latest;
    else ver.textContent = s.current ? 'v' + s.current : '';
  }

  if (time) {
    if (s.status === 'downloading') {
      const parts = [];
      if (s.totalBytes) parts.push(fmtMb(s.received) + ' / ' + fmtMb(s.totalBytes) + ' MB');
      const eta = s.bytesPerSec ? fmtEta((s.totalBytes - s.received) / s.bytesPerSec) : '';
      if (eta) parts.push(eta);
      time.textContent = parts.join(' · ');
    } else if (s.status === 'installing') time.textContent = 'restarting';
    else if (s.status === 'dev') time.textContent = '';
    else time.textContent = s.checkedAt ? relChecked(s.checkedAt) : '';
  }

  if (bar) bar.style.width = (busy ? Math.max(2, s.progress || 0) : 0) + '%';

  if (btn) {
    btn.hidden = !(newer && s.canInstall);
    btn.disabled = busy;
    btn.textContent = s.status === 'installing' ? 'Restarting' : 'Update';
  }
  if (notes) {
    notes.hidden = !s.url;
    notes.textContent = 'Release notes';
  }

  strip.title = s.status === 'error' ? (s.error || 'Update check failed')
    : s.status === 'available' ? 'v' + s.latest + ' is available — click for Settings → Updates'
    : s.status === 'current' ? 'Chest Counter v' + s.current + ' is the latest release'
    : s.status === 'dev' ? 'Running from source — updates install in the packaged app'
    : 'Update status';
}

// Clicking the strip lands on the Settings card; the notes link opens the modal.
function goUpdates() {
  switchTab('settings');
  const card = $('updCard');
  if (!card) return;
  card.scrollIntoView({ block: 'center', behavior: 'smooth' });
  card.classList.remove('flash');
  void card.offsetWidth;
  card.classList.add('flash');
}

// GitHub release bodies are a small markdown subset: ## headings, - lists,
// **bold**, `code`, [links](url). Escape first, then decorate.
function renderNotes(md) {
  const inline = (t) => esc(t)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');

  const out = [];
  let inList = false;
  const closeList = () => { if (inList) { out.push('</ul>'); inList = false; } };
  for (const raw of String(md || '').replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd();
    if (/^\s*\|/.test(line) || /^-{3,}\s*$/.test(line)) { closeList(); continue; }  // tables/rules: not rendered
    const heading = line.match(/^#{2,4}\s+(.*)$/);
    const boldOnly = line.match(/^\*\*([^*]+)\*\*:?\s*$/);   // release bodies often use **Section** alone
    const quote = line.match(/^>\s?(.*)$/);
    const item = line.match(/^[-*]\s+(.*)$/);
    if (heading || boldOnly) {
      closeList();
      out.push('<h3>' + inline((heading || boldOnly)[1]) + '</h3>');
    } else if (quote) {
      closeList();
      out.push('<p class="q">' + inline(quote[1]) + '</p>');
    } else if (item) {
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push('<li>' + inline(item[1]) + '</li>');
    } else {
      if (inList) { out.push('</ul>'); inList = false; }
      if (line.trim()) out.push('<p>' + inline(line) + '</p>');
    }
  }
  if (inList) out.push('</ul>');
  return out.join('');
}

function openNotes() {
  const s = updState;
  const back = $('notesModal');
  if (!s || !back) return;
  const newer = !!(s.latest && s.current && cmpVersion(s.latest, s.current) > 0);
  const ver = $('notesVer'), date = $('notesDate'), body = $('notesBody'), inst = $('notesInstall');
  if (ver) ver.textContent = s.latest ? 'v' + s.latest : 'latest';
  if (date) {
    date.textContent = s.publishedAt
      ? new Date(s.publishedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : '';
  }
  if (body) body.innerHTML = renderNotes(s.notes) || '<p>No release notes were published with this build.</p>';
  if (inst) inst.hidden = !(newer && s.canInstall);
  back.hidden = false;
}

// First launch on a new version opens that release's notes once. A fresh
// install has no stored version, so nothing pops on day one.
let notesShown = false;
function maybeShowNotes(s) {
  if (notesShown || !s || !s.current) return;
  if (s.status !== 'current' || !s.notes) return;
  let last = null;
  try { last = localStorage.getItem('fct.lastVersion'); } catch (e) { return; }
  try { localStorage.setItem('fct.lastVersion', s.current); } catch (e) {}
  if (!last || last === s.current) return;
  notesShown = true;
  setTimeout(() => {
    openNotes();
    toast('updated to v' + s.current, 'ok');
  }, 900);
}

function closeNotes() {
  const back = $('notesModal');
  if (back) back.hidden = true;
}

(function wireUpdateStrip() {
  const strip = $('updStrip');
  if (strip) {
    strip.addEventListener('click', goUpdates);
    strip.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goUpdates(); }
    });
  }
  const notes = $('updStripNotes');
  if (notes) notes.addEventListener('click', (e) => { e.stopPropagation(); openNotes(); });
  const btn = $('updStripBtn');
  if (btn) btn.addEventListener('click', (e) => { e.stopPropagation(); installUpdate(); });
  const back = $('notesModal');
  if (back) back.addEventListener('mousedown', (e) => { if (e.target === back) closeNotes(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeNotes(); });
  // keep "checked 4 min ago" honest without a state frame
  setInterval(() => { if (updState) renderUpdateStrip(updState); }, 30000);
})();

async function checkUpdate() {
  if (!api || !api.updateCheck) return;
  const btn = $('updCheckBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Checking…'; }
  try {
    renderUpdate(await api.updateCheck());
  } catch (e) {
    toast('update check failed', 'err');
  }
}

async function installUpdate() {
  if (!api || !api.updateInstall) return;
  const s = await api.updateInstall().catch(() => null);
  if (!s) return;
  renderUpdate(s);
  if (s.status === 'installing') closeNotes();
}

function openUpdateNotes() {
  if (api && api.updateOpen) api.updateOpen();
}

if (api && api.updateState) {
  api.updateState().then(renderUpdate).catch(() => {});
  try { api.onUpdateState(renderUpdate); } catch (e) { /* older preload */ }
}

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
  const prev = lastState ? { total: lastState.total, today: lastState.today } : null;
  const r = await fetch('/api/reset', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ field }),
  }).then((x) => x.json()).catch(() => null);
  if (!r) { toast('reset failed - the server is not answering', 'err'); return; }

  const put = (f, v) => fetch('/api/set', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ field: f, value: v }),
  }).catch(() => {});

  const undo = prev && {
    label: 'Undo',
    ms: 7000,
    fn: async () => {
      if (field === 'all' || field === 'total') await put('total', prev.total);
      if (field === 'all' || field === 'today') await put('today', prev.today);
      toast('restored', 'ok');
    },
  };

  toast(field === 'all' ? 'total and today reset to zero' : 'today reset to zero', 'ok', undo);
}

function flashConf(id) {
  const el = $(id);
  if (!el) return;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 1500);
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
  renderReplaySummary(d.replay);
  const wk = $('numWeek');
  if (wk) wk.textContent = d.week && d.week.n ? 'W' + d.week.n : '—';
  const tag = $('heroWeekTag');
  if (tag) tag.textContent = d.week && d.week.n ? 'week ' + d.week.n : 'week —';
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
      showJackpot('replay: ' + m.ownChests + ' chests',
        (m.ownBroken || 0) + ' broken · ' + (m.playlist || 'match').replace('Playlist_', ''));
    }
    loadReplays();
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
  try {
    const d = await fetch('/api/state').then((r) => r.json());
    onState(d);
  } catch (e) {
    const rail = $('railChestDot');
    if (rail) rail.className = 'rail-dot attention';
  }

  buildOverlayPreviews();
})();

// exposed for the inline handlers in index.html
Object.assign(window, {
  switchTab, doAdj, doReset, setField, flashConf,
  onHourLen, scheduleHour, clearHour,
  toggleTreasureHour, markFound, clearFinds,
  copyUrl, copySize, previewOverlay, rescan,
  refreshOdds, buildOverlayPreviews, fitOverlayFrames,
  onTunnel, checkUpdate, installUpdate, openUpdateNotes,
});
