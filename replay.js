// Replay watcher — the only chest detector.
//
// Fortnite writes a .replay file for every match when replays are on
// (Settings › Game › Replays). This module watches that folder, waits for each
// file to stop growing, and parses it in a separate process with the bundled
// reader (replay-reader/, MIT — see its LICENSE + NOTICE.md). The summary lists
// the chests the recording player searched or broke; nothing else is watched.
//
// Read-only: no game handle, no injection, no input automation, no screen or
// audio capture. The file is already on disk when the match ends.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

// WORKER + history resolve against the resource base: in the packaged app the
// reader lives in resources/ (outside app.asar), next to counts.json.
let WORKER = null;
let HISTORY_FILE = null;
const HISTORY_MAX = 200;

// a .replay file is "done" after this much quiet time and a sane size
const SETTLE_MS = 8000;
const MIN_SIZE = 4096;
// keep the spawn count sane when a whole history gets backfilled at startup
const MAX_PARALLEL = 2;

let cfg = null;            // { onMatch(match), log(msg) }
let watcher = null;
let pending = new Map();   // file → { size, timer } — one settle timer per candidate
let parsing = new Set();   // files in flight
let history = [];

function loadHistory() {
  try { history = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8')); }
  catch (e) { history = []; }
}

function saveHistory() {
  try { fs.writeFileSync(HISTORY_FILE, JSON.stringify(history), 'utf8'); } catch (e) {}
}

function demosDir() {
  return path.join(process.env.LOCALAPPDATA || '', 'FortniteGame', 'Saved', 'Demos');
}

function spawnWorker(file) {
  return new Promise((resolve) => {
    let out = '';
    const child = spawn(process.execPath, [WORKER, file], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    });
    const timer = setTimeout(() => { try { child.kill(); } catch (e) {} resolve(null); }, 180000);
    child.stdout.on('data', (d) => { out += d.toString(); });
    child.on('error', () => { clearTimeout(timer); resolve(null); });
    child.on('exit', () => {
      clearTimeout(timer);
      const line = out.split(/\r?\n/).find((l) => l.startsWith('FCT-RESULT '));
      if (!line) { resolve(null); return; }
      try { resolve(JSON.parse(line.slice('FCT-RESULT '.length))); } catch (e) { resolve(null); }
    });
  });
}

// simple 2-wide semaphore so a full-history backfill never spawns 90 workers
let active = 0;
const slotWaiters = [];
function acquireSlot() {
  if (active < MAX_PARALLEL) { active += 1; return Promise.resolve(); }
  return new Promise((resolve) => slotWaiters.push(resolve));
}
function releaseSlot() {
  const next = slotWaiters.shift();
  if (next) next(); else active -= 1;
}

async function parseFile(file) {
  const key = path.basename(file);
  if (parsing.has(key)) return;
  parsing.add(key);
  if (cfg) cfg.log(`replay: parsing ${key}`);
  await acquireSlot();
  let result = null;
  try {
    result = await spawnWorker(file);
  } finally {
    releaseSlot();
    parsing.delete(key);
  }
  if (!result) {
    return failParse(file, key, 1, 'reader crashed or timed out');
  }
  if (!result.ok) {
    // "Replay encrypted but not completed" / "Too much was read" usually mean
    // the file wasn't finalized yet — retry a few times before giving up
    return failParse(file, key, 1, result.reason || 'unknown');
  }
  triesMap.delete(key);
  const match = {
    file: key,
    parsedAt: new Date().toISOString(),
    playlist: result.playlist || null,
    ownChests: result.ownChests || 0,
    mateChests: result.mateChests || 0,
    // bDestroyed path: chests broken by the recording player. A normal search
    // can also end in bDestroyed, so this is informational, not a separate add.
    ownBroken: result.ownBroken || 0,
    mateBroken: result.mateBroken || 0,
    ownTimes: result.ownTimes || [],
    parseMs: result.parseMs || null,
    ok: true,
    reason: null,
  };
  history = history.filter((h) => h.file !== key);
  history.push(match);
  if (history.length > HISTORY_MAX) history = history.slice(-HISTORY_MAX);
  saveHistory();
  if (cfg) cfg.onMatch(match);
}

// a failed parse shows as a red row and re-queues — the file may still be
// getting finalized by the game. Give up only after several spaced tries.
const MAX_PARSE_TRIES = 5;
const RETRY_MS = 45000;
const triesMap = new Map();   // basename → attempts (runtime; entry keeps it for restarts)
const retryTimers = new Map(); // basename → timer

