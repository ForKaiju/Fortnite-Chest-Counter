# Changelog

All notable changes to Chest Counter are documented here.

## [1.5.0] - 2026-12-04

### Added
- **In-app updates.** Settings → Updates reads the latest GitHub release on start and every six hours. When one is newer than the running build, a gold pip appears on the Settings rail button and the card offers **Update & restart**: the app downloads the release zip, verifies it against the published `SHA256SUMS.txt`, hands the swap to a detached script that waits for it to exit, then reopens on the new version. Counters, treasure progress and replay history live in `%APPDATA%\Chest Counter` and are untouched.
- **Check for Updates** in the tray menu, and **Check now** on the card.
- **Update strip in the top bar.** The state sits next to the Replays chip on every tab — *Up to date*, *Update available*, the download percentage, or the error — with the last check time, an inline **Update** button and a **What's new** link that opens the release notes over the app. Clicking the strip jumps to the Settings card and flashes it.

### Changed
- The updater is the only part of the app that writes to its own install folder, and it only does so after a click and a matching SHA-256.

## [1.4.1] - 2026-12-03

### Changed
- **One replay panel.** The Replays tab is gone — its full audit card repeated the Live tab's watcher. The Live tab keeps the watcher, the **Rescan** button, the last five matches and the chests/matches/per-match trio.
- **The count sound is gone.** The sound card, `public/assets/chest-open.mp3`, the `sfxOn` / `sfxVol` settings and the playback on every count are removed. `config.json` now stores only `tunnelOn`.

### Fixed
- The rail brand icon keeps its aspect ratio (36 px wide, height auto) instead of being squeezed into a 34 × 34 square.
- **Repo layout.** The application sources moved to `src/` and the build pipeline to `scripts/`. Nothing changes at runtime — the release zip is the same app.
- `package-lock.json` carried two dependency entries whose `version` had drifted from their resolved tarball (`es-errors`, `get-intrinsic`); both are back on 1.3.0.

## [1.4.0] - 2026-12-03

### Changed
- **Replays are the only detector.** The keyboard hook, the OCR prompt gate, the prize-banner reader and the loopback audio listener are gone. Every chest on screen now comes from the `.replay` file Fortnite writes after a match, parsed in a separate process. One source, one number.
- **The counter is the replay audit.** Each parsed match adds its `ownChests` once — the chests the recording player opened or broke. Matches dated today also move today's number; backfilled matches only move the lifetime total. The old live-versus-replay subtraction is gone because there is no live counter left to subtract.
- **Prize Found is manual.** The reveal-banner OCR pass is removed, along with `autoFound` and `prizeRegion`. Winning is decided on Epic's servers, the parser counts chests rather than rewards, and the **Found** button is the honest way to mark a tier.
- **New replay stats.** The Live hero shows chests per match, matches read, the week and how long ago the last match landed. The Replays tab (and the Live watcher card) show chests counted / matches / per match.
- **Rescan.** `POST /api/replays/scan` re-reads the Demos folder for files the watcher has not parsed yet, exposed as a **Rescan** button on the Live and Replays tabs.
- **`config.json` is smaller.** Only `sfxOn`, `sfxVol` and `tunnelOn` remain — the tunnel toggle now persists across restarts, so the TikTok bridge comes back the way you left it.
- The panel's Live tab is the hero, the replay watcher and the count sound; Settings gained a plain-language **How counting works** card. Sensor grid, tuning sliders and the key capture box are gone with the code behind them.
- The Treasure tab no longer prints a chests-per-hour rate — the replay source has no live rate to report.

### Removed
- `hook.ps1` — the low-level keyboard listener.
- `chest-probe.ps1` — the Windows OCR prompt/banner watcher.
- `public/audio-detect.js` — the loopback chest-break matcher.
- `POST /api/bump`, `POST /api/treasure/auto`, the bump-time dedupe window and `chestsPerHour`.
- `keyVK`, `keyName`, `smartMode`, `tapMin`, `tapMax`, `holdMs`, `dedupeMs`, `promptGate`, `soundDetect`, `audioSens`, `prizeRegion` and `autoFound` from the config and state surface.

### Security
- Nothing changed on the boundary: the server still binds `127.0.0.1`, the tunnel allowlist is unchanged, and there is no process handle, no memory read, no injection and no input automation. The app is now strictly read-only on the replay files Fortnite writes for its own replay feature.

## [1.3.0] - 2026-12-02

