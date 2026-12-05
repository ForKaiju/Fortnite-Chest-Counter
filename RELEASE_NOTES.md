**Download `Chest-Counter-1.5.1-win-x64-portable.exe` and run it.** That is the whole setup — the first launch unpacks the app into `%LOCALAPPDATA%\Chest Counter Portable`, once, and starts it. No installer, no admin, nothing to unzip. Your totals, settings and replay history are kept when you upgrade.

## What's new in 1.5.1

- **The update state lives in the top bar now.** Every tab shows it beside the Replays chip — **Up to date**, **Update available**, the download percentage, or a plain error — along with the running version and when it last checked. Click it and the app jumps to Settings → Updates and flashes the card. While a download runs the strip shows how many megabytes are in and roughly how long is left.
- **Release notes open inside the app.** **Release notes** sits right after the state text; press it and the published notes for that version appear in a window over the panel, with the version and the publish date.
- **The notes open once by themselves** the first time you launch a new version, so an update does not arrive silently.
- **Undo instead of a confirm dialog.** **Reset today** and **Reset all** take effect immediately and offer **Undo** for seven seconds — the old totals come back untouched.
- **Rail labels on hover**, instantly, instead of the slow native tooltip.
- **A tray balloon** tells you when a new version lands while the panel is closed. Press **Update** whenever you open it.

## Small things fixed

- The Settings rail icon is the standard gear now. The old one was a circle with rays and read as a brightness control.
- Treasure is a chest instead of a star.
- The app runs one fewer background process: the GPU and the crash handler moved into the main process and Chromium's spare renderer is off. Four processes became three.
- Both exes carry proper version information — product, company, copyright, original filename — and an `asInvoker` manifest, so Windows sees a normal desktop app rather than an anonymous binary. Builds can also be Authenticode-signed from `scripts\sign-exe.ps1` when a certificate is configured.

## Still in

- **Replays are the only detector.** Every chest comes from the `.replay` file Fortnite writes after a match, parsed in a separate process: one source, one number, nothing to double-count.
- **One replay panel.** The Live tab carries the watcher, the **Rescan** button, the last five matches and the chests / matches / per-match stats. Four tabs, no duplicate audit.
- **No count sound.** The panel is silent; `config.json` stores only the TikTok bridge opt-in.
- **Prize Found is manual.** Winning is decided on Epic's servers and the parser counts chests rather than rewards, so **Found** is the honest way to mark a tier.
- **The TikTok bridge remembers.** `tunnelOn` is stored in `config.json`, so the bridge comes back the way you left it.

## Rules

No process handle, no memory read, no injection, no DLL, no driver, no input automation, no account, no telemetry. The app reads the replay files Fortnite writes for its own replay feature and records the chests it can attribute to you, locally.

Turn replays on in Fortnite first: **Settings → Game → Replays → Record Replays: On**.

## Files on this release

- `Chest-Counter-1.5.1-win-x64-portable.exe` — one file, easiest setup, self-extracting.
- `Chest-Counter-1.5.1-win-x64.zip` — the plain app folder, if you would rather unzip it yourself.
- `Chest-Counter-1.5.1-source.zip` — the full source tree at this release.
- `SHA256SUMS.txt` — the hashes the in-app updater checks before it installs anything.

## Version numbers

Patch releases are fixes and interface work. A minor bump is a feature the app did not have before. That is why this one is 1.5.1 and not 1.6.0 — the updater, the counting and the overlays are unchanged.

## Notes

Windows may show *"Windows protected your PC"* because the exe is unsigned: *More info → Run anyway*. The portable exe carries the release zip appended to a small self-extracting stub; the stub's source is [`scripts/portable-sfx.cs`](https://github.com/ForKaiju/Fortnite-Chest-Counter/blob/main/scripts/portable-sfx.cs).

The app lives in your system tray; closing the window does not stop the watcher. The TikTok bridge is off by default — it is the only thing in the app that puts a page on the public internet, and the first time you switch it on it downloads `cloudflared.exe` (~55 MB) into `%APPDATA%\Chest Counter`.
