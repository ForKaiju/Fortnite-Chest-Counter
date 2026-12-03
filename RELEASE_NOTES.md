**Download `Chest-Counter-1.4.0-win-x64-portable.exe` and run it.** That is the whole setup — the first launch unpacks the app into `%LOCALAPPDATA%\Chest Counter Portable`, once, and starts it. No installer, no admin, nothing to unzip.

Three files on this release:

| Asset | What it is |
|---|---|
| **`Chest-Counter-1.4.0-win-x64-portable.exe`** | One file, easiest setup. Self-extracting — run it and play |
| `Chest-Counter-1.4.0-win-x64.zip` | The plain app folder, if you would rather unzip it yourself |
| `Chest-Counter-1.4.0-source.zip` | The full source tree at this release, for building it yourself |

Your totals, settings and replay history are kept when you upgrade.

> **Turn replays on in Fortnite first**: *Settings → Game → Replays → Record Replays: On*. The app reads those replay files and nothing else — no keyboard hook, no screen reading, no audio capture, no access to the game's memory, no injection, no input automation.

**What's new in 1.4.0**

- **Replays are the only detector.** The keyboard listener, the OCR prompt gate, the prize-banner reader and the loopback audio listener are gone. Every chest now comes from the `.replay` file Fortnite writes after a match, parsed in a separate process: one source, one number, nothing to double-count.
- **A count lands when the match ends.** The replay has to finish writing before it can be read, so the chests for a match appear a few seconds after the match. Matches dated today also move today's number; replays already on your PC when you first launch only move the lifetime total.
- **Rescan.** A button on the Live and Replays tabs re-reads the Demos folder for files the watcher has not parsed yet — for a replay you copied in by hand, or one that was still being written on the last pass.
- **New stats.** Chests per match, matches read, the week, and how long ago the last match landed on the Live hero; chests counted / matches / per match on the Replays tab.
- **Prize Found is manual.** The banner reader is gone with the rest of the screen watching. Winning is decided on Epic's servers and the replay parser counts chests rather than rewards, so **Found** is the honest way to mark a tier.
- **The TikTok bridge remembers.** `tunnelOn` is stored in `config.json`, so the bridge comes back the way you left it instead of needing a flip every launch.

**What shipped in 1.3.0**
- Treasure odds pull from `fortnite.bot/treasure` at boot and every six hours, with a **Refresh** button and a tag that says where the numbers came from.
- The Overlays tab renders all five overlays live at their exact capture size, with **Pop out** for the real frameless window.

**Why this stays outside Epic's rules**: no process handle, no memory read, no injection, no DLL, no driver, no input automation, no account, no telemetry. The app reads the replay files Fortnite writes for its own replay feature and records the chests it can attribute to you, locally.

Windows may show *"Windows protected your PC"* because the exe is unsigned: *More info → Run anyway*. The portable exe carries the release zip appended to a small self-extracting stub; the stub's source is [`portable-sfx.cs`](https://github.com/ForKaiju/Fortnite-Chest-Counter/blob/main/portable-sfx.cs) if you want to read or build it yourself.

The app lives in your system tray; closing the window does not stop the watcher. First time you switch the TikTok bridge on, it downloads `cloudflared.exe` (~55 MB, Cloudflare's own tool) into `%APPDATA%\Chest Counter`. The bridge is off by default — it is the only thing in the app that puts a page on the public internet.
