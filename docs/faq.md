# FAQ

**How do I update?**
**Settings → Updates** shows the running version and checks GitHub for the newest release. When one is waiting, a gold pip appears on the Settings rail button and the top bar reads **Update available** — press **Update** in the strip or **Update & restart** on the card and the app downloads, verifies and swaps itself, then reopens. The tray menu has **Check for Updates** too. Totals and history live in `%APPDATA%\Chest Counter` and survive the swap.

**Nothing is counted.**
Turn replays on in Fortnite, then check the Live tab: the watcher should say *Watching Fortnite\Saved\Demos*. If it says the folder was not found, the game has never saved a replay — play one match with replays enabled. Files listed as failures were written before Fortnite closed mid-match and cannot be read.

**When does a match count?**
A few seconds after it ends, when the replay finishes writing. The panel announces the chest count and updates the total. **Rescan** forces a re-read.

**Does it read the game's memory or inject anything?**
No. It reads `.replay` files on disk in a separate process. Nothing touches the Fortnite process.

**Do chests I shoot count?**
Yes. The replay records the destruction and the parser attributes it to you when it can name the player.

**Are ammo boxes counted?**
No. Chests only — not ammo boxes, not floor loot.

**My total jumped on first launch.**
Expected: with replays on, the app reads the replays already on your PC. **Reset all** on Settings clears it.

**A match is missing from the list.**
A replay is unreadable if Fortnite was closed mid-match (it never wrote the decryption key), or if a game update changed the format. Unreadable replays stay listed and retry on a later pass.

**Can a match be counted twice?**
No. Each read file is remembered in `replay-history.json` by name, and a file is only ever added once.

**The TikTok link stopped working.**
The quick-tunnel URL changes every session. Switch the bridge off and on in the Overlays tab, copy the new link, paste it into TikTok Live Studio.

**The overlay is cut off or blurry.**
Give the browser source the exact size from [overlays.md](overlays.md). Scaling one axis only distorts it; scale both by the same factor.

**The window disappeared.**
It hides to the system tray so the counter keeps watching. Use the tray icon to bring it back, or quit from the tray menu.

**Is it bannable?**
It does not modify the game, its files or its memory, and it never sends input — it reads the replay files Fortnite writes for its own replay feature. That said, this is an unofficial tool and you run it at your own risk.
