# B16 — the wind

**Lane:** logic · **Tier:** 2 · **Depends on:** B10, B13
**Scorecard:** `queue/scorecards/b16-the-wind-scorecard.md`

## Goal

**Two perturbations, not one.** This is the thing most implementations get wrong, and spec.md §8.3 says so in as many words: "an implementation that only does the oscillation is subtly wrong every other turn."

1. The per-turn **oscillation**: the cycle `[−1, 0, +1, 0, +1, 0, −1, 0]`, applied once per turn, clamped to 0–26.
2. The per-turn **disturbance**: force −2..+1 and angle −3..+2°, rolled once per turn and **skipped half the time**.

Plus the ranges: initial force 0–25; a weather event re-rolls it across 0–26; the wire parameter range is 0–34.

**Every one of those numbers is an `adaptation`.** They come from a third-party remake, via the sibling project — not from the original's data files. So they live in **one module, in one block, under one comment saying so**, so that when the oracle closes the question (unknowns.md U8's route, R2 static / R4 dynamic) they can be swapped in one edit instead of hunted down in eleven.

Wind angle 90 degrees means straight up, and wind enters the **same** acceleration as gravity (B13).

## Files (the ownership boundary)

- `shared/wind.js`
- `tests/wind.test.mjs`

**Plan amendment:** PLAN.md §2 lists a single `shared/weather.js` ("wind + weather events"). This bead takes the wind into `shared/wind.js` and B17 keeps `shared/weather.js` for the events, because one module has one owner. Update PLAN.md §2 in the same PR.

## Acceptance criteria — every one must PASS

1. the wind's constants live in one exported block under one comment that says they are adaptations: a test asserts the module exports a single named constants object holding the initial-force range, the event-force range, the wire-force range, the oscillation cycle and the disturbance ranges, and that the module's source carries exactly one comment block naming the third-party remake as the source
2. the oscillation cycle is applied once per turn and clamped: a test asserts that over eight consecutive turns with a fixed base force the applied deltas follow `[−1, 0, +1, 0, +1, 0, −1, 0]` exactly, that the cycle repeats on the ninth turn, and that the resulting force never falls below 0 nor rises above 26
3. the disturbance is a second, independent perturbation and it is skipped half the time: a test asserts that with the disturbance's roll forced to "skip" the force and angle are unchanged for that turn while the oscillation still applies, and that with the roll forced to "apply" the force moves within −2..+1 and the angle within −3..+2
4. both perturbations apply on the same turn when neither is skipped: a test asserts that a turn with an oscillation of +1 and an applied disturbance of −2 nets to −1, and that the angle changes only when the disturbance applies
5. the ranges are the right ones: a test asserts an initial force of 25 is accepted and 26 is rejected (initial range 0–25), that a weather event may re-roll across 0–26 inclusive, and that the wire parameter accepts up to 34 and clamps above it
6. wind angle 90 degrees means straight up: a test asserts the wind vector at angle 90 has no horizontal component and points up, and that at angle 0 it is purely horizontal
7. wind enters the same acceleration as gravity: a test asserts that with the wind force at 0 the acceleration equals the gravity term alone, and that at angle 90 the wind's contribution appears in the vertical acceleration — the same accumulator, not a second force

## Verify

```bash
./scripts/gate.sh
node --test tests/wind.test.mjs
```

## Notes

**spec.md §8.3** is the bead, and every row in it is Verdict `adaptation`: initial force 0–25; force re-rolled by a weather event 0–26; wire parameter range 0–34; the per-turn oscillation cycle clamped to 0–26; the per-turn disturbance of force −2..+1 and angle −3..+2°, skipped half the time. The one `fact` in the section is the Moon's 8 % heal, and that is B17's.

**unknowns.md U8** (delay tie-breaks) is CLOSED and is B11's, but the *route* it names is the route this bead's numbers wait on: **R2 (static, read the decompilation)** and **R4 (dynamic, run the original client)**. R4 does not exist yet on this box — there is no Wine and no Windows host, and `GunBound.gme` needs DirectX 7. So the wind's numbers stay adaptations until one of those routes runs.

**The two perturbations are the whole bead.** The oscillation is deterministic: a cycle, not a roll. The disturbance is a roll — and it is skipped half the time. An implementation that applies only the oscillation is wrong on roughly half the turns, in a way that looks like noise and therefore never gets reported as a bug. Criterion 4 exists to catch the other half of the failure: an implementation that applies only the disturbance.

**The clamp is 0–26 for the *gameplay* force, but 0–34 for the wire parameter.** The wire range is wider than the gameplay range on purpose, and conflating them will produce a bug that only shows up at the extreme. Criterion 5 checks them separately.

**Assumption, written down.** The disturbance's roll and the oscillation's position are both driven by the turn counter — the disturbance by a seeded PRNG passed in (the simulation has no `Math.random()`), the oscillation by the turn index into the cycle. The module takes the PRNG as an argument; it does not own one. That is also what makes the "skipped half the time" testable without flakiness: the test drives the roll, it does not sample it.

**The wind's shape is B13's; its values are this bead's.** B13 defines how a wind enters the acceleration (force, angle, 90° = up). This bead owns the numbers, the perturbation schedule and the ranges.

## Standing rules — never deviate

- NEVER push to main. Branch (`feat/<bead-id>-<slug>`), commit, PR, stop. Never merge.
- Git identity: `set -a; . ~/.hermes/git-identity.env; set +a` before committing.
- The authoritative gate is `./scripts/gate.sh`. Hosted CI never goes green on this account — a red hosted run is NOT a regression.
- Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason. A ticked scorecard is a claim.
- A visual acceptance criterion is written as MANUAL — this box has no GPU. Never claim a render you never saw.
- One bead per iteration. If a bead needs more than one sitting, stop and split it in the PR body rather than half-implementing it.
- Never ask the user a question in chat. Write the assumption into the PR body instead.
- The law: no original assets, no original code, no original names in the game. See `docs/thors-hammer-1to1/legal-stance.md`.
- The full rules: `queue/STANDING-RULES.md`.

## When you are done

1. `./scripts/gate.sh` is green.
2. Commit with `feat: <bead id> - <title>` on a branch named `feat/<bead id>-<slug>`.
3. Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason.
4. Open the PR (app token, REST — the commands are in the standing rules) and report the URL.
5. Append what you learned to `progress.txt` under the `## Codebase Patterns` heading if you found a reusable pattern.
