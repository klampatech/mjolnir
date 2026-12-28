# B12 — aiming: the clamp and the true-angle band

**Lane:** logic · **Tier:** 1 · **Depends on:** B10
**Scorecard:** `queue/scorecards/b12-aiming-the-clamp-and-the-true-angle-band-scorecard.md`

## Goal

Every mobile, every shot type, two bands: the **aim clamp** (the angles the mobile may be aimed at) and the **true-angle band** (the slice of that clamp that hits true).

Three facts make this a trap for anyone implementing it from memory:

- The true-angle band lies **inside** the clamp on all 48 mobile × shot combinations.
- Where the band equals the clamp, that shot type has **no false-angle penalty** — not a smaller one, none.
- Two mobiles are rear-facing and their bands are 130–170: **Antipode** (typeId 2) and **Backdraft** (typeId 15).

And one adaptation: the native angle LUT resolves a velocity angle to a multiple of 3 degrees. The UI still presents integer degrees.

## Files (the ownership boundary)

- `shared/aim.js`
- `tests/aim.test.mjs`

## Acceptance criteria — every one must PASS

1. all 48 bands are present and are the table's: a test asserts that for every mobile and every shot type (S1, S2, SS) the exported clamp and true-angle band equal the values in `tables/mobiles.json`, and that there are exactly 48 of each
2. the true band lies inside the clamp on every one of the 48: a test asserts `clamp.min ≤ band.min` and `band.max ≤ clamp.max` for all 48, and that no combination is excluded
3. where band equals clamp there is no false-angle penalty: a test asserts that for every mobile × shot where the two bands are equal, the exported penalty is exactly "none" and an in-band shot and an out-of-clamp shot are treated identically; and that where the band is narrower a penalty is defined
4. the two rear-facing mobiles are Antipode (typeId 2) and Backdraft (typeId 15), each with a 130–170 band on all three shot types: a test asserts the band values for those six combinations, that the `rearFacing` flag is set on exactly those two, and that no other mobile carries a band outside 0–180
5. the native angle LUT quantises a velocity angle to a multiple of 3 degrees: a test asserts the exported quantiser returns a multiple of 3 for every input 0–179, and pins the specific values — 0 → 0, 2 → 3, 44 → 45, 46 → 45, 45 → 45
6. the aim the game accepts is an integer in 0–180 and is checked against the mobile's clamp before it can be fired: a test asserts an out-of-range angle is rejected, an in-clamp-but-out-of-true angle is accepted with the penalty applied, and the value handed to the shot is an integer

## Verify

```bash
./scripts/gate.sh
node --test tests/aim.test.mjs
```

## Notes

**spec.md §3** is the bead: aim is an integer angle 0–180; each mobile has its own clamp and its own true-angle band, per shot type; the band lies inside the clamp 48/48; where band == clamp there is no false-angle penalty; exactly two mobiles are rear-facing with 130–170 bands; not every mobile has a band narrower than its clamp; the native angle LUT resolves to a multiple of 3 degrees (`adaptation`, from the port); the UI still presents integer degrees (`fact`).

**unknowns.md U4 is CLOSED** — every one of the 48 bands was recovered from `characterdata.dat` (route R1) and is in `tables/mobiles.json`. So criterion 1 is a fidelity check, not a design. What remains open is *not* the band boundaries but the **damage multiplier** for a false-angle hit, which is **U1**'s territory — so this bead ships the band and a *labelled* penalty hook, not a multiplier constant. The multiplier arrives with B15.

**A rear-facing mobile aims backwards.** The 130–170 band on Antipode and Backdraft is not a quirk of the clamp — it is the geometry of a mobile that fires behind itself. Anything downstream that assumes "angle 0–90 is forward" will be wrong for exactly two of the sixteen, and they are the two most likely to be forgotten. Criterion 4 pins both by typeId.

**The 3-degree quantum is an adaptation.** It comes from the port, not from the original's data file, and the UI is unaffected: the player picks an integer degree, and the quantisation happens in the velocity-angle resolution. Do not let it leak into the aim widget as a "you may only pick multiples of 3" constraint.

**Assumption, written down.** The false-angle penalty is exposed as a *predicate* (`isFalseAngle(mobile, shot, angle)`) plus a multiplier hook that returns "none" for band == clamp. The numeric multiplier is deliberately left undefined here and is B15's, labelled `ours` per U1.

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
