**Download `Chest-Counter-1.4.1-win-x64-portable.exe` and run it.** That is the whole setup — the first launch unpacks the app into `%LOCALAPPDATA%\Chest Counter Portable`, once, and starts it. No installer, no admin, nothing to unzip.

Three files on this release:

| Asset | What it is |
|---|---|
| **`Chest-Counter-1.4.1-win-x64-portable.exe`** | One file, easiest setup. Self-extracting — run it and play |
| `Chest-Counter-1.4.1-win-x64.zip` | The plain app folder, if you would rather unzip it yourself |
| `Chest-Counter-1.4.1-source.zip` | The full source tree at this release, for building it yourself |

Your totals, settings and replay history are kept when you upgrade.

> **Turn replays on in Fortnite first**: *Settings → Game → Replays → Record Replays: On*. The app reads those replay files and nothing else — no keyboard hook, no screen reading, no audio capture, no access to the game's memory, no injection, no input automation.

**What's new in 1.4.1**

- **One replay panel.** The Replays tab is gone. It repeated the Live tab's watcher card, so the Live tab now carries the watcher, the **Rescan** button, the last five matches and the chests / matches / per-match stats. Four tabs instead of five.
- **No count sound.** The sound card, its audio file and the `sfxOn` / `sfxVol` settings are removed. The panel is silent; `config.json` now stores only the TikTok bridge opt-in.
- **The rail icon keeps its shape.** The chest in the top-left corner was being squeezed into a square; it now scales at its own aspect ratio.

**Still in from 1.4.0**

- **Replays are the only detector.** Every chest comes from the `.replay` file Fortnite writes after a match, parsed in a separate process: one source, one number, nothing to double-count.
- **A count lands when the match ends.** The replay has to finish writing before it can be read, so the chests for a match appear a few seconds after the match.
- **Rescan.** Re-reads the Demos folder for files the watcher has not parsed yet — for a replay you copied in by hand, or one that was still being written on the last pass.
- **Prize Found is manual.** Winning is decided on Epic's servers and the parser counts chests rather than rewards, so **Found** is the honest way to mark a tier.
- **The TikTok bridge remembers.** `tunnelOn` is stored in `config.json`, so the bridge comes back the way you left it.

**Why this stays outside Epic's rules**: no process handle, no memory read, no injection, no DLL, no driver, no input automation, no account, no telemetry. The app reads the replay files Fortnite writes for its own replay feature and records the chests it can attribute to you, locally.

Windows may show *"Windows protected your PC"* because the exe is unsigned: *More info → Run anyway*. The portable exe carries the release zip appended to a small self-extracting stub; the stub's source is [`portable-sfx.cs`](https://github.com/ForKaiju/Fortnite-Chest-Counter/blob/main/portable-sfx.cs) if you want to read or build it yourself.

The app lives in your system tray; closing the window does not stop the watcher. First time you switch the TikTok bridge on, it downloads `cloudflared.exe` (~55 MB, Cloudflare's own tool) into `%APPDATA%\Chest Counter`. The bridge is off by default — it is the only thing in the app that puts a page on the public internet.
