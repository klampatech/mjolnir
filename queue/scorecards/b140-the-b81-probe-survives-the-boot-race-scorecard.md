# B140 scorecard — the B81 probe survives the boot race

**Bead:** `queue/b140-the-b81-probe-survives-the-boot-race.md`
bead: B140

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | every `wait_for_function` predicate in `tests/browser/b81_probe.py` that reads `window.__mjolnir` null-checks it first, so no predicate raises a `TypeError` out of `wait_for_function` | FAIL | not yet implemented |
| 2 | the failure mode is proved by BEHAVIOUR — a probe run against a page whose `window.__mjolnir` is not yet defined waits and then proceeds instead of aborting with a `TypeError` | FAIL | not yet implemented |
| 3 | `tests/browser/b81_probe.py` completes five consecutive times on the current build in a real browser, with no `TypeError` from a predicate | FAIL | not yet implemented |
| 4 | the repo's full suite is green at the PR's head sha, with no assertion weakened | FAIL | not yet implemented |

**PR:** —
**Merge sha:** —
**Verdict:** —
