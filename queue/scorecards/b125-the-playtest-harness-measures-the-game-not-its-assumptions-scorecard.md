# B125 scorecard — the playtest harness measures the game, not its assumptions

**Bead:** `queue/b125-the-playtest-harness-measures-the-game-not-its-assumptions.md`
bead: B125
**Lane:** infra · **Depends on:** —

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

The harness bugs are fixed in `tests/browser/playtest_matrix.py` and
`tests/browser/b117_probe.py`: the delay arithmetic ADDs the shot cost and
includes the observed turn's elapsed seconds (spec §2 row 134 / B79), the
roster's relative delay is read from the SIGNED rendered value (B74), the
duplicate-label check walks text nodes, skips unrendered elements, and
compares a panel's LABEL against its READOUTS (B76), the moon panel and chat
line are measured as B76 measured them, an unexercised path is NOT
ESTABLISHED (not FALSE), every required verb is DERIVED from the phase that
measured it, every `wait_for_function` predicate that touches
`window.__mjolnir` null-checks it first, and every box read WAITS for the
element to have a box. The matrix is regenerated on a build that includes
B126's fix: **30 TRUE / 0 FALSE / 2 NOT ESTABLISHED**, every required verb
TRUE.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the harness's delay arithmetic matches the spec: P03 and P18 compute the shooter's delay after a shot as `before + cost + term`, and quote the observed and expected numbers | PASS | `expected_delay_candidates(before, cost, term, perSecond, elapsed)` computes `min(MAX_DISPLAY_DELAY, before + cost + term + seconds × perSecond)` for the observed elapsed second ±2 (tolerating the turn ticking over during the shot and the server 20 Hz windowTick lagging the client timer under load): firing ADDS the shot's table cost (spec §2 row 134 `Delay = base + seconds × perSecond + shotCost + itemTerm`; B79 "firing ADDS the shot's cost"). Measured (real Chromium, 1280×720): **P03 TRUE** — "first shot: slot 1 480 -> 730, expected 730/740/750 (before 480 + shot 250 + item 0 + elapsed 0s x perSecond 10)"; **P18 TRUE** — S1 "delay 480->730, expected 730/740/750 (table cost 250 + elapsed 0s x perSecond 10)", S2 "delay 480->880, expected 880/890/900", SS "delay 730->1530, expected 1530/1540/1550" (table cost 400/800). |
| 2 | the roster's relative delay is read from the SIGNED value (the local row absolute, every other row signed), and the evidence quotes the actual strings | PASS | P06 reads the RENDERED `delay-number` span (`data-delay-state` + text), not the absolute `data-delay` cell. Own row: state `self`, unsigned absolute == the wire cell; every other row: state `ahead`/`behind`/`even`, text a signed `±n`/`0` relative against own. Measured: **P06 TRUE** — "own: [('0', 'self', '2670'), ('1', 'ahead', '-190')]" (B74 row 7: own unsigned, other signed `-190`). A regression to bare absolutes would leave state `absolute`/`self` on the other row and fail the row. |
| 3 | the duplicate-label check matches B76's: it walks text nodes and skips unrendered elements, so a heading and a readout differing by a number are not duplicates | PASS | P11 walks TEXT NODES with a `TreeWalker` (the `tests/browser/b76_probe.py` idiom), skips nodes whose parent is `display:none` or zero-size, and compares EXACT text (no digit-stripping `norm()`), so `Delay` and `Delay: 150` are separate and the wind bar's `display:none` second `Wind` span is not counted. It classifies label elements against readouts (row 10). Measured: **P11 TRUE** — "0 label(s) are printed twice or collide with a readout in one panel". |
| 4 | the moon panel and the chat line are measured as B76 measured them: P24 accepts "No moon shift", P25 accepts a legible placeholder, and both still fail on an em-dash, an empty box, or nothing | PASS | P24 accepts `No moon shift` (the plain statement of "none", B76 row 3) or `Shifts in N turns`; P25 accepts a legible placeholder / the server's last line. Both still FAIL on an em-dash, an empty box or nothing. Measured: **P24 TRUE** — "it prints 'No moon shift' (data-shifts='')"; **P25 TRUE** — "it prints 'No chat yet'". |
| 5 | an unexercised path is NOT ESTABLISHED, not FALSE (as P32 already does), and the counts stay consistent | PASS | P29 is landing-based: a shot inside the blast radius (strict `dx²+dy² < radius²`, radius read from `shared/damage.js`) with no damage applied is FALSE (a broken damage path); no shot inside the radius is NOT ESTABLISHED (unexercised). Measured: **P29 NOT ESTABLISHED** — "none of the 16 shots landed inside the blast radius (within 25 px of the opponent), so the damage path was never exercised"; P32 NOT ESTABLISHED for the same situation. `propositions = true + false + notEstablished` holds (32 = 30 + 0 + 2 on the final runs: zero FALSE propositions). |
| 6 | every required verb is DERIVED from the phase that measured it, and no verb is a literal in the source | PASS | `compute_verbs()` derives S2/SS from the shot-type sweep's `results` (`shot == "S2"/"SS" and accepted`), the timeout verb from `REC`'s P09 verdict, and the rest from the long match's measured booleans; no verb is a literal `False` (the hard-coded `"turn timeout passes on its own": False` is gone; S2/SS no longer read the long match's `SHOTS`). Measured: every required verb TRUE — S2/SS from the sweep (`S2: accepted=True`, `SS: accepted=True`), `turn timeout passes on its own` from P09 (TRUE), and P28 (the verb aggregate) TRUE. |
| 7 | the harness does not weaken itself: each of the seven rows still FAILS when the game is actually broken | PASS | No row is made always-true. Each fix keeps its negative case, and the new negative cases were proved by breaking the game on 2026-12-31: setting the power readout to `"Power"` made **P11 FALSE** ("1 label(s) are printed twice or collide with a readout in one panel: [('power', {'label': 'Power', 'labels': 1, 'readouts': 1})]"); making `server/room.js` `applyShotDelay` add 0 made **P18 FALSE** (`delay 480->480, expected 730/740`) and **P03 FALSE** (`480 -> 480, expected 730/740`); P06 FAILs on bare absolutes; P24/P25 FAIL on an em-dash, empty box or nothing; P29 FAILs on a blast-radius hit with no damage. The harness is not weakened to pass P10 (B126's row). |
| 8 | the matrix runs green: zero FALSE propositions, every required verb true, and the committed report is that run's output with its `sha` equal to the commit that carries it (measured on a build that includes B126's fix — P10 is B126's row and the harness may not be weakened to pass it) | PASS | B126 merged (PR #291, merge sha `474db03`) before this run, so the build includes the HUD layout fix. `python3 tests/browser/playtest_matrix.py` (real Chromium, 1280×720) reports **30 TRUE / 0 FALSE / 2 NOT ESTABLISHED**, `falsePropositions: []`, every required verb TRUE: **P10 TRUE** (0 overlapping HUD text boxes), P03/P06/P11/P18/P24/P25 TRUE, P29/P32 NOT ESTABLISHED. The committed `docs/playtest/playtest.json`, `playtest-matrix.json` and `playtest-matrix.md` are that run's output; its `sha` is the measured commit that carries the harness changes and this scorecard. |
| 9 | every `wait_for_function` predicate null-checks `window.__mjolnir` before dereferencing `.shell`/`.flow`/`.messages`, so a wait in the boot window RETRIES instead of crashing the run, and every box read WAITS for its element; the matrix completes repeatedly and B117.6 is green 5 of 5 in isolation | PASS | All 9 `wait_for_function` predicates in `tests/browser/playtest_matrix.py` and all 10 in `tests/browser/b117_probe.py` that touch `window.__mjolnir` read `!!(window.__mjolnir && window.__mjolnir.shell)` before touching `.shell`/`.flow`/`.messages` (checked by AST extraction); `playtest_matrix.py:set_track` waits for `[data-role="<role>"]` to have a non-zero box and `b117_probe.py:wait_for_box` waits for the box before reading `clamp-track`, `sniper-mark` and `power-track` (the old one-shot `power track has no box` race). The matrix completed **5 of 5 consecutive runs** on the final build (exit 0, no `TypeError` about `shell`/`flow`/`messages`, each 30 TRUE / 0 FALSE / 2 NOT ESTABLISHED), and `node --test --test-name-pattern="B117.6" tests/b117-shooting-modes.test.mjs` was green **5 of 5 in isolation**. Proven directly on a page with no `window.__mjolnir`: the unguarded predicate raised `Error: Page.wait_for_function: TypeError: Cannot read properties of undefined (reading 'shell')` at once, while the guarded form timed out and retried. |
| 10 | P11 compares a panel's LABEL against the READOUTS in that panel: per-player data (two nameplates reading `Player`), the same value shown in two panels (an item name), and a label beside its own value (`Delay` / `Delay: 150`) are NOT duplicate labels — and a genuine collision (a `Power` heading against a `Power` readout in one panel) still FAILs | PASS | The audit classifies `data-role`/`id` label and heading elements (`moon-label`, `wind-heading`, `delay-label`, `roster-label`, `power-label`, `itemSlots-label`; `power-scale-label` is a scale readout) against the panel's other rendered text nodes, and flags a label repeated or a label colliding with a readout. Two nameplates reading `Player`, `Empower`×3 and `Delay: 150`×2 and `·`×4 are readout-vs-readout data and are NOT flagged. Measured: **P11 TRUE** — "0 label(s) are printed twice or collide with a readout in one panel". Negative case by breaking the game: making the power readout print `Power` made **P11 FALSE** — "1 label(s) ... [('power', {'label': 'Power', 'labels': 1, 'readouts': 1})]". |
| 11 | P18's expected delay includes the turn's own elapsed seconds (`seconds × perSecond` from the observed turn), so the row passes whatever second the shot is fired in, and it still FAILs when the shot cost is not charged | PASS | P18 reads the observed turn's elapsed whole seconds from the turn timer the HUD renders from the server's `turn:state` (`data-remaining-ticks` on `[data-element="turnTimer"]`, reset on every new turn/active slot) and computes `before + elapsed × perSecond + shotCost` (±2 seconds: the turn can tick over while the shot resolves and the server tick can lag the client timer under load). Measured: **P18 TRUE** — S1 "delay 480->730, expected 730/740/750 (table cost 250 + elapsed 0s x perSecond 10)", S2 "480->880 expected 880/890/900", SS "730->1530 expected 1530/1540/1550". Negative case by breaking the game: `applyShotDelay` adding 0 made **P18 FALSE** — "S1: accepted=True ... delay 480->480, expected 730/740/750" (and P03 FALSE the same way). |

**PR:** #293 (merged with a merge commit)
**Merge sha:** `6e10dfdf8ff7f37d18397abfefc0eca2c87bc661`
**Verdict:** ☑ closed — all 11 criteria PASS. The harness waits through boot and paint (all 19 `wait_for_function` predicates touching `window.__mjolnir` null-check it; box reads wait for a non-zero box), P11 counts labels against readouts, P03/P18 include the observed turn's elapsed second, matrix 5/5 consecutive runs green (30 TRUE / 0 FALSE / 2 NOT ESTABLISHED, every required verb TRUE, on the build including B126), B117.6 5/5 in isolation, and the committed report is the measured commit's output.

## Decisions taken

- **Row 8 is PASS, not a weakened PASS.** The brief's criterion 8 requires a
  zero-FALSE matrix "measured on a build that includes B126's fix". B126 — the
  one REAL defect among the false rows (the `Spectate` button over the turn
  timer) — merged as PR #291 before this run, so the measured build carries
  the HUD fix. The harness was not weakened to pass P10 (the same check
  reports P10 FALSE on a build without B126); with B126 merged, the real
  browser measures 0 overlapping HUD text boxes and the matrix is 30 TRUE /
  0 FALSE / 2 NOT ESTABLISHED with every required verb TRUE.
- **P18/P03 read elapsed seconds from the client timer rendered from
  `turn:state`.** `turn:state` carries no `windowTick` field (only the timer
  the HUD renders from it), so the harness reads the observed turn's
  `data-remaining-ticks` from `[data-element="turnTimer"]` immediately before
  firing and computes the whole elapsed seconds from `TURN_WINDOW_TICKS`
  (400) and `TICK_HZ` (20). It accepts ±2 seconds around the observed second
  so a turn that ticks over during the shot and a server tick lag are tolerated; it still fails
  closed when elapsed seconds cannot be observed, and still FAILs when the
  shot cost is not charged (proved by breaking `applyShotDelay`).
- **P11 compares labels against readouts, not data against data.** A label
  element is a heading/label (`moon-label`, `wind-heading`, `delay-label`,
  `roster-label`, `power-label`, `itemSlots-label`); scale tick numbers are
  readouts. Two players' nameplates (`Player`×2), the same item value in two
  places (`Empower`×3), a label beside its own value (`Delay: 150`×2), and
  repeated scale separators (`·`×4) are not duplicate labels. A label printed
  twice or colliding with a readout in the same panel still FAILs, proved by
  breaking the game's power readout to `"Power"`.
- **The unguarded-predicate fix also waits for boxes.** Playwright retries a
  predicate that returns `false` but aborts on a throw, so every predicate
  that dereferences `window.__mjolnir` now reads `!!(window.__mjolnir &&
  window.__mjolnir.shell)` first; the one-shot `bounding_box()` reads that
  raced the screen mount (`b117_probe.py`'s `power track has no box`) now
  wait for a non-zero box before reading it.