### Added
- **Gun-broken chests count.** A chest destroyed from range never draws the *Search Chest* prompt, so the tap gate cannot see it, and the replay's destruction event cannot name the shooter. The app now captures your own desktop audio through a loopback device and matches the chest-open jingle against `public/assets/chest-open.mp3` — a short cross-correlation over two frequency bands — then counts a hit as a chest. A tap and the jingle for the same chest merge inside the existing 900 ms dedupe window, so nothing double-counts.
- **Chest-break listener card** on the Live tab with a live level meter, a sensitivity slider (0.30–0.99, default 0.80), a **Test listener** pass that plays the jingle and reports whether the matcher caught it, and a **Listen for chest breaks** switch. Sound detection is on by default in the desktop app; in a plain browser the card says *desktop app only*, because screen capture there would put a picker in front of the user.
- **Live treasure odds.** The Treasure tab pulls Epic's printed per-chest rates from `fortnite.bot/treasure` at boot and every six hours, and the **Refresh** button forces a pull on demand. The card shows where the numbers came from (`fortnite.bot` / `built-in odds`), when they were last synced, and turns the tag red when a pull fails — the built-in table takes over silently, so the odds never blank out. The Treasure Hour multipliers come from the same table, so a reworked boost trio updates the panel and the overlays together.
- **Overlay previews.** The Overlays tab renders all five overlays live, at their exact capture size, scaled to the panel column over a transparency checkerboard. **Pop out** opens the real frameless window; nothing on the card is a mock-up. Embedded previews are fed by the panel over `postMessage` (`/overlay/x?preview=1`), so five previews do not hold five event streams open.
- `POST /api/treasure/refresh` — loopback-only pull trigger for the Refresh button.
- `docs/` screenshots refreshed for the new panel.

### Changed
- **The panel is rebuilt.** A 64 px icon rail runs the tabs, the content column scrolls, the counter is a hero card, the sensors sit in a 3-up grid, the switches are one row each, and the tuning sliders fold into a collapsed block. `public/index.html` is markup only; styles moved to `public/app.css`, panel logic to `public/app.js`, and the loopback matcher lives in `public/audio-detect.js`.
- **Replay stats are honest.** The Replays tab now shows *opened*, *added by audit* and *matches*. `ownBroken` was the chest actor's despawn, which also happens on a normal loot, so it is no longer presented as "broken open".
- `lastSource` on the state feed names the listener that produced the last count: `key`, `audio`, `panel`, `manual` or `replay`.
- `main.js` grants the renderer `media` / `display-capture` / `audioCapture` permissions and answers `getDisplayMedia` with a loopback audio source; the renderer falls back to the legacy `chromeMediaSource: 'desktop'` constraint on builds that do not implement `setDisplayMediaRequestHandler`. The captured stream is routed into a zero-gain sink so the app never echoes your desktop audio back to the speakers.

### Fixed
- The count sound marks itself as self-play before it starts, so the panel's own jingle can never re-trigger the break listener.
- The panel window keeps rendering at full rate while minimised (`backgroundThrottling: false`), so previews and meters stay live behind the game.

### Security
- The audio listener reads desktop loopback only; no game handle, no injection, no input automation. The server stays bound to `127.0.0.1` and the tunnel allowlist is unchanged, so the new write endpoint is unreachable through the public link.

## [1.2.1] - 2026-11-17

### Changed
- **The switch is called "Read Prize Banner"** on the Treasure tab. Same behaviour, same `autoFound` key in `treasure.json` — the label now says what the feature is: reading the reveal, not automating anything. Toasts follow suit.
- **Tighter default banner crop**: `0.24 / 0.28 / 0.52 / 0.44` instead of `0.15 / 0.18 / 0.70 / 0.64`. The reader now watches the centred band the reveal actually occupies, so the pass never sweeps chat, party UI or the minimap. Smaller crop, less to explain, same detection.
- An existing `prizeRegion` in `config.json` is respected — the new default applies to fresh installs and to configs that have never stored a region. Delete the key (or the file) to pick up the tighter band.

### Added
- **`Chest-Counter-1.2.1-win-x64-portable.exe`** — a single-file download that needs no unzipping. It is a small self-extracting stub (`portable-sfx.cs`) with the release zip appended and an 8-byte little-endian offset footer; first run unpacks to `%LOCALAPPDATA%\Chest Counter Portable` and launches the app, later runs skip straight to the launch.
- **`Chest-Counter-1.2.1-source.zip`** — the full tracked source tree at this tag, produced with `git archive`, so the release carries the open source next to the binaries.
- `build-portable.ps1` — builds the portable exe from the release zip using the `csc.exe` that ships in .NET Framework 4.x; no SDK required.

## [1.2.0] - 2026-11-17

### Added
- **Auto Found** — the app reads the Pirate Treasure reveal banner with the same Windows OCR pass that already gates the chest counter, matches the text against the live week's prize names, and marks the tier itself: dry counter reset, gold row, found count +1, and the **TREASURE FOUND** banner. Detecting a prize and pressing **Found** produce identical state.
- `POST /api/treasure/auto` — loopback-only endpoint the main process posts banner text to. It resolves the prize server-side (it owns the weekly names) and enforces a 60-second per-item cooldown, so a banner held on screen cannot mark twice.
- `Auto Found` switch on the Treasure tab, persisted as `autoFound` in `treasure.json` and exposed on the state feed.
- `prizeRegion` in `config.json` — the watched banner rectangle as screen fractions, default centred `0.15 / 0.18 / 0.70 / 0.64`, so a HUD layout that moves the banner off-centre can be accommodated without a rebuild.

