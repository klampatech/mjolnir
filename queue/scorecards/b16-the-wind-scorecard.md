# B16 scorecard — the wind

**Bead:** `queue/b16-the-wind.md`
bead: B16
**Lane:** logic · **Tier:** 2 · **Depends on:** B10, B13
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the wind's constants live in one exported block under one comment that says they are adaptations: a test asserts the module exports a single named constants object holding the initial-force range, the event-force range, the wire-force range, the oscillation cycle and the disturbance ranges, and that the module's source carries exactly one comment block naming the third-party remake as the source | ☐ | |
| 2 | the oscillation cycle is applied once per turn and clamped: a test asserts that over eight consecutive turns with a fixed base force the applied deltas follow `[−1, 0, +1, 0, +1, 0, −1, 0]` exactly, that the cycle repeats on the ninth turn, and that the resulting force never falls below 0 nor rises above 26 | ☐ | |
| 3 | the disturbance is a second, independent perturbation and it is skipped half the time: a test asserts that with the disturbance's roll forced to "skip" the force and angle are unchanged for that turn while the oscillation still applies, and that with the roll forced to "apply" the force moves within −2..+1 and the angle within −3..+2 | ☐ | |
| 4 | both perturbations apply on the same turn when neither is skipped: a test asserts that a turn with an oscillation of +1 and an applied disturbance of −2 nets to −1, and that the angle changes only when the disturbance applies | ☐ | |
| 5 | the ranges are the right ones: a test asserts an initial force of 25 is accepted and 26 is rejected (initial range 0–25), that a weather event may re-roll across 0–26 inclusive, and that the wire parameter accepts up to 34 and clamps above it | ☐ | |
| 6 | wind angle 90 degrees means straight up: a test asserts the wind vector at angle 90 has no horizontal component and points up, and that at angle 0 it is purely horizontal | ☐ | |
| 7 | wind enters the same acceleration as gravity: a test asserts that with the wind force at 0 the acceleration equals the gravity term alone, and that at angle 90 the wind's contribution appears in the vertical acceleration — the same accumulator, not a second force | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
