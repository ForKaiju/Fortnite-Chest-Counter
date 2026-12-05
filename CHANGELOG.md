# Changelog

All notable changes to Chest Counter are documented here.

## [1.5.2] - 2026-12-05

### Changed
- **The multiplier trio follows the actual Treasure Hour.** Boosts are per window now: a Special can print 20× / 10× / 10× while the regular weekend windows print 7.5× / 1.5× / 10×. The Treasure tab shows the live window's trio, or the next window's when nothing is running.
- **Announced Special hours are scraped from fortnite.bot** and merged with the weekly cadence. The countdown, the next-hours list and the odds switch all know about them; a Special row carries a gold tag and a tooltip with its own boosts.
- A tier the current hour does not boost shows **—** instead of the weekly number.
- The odds cache stores the announced hours next to the rates, so a restart between pulls keeps the schedule.

## [1.5.1] - 2026-12-04

### Added
- **Update strip on every tab.** The top bar now carries the update state beside the Replays chip: *Up to date*, *Update available*, the download percentage, or the error — with the running version and the last check time. Clicking it jumps to Settings → Updates and flashes the card. While a download runs the strip shows megabytes and an estimate of the time left.
- **Release notes in the app.** The strip's **Release notes** link opens the published release body in a modal, with version and publish date. Tables are skipped, headings, lists, bold, code and links render.
- **Notes once after an update.** The first launch on a new version opens that release's notes by itself, one time only.
- **Undo on Reset today / Reset all.** A 7-second undo replaces the confirm dialog — press it and the previous totals come back.
- **Rail labels on hover.** Instant tooltip with the tab name instead of the slow native bubble.
- **Tray balloon** when an update becomes available while the panel is closed.

### Changed
- **Settings rail icon** is the standard gear; the old glyph read as a brightness control. **Treasure** is a chest instead of a star.
- **Fewer background processes.** The GPU and the crash handler now run inside the main process and Chromium skips its spare renderer: 4 processes down to 3.
- The updater keeps the full release body (up to 8000 characters) and the publish date, so the modal has the real notes rather than a trimmed summary.
- **Proper Windows metadata.** Both `Chest Counter.exe` and the portable carry `ProductName`, `CompanyName` (`ForKaiju`), `LegalCopyright`, `OriginalFilename` and an `asInvoker` manifest with `longPathAware` and UTF-8. Unsigned builds still trip SmartScreen until they build reputation; `scripts\sign-exe.ps1` signs both when `CC_SIGN_PFX` is set.

## [1.5.0] - 2026-12-04

### Added
- **In-app updates.** Settings → Updates reads the latest GitHub release on start and every six hours. When one is newer than the running build, a gold pip appears on the Settings rail button and the card offers **Update & restart**: the app downloads the release zip, verifies it against the published `SHA256SUMS.txt`, hands the swap to a detached script that waits for it to exit, then reopens on the new version. Counters, treasure progress and replay history live in `%APPDATA%\Chest Counter` and are untouched.
- **Check for Updates** in the tray menu, and **Check now** on the card.

### Changed
- The updater is the only part of the app that writes to its own install folder, and it only does so after a click and a matching SHA-256.

## [1.4.1] - 2026-12-03

### Changed
- Icon aspect ratio corrected across the window and the tray.
- Replays tab folded into the Live tab — one replay panel, no duplicate audit.
- The count sound is gone; the panel is silent.

## [1.4.0] - 2026-12-03

### Added
- Treasure tab with odds, the weekly schedule and the prize crews.
- OBS browser sources with capture sizes and a transparent preview.

## [1.3.0] - 2026-12-02

### Added
- TikTok live bridge (opt-in, off by default).
- Overlay previews at capture size.

## [1.2.1] - 2026-11-18

### Changed
- Replay parser hardening; failure list on the Live tab.

## [1.2.0] - 2026-11-17

### Added
- Treasure tracking with per-tier odds.

## [1.1.0] - 2026-11-15

### Added
- Replay watcher: chests counted from `.replay` files after each match.

## [1.0.0] - 2026-11-13

### Added
- First release: manual counter, OBS overlays, system tray.
