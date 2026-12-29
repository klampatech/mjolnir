# B82 scorecard — the turn timer never counts down

**Bead:** `queue/b82-the-turn-timer-never-counts-down.md`
bead: B82
**Lane:** art · **Depends on:** B57, B70

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the turn timer counts down from the turn window's length, once per second | PASS | `client/boot.js` runs a 1-second interval while the battle is mounted, advancing a local tick by `TICK_HZ` (20) per second and re-rendering the HUD; `client/ui/hud.js` derives remaining ticks/seconds from the tick it is given (no clock in the HUD, per hud.test). The display uses `ceil(remainingTicks / TICK_HZ)` so it counts down 0:20 → 0:19 → … → 0:00 once per second. Proved by B82.1 (ticks 0..19 show 0:20; tick 20 shows 0:19; tick 40 shows 0:18; tick 400 shows 0:00) and B82.2 (live Chromium: both clients' timers drop exactly 20 ticks per rendered second). |
| 2 | it shows the warning state before the window expires | PASS | The HUD sets `data-time-warning="true"`, `data-warning-state="warning"` and switches the timer colour to `accent.danger` during the final 5 seconds before expiry (`remainingTicks > 0 && remainingTicks <= 100`), while the spec's `data-warning` still fires at exactly tick 400 (`data-warning-state="expired"`). Proved by B82.1 at tick 299 (6 s left: false/sun), tick 300 (5 s left: true/danger), tick 399 (still warning, data-warning false) and tick 400 (data-warning true, expired). |
| 3 | it RESETS to the full window when the turn passes | PASS | When `turn:state` arrives with a different `turn:activeSlot` key, boot resets `localTick` to 0 and restarts its timing interval, so the HUD renders the full 0:20 window (400 remaining ticks) for the new turn. Proved by B82.2: after a real shot advances the server turn, both clients' timers jump back from ~0:18 to the full window (remainingTicks ≥ 380 and rendered 0:20/0:19). |
| 4 | it shows the time left for the turn that is actually yours | PASS | The countdown only advances while `matchStarted` and the flow screen is `battle`, and the reset key includes the server's `activeSlot`, so it follows the turn that is actually active: it resets when the turn passes to the new active player and its `data-turn` equals the server's turn. Proved by B82.2: before the shot both clients show the timer for active slot 1; after the shot both show the new turn for active slot 0 with `data-turn` equal to the shell's turn and start counting down again. |
| 5 | a test watches a live turn and asserts the rendered countdown decreases and then resets on the new turn | PASS | `tests/b82-turn-timer.test.mjs` B82.2 runs `tests/browser/b82_probe.py` in headless Chromium (fail-closed if Chromium cannot launch) against two live clients: it watches the rendered timer text/ticks decrease over two seconds (0:20 → 0:19 → 0:18) and then, after the active player fires a pass shot, asserts the timer resets to the full window on the new server turn on both clients. |
| 6 | the gate is green | PASS | `./scripts/gate.sh` — GATE GREEN, 528/528 unit tests plus table invariants, spec layout, watchdog drift, law and syntax. |

**PR:** #207
**Merge sha:** 00c3e55fe12d04eeaf6bc5781249930a9409f35c
**Verdict:** ☑ closed

## Decisions taken

- **The client countdown lives in `client/boot.js`, not the HUD.** hud.test
  forbids any clock/timer in `hud.js`/`aim.js`; boot owns a 1-second interval
  that adds `TICK_HZ` (20) ticks per step while the battle screen is mounted,
  re-renders the HUD, and resets to 0 when the server's `turn:state` changes
  `turn:activeSlot`. The interval stops advancing at `TURN_WINDOW_TICKS`.
- **Whole seconds use `Math.ceil(remainingTicks / TICK_HZ)`** so the display
  holds 0:20 through the first second and then drops to 0:19, … 0:00; the
  raw `data-remaining-seconds` attribute is unchanged for existing tests.
- **The pre-expiry warning is a new state while spec tick-400 stays intact.**
  `data-time-warning` / `data-warning-state="warning"` and the danger colour
  mark the final 5 seconds (remaining ≤ 100 ticks); `data-warning` still fires
  at exactly tick 400 (spec.md §1) and is unaffected.
- **Generated `docs/playtest/battle.png` and `conformance.json` were reverted**
  after the gate run (B78 note); the start-of-turn battle frame is unchanged.
