**Download `Chest-Counter-1.5.2-win-x64-portable.exe` and run it.** That is the whole setup — the first launch unpacks the app into `%LOCALAPPDATA%\Chest Counter Portable`, once, and starts it. No installer, no admin, nothing to unzip. Your totals, settings and replay history are kept when you upgrade.

## What's new in 1.5.2

- **The multipliers follow the actual hour.** Treasure Hour boosts are not one season-wide number any more: a **Special** window can print 20× / 10× / 10× while the regular weekend windows print 7.5× / 1.5× / 10×. The three cards on the Treasure tab now show the trio for the live window, or for the next one when nothing is running.
- **Special hours show up on their own.** The schedule now reads the announced windows from fortnite.bot alongside the weekly cadence. Today's Special — 18:20–20:20 your time — appears in the countdown with a gold **special** tag, and the odds switch when it starts. A tier the hour does not boost shows **—**, not last week's number.
- **No stale numbers after a refresh.** The odds table and the schedule travel in the same pull, so pressing **Refresh** updates the countdown and the trio with the rates. If the site does not answer, the last good schedule stays in place.

## Small things fixed

- The top-of-card subtitle now says when the numbers are a Special window rather than the weekly one.
- The next-hours list shows a tooltip with each window's own boosts, and announced windows carry a **special** tag.
- The local cache now stores the announced hours, so a restart between pulls still knows about today's Special.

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

- `Chest-Counter-1.5.2-win-x64-portable.exe` — one file, easiest setup, self-extracting.
- `Chest-Counter-1.5.2-win-x64.zip` — the plain app folder, if you would rather unzip it yourself.
- `Chest-Counter-1.5.2-source.zip` — the full source tree at this release.
- `SHA256SUMS.txt` — the hashes the in-app updater checks before it installs anything.

## Version numbers

Patch releases are fixes and interface work. A minor bump is a feature the app did not have before. That is why this one is 1.5.2 and not 1.6.0 — the counting, the updater and the overlays are unchanged. The Treasure tab just stopped assuming every hour pays the same three multipliers.

## Notes

Windows may show *"Windows protected your PC"* because the exe is unsigned: *More info → Run anyway*. The portable exe carries the release zip appended to a small self-extracting stub; the stub's source is [`scripts/portable-sfx.cs`](https://github.com/ForKaiju/Fortnite-Chest-Counter/blob/main/scripts/portable-sfx.cs).

The app lives in your system tray; closing the window does not stop the watcher. The TikTok bridge is off by default — it is the only thing in the app that puts a page on the public internet, and the first time you switch it on it downloads `cloudflared.exe` (~55 MB) into `%APPDATA%\Chest Counter`.
