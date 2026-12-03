<div align="center">

<img src="docs/icon.png" alt="" width="88">

# Chest Counter

[![version](https://img.shields.io/github/v/release/ForKaiju/Fortnite-Chest-Counter?style=flat-square&label=version&color=e8b04b)](../../releases/latest) [![downloads](https://img.shields.io/github/downloads/ForKaiju/Fortnite-Chest-Counter/total?style=flat-square&label=downloads&color=e8b04b)](../../releases) ![Windows 10 | 11](https://img.shields.io/badge/Windows-10%20%7C%2011-3a7bd5?style=flat-square) [![license](https://img.shields.io/github/license/ForKaiju/Fortnite-Chest-Counter?style=flat-square&label=license&color=555)](LICENSE)

**Counts every chest you open in Fortnite, straight from the match replay, with overlays for OBS and TikTok Live Studio.**

<img src="docs/overlay.png" alt="Total chests overlay" height="150">&nbsp;&nbsp;&nbsp;&nbsp;<img src="docs/overlay-items.png" alt="Treasure items overlay" height="280">

[**⬇ Download Chest-Counter-1.4.0-win-x64-portable.exe**](../../releases/latest) · Windows 10 / 11 · free · no install

<sub>Prefer the plain folder? [`Chest-Counter-1.4.0-win-x64.zip`](../../releases/latest) · building it yourself? [`Chest-Counter-1.4.0-source.zip`](../../releases/latest)</sub>

</div>

---

Chest Counter reads the replay Fortnite saves after each match, counts the chests you opened or broke, and keeps a running total on screen with no background and no frame. It also tracks the **Pirate Treasure** hunt: how many chests since your last drop for every reward tier, the live week's prize crew, and when the next **Treasure Hour** starts.

> It counts the chests **you opened**. It does not show where chests are on the map.

## How it works (and why it is safe)

One read-only source, no game client access:

- ✅ **The replay file Fortnite writes.** After a match ends, `.replay` lands in `%LOCALAPPDATA%\FortniteGame\Saved\Demos`. The app parses it in a separate process, read-only, and counts every chest the recording player opened or broke with their pickaxe.
- ✅ **One source, one number.** Nothing else can add to the counter — no keyboard listener, no screen reading, no audio capture. The number on screen is the number the replays produced, plus any correction you make by hand.
- ✅ **No access to the game's memory.** Nothing is read from, written to, or injected into the Fortnite process. There is no `OpenProcess`, no DLL, no driver, no overlay injection.
- ✅ **No input automation.** The app never sends a key or a click.
- ✅ **Nothing is sent anywhere.** No account, no login, no telemetry, no analytics. The only outbound requests are the prize artwork, the public treasure-odds page, and — only if you switch the TikTok bridge on — the tunnel helper.
- ✅ **The local server is closed to your network.** It binds `127.0.0.1` only. Your phone, your friends and the rest of the LAN cannot reach it.

> [!IMPORTANT]
> **Turn replays on in Fortnite** — *Settings → Game → Replays → Record Replays: **On***. Without replays there is nothing to count: the watcher reads the folder, and an empty folder means an empty counter.

Because the replay is only complete when the match ends, the count lands **a few seconds after** the match, and a replay still being written is picked up on the next pass. The **Rescan** button re-reads the folder on demand.

## Getting started

1. Download **[`Chest-Counter-1.4.0-win-x64-portable.exe`](../../releases/latest)** and run it. That is the whole setup: the first launch unpacks the app into `%LOCALAPPDATA%\Chest Counter Portable` (once, about ten seconds) and starts it. No installer, no admin, nothing to unzip.
   > Windows may show *"Windows protected your PC"* because the exe is not signed. Click *More info → Run anyway*.
   >
   > Prefer your own folder? Download **[`Chest-Counter-1.4.0-win-x64.zip`](../../releases/latest)** and unzip it anywhere writable — Desktop, Documents, a folder of your own — then run **`Chest Counter.exe`** from inside it.
2. Turn on replays in Fortnite (see above).
3. Play a match. The panel opens on the **Live** tab with the replay watcher already running; when the match ends the chests appear by themselves.
4. Leave it running while you play. It lives in the system tray — closing the window does not stop the counter.

<p align="center"><img src="docs/home.png" alt="Live tab" width="620"></p>

> [!TIP]
> The counters show **numbers only** — no label text — so the digits fill the frame and blend into the game's own HUD.

## The window

Five tabs: **Live**, **Treasure**, **Replays**, **Overlays** and **Settings**. The header shows whether the replay watcher is running and where it is reading from.

- **Live**: total chests, today's chests, chests per match, matches read, the week, and how long ago the last match landed. Under it, the replay watcher with its **Rescan** button and the last five matches, then the count sound.
- **Treasure**: chests since your last drop for every reward tier with live odds from `fortnite.bot/treasure`, the next Treasure Hour with a countdown, and the weekly prize crews. **Found** marks a tier by hand.
- **Replays**: the same watcher in full — chests counted, matches, per-match average and the match log.
- **Overlays**: live previews of all five overlays at capture size, the browser-source URLs, their exact pixel sizes, and the TikTok bridge.
- **Settings**: manual control of the counters, and a plain-language summary of how counting works.

<p align="center"><img src="docs/matches.png" alt="Replays tab" width="620"></p>

## Counting

The replay is the only detector, and it is deliberately conservative:

- A chest counts **once**, when the file finishes parsing — either the search it carried or the destruction the replay attributes to you.
- Matches dated **today** move today's number as well as the lifetime total; backfilled matches only move the lifetime total.
- The lifetime total lives in `counts.json`; `replay-history.json` remembers which files were already read, so nothing is counted twice. History keeps the last 200 matches.
- A file the parser cannot read (Fortnite closed mid-match, or a game update changed the format) is listed as a failure and retried on a later pass.
- Manual corrections are always available: **Set**, **Adjust**, **Reset today** and **Reset all** on the Settings tab.

<p align="center"><img src="docs/chances.png" alt="Treasure tab" width="620"></p>

## The overlays

All five are plain pages on `http://localhost:3333`, drawn at exactly the size below and transparent by default. The **Overlays** tab shows each one live at that size, updating with your counters — **Pop out** opens the real frameless window, and what the card shows is exactly what OBS samples.

| Overlay | URL | Size |
|---|---|---|
| Total chests | `/overlay/total` | **500 × 148** |
| Today's chests | `/overlay/today` | **500 × 148** |
| Next Treasure Hour | `/overlay/treasure` | **460 × 132** |
| Treasure items found | `/overlay/items` | **420 × 386** |
| Weekly prize crew | `/overlay/week` | **420 × 410** |

### OBS

1. **Sources → + → Browser**
2. Paste the URL, e.g. `http://localhost:3333/overlay/total`
3. Set **Width** and **Height** to the size above — these are the sizes the pages are drawn at
4. Leave the background transparent, then drag and scale the source on your canvas

### TikTok Live Studio

TikTok only accepts a public `https://` link, so `localhost` cannot be pasted directly.

1. Open the **Overlays** tab and switch on **TikTok Live Link**
2. Wait for the pasted-ready `https://…trycloudflare.com` link, then **Copy** the overlay you want
3. **Add link** in TikTok Live Studio → paste → set the source to the size above
4. Drag it where you want it on the 1080 × 1920 canvas

> [!NOTE]
> The link is different every session — copy it again after a restart. The first time you switch the bridge on, it downloads `cloudflared.exe` (~55 MB, Cloudflare's own tool) into `%APPDATA%\Chest Counter`. The bridge is **off by default**: it is the only thing in the app that puts a page on the public internet, and you should be the one to turn it on.

### Custom canvas

Keep the aspect ratio and scale both axes by the same factor. Doubling is always safe: **1000 × 296** total/today, **920 × 264** hour, **840 × 772** items, **840 × 820** week. Stretching one axis only smears the digits and the prize tiles.

## Treasures

Chests are tallied since your last drop for each tier, using Epic's published per-chest odds. The app pulls that table from **[`fortnite.bot/treasure`](https://fortnite.bot/treasure)** when it starts and every six hours, and the **Refresh** button on the Treasure tab forces a pull on demand — the tag above the table says where the current numbers came from and when they were synced. If the site cannot be reached, the built-in table below takes over and the tag says so.

| Reward | Base odds | Treasure Hour |
|---|---|---|
| Weekly Gold Outfit | 1 in 1,562,500 | 7.5× |
| Pirate Shop Access | 1 in 137,500 | 1.5× |
| Weekly Vehicle & Decal | 1 in 7,813 | 10× |
| Weekly Pickaxe / Back Bling | 1 in 568 | — |
| Weekly Jam Track | 1 in 391 | — |
| Weekly Loading Screen | 1 in 272 | — |
| Gizmo (any, repeatable) | 1 in 127 | — |

**Treasure Hours** are computed locally, not scraped: this season every window runs **Saturday 21:00–23:00 UTC** and **Sunday 02:00–04:00 UTC** — 9–11 PM and 2–4 AM CET. The countdown, the next four windows and the boosted multipliers all follow that cadence, and the boosted odds switch on by themselves. If Epic announces a one-off window, the Treasure tab has an **Override** field for it.

<p align="center"><img src="docs/treasures.png" alt="Weekly prize crews" width="620"></p>

**Weekly prizes** flip at Epic's Sunday reset (07:00 UTC). Prize artwork is fetched once from the public CDN and cached in `%APPDATA%\Chest Counter\images` — no Epic assets are redistributed with this app.

**Found is manual.** Winning a prize is decided on Epic's servers, so nothing on your disk — not the replay, not the game log — ever records it. The replay parser counts chests, not rewards, so it never guesses a tier: when the reveal names your prize, click **Found** on that row. Chests-since drops to zero, the row turns gold, the found count goes up and the **TREASURE FOUND** banner plays.

## Your data

Everything is stored in `%APPDATA%\Chest Counter`:

| File | Content |
|---|---|
| `counts.json` | Your totals and today's count. |
| `treasure.json` | Your per-tier counters and what you have marked as found. |
| `config.json` | Your panel settings — count sound, volume, bridge. |
| `replay-history.json` | Every match already read, so nothing is counted twice. |
| `treasure-odds.json` | The last good treasure-odds pull, so a cold start works offline. |
| `images\` | Cached prize artwork. |
| `cloudflared.exe` | The tunnel helper, only if you used the TikTok bridge. |

The folder survives upgrades. Delete it to start clean, or keep just `counts.json` and `treasure.json` to keep your history.

## FAQ

**Nothing is counted.** Turn replays on in Fortnite, then check the Replays tab: the watcher should say *Watching Fortnite\Saved\Demos*. If it says the folder was not found, the game has never saved a replay — play one match with replays enabled. If files are listed as failures, they were written before Fortnite closed mid-match and cannot be read.

**When does a match count?** A few seconds after it ends, when the replay finishes writing. The panel announces the chest count and updates the total. **Rescan** forces a re-read if you copied a replay in by hand.

**Does it read the game's memory or inject anything?** No. It reads `.replay` files on disk in a separate process. Nothing touches the Fortnite process.

**Do chests I shoot count?** Yes. The replay records the destruction, and the parser attributes it to you when it can name the player. A chest destroyed by someone else is not counted for you.

**Are ammo boxes counted?** No. Chests only — not ammo boxes, not floor loot.

**My total jumped on first launch.** Expected: with replays on, the app reads the replays already on your PC and adds the chests it finds, so your history starts from what is on disk. **Reset all** on Settings clears it.

**A match is missing from Replays.** A replay is unreadable if Fortnite was closed mid-match (it never wrote the decryption key), or if a game update changed the format. Unreadable replays stay listed and retry on a later pass.

**Can a match be counted twice?** No. Each read file is remembered in `replay-history.json` by name, and a file is only ever added once.

**The TikTok link stopped working.** The quick-tunnel URL changes every session. Switch the bridge off and on again in the Overlays tab, copy the new link, and paste it into TikTok Live Studio.

**The overlay is cut off or blurry.** Give the browser source the exact size from the table. Scaling one axis only distorts it; scale both by the same factor instead.

**The window stays in the tray.** Close hides to tray so the counter keeps watching. Use the tray icon to bring it back, or quit from the tray menu.

**Is it bannable?** It does not modify the game, its files or its memory, and it never sends input — it reads the replay files Fortnite writes for its own replay feature. That said, this is an unofficial tool and you run it at your own risk.

## Build it yourself

Needs **Node.js 18+**. Two ways in:

- **[`Chest-Counter-1.4.0-source.zip`](../../releases/latest)** — the whole tracked tree at this release, sources and build scripts, no binaries.
- `git clone https://github.com/ForKaiju/Fortnite-Chest-Counter` — same thing, plus history.

```bash
npm install
npm start          # dev mode
npm run build      # dist/Chest Counter-win32-x64  (slim)
npm run release    # release/Chest-Counter-<version>-win-x64.zip
```

To produce the single-file portable exe as well — the stub in `portable-sfx.cs` with the release zip appended and an 8-byte offset footer:

```powershell
.\build-portable.ps1   # release/Chest-Counter-<version>-win-x64-portable.exe
```

It compiles with the `csc.exe` that ships in .NET Framework 4.x, so no SDK is needed. Run `build-release.ps1` first — the portable step only wraps an existing release zip.

The default build is slim: English locale only, no tunnel binary. `build-manual.ps1 -Full` ships `cloudflared.exe` so the bridge works offline. The GitHub Actions workflow builds on every tag and uploads the zip as a workflow artifact with the text of [`RELEASE_NOTES.md`](RELEASE_NOTES.md).

## License

[MIT](LICENSE) — use it, fork it, ship it. Just keep the copyright notice.

## Credits

Built by [ForKaiju](https://github.com/ForKaiju), and this list is deliberately honest about the rest:

| Who | What they did |
|---|---|
| [ForKaiju](https://github.com/ForKaiju) | The idea, the requirements, every decision that shaped the app, and all the testing against a real client. |
| **Claude** (Anthropic) | Pair-programmed the application with ForKaiju — the Electron shell, the server, the replay audit, the bridges, and the writing of this documentation. |
| **Deepseek** (OpenCode agent) | Ran those pair sessions: wrote and reviewed the code, verified the watcher and the bridge with real replays, packaged and audited the release zip. |

Third-party, all of it vendored or downloaded rather than reimplemented:

| Project | Used for | License |
|---|---|---|
| [replay-reader](https://github.com/xNocken/replay-reader) by xNocken | Fortnite replay parsing, vendored in `replay-reader/` | MIT |
| `oodle-ooz/` | Oodle decompression | see `oodle-ooz/LICENSE` |
| [cloudflared](https://github.com/cloudflare/cloudflared) by Cloudflare | The TikTok tunnel, downloaded at runtime and never redistributed | Apache 2.0 |
| [Electron](https://www.electronjs.org/) / [Express](https://expressjs.com/) | Desktop shell and local server | MIT |

Prize artwork and the treasure schedule come from [fortnite.bot](https://fortnite.bot). Full third-party text is in [NOTICE.md](NOTICE.md).

This project is not affiliated with, endorsed by or sponsored by Epic Games. Fortnite is a trademark of Epic Games, Inc.
