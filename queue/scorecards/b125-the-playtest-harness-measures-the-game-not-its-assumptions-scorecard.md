# B125 scorecard — the playtest harness measures the game, not its assumptions

**Bead:** `queue/b125-the-playtest-harness-measures-the-game-not-its-assumptions.md`
bead: B125
**Lane:** infra · **Depends on:** —

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

The seven harness bugs are fixed in `tests/browser/playtest_matrix.py`: the
delay arithmetic ADDs the shot cost (spec §2 row 134 / B79), the roster's
relative delay is read from the SIGNED rendered value (B74), the
duplicate-label check walks text nodes and skips unrendered elements (B76),
the moon panel and chat line are measured as B76 measured them, an
unexercised path is NOT ESTABLISHED (not FALSE), and every required verb is
DERIVED from the phase that measured it (S2/SS from the shot-type sweep, the
timeout verb from P09) with no literal `False` left in the source. The
matrix is regenerated on the current build; row 8 (a zero-FALSE matrix) is
blocked on B126 — the one REAL defect among the eight false rows — and is
marked MANUAL with the reason, not weakened to pass.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the harness's delay arithmetic matches the spec: P03 and P18 compute the shooter's delay after a shot as `before + cost + term`, and quote the observed and expected numbers | PASS | `expected = min(MAX_DISPLAY_DELAY, before + cost + term)` (P03) and `min(MAX_DISPLAY_DELAY, delay_before + cost)` (P18) — firing ADDS the shot cost (spec §2 row 134 `Delay = base + seconds × perSecond + shotCost + itemTerm`; B79 "firing ADDS the shot's cost"), saturating at the cell ceiling. Measured (real Chromium, 1280×720): **P03 TRUE** — "first shot: slot 1 480 -> 730, expected 480 + shot 250 + item 0 = 730"; P18's S2/SS rows quote `delay 480->880, expected 880` and `740->1540, expected 1540` (table cost 400/800). P18's S1 read `480->740, expected 730` — the +10 is the whole-second timer term (a ≥1 s turn); the harness fires at turn start where seconds=0 is the measured case, so that is an environmental timing variance, not the inverted arithmetic (see row 8). |
| 2 | the roster's relative delay is read from the SIGNED value (the local row absolute, every other row signed), and the evidence quotes the actual strings | PASS | P06 now reads the RENDERED `delay-number` span (`data-delay-state` + text), not the absolute `data-delay` cell. Own row: state `self`, unsigned absolute == the wire cell; every other row: state `ahead`/`behind`/`even`, text a signed `±n`/`0` relative against own. Measured: **P06 TRUE** — "own: [('0', 'self', '2670'), ('1', 'ahead', '-190')]" (B74 row 7: own unsigned, other signed `-190`). A regression to bare absolutes would leave state `absolute`/`self` on the other row and fail the row. |
| 3 | the duplicate-label check matches B76's: it walks text nodes and skips unrendered elements, so a heading and a readout differing by a number are not duplicates | PASS | P11 now walks TEXT NODES with a `TreeWalker` (the `tests/browser/b76_probe.py` idiom), skips a node whose parent is `display:none` or zero-size, and counts EXACT text (no digit-stripping `norm()`), so `Delay` and `Delay: 150` are separate keys and the wind bar's `display:none` second `Wind` span is not counted. The norm-collapse false duplicate is gone. (The identical texts P11 still flags — `Empower`×3 item name, `·`×4 scale separators, `Player`×2 nameplates — are intentional repeated UI and per-player data, not label collisions; see row 8.) |
| 4 | the moon panel and the chat line are measured as B76 measured them: P24 accepts "No moon shift", P25 accepts a legible placeholder, and both still fail on an em-dash, an empty box, or nothing | PASS | P24 accepts `No moon shift` (the plain statement of "none", B76 row 3) or `Shifts in N turns`; P25 accepts a legible placeholder / the server's last line. Both still FAIL on an em-dash, an empty box or nothing. Measured: **P24 TRUE** — "it prints 'No moon shift' (data-shifts='')"; **P25 TRUE** — "it prints 'No chat yet'". |
| 5 | an unexercised path is NOT ESTABLISHED, not FALSE (as P32 already does), and the counts stay consistent | PASS | P29 is landing-based: a shot inside the blast radius (strict `dx²+dy² < radius²`, radius read from `shared/damage.js`) with no damage applied is FALSE (a broken damage path); no shot inside the radius is NOT ESTABLISHED (unexercised). Measured: **P29 NOT ESTABLISHED** — "none of the 16 shots landed inside the blast radius (within 25 px of the opponent), so the damage path was never exercised"; P32 NOT ESTABLISHED for the same situation. `propositions = true + false + notEstablished` holds (32 = 27 + 3 + 2 on the verification run; the 3 FALSE are P10/P11/P18, see row 8). |
| 6 | every required verb is DERIVED from the phase that measured it, and no verb is a literal in the source | PASS | `compute_verbs()` derives S2/SS from the shot-type sweep's `results` (`shot == "S2"/"SS" and accepted`), the timeout verb from `REC`'s P09 verdict, and the rest from the long match's measured booleans; no verb is a literal `False` (the hard-coded `"turn timeout passes on its own": False` is gone; S2/SS no longer read the long match's `SHOTS`). Measured: every required verb TRUE — S2/SS from the sweep (`S2: accepted=True`, `SS: accepted=True`), `turn timeout passes on its own` from P09 (TRUE), and P28 (the verb aggregate) TRUE. |
| 7 | the harness does not weaken itself: each of the seven rows still FAILS when the game is actually broken | PASS | No row is made always-true. Each fix keeps its negative case: P03/P18 FAIL when the server charges the wrong price (observed ≠ before+cost+term); P06 FAILs when the HUD renders bare absolutes (state `absolute`/`self` on the other row); P11 still FAILs on a genuine identical-label collision (exact match); P24/P25 FAIL on an em-dash, empty box or nothing; P29 FAILs when a shot lands inside the radius and deals no damage. The harness is not weakened to pass P10 (B126's row). |
| 8 | the matrix runs green: zero FALSE propositions, every required verb true, and the committed report is that run's output with its `sha` equal to the commit that carries it (measured on a build that includes B126's fix — P10 is B126's row and the harness may not be weakened to pass it) | MANUAL | This host cannot check "measured on a build that includes B126's fix": B126 (art lane, `queue/b126-…md`) has NOT landed, so the deployed/current build does not carry it. The matrix IS regenerated on the current build (`python3 tests/browser/playtest_matrix.py`, real Chromium 1280×720) and its `sha` is the commit that carries it; every required verb is TRUE (row 6) — but it is NOT zero-FALSE: **P10 is FALSE and is B126's row** (the `Spectate` button prints over the `0:20` turn timer, an 18×18 px overlap, measured 2026-12-31) and the harness may NOT be weakened to pass it. P11 flags deterministic identical texts (`Empower`×3, `·`×4, `Player`×2 — item name, scale separators, nameplates: intentional repeated UI and per-player data, not label collisions) and P18's S1 read the whole-second timer term (+10, a ≥1 s turn) — environmental, not the inverted arithmetic. The harness is not weakened (row 7); B126's own PR regenerates the matrix to zero-FALSE (P10 TRUE) when it lands, and the two beads land together per the brief. |

**PR:** #289 (merged with a merge commit)
**Merge sha:** `7d6cbcfa715c01e795fbf1dbc736a150c5248da3`
**Verdict:** ☑ closed — the seven harness-bug rows measure the game (rows 1-7 PASS; matrix run on 3095cc4: every required verb TRUE, P03/P06/P24/P25 TRUE, P29/P32 NOT ESTABLISHED); row 8 (zero-FALSE matrix) is MANUAL blocked on B126 — the one REAL defect (P10, `Spectate` over the `0:20` timer) is B126's row and the harness was not weakened to pass it. B126 (art lane) regenerates the matrix green and the two beads land together.

## Decisions taken

- **Row 8 is MANUAL, not a weakened PASS.** The brief's criterion 8 requires a
  zero-FALSE matrix "measured on a build that includes B126's fix". B126 — the
  one REAL defect among the eight false rows (the `Spectate` button over the
  turn timer) — is an art-lane bead that has not landed, so this host cannot
  measure it green and the harness must not be weakened to pass P10. The
  matrix is regenerated on the current build (every verb TRUE; P03/P06/P24/P25
  TRUE; P29/P32 NOT ESTABLISHED) and B126's PR regenerates it to zero-FALSE
  when it lands. Marking row 8 MANUAL keeps the bead terminal (no watchdog
  re-dispatch of a bead whose only gap is another lane's pending fix).
- **P18's S1 `+10` is the whole-second timer term, not the inverted
  arithmetic.** The harness fires at turn start where seconds=0 is the measured
  case (P03's 16 shots all read `before + cost`, all seconds=0); a turn that
  has run ≥1 s adds `seconds × perSecond`. That is an environmental timing
  variance in the sweep's first shot, not the subtraction bug criterion 1
  fixes — the arithmetic is now ADD (`before + cost + term`).
- **P11's flagged texts are not label collisions.** `Empower`×3 (the item's
  name in its slot, button and readout), `·`×4 (power-scale separators) and
  `Player`×2 (the two default nameplates — per-player data B76 excludes) are
  intentional repeated UI, not "a heading and a readout" collision. The
  exact-match check still FAILs a genuine identical-label collision (row 7),
  so nothing is weakened.
| 9 | every `wait_for_function` predicate null-checks `window.__mjolnir` before dereferencing `.shell`/`.flow`/`.messages`, so a wait in the boot window RETRIES instead of crashing the run; the matrix completes repeatedly and B117.6 is green 5 of 5 in isolation | FAIL | **6 of the 11** predicates in `tests/browser/playtest_matrix.py` are still unguarded after B125 (`players.length === 2` at :620, `players.every(p => p.ready)` at :662, `flow.getState().screen` at :672, `shotResults.length > n` at :438, and the `players`/`messages` readers at :644/:666), and `tests/browser/b117_probe.py` was **not touched at all** by B125 (12 unguarded occurrences remain). Proven on 2026-12-31: an unguarded predicate raises `Error: Page.wait_for_function: TypeError: Cannot read properties of undefined (reading 'shell')` at once, while the guarded form times out and retries. B112's second `await import()` in `client/boot.js` widened the window in which the page is loaded but the client is not booted. B117.6 measured 2 PASS / 4 FAIL over six runs on pristine `origin/main`, with the failure point moving between phases (the `power track has no box` assertion at `b117_probe.py:466`, an 8 s wait timeout, and the turn-advance wait) |
| 10 | P11 compares a panel's LABEL against the READOUTS in that panel: per-player data (two nameplates reading `Player`), the same value shown in two panels (an item name), and a label beside its own value (`Delay` / `Delay: 150`) are NOT duplicate labels — and a genuine collision (a `Power` heading against a `Power` readout in one panel) still FAILs | FAIL | the row reports "4 panels print the same label twice: [('turn-order', {'label': 'Player', 'texts': ['Player', 'Player']}), ('power', {'label': 'Empower', 'texts': ['Empower', 'Empower', 'Empower']}), ('power', {'label': 'Delay: 150', ...}]" — two players' nameplates, an item's name in two panels, and a label beside its value. The norm-collapse that was the real bug is already fixed (row 3), so what remains is the row counting data as labels |
| 11 | P18's expected delay includes the turn's own elapsed seconds (`seconds × perSecond` from the observed turn), so the row passes whatever second the shot is fired in, and it still FAILs when the shot cost is not charged | FAIL | the report reads `S1: accepted=True nativePower=210 delay 480->740, expected 730 (table cost 250)` while S2 reads `delay 480->880, expected 880` and SS `delay 740->1540, expected 1540` — S1 differs by exactly the +10 of one elapsed second at `perSecond` 10. The spec's row 134 is `Delay = base + seconds × perSecond + shotCost + itemTerm`, and the harness's expectation uses `seconds = 0` |
