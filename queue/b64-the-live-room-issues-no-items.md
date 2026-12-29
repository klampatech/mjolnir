# B64 — the live room issues no items and there is no item-use path

**Lane:** logic · **Tier:** 2 · **Depends on:** B18 (the item set), B22 (cosmetics/stats/gold), B49 (online multiplayer)
**Scorecard:** `queue/scorecards/b64-the-live-room-issues-no-items-scorecard.md`
**Filed by:** B50 (the playtest sweep) — a genuine rules gap found by the sweep.

## The gap

The live room's `turn:state` snapshot carries no `items` field, no player is
issued an item, and the battle HUD's item bar renders empty (`data-empty=
"true"`), with no item slot filled and no item control to use. `itemLock` is
only a room toggle. The server accepts an `itemId` on a shot intent (B18's
delay table) but no player owns an item live. B50 row 16 (a player has an item
and uses it) is red on this.

## What must be true

1. A live player has an item in the server state and the HUD renders it.
2. The player can select/use the item on a shot and its effect (delay/power)
   is applied by the server.

## Out of scope

- The item table (B18); the shop/cosmetics (B22).
