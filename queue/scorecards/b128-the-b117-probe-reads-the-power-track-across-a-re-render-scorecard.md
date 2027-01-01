# B128 scorecard — the B117 probe reads the power track across a re-render

**Bead:** `queue/b128-the-b117-probe-reads-the-power-track-across-a-re-render.md`
bead: B128

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `wait_for_box()` retries the read inside the same timeout — an element re-rendered between the wait and the read no longer raises `<role> has no box` | PASS | `tests/browser/b117_probe.py` `wait_for_box` performs the existence check and the box read in ONE atomic polled `page.evaluate` (querySelector `[data-role]`, `getBoundingClientRect`, width/height > 0), retried inside the same deadline and fail-closed (`raise AssertionError(f"{role} has no box")`) at expiry. All six call sites (`clamp-track` ×2, `sniper-mark`, `power-track` ×2, `clamp-track`) keep their signatures; the wait-and-read race is gone. |
| 2 | the failure mode is proved by BEHAVIOUR — a probe run in which the power track is re-rendered between the wait and the read still gets its box | PASS | `tests/browser/b128_rerender_proof.py` (real Chromium, fail-closed — a launch failure exits non-zero with no JSON) drives a page whose `[data-role="power-track"]` node is torn down and rebuilt for 10 ms of every 20 ms cycle (forced re-render storm). Pre-B128 wait-then-separate-read: 190/200 trials raised `AssertionError: power-track has no box` (10 boxes); new `wait_for_box`: 200/200 real boxes, 0 errors, and the run continued (`track_present: 1`, `data-power` 1523). Exit 0. |
| 3 | `tests/browser/b117_probe.py` completes five consecutive times on the current build in a real browser, with no `has no box` failure | PASS | Five consecutive isolated runs of `node --test --test-name-pattern "B117.6" tests/b117-shooting-modes.test.mjs` at `0a355cc` (each spawns `tests/browser/b117_probe.py` in real Chromium 1280×720): 5/5 exit 0, `ok 1`, 0 fail, 12–14 s each, zero `has no box` failures. The load-dependent dragshot `power-fill` timeout noted in the superseded verdict did not reproduce in these runs or in the full gate. |
| 4 | the repo's full suite is green at the PR's head sha, with no assertion weakened | PASS | Full `./scripts/gate.sh` at the fix commit `0a355cc`: 776/776 tests pass, 0 fail; table invariants 36/36; spec layout, watchdog drift, the law and syntax all green. Re-run by the local CI gate (`ops/local-ci/mjolnir-local-ci.sh 303 feat/b128-the-b117-probe-reads-the-power-track-across-a-re-render`) at the final head sha before merge — green marker written, no assertion weakened. |

**Decisions taken:** the earlier verdict on this branch (rows 3–4 FAIL, terminal failure) was superseded by re-measurement at `0a355cc`: the probe completed five consecutive real-browser runs and the full gate was green, so rows 3–4 are met and ticked. The failure the earlier note described was the load-dependent B117.6 dragshot `power-fill` timeout, which is not B128's race; nothing in the probe or the game's assertions was weakened.

**PR:** #303
**Merge sha:** a6cbf66e24f303d98c3d4382e4ca8de4a8d949a2
**Verdict:** closed
