const { app, BrowserWindow, Tray, Menu, nativeImage, shell, ipcMain } = require('electron');
const path = require('path');
const http = require('http');
const fs = require('fs');

// app identity before anything reads a path: user data lands in
// %APPDATA%\Chest Counter (writable) instead of the install folder
app.setName('Chest Counter');
app.setAppUserModelId('com.chestcounter.app');

// Fewer helper processes. The panel is a static page with a counter on it, so
// the GPU and the crash handler ride in the main process and Chromium skips
// its spare renderer — three processes that bought this app nothing.
app.commandLine.appendSwitch('in-process-gpu');
app.commandLine.appendSwitch('disable-breakpad');
app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess');

const PORT = 3333;
// Sources live in src/; the project root is one level up. Dev mode resolves
// public/, replay-reader/ and the data files against it, packaged builds
// resolve against resourcesPath.
const ROOT = path.join(__dirname, '..');
let mainWindow = null;
let tray = null;
let serverStarted = false;

// ── user data (counters, settings, replay history) ──
// Packaged builds keep data in %APPDATA%\Chest Counter; dev keeps it beside
// the sources. Earlier builds wrote into resources/ — migrate those once.
function dataDir() {
  return app.isPackaged ? app.getPath('userData') : ROOT;
}
function resourceDir() {
  return app.isPackaged ? process.resourcesPath : ROOT;
}
const DATA_FILES = ['counts.json', 'treasure.json', 'config.json', 'replay-history.json'];
function migrateLegacyData() {
  const dest = dataDir();
  if (dest === resourceDir()) return;
  try { fs.mkdirSync(dest, { recursive: true }); } catch (e) {}
  for (const f of DATA_FILES) {
    const src = path.join(resourceDir(), f);
    const dst = path.join(dest, f);
    try {
      if (!fs.existsSync(dst) && fs.existsSync(src)) fs.copyFileSync(src, dst);
    } catch (e) {}
  }
}

// ── settings (persisted so tray-only state matches) ──
// The detector has no settings: replays are read from disk, always on. What is
// left is the opt-in TikTok bridge.
const CONFIG_DEFAULTS = {
  tunnelOn: false,  // TikTok bridge (cloudflared) — opt-in, it puts overlays on a public URL
};
function configPath() {
  return path.join(dataDir(), 'config.json');
}
let config = { ...CONFIG_DEFAULTS };
try {
  const stored = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
  for (const k of Object.keys(CONFIG_DEFAULTS)) {
    if (typeof stored[k] === typeof CONFIG_DEFAULTS[k]) config[k] = stored[k];
  }
} catch (e) { /* defaults */ }
function saveConfig() {
  try { fs.writeFileSync(configPath(), JSON.stringify(config), 'utf8'); } catch (e) {}
}

function notify(event, data) {
  fetch(`http://localhost:${PORT}/api/notify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event, data }),
  }).catch(() => {});
}

// ── TikTok bridge (bridge.js — cloudflared quick tunnel) ──
const bridge = require('./bridge.js');
bridge.setDataDir(dataDir());
bridge.setNotifier((event, data) => {
  notify(event, data);
  if (event !== 'tunnel' || !mainWindow) return;
  // every state reaches the panel — starting, downloading, error, off. Before
  // this only a successful `on` was forwarded, so a failed start sat on
  // "Starting…" forever with nothing to show the user what went wrong.
  mainWindow.webContents.send('tunnel-state', data);
  if (data.on && data.url) mainWindow.webContents.send('tunnel-url', data.url);
});

// ── in-app updater (updater.js — GitHub releases) ──
// Packaged builds check the public release feed, download the new zip, verify
// it against SHA256SUMS.txt and hand the swap to a detached script.
const updater = require('./updater.js');
const APP_VERSION = require('../package.json').version;

function installInfo() {
  const exe = app.getPath('exe');
  return { installDir: path.dirname(exe), exeName: path.basename(exe) };
}
let lastBalloonVersion = null;
function notifyUpdate(version) {
  if (!tray || !version) return;
  try {
    tray.displayBalloon({
      iconType: 'info',
      title: 'Chest Counter ' + version + ' is available',
      content: 'Open the panel and press Update - it installs and restarts itself.',
    });
  } catch (e) { /* balloons unavailable on this shell */ }
}

function sendUpdateState(s) {
  if (s && s.status === 'available' && s.latest && s.latest !== lastBalloonVersion) {
    lastBalloonVersion = s.latest;
    notifyUpdate(s.latest);
  }
  if (!mainWindow) return;
  try { mainWindow.webContents.send('update-state', s); } catch (e) { /* window closing */ }
}

function getResourcePath(...parts) {  // Works in dev AND in packaged --asar build
  if (app.isPackaged) {
    // resources are OUTSIDE the asar, in resources/
    return path.join(process.resourcesPath, ...parts);
  }
  return path.join(ROOT, ...parts);
}

function startServer() {
  if (serverStarted) return;
  serverStarted = true;
  // Pass resource + data paths to the server via env
  process.env.RESOURCE_PATH = resourceDir();
  process.env.USER_DATA_PATH = dataDir();
  require('./server.js');
}

function waitForServer(cb, tries = 0) {
  http.get(`http://localhost:${PORT}/api/state`, res => {
    if (res.statusCode === 200) { cb(); return; }
    tryAgain();
  }).on('error', tryAgain);
  function tryAgain() {
    if (tries > 50) { cb(); return; }
    setTimeout(() => waitForServer(cb, tries + 1), 100);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 600,
    height: 860,
    resizable: false,          // one fixed size — no scaling, no maximize
    maximizable: false,
    fullscreenable: false,
    title: '⚔ Chest Counter',
    icon: getResourcePath('build', 'icon.ico'),
    backgroundColor: '#0d0803',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadURL(`http://localhost:${PORT}`);
  mainWindow.setMenuBarVisibility(false);
  // pin zoom: no ctrl+wheel, no pinch — the layout is size-locked
  mainWindow.webContents.setZoomFactor(1);
  // pinch-zoom floor (setZoomLimits landed after Electron 30)
  try { mainWindow.webContents.setVisualZoomLevelLimits(1, 1); } catch (e) {}

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => { mainWindow = null; });
}

