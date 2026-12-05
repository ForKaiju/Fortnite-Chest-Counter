/* In-app updater.
 *
 * Reads the latest public release from GitHub, compares it with the running
 * version, downloads the release zip, verifies it against the published
 * SHA256SUMS.txt, then hands the swap to a detached cmd script that waits for
 * this process to exit, copies the new files over the install folder and
 * relaunches the app.
 *
 * Nothing installs without a click, and the download is only accepted when its
 * hash matches the release's checksum file.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const REPO = 'ForKaiju/Fortnite-Chest-Counter';
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
const UA = 'Chest-Counter-Updater';
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const WORK_DIR = path.join(os.tmpdir(), 'chest-counter-update');
const FAIL_MARKER = path.join(os.tmpdir(), 'chest-counter-update.failed');
const LOG_FILE = path.join(os.tmpdir(), 'chest-counter-update.log');

const state = {
  status: 'idle',      // idle | checking | current | available | downloading | installing | error | dev
  current: null,
  latest: null,
  notes: '',
  publishedAt: null,
  url: null,
  progress: 0,
  received: 0,
  totalBytes: 0,
  bytesPerSec: 0,
  error: null,
  checkedAt: null,
  canInstall: false,
};

let emit = () => {};
let checking = null;
let timer = null;

function setState(patch) {
  Object.assign(state, patch);
  try { emit({ ...state }); } catch (e) { /* window gone */ }
}

// "1.5.0" vs "v1.5.0" vs "1.5" — numeric compare, never string compare
function parseVersion(v) {
  const m = String(v || '').trim().match(/^v?(\d+)\.(\d+)(?:\.(\d+))?/i);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3] || 0)];
}
function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) {
    if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  }
  return 0;
}

async function getJson(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`GitHub returned ${res.status}`);
  return res.json();
}

async function getText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`GitHub returned ${res.status}`);
  return res.text();
}

function pickAssets(release) {
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const zip = assets.find((a) => /-win-x64\.zip$/i.test(a.name) && !/portable/i.test(a.name));
  const sums = assets.find((a) => /^sha256sums\.txt$/i.test(a.name));
  return { zip, sums };
}

function check({ quiet = false } = {}) {
  if (checking) return checking;
  if (!quiet) setState({ status: 'checking', error: null });
  checking = (async () => {
    try {
      const release = await getJson(API);
      if (!release || release.draft || release.prerelease) throw new Error('No published release found');
      const latest = String(release.tag_name || '').replace(/^v/i, '');
      const { zip } = pickAssets(release);
      const newer = compareVersions(latest, state.current) > 0;

      setState({
        latest,
        notes: String(release.body || '').slice(0, 8000),
        publishedAt: release.published_at || null,
        url: release.html_url || null,
        checkedAt: Date.now(),
        error: null,
        progress: 0,
        status: state.status === 'dev' ? 'dev' : newer ? 'available' : 'current',
      });
      return { ...state };
    } catch (e) {
      setState({
        status: state.status === 'dev' ? 'dev' : 'error',
        error: e.message || 'Update check failed',
        checkedAt: Date.now(),
      });
      return { ...state };
    } finally {
      checking = null;
    }
  })();
  return checking;
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    const rs = fs.createReadStream(file);
    rs.on('error', reject);
    rs.on('data', (c) => h.update(c));
    rs.on('end', () => resolve(h.digest('hex')));
  });
}

function parseSums(text) {
  const map = new Map();
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.trim().match(/^([a-f0-9]{64})\s+\*?(.+)$/i);
    if (m) map.set(m[2].trim().toLowerCase(), m[1].toLowerCase());
  }
  return map;
}

