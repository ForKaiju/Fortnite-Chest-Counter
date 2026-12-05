# Treasure

Chests are tallied since your last drop for each tier, using Epic's published per-chest odds. The app pulls that table from **[`fortnite.bot/treasure`](https://fortnite.bot/treasure)** when it starts and every six hours. The **Refresh** button on the Treasure tab forces a pull on demand — the tag above the table says where the current numbers came from and when they were synced. If the site cannot be reached, the built-in table below takes over and the tag says so.

| Reward | Base odds | Treasure Hour (weekly) |
|---|---|---|
| Weekly Gold Outfit | 1 in 1,562,500 | 7.5× |
| Pirate Shop Access | 1 in 137,500 | 1.5× |
| Weekly Vehicle & Decal | 1 in 7,813 | 10× |
| Weekly Pickaxe / Back Bling | 1 in 568 | — |
| Weekly Jam Track | 1 in 391 | — |
| Weekly Loading Screen | 1 in 272 | — |
| Gizmo (any, repeatable) | 1 in 127 | — |

A **Special** hour can print a different trio — 20× / 10× / 10× is one this season — so the three multipliers on the panel always belong to the live or next window, not to a season-wide constant.

<p align="center"><img src="chances.png" alt="Treasure tab" width="620"></p>

## Treasure Hours

The weekly cadence is computed locally: **Saturday 21:00–23:00 UTC** and **Sunday 02:00–04:00 UTC** — 9–11 PM and 2–4 AM CET. Announced one-off and **Special** windows are scraped from the same fortnite.bot page, with the boost trio each one prints, and merged into the same countdown. The next four windows carry their own numbers, the multipliers on the panel follow the live/next window, and the boosted odds switch on by themselves. The **Override** field is still there if something is missing from both lists.

## Weekly prizes

Prizes flip at Epic's Sunday reset (07:00 UTC). Prize artwork is fetched once from the public CDN and cached in `%APPDATA%\Chest Counter\images` — no Epic assets are redistributed with this app.

<p align="center"><img src="treasures.png" alt="Weekly prize crews" width="620"></p>

## Found is manual

Winning a prize is decided on Epic's servers, so nothing on your disk — not the replay, not the game log — ever records it. The replay parser counts chests, not rewards, so it never guesses a tier: when the reveal names your prize, click **Found** on that row. Chests-since drops to zero, the row turns gold, the found count goes up and the **TREASURE FOUND** banner plays.
