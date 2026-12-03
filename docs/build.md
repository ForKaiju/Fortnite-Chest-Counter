# Build it yourself

Needs **Node.js 18+**. Two ways in:

- **[`Chest-Counter-1.4.1-source.zip`](../../releases/latest)** — the whole tracked tree at this release, sources and build scripts, no binaries.
- `git clone https://github.com/ForKaiju/Fortnite-Chest-Counter` — same thing, plus history.

```bash
npm install
npm start          # dev mode
npm run build      # dist/Chest Counter-win32-x64  (slim)
npm run release    # release/Chest-Counter-<version>-win-x64.zip
```

## The portable exe

The single-file portable is the stub in `portable-sfx.cs` with the release zip appended and an 8-byte offset footer:

```powershell
.\build-portable.ps1   # release/Chest-Counter-<version>-win-x64-portable.exe
```

It compiles with the `csc.exe` that ships in .NET Framework 4.x, so no SDK is needed. Run `build-release.ps1` first — the portable step only wraps an existing release zip.

## Build scripts

| Script | What it does |
|---|---|
| `build-release.ps1` | App + `release/Chest-Counter-<version>-win-x64.zip`, skips user data files |
| `build-portable.ps1` | Wraps that zip into the one-file portable exe |
| `build-manual.ps1` | Hands-on build; `-Full` also vendors `cloudflared.exe` |
| `assets-build.ps1` | Regenerates `public/assets/` from `assets/` |

The default build is slim: English locale only, no tunnel binary. `build-manual.ps1 -Full` ships `cloudflared.exe` so the bridge works offline.

The GitHub Actions workflow builds on every tag and uploads the zip as a workflow artifact with the text of [`RELEASE_NOTES.md`](../RELEASE_NOTES.md). Releases themselves are cut by hand — the portable exe, source zip and `SHA256SUMS.txt` are attached manually so the published checksums stay valid.

## Layout

```
main.js            Electron shell: window, tray, config, tunnel bridge
preload.js         The only bridge between the panel and the shell
server.js          Express server on 127.0.0.1:3333, state, API, overlays
replay.js          The detector: watches Demos, parses each .replay
replay-reader/     Vendored Fortnite replay parser (MIT, xNocken)
bridge.js          cloudflared quick-tunnel wrapper for TikTok Live Studio
treasure-*.js      Odds sync, Treasure Hour schedule, weekly prize crews
public/            The panel, the five overlay pages, assets
docs/              Screenshots and these pages
```
