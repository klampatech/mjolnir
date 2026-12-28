# B13 — the ballistics

**Lane:** logic · **Tier:** 1 · **Depends on:** B10
**Scorecard:** `queue/scorecards/b13-the-ballistics-scorecard.md`

## Goal

The integrator. 20 Hz, fixed point with 8 fractional bits, a 360-entry sine LUT and a 65 536-entry int16 angle LUT. The launch and acceleration formulas are the original's arithmetic, re-expressed — not a physics approximation and not a rewrite of somebody's rewrite.

The three properties that change how the game feels:

- **Gravity is per mobile, not global** (90–98), and so is `forceMax` (35–50).
- **Wind enters the same acceleration as gravity** — one accumulator, two terms.
- **Wind angle 90 degrees means straight up.**

Power is a percentage: `P = clamp(int(clamp(percent, 0, 100) × forceMax / 10), 1, 10 × forceMax)`.

## Files (the ownership boundary)

- `shared/ballistics.js`
- `tests/ballistics.test.mjs`

## Acceptance criteria — every one must PASS

1. the simulation ticks at 20 Hz with a 0.05 s step: a test asserts the exported step constant is exactly 0.05 and that 20 steps of integration advance exactly one second of simulated time
2. the arithmetic is fixed point with 8 fractional bits: a test asserts the quantiser keeps the 256 scale (a value of 1.0 is stored as 256, 0.5 as 128), that a half-way case truncates toward zero, and that the module's velocity and position values are integers on that scale
3. the launch formulas are the originals': `vx = q(sin(θ+90)·P << 8, 10)` and `vy = −q(sin(θ)·P << 8, 10)`; a test asserts the exported launch velocity equals that expression for a set of (θ, P) fixtures, including θ = 90° giving a vertical launch and θ = 0° a horizontal one
4. the acceleration formulas are the originals': `ax = q(W·sin(φ+90) << 8, 100)` and `ay = q((G − W·sin(φ)) << 8, 100)`, with wind entering the **same** accumulator as gravity: a test asserts that with wind force 0 the acceleration is exactly the gravity term, that with wind angle 90° the wind contributes to `ay` only, and that the two terms appear in one expression rather than two competing forces
5. gravity and force are per mobile, not global: a test asserts each mobile's exported gravity and `forceMax` match `tables/mobiles.json`, that gravity ranges over 90–98 and `forceMax` over 35–50 across the sixteen, and that two mobiles with different gravity produce different acceleration from the same inputs
6. power follows the original's formula: a test asserts `P = clamp(int(clamp(percent, 0, 100) × forceMax / 10), 1, 10 × forceMax)` for every mobile — percent 0 gives 1, percent 100 gives 10 × `forceMax`, percent 50 gives `int(50 × forceMax / 10)`, and percent above 100 clamps to the maximum
7. the LUTs are the shape the original had: a test asserts the sine LUT has exactly 360 entries and the angle LUT exactly 65 536 entries, that every angle-LUT value is inside the int16 range, and that the sine LUT's worst error against `Math.sin` is under 0.001
8. the module is deterministic: a source-scan test asserts no `Date.now()` and no `Math.random()` in `shared/ballistics.js`, and the same inputs give the same state across two runs

## Verify

```bash
./scripts/gate.sh
node --test tests/ballistics.test.mjs
```

## Notes

**spec.md §5** is the bead: 20 Hz / 0.05 s, fixed point with 8 fractional bits, the 360-entry sine LUT and the 65 536-entry int16 angle LUT, the launch and acceleration formulas, wind in the same acceleration as gravity, and wind angle 90° meaning straight up. **spec.md §4** carries power, `forceMax` 35–50, per-mobile gravity 90–98, the one mobile at gravity 94 and the two at gravity 90.

Every formula in §5 is confirmed twice — the study and the faithful rewrite's `classic_ballistics.gd` — which is why the provenance tag is `port`/`fact` rather than `data`. That is worth stating in the module header: the provenance of these formulas is the *rewrite*, cross-checked against the study, and it is honest to say so rather than implying a data-file read.

**Two places the arithmetic is easy to get wrong.** The launch formula's `<< 8` and the trailing `/ 10` are part of the *expression*, not a typo of the original's — a launch built as "angle × power" without them flies differently and nothing about it looks broken, so it survives review. And the acceleration's `q(..., 100)` is a fixed-point division by 100, not a percent.

**Per-mobile gravity is a design decision that fell out of the data.** A global gravity would make every mobile fly identically and would quietly flatten the roster's character; the table says 90–98 and the differences are the game. Criterion 5 exists so a future "simplification" to a single constant breaks a test.

**This bead closes no unknown.** The ballistics are `fact`/`port`, already settled in spec.md §5. What it feeds is **B16** (the wind enters here) and **B14** (the impact point that carves a crater comes from this integrator). The unknowns it constrains: **U1** needs the impact point to measure damage, and the ballistics gives it one.

**Assumption, written down.** The wind is injected as a parameter (`wind = { force, angle }`) rather than read from a module, so B16 can own the wind's values and this module own only the physics. The bead therefore defines the wind's *shape* — force in integer units, angle in degrees, 90° = up — and not its *values*.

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