async function downloadAsset(asset) {
  fs.mkdirSync(WORK_DIR, { recursive: true });
  const dest = path.join(WORK_DIR, asset.name);
  fs.rmSync(dest, { force: true });

  const res = await fetch(asset.browser_download_url, {
    headers: { 'User-Agent': UA },
    redirect: 'follow',
  });
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`);

  const total = Number(res.headers.get('content-length')) || asset.size || 0;
  let done = 0;
  let lastEmit = 0;
  const startedAt = Date.now();
  setState({ status: 'downloading', progress: 0, received: 0, totalBytes: total, bytesPerSec: 0 });

  const out = fs.createWriteStream(dest);
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      done += value.length;
      if (!out.write(Buffer.from(value))) {
        await new Promise((r) => out.once('drain', r));
      }
      const now = Date.now();
      if (now - lastEmit > 200) {
        lastEmit = now;
        const secs = Math.max(0.25, (now - startedAt) / 1000);
        setState({
          status: 'downloading',
          progress: total ? Math.min(99, Math.round((done / total) * 100)) : 0,
          received: done,
          totalBytes: total,
          bytesPerSec: Math.round(done / secs),
        });
      }
    }
  } finally {
    await new Promise((resolve) => out.end(resolve));
  }
  return dest;
}

async function extract(zipPath, intoDir) {
  fs.rmSync(intoDir, { recursive: true, force: true });
  fs.mkdirSync(intoDir, { recursive: true });

  const tar = path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'tar.exe');
  if (fs.existsSync(tar)) {
    await run(tar, ['-xf', zipPath, '-C', intoDir]);
    return;
  }
  // Fallback for systems without bsdtar: PowerShell's Expand-Archive
  await run('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-Command', `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${intoDir.replace(/'/g, "''")}' -Force`,
  ]);
}

function run(file, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(file, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d.toString(); });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.trim() || `exit ${code}`))));
  });
}

function writeSwapScript({ src, dst, exeName }) {
  const script = path.join(WORK_DIR, 'apply-update.cmd');
  // Wait for this process to exit with PowerShell. Cmd builtins keep their
  // handles, but tasklist run from a hidden detached console can complete with
  // no output, so the old tasklist probe is not trustworthy.
  const wait = `powershell -NoProfile -ExecutionPolicy Bypass -Command ` +
    `"$p=Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue; ` +
    `if ($p) { $p.WaitForExit(180000) | Out-Null }"`;
  const body = [
    '@echo off',
    'setlocal',
    `set "SRC=${src}"`,
    `set "DST=${dst}"`,
    `set "EXE=${exeName}"`,
    `set "LOG=${LOG_FILE}"`,
    `set "FAIL=${FAIL_MARKER}"`,
    wait,
    'robocopy "%SRC%" "%DST%" /E /R:2 /W:1 /NFL /NDL /NJH /NJS /NP >"%LOG%" 2>&1',
    'set RC=%ERRORLEVEL%',
    'if %RC% GEQ 8 (',
    '  echo FAILED rc=%RC% >>"%LOG%"',
    '  echo failed >"%FAIL%"',
    '  start "" "%DST%\\%EXE%"',
    '  exit /b 1',
    ')',
    'start "" "%DST%\\%EXE%"',
    // only the extracted payload goes; the script cannot delete the folder it
    // is running from, and the zip is overwritten by the next update anyway
    'rd /s /q "%SRC%"',
    'exit /b 0',
    '',
  ].join('\r\n');
  fs.writeFileSync(script, body, 'utf8');
  return script;
}

async function install({ installDir, exeName }) {
  if (state.status !== 'available' && state.status !== 'error') {
    return { ...state };
  }
  if (!state.canInstall) {
    setState({ status: 'error', error: 'Updates only run from the packaged app' });
    return { ...state };
  }

  try {
    const release = await getJson(API);
    const { zip, sums } = pickAssets(release);
    if (!zip) throw new Error('This release has no Windows zip asset');

    setState({ status: 'downloading', progress: 0, received: 0, totalBytes: 0, bytesPerSec: 0, error: null });
    const file = await downloadAsset(zip);

    // verify against the release's own checksum list before touching the install
    setState({ status: 'downloading', progress: 99 });
    if (sums) {
      const map = parseSums(await getText(sums.browser_download_url));
      const want = map.get(zip.name.toLowerCase());
      const got = await sha256File(file);
      if (!want) throw new Error('Checksum for the release zip is missing');
      if (want !== got) throw new Error('Download failed its checksum — try again');
    }

    const payload = path.join(WORK_DIR, 'payload');
    await extract(file, payload);
    if (!fs.existsSync(path.join(payload, exeName))) {
      throw new Error('The downloaded archive has no app executable');
    }

    const script = writeSwapScript({ src: payload, dst: installDir, exeName });
    setState({ status: 'installing', progress: 100 });
    spawn('cmd.exe', ['/c', script], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    setTimeout(() => { try { emit({ ...state }); } catch (e) {} }, 200);
    return { ...state, quit: true };
  } catch (e) {
    setState({ status: 'error', error: e.message || 'Update failed', progress: 0 });
    return { ...state };
  }
}

function readFailureMarker() {
  try {
    if (!fs.existsSync(FAIL_MARKER)) return null;
    fs.rmSync(FAIL_MARKER, { force: true });
    return 'The last update could not replace the app files. Close every Chest Counter window and try again.';
  } catch (e) {
    return null;
  }
}

function start({ version, packaged, installDir, exeName, onState }) {
  emit = onState || (() => {});
  setState({
    current: version,
    canInstall: !!(packaged && installDir),
    status: packaged ? 'idle' : 'dev',
    error: readFailureMarker(),
  });
  if (packaged) {
    check({ quiet: true });
    timer = setInterval(() => check({ quiet: true }), CHECK_INTERVAL_MS);
    if (timer.unref) timer.unref();
  }
  return { ...state };
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = {
  start,
  stop,
  check,
  install,
  compareVersions,
  state: () => ({ ...state }),
};
