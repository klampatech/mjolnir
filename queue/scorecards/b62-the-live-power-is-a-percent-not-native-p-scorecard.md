# B62 scorecard — the-live-power-is-a-percent-not-native-p

**Bead:** `queue/b62-the-live-power-is-a-percent-not-native-p.md`
bead: B62
**Lane:** logic · **Filed by:** B50 (the playtest sweep)

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the server converts the UI percent to native P before createProjectile; a shot can reach the opponent | PASS | `server/server.js` `resolveShot` now converts the inbound UI percent through `nativePower(message.power, forceMaxFor(message.typeId))` before `createProjectile`; `tests/b62-live-power.test.mjs` B62.1 proves the runtime surface against the real `GameServer`: a 50% Bastion shot lands at the shared ballistics trajectory for native P = `nativePower(50, 46) = 230` (and not the raw-percent trajectory), a miss deals no damage, and a (25°, 60%) Bastion shot lands in the opponent's 120 px blast radius, emits a `damage` event whose hit is slot 1, and drops slot 1's HP. |
| 2 | a real-browser test proves a hit on the opponent (HP drops) and a miss (no damage) with the mounted controls | PASS | `tests/b62-live-power.test.mjs` B62.2 runs `tests/browser/b62_probe.py` in real headless Chromium (Playwright, two contexts, fail-closed — a browser that cannot launch exits non-zero and fails the test): the active client drives the mounted angle/power tracks with real pointer events, clicks Fire, and the probe records — miss (10°, 50%): no `damage` event in `battle:damage` and the opponent's HP is unchanged on both clients; hit (25°, 60%): the `damage` event hits slot 1, HP drops 1000 → 881.2, both clients show the dropped HP from `turn:state`, and the landing is inside the 120 px blast radius of the opponent spawn. |
| 3 | the gate is green | PASS | `./scripts/gate.sh` green at the branch head — 431/431 unit tests (including the two new B62 tests), table invariants 36/36, spec layout, watchdog drift, law, syntax. |

**The gap being closed:** the live shot's power was the UI 0..100 percent passed raw as native P, so max reach was ~120 px against a ~650 px spawn gap and no shot could reach an opponent (B50 matrix row 11).

## Decisions taken

- **Only the adapter call in `resolveShot` changed.** The shot outcome keeps `power: message.power` (the UI percent the intent carried) for display; the native P is the local value handed to `createProjectile`. The ballistics formula (B13) and blast-damage rule (B15) are untouched.
- **B51's tests were updated to aim with the converted power.** B51.1/B51.2 used (45°/60%) shots whose self-splash depended on the old raw-percent bug. Their aim/power values now use short shots that still land near the shooter under the adapter (50%/10% first non-lethal blast; 1% lethal shot with the opponent co-located), preserving every assertion about HP, damage, winner and stop-the-queue.
- **B47's real-browser match plan was translated through the adapter.** `tests/browser/b47_probe.py`'s 19-shot Sable self-splash plan now carries the inverse adapter percent (e.g. old native P 100 → 22%, old P 1 → 0%); the server simulation reproduces the same 19-shot finish and B47.7 passes in Chromium.
- **B50's matrix row 11 is infra-owned evidence and was not edited here.** `docs/playtest/matrix.md` still records row 11 FAIL from the sweep run before B62; B62's criterion 2 is proven by its own real-browser test, and the infra lane can re-run the sweep to refresh the matrix.

**PR:** ☑ merged — https://github.com/klampatech/mjolnir/pull/148
**Merge sha:** `1bd61f1702c0c310f8681961d1e71b39cbdfd5db`
**Verdict:** ☑ all criteria PASS; B62 closed.
