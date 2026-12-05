<div align="center">

<img src="docs/icon.png" alt="" width="88">

# Chest Counter

[![version](https://img.shields.io/github/v/release/ForKaiju/Fortnite-Chest-Counter?style=flat-square&label=version&color=e8b04b)](../../releases/latest) [![downloads](https://img.shields.io/github/downloads/ForKaiju/Fortnite-Chest-Counter/total?style=flat-square&label=downloads&color=e8b04b)](../../releases) ![Windows 10 | 11](https://img.shields.io/badge/Windows-10%20%7C%2011-3a7bd5?style=flat-square) [![license](https://img.shields.io/github/license/ForKaiju/Fortnite-Chest-Counter?style=flat-square&label=license&color=555)](LICENSE)

**Counts every chest you open in Fortnite, straight from the match replay, with overlays for OBS and TikTok Live Studio.**

<img src="docs/overlay.png" alt="Total chests overlay" height="150">&nbsp;&nbsp;&nbsp;&nbsp;<img src="docs/overlay-items.png" alt="Treasure items overlay" height="280">

[**â¬‡ Download Chest-Counter-1.5.2-win-x64-portable.exe**](../../releases/latest) Â· Windows 10 / 11 Â· free Â· no install

<sub>Prefer the plain folder? [`Chest-Counter-1.5.2-win-x64.zip`](../../releases/latest) Â· building it yourself? [`Chest-Counter-1.5.2-source.zip`](../../releases/latest)</sub>

</div>

---

Chest Counter reads the replay Fortnite saves after each match, counts the chests you opened or broke, and keeps a running total on screen with no background and no frame. It also tracks the **Pirate Treasure** hunt: how many chests since your last drop for every reward tier, the live week's prize crew, and when the next **Treasure Hour** starts.

> It counts the chests **you opened**. It does not show where chests are on the map.

## Quick start

1. Download **[`Chest-Counter-1.5.2-win-x64-portable.exe`](../../releases/latest)** and run it. The first launch unpacks the app into `%LOCALAPPDATA%\Chest Counter Portable` (once, about ten seconds) and starts it. No installer, no admin, nothing to unzip.
   > Windows may warn *"Windows protected your PC"* because the exe is unsigned: *More info â†’ Run anyway*.
2. Turn replays on in Fortnite â€” ***Settings â†’ Game â†’ Replays â†’ Record Replays: On***.
3. Play a match. The panel opens on **Live** with the watcher running; the chests appear when the match ends.
4. Leave it running. It lives in the system tray â€” closing the window does not stop the counter.
5. Future versions install from inside the app: **Settings â†’ Updates** checks GitHub, shows the new version, and **Update & restart** replaces the files and reopens. The top bar carries the same state on every tab â€” *Up to date*, *Update available*, or the download percentage â€” so you never have to open Settings to check. Your counters and history are untouched.

<p align="center"><img src="docs/home.png" alt="Live tab" width="620"></p>

## The window

Four tabs: **Live**, **Treasure**, **Overlays** and **Settings**. The header shows whether the replay watcher is running and where it is reading from.

| Tab | What is on it |
|---|---|
| **Live** | Total chests, today, chests per match, matches read, the week, time since the last match. Under it the replay watcher with **Rescan** and the last five matches. |
| **Treasure** | Chests since your last drop per reward tier with live odds from [fortnite.bot/treasure](https://fortnite.bot/treasure), the next Treasure Hour with a countdown, and the weekly prize crews. **Found** marks a tier by hand. |
| **Overlays** | Live previews of all five overlays at capture size, browser-source URLs, exact pixel sizes, and the TikTok bridge. |
| **Settings** | Manual control of the counters, in-app updates, and a plain-language summary of how counting works. |

## Counting

The replay is the only detector. Fortnite writes a `.replay` after every match; the app parses it in a separate process and credits each chest the recording player opened or broke â€” once, at the end of the match.

- **No game access.** No process handle, no memory read, no injection, no DLL, no driver, no input automation.
- **No double counting.** `replay-history.json` remembers every file already read.
- **Nothing sent anywhere.** No account, no login, no telemetry. Outbound requests are the public odds table, the prize artwork, and â€” only if you switch it on â€” the TikTok tunnel.
- **Loopback only.** The local server binds `127.0.0.1`, so nothing on your LAN can reach it.

Because the replay is only complete when the match ends, the count lands a few seconds after the match. **Rescan** re-reads the folder on demand.

## Documentation

| Page | What is in it |
|---|---|
| [**Overlays**](docs/overlays.md) | The five overlays, URLs, sizes, OBS and TikTok Live Studio setup, custom canvas |
| [**Treasure**](docs/treasure.md) | Reward odds, Treasure Hours, weekly prizes, why **Found** is manual |
| [**Counting**](docs/counting.md) | How the replay parser credits chests, match timing, failures and retries |
| [**Your data**](docs/data.md) | Every file in `%APPDATA%\Chest Counter`, what leaves the machine |
| [**FAQ**](docs/faq.md) | Nothing counted, missing matches, tray behaviour, bannable? |
| [**Build it yourself**](docs/build.md) | Node setup, build scripts, portable exe, repo layout |

## Credits

Built by [ForKaiju](https://github.com/ForKaiju), and this list is deliberately honest about the rest:

| Who | What they did |
|---|---|
| [ForKaiju](https://github.com/ForKaiju) | The idea, the requirements, every decision that shaped the app, and all the testing against a real client. |
| **Claude** (Anthropic) | Pair-programmed the application with ForKaiju â€” the Electron shell, the server, the replay audit, the bridges, and the writing of this documentation. |
| **Deepseek** (OpenCode agent) | Ran those pair sessions: wrote and reviewed the code, verified the watcher and the bridge with real replays, packaged and audited the release zip. |

Third-party, all of it vendored or downloaded rather than reimplemented:

| Project | Used for | License |
|---|---|---|
| [replay-reader](https://github.com/xNocken/replay-reader) by xNocken | Fortnite replay parsing, vendored in `replay-reader/` | MIT |
| `oodle-ooz/` | Oodle decompression | see `oodle-ooz/LICENSE` |
| [cloudflared](https://github.com/cloudflare/cloudflared) by Cloudflare | The TikTok tunnel, downloaded at runtime and never redistributed | Apache 2.0 |
| [Electron](https://www.electronjs.org/) / [Express](https://expressjs.com/) | Desktop shell and local server | MIT |

Prize artwork and the treasure schedule come from [fortnite.bot](https://fortnite.bot). Full third-party text is in [NOTICE.md](NOTICE.md).

## License

[MIT](LICENSE) â€” use it, fork it, ship it. Just keep the copyright notice.

This project is not affiliated with, endorsed by or sponsored by Epic Games. Fortnite is a trademark of Epic Games, Inc.
