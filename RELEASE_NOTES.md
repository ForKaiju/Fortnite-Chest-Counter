**Download `Chest-Counter-1.3.0-win-x64-portable.exe` and run it.** That is the whole setup — the first launch unpacks the app into `%LOCALAPPDATA%\Chest Counter Portable`, once, and starts it. No installer, no admin, nothing to unzip.

Three files on this release:

| Asset | What it is |
|---|---|
| **`Chest-Counter-1.3.0-win-x64-portable.exe`** | One file, easiest setup. Self-extracting — run it and play |
| `Chest-Counter-1.3.0-win-x64.zip` | The plain app folder, if you would rather unzip it yourself |
| `Chest-Counter-1.3.0-source.zip` | The full source tree at this release, for building it yourself |

Your totals, settings and replay history are kept when you upgrade.

> **Turn replays on in Fortnite first**: *Settings → Game → Replays → Record Replays: On*. The app reads those replay files, listens to your own desktop audio, and checks the chest prompt on screen — no access to the game's memory, no injection, no input automation.

**What's new in 1.3.0**

- **Chests you shoot now count.** A chest broken from range never draws the *Search Chest* prompt, so the tap counter and the replay audit both miss it. The app now listens to your own desktop audio over a loopback capture and matches the chest-open jingle — the short sound the game plays when a chest breaks — against a bundled copy of that sound. A tap and the jingle for the same chest merge inside the same 900 ms window, so one chest still counts once. The Live tab has the level meter, a **Test listener** pass, a sensitivity slider and the **Listen for chest breaks** switch.
- **Treasure odds stay current.** The Treasure tab pulls Epic's printed per-chest rates from `fortnite.bot/treasure` when the app starts and every six hours, with a **Refresh** button when you want it now. The tag says where the numbers came from and when they were last synced; if the site cannot be reached, the built-in table takes over and the tag says so. The Treasure Hour multipliers come from the same pull, so a new boost set lands everywhere at once.
- **See the overlays before you add them.** The Overlays tab now renders all five overlays live — at their exact capture size, over a transparency checkerboard, updating with your counters as you play. **Pop out** opens the real frameless window. What you see on the card is literally what OBS and TikTok Live Studio sample.
- **A rebuilt panel.** Icon rail for the tabs, scrolling content column, hero counter card, a 3-up sensor grid, one row per switch, and the tuning sliders folded into a collapsed block. The old screenshot clutter is gone; the information you actually check mid-match is on the first screen.

**What shipped in 1.2.1**
- The switch is called **Read Prize Banner** — it reads the reveal Fortnite puts on screen and marks that tier Found. It automates nothing in the game.
- The banner watch area is the centred band the reveal occupies (`0.24 / 0.28 / 0.52 / 0.44` of the screen), so the pass never sweeps chat, party UI or the minimap. An existing custom `prizeRegion` is kept.

**What shipped in 1.2.0**
- **Read Prize Banner** (then called Auto Found) — win a Pirate Treasure prize and the tier marks itself: the dry counter resets, the row turns gold, the found count goes up and the **TREASURE FOUND** banner plays, exactly as if you had pressed Found.
- Banner text is matched against the live week's prize names first, so a *Gold Corvette Decal* can never resolve to the Gold Outfit. A prize cannot fire twice inside a minute.

**Why the audio path is allowed**: it is your own desktop audio through a loopback capture, the same thing OBS or Live Studio records. Nothing is read from the Fortnite process, nothing is injected, no input is sent to the game. Everything stays on this machine — the local server binds `127.0.0.1`, and the only outbound requests are prize artwork and, if you switch it on, the TikTok tunnel.

**Why this stays outside Epic's rules**: no process handle, no memory read, no injection, no DLL, no driver, no input automation, no account, no telemetry. The app reads pixels you can already see, the replay files Fortnite writes for you, and the audio your own machine already plays — then records them locally.

Windows may show *"Windows protected your PC"* because the exe is unsigned: *More info → Run anyway*. The portable exe carries the release zip appended to a small self-extracting stub; the stub's source is [`portable-sfx.cs`](https://github.com/ForKaiju/Fortnite-Chest-Counter/blob/main/portable-sfx.cs) if you want to read or build it yourself.

The app lives in your system tray; closing the window does not stop the counter. First time you switch the TikTok bridge on, it downloads `cloudflared.exe` (~55 MB, Cloudflare's own tool) into `%APPDATA%\Chest Counter`. The bridge is off by default — it is the only thing in the app that puts a page on the public internet.
