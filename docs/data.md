# Your data

Everything lives in `%APPDATA%\Chest Counter`:

| File | Content |
|---|---|
| `counts.json` | Your totals and today's count. |
| `treasure.json` | Your per-tier counters and what you have marked as found. |
| `config.json` | Your panel settings — the TikTok bridge opt-in. |
| `replay-history.json` | Every match already read, so nothing is counted twice. |
| `treasure-odds.json` | The last good treasure-odds pull, so a cold start works offline. |
| `images\` | Cached prize artwork. |
| `cloudflared.exe` | The tunnel helper, only if you used the TikTok bridge. |

The folder survives upgrades. Delete it to start clean, or keep just `counts.json` and `treasure.json` to keep your history.

The portable exe unpacks itself to `%LOCALAPPDATA%\Chest Counter Portable` on first launch. That is the program, not your data — deleting it is safe, and doing so resets nothing.

## What leaves the machine

Only three things, all of them plain HTTPS GETs:

1. **`fortnite.bot/treasure`** — the public per-chest odds table, every six hours.
2. **the fortnite.bot CDN** — prize artwork, fetched once and cached in `images\`.
3. **Cloudflare** — only if you switch the TikTok bridge on, and only to open the quick tunnel.

No account, no login, no telemetry, no analytics. The local server binds `127.0.0.1` only, so nothing on your LAN can reach it.
