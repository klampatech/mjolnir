# B25 scorecard — the particle system

**Bead:** `queue/b25-the-particle-system.md`
bead: B25
**Lane:** art · **Tier:** 2 · **Depends on:** B24
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the **ambient** budget is 40–120 particles, screen-space: a test asserts the ambient emitter's count is inside `[40, 120]` at every tick and that its positions are in screen space (not world space) — screen-space ambient is what makes the ambient layer independent of the camera. | ☐ | |
| 2 | the **wind streaks** count is 0–60 and **scaled by the wind force**: a test asserts the count is `0` at force `0`, rises monotonically with the force, and never exceeds `60`; and that each streak's velocity is **aligned to the wind vector** (the test asserts the streak direction matches the wind direction within a tolerance), because the wind vector is what the player is reading. | ☐ | |
| 3 | the **muzzle** effect is 12–24 particles lasting 0.4 s: a test asserts the count is inside `[12, 24]` and that every muzzle particle is dead by `0.4 s` (± one tick) and none survives past `0.5 s`. | ☐ | |
| 4 | the **impact** effect is 16–48 particles scaled by blast radius: a test asserts the count is inside `[16, 48]` and that a larger blast radius yields **more** particles (monotonic), while the smallest legal radius still yields at least 16. | ☐ | |
| 5 | the **crater plume** is 8–16 particles for 2 s: a test asserts the count is inside `[8, 16]` and that the plume's lifetime is 2 s (± one tick). | ☐ | |
| 6 | **screen shake is scaled by damage dealt, not by blast radius**: a test asserts the shake magnitude is a monotonic function of the **damage** value, and asserts the two-shake case directly — two impacts with the **same damage** but **different blast radii** produce the **same** shake magnitude, while two impacts with the same radius and different damage produce different shakes. That is the whole rule, made testable. | ☐ | |
| 7 | the **weather** effects exist per event — lightning flash, force-beam shimmer, tornado debris — and are named with **our** names (Beacon, Cyclone, Arc, Gale, Warden, Nightsong, Umbra; legal-stance §4.4). A test asserts the weather particle registry's keys are exactly our names and that no original name (`Force`, `Tornado`, `Lightning`, `Wind`, `Thor`, `Moon`, `Eclipse`) appears as a key. | ☐ | |
| 8 | the system is **deterministic by seed**: a test asserts that two runs with the same seed produce identical particle state (positions, velocities, lifetimes), and that two runs with different seeds differ. The seed comes from the simulation's PRNG, which the server passes in (PLAN.md §2), not from `Math.random()` inside the renderer. | ☐ | |
| 9 | **a particle never feeds back into the simulation** (style-bible §8): a test asserts the particle modules import no mutator from `shared/`, and that stepping the particle system leaves the simulation state deep-equal to what it was before. | ☐ | |
| 10 | particles are **decoration**: a test asserts no particle is ever the only carrier of a gameplay-relevant value — the particle system's public surface exposes no read of mobile HP, delay, terrain or projectile position that any other module could use as an input. | ☐ | |
| 11 | the **particle budget is a hard cap, not a target**: a test asserts that spawning a burst of 10 000 impact particles still leaves the live count inside the `[16, 48]` band for that emitter — a cap that can be exceeded by a pathological spawn is not a cap. | ☐ | |
| 12 | MANUAL — the effects look right: the muzzle reads as a short cone of sparks and a puff, the impact as debris and a dust ring, the crater as a slow long-lived plume, the wind streaks read as wind, and the ambient motes drift rather than flicker. **This box has no GPU; the render was not seen here and is not claimed.** | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
