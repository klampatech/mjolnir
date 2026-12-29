# B71 scorecard — you can move

**Bead:** `queue/b71-you-can-move.md`
bead: B71
**Lane:** logic · **Depends on:** B43, B16

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | a player can move their mobile left and right during their own turn | PASS | PASS — `server/server.js` adds `GameServer.moveIsLegal(clientId, message)` / `resolveMove(clientId, message)` and routes `turn:move` through `handleIntent`; only the player at `activeSlot()` may move, left and right both walk (`B71.1/2/4/7` moves left 20 px then right 20 px on the same turn), and walking leaves `room.turn`, `activeSlot()`, delay cells and order untouched. |
| 2 | movement costs **stamina**, not delay: the shooter's accumulated delay is unchanged by walking | PASS | PASS — `shared/movement.js` charges `staminaCostPerMove = 10` from the player's `stamina` map; B71.1/2/4/7 asserts every `room.delays` cell, `room.order`, `room.turn` and `activeSlot()` are unchanged after each move while stamina drops 100 -> 90 -> 80 (`state.players[].stamina`, `game.stamina`). |
| 3 | the stamina cost and the per-mobile stamina budget come from the spec's tables; if the spec does not establish them, they are recorded as explicit adaptations | PASS | PASS — the spec has no recovered walking/stamina tables (searched `spec.md`/tables); `shared/movement.js` exports one frozen `MOVEMENT_CONSTANTS` block labelled `provenance: "adaptation"` (step 20 px, cost 10 stamina, budget 100 per mobile via validated `staminaBudgetFor(typeId)`, max climb 10 px) and `spec.md` §11 carries the explicit adaptation row; B71.3 asserts the constants/provenance/validation. |
| 4 | movement is a server-owned intent (`turn:move`): the client asks, the server decides, the client renders the server's answer | PASS | PASS — `shared/protocol.js` adds the c2s `turn:move { direction }` message (11th message, B19's ten required grounds plus B71's move; protocol fixtures/assertions and B51's fixed count updated); `server/server.js` refuses illegal moves with `[]` before `receive` and answers a legal move with an authoritative `turn:state` carrying `x`/`y`/`stamina`/`maxStamina`. `client/app.js` adds `moveIntent(direction)` / `shell.move`, `client/net.js` rejects `turn:move` from the server, and `buildRenderState` now draws each mobile at the server's `player.x`/`player.y` (B71.5/7 asserts the rendered frame matches the moved server position). |
| 5 | the client shows the stamina budget and the remaining stamina | PASS | PASS — `client/ui/hud.js` renders a `data-role="stamina"` readout in the mobile label from the active `turn:state` player's `stamina`/`maxStamina` verbatim (`Stamina <cur> / <max>`, with `data-stamina`/`data-stamina-max`); B71.5/7 renders the HUD from a post-move server state and asserts text/attributes show 90 / 100. |
| 6 | the mobile cannot walk off the edge of the map or into solid ground | PASS | PASS — `moveIsLegal` rejects target x outside `[0, cols*cellSize)`, a target column whose surface is more than `maxClimbPixels` (10 px) above the current feet (solid ground), spent stamina, invalid direction, dead/out-of-turn movers. B71.1/4/5 drives each case and asserts no mutation, no broadcast, position and stamina unchanged. |
| 7 | a test drives a real move through the server and asserts the position changed, the delay did not, and the stamina was charged | PASS | PASS — `tests/b71-you-can-move.test.mjs` B71.1/2/4/7 sends real `turn:move` intents through `GameServer.handleIntent`, asserts the `turn:state` position moved 20 px, `y` follows the terrain surface, stamina 100 -> 90, and `room.delays`/order/turn/activeSlot are byte-identical. |
| 8 | the gate is green | PASS | PASS — `./scripts/gate.sh` — GATE GREEN at branch head: unit suite 492/492, table invariants 36/36, spec layout, watchdog drift, law, syntax. |

**PR:** ☑ merged — https://github.com/klampatech/mjolnir/pull/186
**Merge sha:** `bfbb000cbf3e92e89521ad1c9b16d48c909884c2`
**Verdict:** ☑ closed — criteria 1–8 PASS; `./scripts/gate.sh` green at PR head `86b874b69247f2bfc19656d788baf680140eb341` (492/492); merged with a merge commit.

## Decisions taken

- **Walking constants are an explicit adaptation.** The spec and original data tables establish no stamina cost or budget; B71.3 records the frozen block in `shared/movement.js` and `spec.md` §11 (`Prov: ours`, `Verdict: adaptation`): a 20 px step, 10 stamina per move, a 100-stamina budget per mobile, max climb 10 px (one terrain cell), no off-map step. No value is presented as a recovered fact.
- **Movement is a pure intent and never touches delay or the turn counter.** `resolveMove` updates the combatant's authoritative `x`/`y` (on the terrain surface) and the player's stamina map only; the delay cells, order, turn and active slot are untouched, so walking is a free action within the player's own turn. `resolveShot` now launches from the moved combatant position instead of the initial spawn placement.
- **`turn:move` is the eleventh protocol message.** B19's ten-message table gains one c2s intent (`direction: string` validated left/right server-side); the protocol fixtures/count assertions and B51's fixed message-count assertion (which guarded against invented messages) were updated to 11 and name `turn:move` as the only addition. `client/net.js` rejects a server-sent `turn:move` like any other client-only intent.
- **The HUD stamina readout lives in the existing mobile label.** B71 criterion 5 requires the client to show the budget and remaining stamina; `client/ui/hud.js`'s mobile label gains a `data-role="stamina"` line (`Stamina cur / max` plus data attributes) reading the active `turn:state` player's fields verbatim. No new HUD element registry entry or client-side arithmetic was added.
- **Moved positions survive `_syncCombatants`.** After a walk, a mid-match join/leave sync preserves the combatant's `x`/`y` (only the side is updated) so a moved mobile is not snapped back to spawn; `leave` clears the departing player's stamina and a fresh match re-seeds every budget.