function createTray() {
  const iconPath = getResourcePath('build', 'icon.ico');
  const img = nativeImage.createFromPath(iconPath);
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img);
  tray.setToolTip('⚔ Chest Counter');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '⚔ Open Panel',       click: () => { if (mainWindow) mainWindow.show(); else createWindow(); } },
    { label: '🌐 Open in Browser', click: () => shell.openExternal(`http://localhost:${PORT}`) },
    { label: '📺 OBS Total URL',   click: () => shell.openExternal(`http://localhost:${PORT}/overlay/total`) },
    { label: '📺 OBS Today URL',   click: () => shell.openExternal(`http://localhost:${PORT}/overlay/today`) },
    { label: '✦ Treasure Hour Preview', click: () => openOverlayWindow('treasure') },
    { label: '✦ Treasure Items Preview', click: () => openOverlayWindow('items') },
    { label: '✦ Weekly Prizes Preview', click: () => openOverlayWindow('week') },
    { type: 'separator' },
    { label: '⟳ Check for Updates', click: () => {
      updater.check();
      if (mainWindow) mainWindow.show(); else createWindow();
    } },
    { label: 'Quit',               click: () => app.quit() },
  ]));
  tray.on('double-click', () => { if (mainWindow) mainWindow.show(); else createWindow(); });
}

ipcMain.on('open-overlay', (e, type) => openOverlayWindow(type));

// preview windows open at the size the source is designed for, so what you
// see here is what OBS shows when the browser source is set to it
const OVERLAY_SIZES = { total: [500, 148], today: [500, 148], treasure: [460, 132], items: [420, 386], week: [420, 410] };
function openOverlayWindow(type) {
  const [w, h] = OVERLAY_SIZES[type] || [520, 170];
  const ow = new BrowserWindow({
    width: w,
    height: h,
    useContentSize: true,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    resizable: true,
    skipTaskbar: false,
    icon: getResourcePath('build', 'icon.ico'),
    webPreferences: { contextIsolation: true },
  });
  ow.loadURL(`http://localhost:${PORT}/overlay/${type}`);
  ow.setAlwaysOnTop(true, 'screen-saver');
}

ipcMain.handle('tunnel-toggle', (e, on) => {
  config.tunnelOn = !!on;
  saveConfig();
  if (on) { bridge.enable(); return { on: true, starting: true, url: bridge.status().url }; }
  bridge.stop();
  return { on: false, starting: false, url: null };
});

ipcMain.handle('tunnel-state', () => bridge.status());

// ── updater IPC ──
ipcMain.handle('update-state', () => updater.state());
ipcMain.handle('update-check', () => updater.check());
ipcMain.handle('update-open', () => {
  const url = updater.state().url;
  if (url) shell.openExternal(url);
  return true;
});
ipcMain.handle('update-install', async () => {
  const { installDir, exeName } = installInfo();
  const result = await updater.install({ installDir, exeName });
  if (result && result.quit) setTimeout(() => app.quit(), 1200);
  return result;
});

ipcMain.handle('get-config', () => ({ ...config }));

// Type-checked settings patch: only the bridge opt-in.
ipcMain.handle('update-config', (e, patch) => {
  if (typeof patch !== 'object' || patch === null) return { ...config };
  for (const k of Object.keys(CONFIG_DEFAULTS)) {
    if (!(k in patch) || typeof patch[k] !== typeof CONFIG_DEFAULTS[k]) continue;
    if (typeof patch[k] === 'number' && !Number.isFinite(patch[k])) continue;
    config[k] = patch[k];
  }
  saveConfig();
  return { ...config };
});

// one instance only — the server owns :3333
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.show(); mainWindow.focus(); }
    else createWindow();
  });
}

app.whenReady().then(() => {
  if (!gotLock) return; // second instance: it quits, never starts a server
  migrateLegacyData();
  startServer();
  waitForServer(() => {
    createWindow();
    createTray();
    if (config.tunnelOn) bridge.enable(); // TikTok Add link wants a public https URL
    updater.start({
      version: APP_VERSION,
      packaged: app.isPackaged,
      ...installInfo(),
      onState: sendUpdateState,
    });
  });
});

app.on('window-all-closed', () => { /* stay in tray */ });
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
app.on('before-quit', () => { app.isQuitting = true; updater.stop(); bridge.stop(); });
