# B80 scorecard — the shot-type buttons do nothing

**Bead:** `queue/b80-the-shot-type-buttons-do-nothing.md`
bead: B80
**Lane:** art · **Depends on:** B57, B43

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | clicking `S2` or `SS` on the battle HUD changes the SELECTED shot type, and the aim widget's `data-shot` follows it | PASS | `client/ui/hud.js` shot buttons call `onShotSelect(shot)`; `client/boot.js` sets `localAim.shot` and re-renders the HUD, and `createAimWidget` renders root `data-shot` from the cached `shot`/`localAim.shot`. Proved by `tests/b80-shot-type-buttons.test.mjs` B80.2 (all three shots render data-shot) and B80.4 (live Chromium: clicking S2/SS changes `[data-family="aimWidget"][data-shot]`). |
| 2 | the shot the client sends to the server is the shot the player selected | PASS | `createAimWidget`'s `fire()` builds the intent via `createShotIntent({ mobile, shot: localAim.shot, ... })`. Proved by B80.3 (intent carries S1/S2/SS) and B80.4: the server's `battle:damage` `shot` event resolved S1, S2 and SS after each button click. |
| 3 | the selected shot type is shown as selected on the button | PASS | Selected button carries `data-active="true"`, `aria-pressed="true"` and the `design.sun` fill; the other two carry `false`/`ui.emberDeep`. Proved by B80.1 and B80.4 (`assertButtons` checks exactly the selected shot is active/pressed). |
| 4 | the aim CLAMP and the TRUE-ANGLE BAND follow the selected shot type, so switching to S2 changes what you may aim at | PASS | The aim widget resolves `getAimClamp`/`getTrueAngleBand` for the selected shot (Bastion S1 clamp 10..55 band 25..40; S2 clamp 10..50 band 25..40; SS clamp 10..50 band 10..50). Proved by B80.2 and B80.4: switching S1→S2 changes `data-clamp-max` 55→50, S1's aim at 55 clamps to 50 on switching to S2, and switching to SS widens `data-band-min/max` to 10..50. |
| 5 | the false-angle penalty the client reports matches the selected shot type's band | PASS | `data-penalty`/`data-in-band`/`data-state`/`band-state` come from `penaltyFor`/`isFalseAngle` for the selected shot. Proved by B80.2 and B80.4 at 12°: S1 and S2 report `false-angle` / `out-of-band` / "outside true band"; SS reports `none` / in-band / "full damage". |
| 6 | the buttons are reachable by keyboard and show their cost | PASS | Each is a native `<button tabindex="0">` with click and Enter/Space keydown calling `onShotSelect`; its label shows the active mobile's table delay cost (`1 · 250`, `2 · 440`, `SS · 800` for Bastion) and carries `data-cost`/`aria-label`. Costs are bound from `shotDelays` computed in `client/boot.js` with `shotDelayCost(typeId, shot)` (hud.js keeps no delay computation/import per B44). Proved by B80.1 and B80.4 (focus S2 + Enter selects S2; focus SS + Space selects SS; live labels/costs match the table). |
| 7 | a test clicks each of the three buttons in a live match and asserts the aim widget's shot, the clamp and the shot the server resolved all follow | PASS | `tests/b80-shot-type-buttons.test.mjs` B80.4 runs `tests/browser/b80_probe.py` in headless Chromium (fail-closed if Chromium cannot launch) against two live clients; it clicks S1, S2 and SS with real mouse clicks, asserts the aim widget's `data-shot`/clamp/band/penalty against `shared/aim.js`/the table, and asserts the server's resolved shot event is S1/S2/SS with the aimed angle. |
| 8 | the gate is green | PASS | `./scripts/gate.sh` — GATE GREEN, 509/509 unit tests plus table invariants, spec layout, watchdog drift, law and syntax. |

**PR:** #202
**Merge sha:** ac279fba4df617e373fbd7aef187e66a12bce14a
**Verdict:** ☑ closed

## Decisions taken

- **Shot costs are bound into HUD state, not read in `hud.js`.** B44's test
  asserts `!hudSrc.includes("shotCost")` so the HUD cannot read the mobile's
  `shotCost` row directly. `client/boot.js` computes `shotDelays = { S1, S2,
  SS }` from `shotDelayCost(typeId, shot)` and passes it in HUD state; the HUD
  only labels the buttons from that bound value.
- **Shot button labels include their cost** (`1 · 250`, `2 · 440`, `SS · 800`)
  to satisfy criterion 6; the wider labels move the item buttons from
  `left: 140px` to `left: 204px`, and B67's live overlap/hit-test proves the
  panel stays clean. B57/B67 text assertions were updated to the new labels.
- **Selecting a shot clamps the current angle into the new shot's clamp**
  (S1's 55 becomes S2's 50) and keeps it when legal; `boot.js` still re-centres
  the aim when the active player's mobile changes on a turn hand-off, as before.
