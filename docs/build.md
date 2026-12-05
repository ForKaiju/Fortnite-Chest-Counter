# Build it yourself

Needs **Node.js 18+**. Two ways in:

- **[`Chest-Counter-1.5.2-source.zip`](../../releases/latest)** — the whole tracked tree at this release, sources and build scripts, no binaries.
- `git clone https://github.com/ForKaiju/Fortnite-Chest-Counter` — same thing, plus history.

```bash
npm install
npm start          # dev mode
npm run build      # dist/Chest Counter-win32-x64  (slim)
npm run release    # release/Chest-Counter-<version>-win-x64.zip
```

## The portable exe

The single-file portable is the stub in `scripts/portable-sfx.cs` with the release zip appended and an 8-byte offset footer:

```powershell
.\scripts\build-portable.ps1   # release/Chest-Counter-<version>-win-x64-portable.exe
```

It compiles with the `csc.exe` that ships in .NET Framework 4.x, so no SDK is needed. Run `build-release.ps1` first — the portable step only wraps an existing release zip.

## Signing

Both builds call `scripts\sign-exe.ps1` at the end. With no certificate configured the call does nothing and the exe ships unsigned; set a PFX and it signs with SHA-256 and a DigiCert timestamp:

```powershell
$env:CC_SIGN_PFX  = 'C:\path\to\codesign.pfx'
$env:CC_SIGN_PASS = 'password'
.\scripts\build-release.ps1
.\scripts\build-portable.ps1
```

The portable is signed after the zip is appended, so the signature covers the whole file. An unsigned exe gets the standard *"Windows protected your PC"* prompt until it builds download reputation; a signed one starts clean once SmartScreen has seen it a few times.

## Build scripts

All of them live in `scripts\` and resolve the project root themselves, so they run from anywhere:

| Script | What it does |
|---|---|
| `scripts\build-release.ps1` | App + `release/Chest-Counter-<version>-win-x64.zip`, skips user data files |
| `scripts\build-portable.ps1` | Wraps that zip into the one-file portable exe |
| `scripts\build-manual.ps1` | Hands-on build; `-Full` also vendors `cloudflared.exe` |
| `scripts\sign-exe.ps1` | Optional Authenticode signature when `CC_SIGN_PFX` is set |
| `scripts\assets-build.ps1` | Regenerates `public/assets/` and `build/icon.ico` from `assets/` |

`scripts\build.bat` runs the manual and release steps in one go; pass `full` to bundle the tunnel binary.

The default build is slim: English locale only, no tunnel binary. `build-manual.ps1 -Full` ships `cloudflared.exe` so the bridge works offline.

The GitHub Actions workflow builds on every tag and uploads the zip as a workflow artifact with the text of [`RELEASE_NOTES.md`](../RELEASE_NOTES.md). Releases themselves are cut by hand — the portable exe, source zip and `SHA256SUMS.txt` are attached manually so the published checksums stay valid.

## Layout

```
src/               The app itself
  main.js          Electron shell: window, tray, config, tunnel bridge
  preload.js       The only bridge between the panel and the shell
  server.js        Express server on 127.0.0.1:3333, state, API, overlays
  replay.js        The detector: watches Demos, parses each .replay
  updater.js       GitHub release check, verified download, swap + relaunch
  bridge.js        cloudflared quick-tunnel wrapper for TikTok Live Studio
  treasure-*.js    Odds sync, Treasure Hour schedule, weekly prize crews
public/            The panel, the five overlay pages, assets
replay-reader/     Vendored Fortnite replay parser (MIT, xNocken)
oodle-ooz/         Oodle decompression
assets/            Source artwork the asset pipeline reads
build/             Packaging assets — icon.ico
docs/              Screenshots and these pages
scripts/           Build pipeline
```
