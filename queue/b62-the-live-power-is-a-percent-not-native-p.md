# B62 — the live shot's power is the UI percent, not native P — opponents cannot be hit

**Lane:** logic · **Tier:** 2 · **Depends on:** B13 (the ballistics), B49 (online multiplayer)
**Scorecard:** `queue/scorecards/b62-the-live-power-is-a-percent-not-native-p-scorecard.md`
**Filed by:** B50 (the playtest sweep) — a genuine rules gap found by the sweep.

## The gap

`client/ui/aim.js` sends `turn:shot { power }` in the UI's 0..100 percent.
`server/server.js` `resolveShot` passes `message.power` straight into
`shared/ballistics.js` `createProjectile`, which takes the native integer `P`
(`nativePower(percent, forceMaxFor(typeId))` is the adapter, B13). With native
P ≤ 100 the maximum range is ~120 px while the two-player spawns are ~650 px
apart, so no shot can ever reach an opponent: the only blast damage possible is
self-splash. B50 row 11 (a shot that hits an opponent and a shot that misses)
is red on this.

## What must be true

1. `server/server.js` converts the UI percent to native P with
   `nativePower(percent, forceMaxFor(typeId))` before `createProjectile`; a
   player can aim a shot that lands in the blast radius of the opponent.
2. A real-browser test proves a shot that hits the opponent (HP drops) and a
   shot that misses (no damage) with the mounted controls.
3. The gate is green.

## Out of scope

- The ballistics formula itself (B13); the blast-damage rule (B15).
