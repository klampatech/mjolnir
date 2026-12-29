# B75 scorecard — a shot that leaves the map carves no crater

**Bead:** `queue/b75-a-shot-that-leaves-the-map-carves-no-crater.md`
bead: B75
**Lane:** logic · **Depends on:** B43, B51

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | a shot whose trajectory leaves the world's bounds records NO crater and NO damage | PASS | PASS — `server/server.js` `resolveShot()` sets `landing.outOfBounds: true` on a trajectory that exits (`c < 0 || c >= cols || r >= rows`), sets `crater: null`, skips `carveCrater`, skips the blast-damage loop entirely and emits no `crater` event. Test B75.1/3/4 fires an off-map shot with the opponent placed 11 px from the exit point (inside the 120 px blast radius), and asserts only the `shot` event, `crater: null`, no `damage` event, unchanged combatant HP/shield/alive, unchanged `terrain.heights`, and no crater on the client shell. |
| 2 | a shot that lands INSIDE the bounds carves its crater at the surface it actually hit | PASS | PASS — the in-bounds branch records `{x, y, col, row, outOfBounds: false}` when the trajectory first reaches `r >= terrain.heights[c]`, builds the crater at that `{col, row}` and calls `carveCrater`. Test B75.2 fires Sweep angle 10 / power 100 from slot 1, asserts `landing.outOfBounds === false`, `crater.col === landing.col`, `crater.row === landing.row`, `crater.row >= surface row`, the terrain height at that column actually increased (carved), `lastShot.crater` matches, and the client shell applies the same single crater. |
| 3 | the landing point of a shot that left the map is still recorded, but it is recorded as OUT OF BOUNDS, not as a landing on terrain | PASS | PASS — the exit point keeps its finite `x`/`y` and raw `col`/`row` (no clamping back onto the last column), with `landing.outOfBounds: true`; the shot event also carries `outOfBounds: true`. Test B75.1/3/4 asserts `landing.x = 1281.43 > 1280`, `landing.col = 128 >= terrain.cols` (not clamped to 127), finite `y`, `landing.outOfBounds === true`, `shot.outOfBounds === true`, and `lastShot.landing` equal to it. |
| 4 | a test fires a shot that is guaranteed to leave the map and asserts there is no crater and no damage | PASS | PASS — `tests/b75-shot-leaves-the-map.test.mjs` fires the guaranteed off-map shot (Sweep slot 1, angle 50, power 100, landing x 1281.43 past the 1280 px world) through the real `GameServer.handleIntent` shot path; with the opponent at the exit point it asserts no crater event, no crater on `lastShot`, no damage event, HP unchanged, and terrain untouched. The B49 live probe was updated so the off-map shot in its four-shot match expects no crater while in-bounds shots still share theirs. |
| 5 | the gate is green | PASS | PASS — `./scripts/gate.sh` — GATE GREEN at branch head: unit suite 505/505, table invariants 36/36, spec layout, watchdog drift, law, syntax. |

**PR:** ☑ merged — https://github.com/klampatech/mjolnir/pull/195
**Merge sha:** `395ef72c6b326830257f36c7beb1eb1055346555`
**Verdict:** ☑ closed — criteria 1–5 PASS; `./scripts/gate.sh` green at PR head `10fd54fdf90fa571c732538dd98b2f568b6e73bb` (505/505); merged with a merge commit.

## Decisions taken

- **An exit through any world edge is out of bounds.** The trajectory loop marks `c < 0`, `c >= cols` or `r >= rows` as `outOfBounds: true` (the brief's measured defect was a side exit at x 1282.88 clamped to col 127, row 33 in mid-air). The exit `x/y/col/row` is preserved raw so the shot event still records where the shell left the world; it is never clamped to a terrain cell.
- **An out-of-bounds shot is a miss: no carve, no blast damage.** The crater is `null`, `carveCrater` is skipped, no `crater` event is emitted, and the blast-damage loop is skipped (so the shot cannot hurt a combatant near the exit point). The shot still advances/consumes the turn exactly as before (the shot's flight and delay rules are out of scope).
- **In-bounds shots keep their shape.** `landing` gains `outOfBounds: false`; the crater and carve at `{col, row}` are unchanged for terrain hits. `shot.crater` is `null` only for the out-of-bounds miss.
- **Existing live probes updated for the new rule.** `tests/browser/b49_probe.py`, `b44_probe.py`, `b62_probe.py` and `b64_probe.py` no longer wait for a crater per shot (`shotResults` instead — their default or boosted shots can leave the map), and `tests/b49-online-multiplayer.test.mjs` expects craters only for in-bounds shots (shot 3 of its four default shots leaves the map) while still asserting both clients share the same crater count and every shot event; its prediction test now checks the committed `shotResults` count instead of a crater count. None of those tests assert a crater for an off-map shot.
