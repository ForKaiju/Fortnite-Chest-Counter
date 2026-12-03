# Counting

One source, one number: the `.replay` file Fortnite writes after every match. Nothing else can add to the counter.

## Where the number comes from

After a match ends, Fortnite saves `%LOCALAPPDATA%\FortniteGame\Saved\Demos\*.replay`. The app watches that folder, parses each new file in a separate process, and credits every chest the recording player **opened** or **broke with a pickaxe**.

- A chest counts **once** — either the search it carried or the destruction the replay attributes to you.
- A chest destroyed by another player is not counted for you.
- **Ammo boxes and floor loot are not chests.** They are ignored.
- Matches dated **today** move today's number as well as the lifetime total. Backfilled matches only move the lifetime total.

## When a match lands

The replay is only complete when the match ends, so the count lands **a few seconds after** the match, not during it. A file still being written is picked up on the next pass.

**Rescan** on the Live tab re-reads the folder on demand — for a replay you copied in by hand, or one that was mid-write on the last pass.

## Nothing is counted twice

`replay-history.json` remembers every file already read, by name. A file is added once and never again. History keeps the last 200 matches.

## Failures are retried

A replay is unreadable when Fortnite was closed mid-match (the decryption key was never written), or when a game update changed the format. Unreadable files stay listed as failures and retry on a later pass — they are never silently skipped.

## Manual corrections

The Settings tab has **Set**, **Adjust**, **Reset today** and **Reset all**. Corrections write to `counts.json` directly; the replay watcher then adds to whatever is there.

## First launch

With replays already on, the app reads the replays sitting on your PC and adds what it finds, so the lifetime total starts from your existing history. **Reset all** clears it.
