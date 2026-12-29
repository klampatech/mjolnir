# B63 — the wind is pinned at zero and never changes between turns

**Lane:** logic · **Tier:** 2 · **Depends on:** B16 (the wind), B49 (online multiplayer)
**Scorecard:** `queue/scorecards/b63-the-wind-never-changes-between-turns-scorecard.md`
**Filed by:** B50 (the playtest sweep) — a genuine rules gap found by the sweep.

## The gap

`server/server.js` `resolveShot` passes `wind: { force: 0, angle: 90 }` to
`createProjectile` and never re-rolls the wind between turns; `turn:state`'s
plane fields carry no `wind`, so the client HUD's wind gauge reads force 0 on
every turn. `shared/wind.js` (B16) is unit-tested but never called by the live
server. B50 row 14 (the wind changes between turns) is red on this.

## What must be true

1. The live server owns a seeded per-turn wind (via `shared/wind.js`) and
   transmits it in the authoritative state so the HUD shows it.
2. The wind changes between turns and the projectile uses it.
3. The gate is green.

## Out of scope

- The wind table/rule (B16); weather events (B17).