### Changed
- `chest-probe.ps1` now captures two regions: the interact prompt on every tick, and the banner on every fourth tick with its own downscale cap and debounce. A broken banner pass can no longer stop the prompt watcher.
- Crafter matching rule: full prize names are tried longest-first before any type word answers, and a token-overlap pass absorbs OCR typos. `Gold Chevrolet Corvette ZR1 Decal` resolves to the vehicle decal, never the Gold Outfit.
- One `markTreasureFound()` path now serves both the panel button and the screen reader, so the two can't drift apart.

### Notes
- Prizes are granted on Epic's servers. A parsed replay (`164 events`, `264 chests` in the dump) and the 16.5 MB game log both contain zero grant records — `ItemReceived`, `GrantItem`, `AthenaReward` and `FortTreasure` are all absent. Replay- and log-based prize detection is not possible; the reveal banner is the only local evidence.

## [1.1.0] - 2026-11-16

### Added
- **Real Treasure Hour schedule** — the weekly cadence (Saturday 21:00–23:00 UTC, Sunday 02:00–04:00 UTC) is computed locally. The panel shows a countdown, the next four windows with LIVE / NEXT / SOON tags, and the boosted odds flip on their own.
- **Weekly prize crews** — all five Treasure Hunters weeks with crew portraits and six prize tiles each, flipping at Epic's Sunday reset (07:00 UTC).
- `overlay/week` — new 420 × 410 overlay showing the live week's crew and prizes, with artwork.
- Artwork thumbnails on `overlay/items`, one tile per prize row.
- Manual Treasure Hour override, used only for one-off windows Epic announces out of cadence.
- Overlay size chips in the panel — click one to copy `500x148` for an OBS custom resolution or a TikTok source.
- Dedicated **Overlay Sizes** card with aspect ratios and 2× values for non-1080p canvases.

### Changed
- Overlays are all served from their own fixed size, and the panel lists that size next to the URL and in the TikTok link list.
- `hourInfo()` resolves schedule-vs-override once, server-side; the panel no longer does date math.
- Build is slimmer: English locale pack only, stock Electron starter app dropped, prize/page artwork recompressed (5.3 MB → 0.98 MB).
- Release zip is written with the smallest deflate level available.
- `cloudflared.exe` is no longer shipped by default — it downloads on first tunnel start. `build-manual.ps1 -Full` builds the offline variant.
- Repository documentation restructured: screenshots live in `docs/` under semantic names (`home`, `chances`, `treasures`, `matches`, `overlay`), the README carries badges, overlay sizes, odds and a FAQ, and the issue templates are GitHub issue forms.

### Security
- Server binds `127.0.0.1` only.
- Tunnel traffic is restricted to an allowlist: the five overlay pages, `/img/treasure/*`, `/events` and `/api/state`. Every other path — panel, settings, replay history, all write endpoints — returns `404`.
- State pushes carry explicit counter fields only; the per-chest timestamp log no longer leaves the process.

### Removed
- **Audio Detection** (desktop loopback RMS) and **audio fingerprinting** — both replaced by the prompt-gated tap counter in 1.0.0 and still shipping in the UI. The app no longer captures screen or system audio at all.
- `desktopCapturer` and the `get-screen-source` IPC bridge that existed only to feed those detectors.

### Fixed
- **Every toggle switch in the panel now responds to a mouse click.** The checkbox was zero-sized with the decorative track layered on top, so clicks landed on an inert element and nothing toggled — the switch looked live and did nothing. Applies to Listener, Chest prompt, Count Sound, Treasure Hour and the TikTok bridge.
- TikTok bridge state now reaches the panel as it happens: downloading, starting, live, error and off. Previously only a successful URL was forwarded, so a failed start sat on "Starting…" with no explanation.
- Switching the bridge off no longer reports "tunnel failed to start" — a deliberate stop is a clean shutdown, not a crash.
- Replay audit no longer double-counts when a match started before the app was opened.
- Week boundaries land on the item-shop reset instead of local midnight.

## [1.0.0] - 2026-11-15

### Added
- Real-time chest counting via screen OCR (`chest-probe.ps1`) + keyboard hook (`hook.ps1`)
- OBS browser source overlays at `localhost:3333`
- TikTok Live Studio support via Cloudflare quick tunnel (no account needed)
- Pirate Treasure event tracker with per-tier odds
- Fortnite `.replay` file parser for post-match chest audit, with a live-vs-replay diff
- System tray icon with show/hide/preview controls
- Data stored in `%APPDATA%\Chest Counter` (safe outside Program Files)
- One-time migration from the legacy `resources/` data location
- Adjustable duplicate merge window (default 900 ms)
