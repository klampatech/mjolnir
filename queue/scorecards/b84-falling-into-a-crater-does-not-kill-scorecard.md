# B84 scorecard — falling into a crater does not kill

**Bead:** `queue/b84-falling-into-a-crater-does-not-kill.md`
bead: B84
**Lane:** logic · **Depends on:** B51, B68

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | when a blast removes the ground under a mobile, the mobile FALLS | PASS | PASS — `server/server.js` `resolveShot()` now resolves the terrain after the crater carve: for every living combatant it computes the column under its x and, when the surface moved down (`surfaceYAtColumn(heights, col) > combatant.y`), updates `combatant.y` to the new surface and appends `{ id, slot, fromY, toY, dead: false }` to a typed `fall` event in `battle:damage.events`; `turn:state` carries the new y. `tests/b84-fall-death.test.mjs` B84.1 fires a real shot at column 89 (slot 1 at x=898), asserts the crater lowered the column, slot 1's combatant falls from y 448 to the new surface y 498 (`surfaceYAtColumn`), the `fall` event reports `fromY/toY` with `dead: false`, it stays alive, and `turn:state` carries y 498. |
| 2 | a mobile that falls into the water (or out of the world) DIES outright, per the spec's §10 row 6 — the instant dead state, not a damage number | PASS | PASS — `shared/damage.js` now follows the measured row: `DAMAGE_CONSTANTS.fall = { instantDeath: true, damageNumber: 0 }`, `fallDamage(distance)` always returns 0 (no fall-damage number), `isOutOfWorld(y, worldHeight = 720)` is `y >= worldHeight` (the original's `mobile Y >= g_nCameraBoundY`), and `killByFall(combatant)` sets `alive = false` without subtracting HP or shield (no damage number, no damage dealt, no score). Server: when the blast removes the last solid ground under a mobile's column (`heights[col] >= terrain.rows`) or the surface reaches the world-bottom bound (720), it sets the combatant's y to the world bound, calls `killByFall`, emits `{ dead: true }` in the `fall` event and reports `alive: false` in `turn:state`; no `damage` hit and no score is created. Proved by `tests/b84-fall-death.test.mjs` B84.2 (unit: instant dead state, `fallDamage(300) === 0`, `isOutOfWorld(720,720)`, HP/shield untouched) and B84.2b (a real blast on a deep-basin fixture removes the last ground under slot 1: `fall.dead: true`, `toY: 720`, `alive: false`, HP stays 1000, score 0, result winner declared, order empty). `tests/damage.test.mjs` test 4 is updated to the measured rule. |
| 3 | the death is reported to BOTH clients and the mobile is removed from the turn order | PASS | PASS — the `fall` event rides in the broadcast `battle:damage.events` array (both connected peers receive the same frames), `turn:state` carries the dead combatant's `alive: false` and fallen y, and `Room.retireSlot(slot)` removes the dead slot from `room.order` while treating retired slots as consumed for round completion (`_resetRoundIfComplete`). Proved by B84.3 (3-player match: slot 1 falls dead, `matchEnded` stays false, no result event, `room.order` contains 0 and 2 and excludes 1, `turn:state.order` agrees) and B84.4/B84.5b (two live WebSocket clients: both receive the `fall` event with `dead: true`, the `result` event with the last-standing winner, and the final `turn:state` with slot 1 `alive: false`, y 720 and empty order). |
| 4 | the fall is animated in the frame the player is watching | PASS | PASS — `client/app.js` binds the `fall` event onto the shell player (y = toY, alive = false when dead), `buildRenderState(state, renderOverrides)` accepts per-mobile y/alive overrides and omits dead mobiles once the fall ends, and `client/boot.js` animates every fall from `fromY` to `toY` over 20 render frames (`FALL_ANIMATION_FRAMES`, 16 ms interval, eased acceleration, no clock/`Date.now()` — the client-shell no-clock test stays green) and redraws the canvas each frame; a dead faller is drawn falling out to the world bound and then hidden. Proved with the real headless-Chromium probe `tests/browser/b84_probe.py` (fail-closed: no browser → non-zero, never skips): two live pages play a real shot that drops slot 1 from 448 to 498, each page samples `window.__mjolnir.getLastRendered().mobiles` every animation frame during the fall and records ≥ 2 distinct intermediate y values between 448 and 498, the rendered mobile settles at 498, and both pages report the server's y and `alive: true`. |
| 5 | a test blasts the ground under a mobile and asserts it fell, died, and that the death reached both clients | PASS | PASS — `tests/b84-fall-death.test.mjs`: B84.1 blasts the ground under slot 1 and asserts the fall; B84.2b blasts away the last ground and asserts the instant death with no damage number/score; B84.3 proves the dead mobile is removed from a continuing match's order; B84.4/B84.5b starts a live host with two WebSocket clients, has slot 1 pass and slot 0 fire the real blast, asserts both clients received the `fall`/`result` events and the dead `turn:state`, and the crater removed the last ground; B84.4 browser probe asserts the fall animation on both real browser pages with zero console/page errors. |
| 6 | the gate is green | PASS | PASS — `./scripts/gate.sh` GATE GREEN (539/539 unit tests; table invariants 36/36; spec layout, watchdog drift, law, syntax ok). The conformance matrix's §10 row 6 fall cell is now PASS (123 violations remain from other beads); `docs/playtest/conformance-matrix.md` and `conformance.json` regenerated. |

**PR:** ☑ merged — https://github.com/klampatech/mjolnir/pull/212
**Merge sha:** `ef2d1ea0d1815f08eb41cb4c7f7c51db0f303a45`
**Verdict:** ☑ closed — every criterion PASS; the gate is green (544/544).

## Decisions taken

- **"Water / out of the world" is the bottom of the world.** The renderer's water
  is a decorative background (the `horizonY` band); the simulation's heightmap is
  bounded by `terrain.rows` cells (72 × 10 px = `WORLD_HEIGHT` 720), the
  equivalent of the original's `g_nCameraBoundY`. A blast that leaves no solid
  ground under the mobile's column (`heights[col] >= terrain.rows`) or a surface
  that reaches 720 is the fall-out state: the mobile is placed at y 720 and
  `killByFall` puts it in the instant dead state. A fall onto remaining solid
  ground only lowers y to the new surface and keeps the mobile alive.
- **A fall death is not a damage number.** `killByFall` sets `alive = false`
  and leaves HP/shield untouched; no `damage` hit is created, no score is
  credited, and `fallDamage()` returns 0 (the spec §10 row 6 measurement). The
  dead state drives `winnerOf`/`_decideWinner` exactly like an HP death.
- **The fall resolves after the blast damage, using the pre-fall positions.**
  The shot's blast damage is computed at the positions the mobiles held when
  the shell detonated, then the crater's ground removal drops/outright-kills the
  living mobiles. Two existing tests (`tests/b51-match-winner.test.mjs`,
  `tests/b62-live-power.test.mjs`) measured the post-shot blast distance from
  the fallen y; they now use the position at fire time.
- **`scripts/conformance-report.mjs`'s fall observed-string was updated** to
  describe the measured instant-death rule (the old text printed the removed
  linear fall-drop constants). It is a wording change in the matrix harness;
  the regenerated §10 row 6 cell now reports PASS.
