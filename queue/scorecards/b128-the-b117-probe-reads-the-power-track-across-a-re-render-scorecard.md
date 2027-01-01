# B128 scorecard — the B117 probe reads the power track across a re-render

**Bead:** `queue/b128-the-b117-probe-reads-the-power-track-across-a-re-render.md`
bead: B128

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `wait_for_box()` retries the read inside the same timeout — an element re-rendered between the wait and the read no longer raises `<role> has no box` | FAIL | not yet implemented — `tests/browser/b117_probe.py:69-88` still reads the box ONCE after the wait, so the race between the two is live. The current failure on pristine `main` (`29c7efe`) is exactly this: `AssertionError: power-track has no box` at `b117_probe.py:87`, raised AFTER `wait_for_function` succeeded (a timeout would raise `TimeoutError` instead) |
| 2 | the failure mode is proved by BEHAVIOUR — a probe run in which the power track is re-rendered between the wait and the read still gets its box | FAIL | no such proof exists yet |
| 3 | `tests/browser/b117_probe.py` completes five consecutive times on the current build in a real browser, with no `has no box` failure | FAIL | not yet measured — the probe fails intermittently today (failed on `pr-287-e24b037`, `pr-288-8e604db`, `pr-286-714fa40`, `pr-284-f49abfa`; passed on `pr-286-2c59b97`, `pr-300-28c59a3`) |
| 4 | the repo's full suite is green at the PR's head sha, with no assertion weakened | FAIL | not yet measured |

**PR:** —
**Merge sha:** —
**Verdict:** —