function failParse(file, key, extraTries, reason) {
  const tries = (triesMap.get(key) || 0) + extraTries;
  triesMap.set(key, tries);
  if (cfg) cfg.log(`replay: parse failed for ${key} (try ${tries}/${MAX_PARSE_TRIES}) — ${reason}`);
  const existing = history.find((h) => h.file === key);
  const match = existing && existing.ok === false
    ? { ...existing, tries, reason, parsedAt: new Date().toISOString() }
    : {
        file: key,
        parsedAt: new Date().toISOString(),
        playlist: null, ownChests: 0, mateChests: 0, ownBroken: 0, mateBroken: 0,
        ownTimes: [], parseMs: null,
        ok: false, reason,
      };
  history = history.filter((h) => h.file !== key);
  history.push(match);
  if (history.length > HISTORY_MAX) history = history.slice(-HISTORY_MAX);
  saveHistory();
  if (cfg) cfg.onMatch(match);
  if (tries < MAX_PARSE_TRIES) {
    const prev = retryTimers.get(key);
    if (prev) clearTimeout(prev);
    retryTimers.set(key, setTimeout(() => {
      retryTimers.delete(key);
      consider(file);
    }, RETRY_MS));
  }
}

function consider(file) {
  const fileName = path.basename(file);
  if (!/\.replay$/i.test(fileName)) return;
  // retry ladder: a failed entry re-parses until MAX_PARSE_TRIES
  const existing = history.find((h) => h.file === fileName);
  if (existing && existing.ok !== false) return;
  if (existing && (existing.tries || 0) >= MAX_PARSE_TRIES) return;
  if (parsing.has(fileName)) return;
  // reset this file's settle timer on every write burst
  const prev = pending.get(file);
  if (prev) clearTimeout(prev.timer);
  let size = 0;
  try { size = fs.statSync(file).size; } catch (e) { pending.delete(file); return; }
  pending.set(file, {
    size,
    timer: setTimeout(async () => {
      pending.delete(file);
      let st;
      try { st = fs.statSync(file); } catch (e) { return; }
      if (st.size < MIN_SIZE) return;                 // still empty / aborted
      if (st.size !== size) { consider(file); return; }  // still growing
      if (Date.now() - st.mtimeMs < SETTLE_MS) { consider(file); return; }
      await parseFile(file);
    }, SETTLE_MS),
  });
}

// every .replay on disk that is not in the history yet goes back through the
// settle timer; the Replays tab's Rescan button and the startup pass both use it
function scan() {
  const dir = demosDir();
  let names = [];
  try { names = fs.readdirSync(dir); } catch (e) { return 0; }
  let queued = 0;
  for (const name of names) {
    if (!/\.replay$/i.test(name)) continue;
    const known = history.find((h) => h.file === name);
    if (known && known.ok !== false) continue;
    consider(path.join(dir, name));
    queued += 1;
  }
  return queued;
}

function start(options) {
  cfg = options;
  WORKER = path.join(options.base, 'replay-reader', 'fct', 'worker.cjs');
  HISTORY_FILE = path.join(options.dataDir || options.base, 'replay-history.json');
  loadHistory();
  // failed entries resume their retry ladder after a restart
  for (const h of history) {
    if (h.ok === false && (h.tries || 0) < MAX_PARSE_TRIES) {
      triesMap.set(h.file, h.tries || 1);
    }
  }
  const dir = demosDir();
  try {
    watcher = fs.watch(dir, (eventType, fileName) => {
      if (!fileName) return;
      consider(path.join(dir, fileName));
    });
  } catch (e) {
    if (cfg) cfg.log(`replay: cannot watch ${dir} — ${e.message}`);
  }
  // scan once at startup: catch matches finished while the app was closed
  setTimeout(scan, 5000);
}

function stop() {
  if (watcher) { watcher.close(); watcher = null; }
  for (const p of pending.values()) clearTimeout(p.timer);
  pending.clear();
  for (const t of retryTimers.values()) clearTimeout(t);
  retryTimers.clear();
}

// history is capped at 200 matches; lifetime totals live in counts.json
function status() {
  const ok = history.filter((h) => h.ok);
  const totalOwn = ok.reduce((a, h) => a + (h.ownChests || 0), 0);
  const latest = ok.reduce((a, h) => (!a || h.parsedAt > a.parsedAt ? h : a), null);
  return {
    watching: !!watcher,
    folder: demosDir(),
    matches: ok.length,
    failures: history.length - ok.length,
    totalOwn,
    totalMate: ok.reduce((a, h) => a + (h.mateChests || 0), 0),
    totalBroken: ok.reduce((a, h) => a + (h.ownBroken || 0), 0),
    average: ok.length ? Math.round((totalOwn / ok.length) * 10) / 10 : 0,
    lastMatchAt: latest ? latest.parsedAt : null,
    last: latest
      ? { file: latest.file, ownChests: latest.ownChests || 0, playlist: latest.playlist || null, parsedAt: latest.parsedAt }
      : null,
    history: history.slice(-30).reverse(),
  };
}

module.exports = { start, stop, status, scan };
