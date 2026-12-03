# Overlays

All five overlays are plain pages served by the app on `http://localhost:3333`. They are transparent by default and drawn at exactly the size below.

| Overlay | URL | Size |
|---|---|---|
| Total chests | `/overlay/total` | **500 × 148** |
| Today's chests | `/overlay/today` | **500 × 148** |
| Next Treasure Hour | `/overlay/treasure` | **460 × 132** |
| Treasure items found | `/overlay/items` | **420 × 386** |
| Weekly prize crew | `/overlay/week` | **420 × 410** |

The **Overlays** tab renders each one live at that size and updates with your counters. **Pop out** opens the real frameless window — what the card shows is exactly what OBS samples.

## OBS

1. **Sources → + → Browser**
2. Paste the URL, e.g. `http://localhost:3333/overlay/total`
3. Set **Width** and **Height** to the size above — these are the sizes the pages are drawn at
4. Leave the background transparent, then drag and scale the source on your canvas

## TikTok Live Studio

TikTok only accepts a public `https://` link, so `localhost` cannot be pasted directly.

1. Open the **Overlays** tab and switch on **TikTok Live Link**
2. Wait for the pasted-ready `https://…trycloudflare.com` link, then **Copy** the overlay you want
3. **Add link** in TikTok Live Studio → paste → set the source to the size above
4. Drag it where you want it on the 1080 × 1920 canvas

> [!NOTE]
> The link is different every session — copy it again after a restart. The first time you switch the bridge on, it downloads `cloudflared.exe` (~55 MB, Cloudflare's own tool) into `%APPDATA%\Chest Counter`. The bridge is **off by default**: it is the only thing in the app that puts a page on the public internet, and you should be the one to turn it on.

## Custom canvas

Keep the aspect ratio and scale both axes by the same factor. Doubling is always safe: **1000 × 296** total/today, **920 × 264** hour, **840 × 772** items, **840 × 820** week. Stretching one axis only smears the digits and the prize tiles.
