# B142 scorecard — the B137 probe survives the turn swap

**Bead:** `queue/b142-the-b137-probe-survives-the-turn-swap.md`
bead: B142

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the aim widget's **element and its box** are resolved in **one** round trip — the probe never measures a handle different from the one it proved | FAIL | not yet implemented — `tests/browser/b137_probe.py:544` waits, then `:553` measures a separate `locator(...)` |
| 2 | every `set_track` call site is guarded identically — no `except Exception: pass` hides a failed drag | FAIL | not yet implemented — `:1228` and `:1301` swallow the failure |
| 3 | all **15** `wait_for_function` predicates in `tests/browser/b137_probe.py` are audited for the same read-then-measure race | FAIL | not yet implemented |
| 4 | `tests/browser/b137-two-browser-match.test.mjs` passes **five consecutive times** in a row | FAIL | not yet implemented — it failed 1 in 4 runs on 2027-01-01 |
| 5 | the probe still **fails closed** when the browser cannot launch, and the failure names the step | FAIL | not yet implemented — must not be weakened by the fix |

**PR:** —
**Merge sha:** —
**Verdict:** —
