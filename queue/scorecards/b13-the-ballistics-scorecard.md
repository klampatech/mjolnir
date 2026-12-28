# B13 scorecard — the ballistics

**Bead:** `queue/b13-the-ballistics.md`
bead: B13
**Lane:** logic · **Tier:** 1 · **Depends on:** B10
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the simulation ticks at 20 Hz with a 0.05 s step: a test asserts the exported step constant is exactly 0.05 and that 20 steps of integration advance exactly one second of simulated time | ☐ | |
| 2 | the arithmetic is fixed point with 8 fractional bits: a test asserts the quantiser keeps the 256 scale (a value of 1.0 is stored as 256, 0.5 as 128), that a half-way case truncates toward zero, and that the module's velocity and position values are integers on that scale | ☐ | |
| 3 | the launch formulas are the originals': `vx = q(sin(θ+90)·P << 8, 10)` and `vy = −q(sin(θ)·P << 8, 10)`; a test asserts the exported launch velocity equals that expression for a set of (θ, P) fixtures, including θ = 90° giving a vertical launch and θ = 0° a horizontal one | ☐ | |
| 4 | the acceleration formulas are the originals': `ax = q(W·sin(φ+90) << 8, 100)` and `ay = q((G − W·sin(φ)) << 8, 100)`, with wind entering the **same** accumulator as gravity: a test asserts that with wind force 0 the acceleration is exactly the gravity term, that with wind angle 90° the wind contributes to `ay` only, and that the two terms appear in one expression rather than two competing forces | ☐ | |
| 5 | gravity and force are per mobile, not global: a test asserts each mobile's exported gravity and `forceMax` match `tables/mobiles.json`, that gravity ranges over 90–98 and `forceMax` over 35–50 across the sixteen, and that two mobiles with different gravity produce different acceleration from the same inputs | ☐ | |
| 6 | power follows the original's formula: a test asserts `P = clamp(int(clamp(percent, 0, 100) × forceMax / 10), 1, 10 × forceMax)` for every mobile — percent 0 gives 1, percent 100 gives 10 × `forceMax`, percent 50 gives `int(50 × forceMax / 10)`, and percent above 100 clamps to the maximum | ☐ | |
| 7 | the LUTs are the shape the original had: a test asserts the sine LUT has exactly 360 entries and the angle LUT exactly 65 536 entries, that every angle-LUT value is inside the int16 range, and that the sine LUT's worst error against `Math.sin` is under 0.001 | ☐ | |
| 8 | the module is deterministic: a source-scan test asserts no `Date.now()` and no `Math.random()` in `shared/ballistics.js`, and the same inputs give the same state across two runs | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
