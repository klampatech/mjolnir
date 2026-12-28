# B25 — the particle system

**Lane:** art · **Tier:** 2 · **Depends on:** B24
**Scorecard:** `queue/scorecards/b25-the-particle-system-scorecard.md`

## Goal

The particle budgets from style-bible §5, exactly:

| Where | Budget |
|---|---|
| ambient | 40–120, screen-space |
| wind | 0–60, scaled by force, aligned to the wind vector |
| muzzle | 12–24, 0.4 s |
| impact | 16–48, scaled by blast radius |
| crater | 8–16, 2 s |
| weather | lightning flash, force-beam shimmer, tornado debris — per event |

And the rule that is easy to get wrong: **screen shake is scaled by DAMAGE
DEALT, not by blast radius** (style-bible §5) — a big hit should look bigger
*and* feel bigger.

Two invariants ride along: the system is **deterministic by seed** where it
feeds gameplay-adjacent visuals, and **a particle never feeds back into the
simulation** (style-bible §8).

## Files (the ownership boundary)

- `client/render/particles.js`
- `art/src/particles/`

## Acceptance criteria — every one must PASS

1. the **ambient** budget is 40–120 particles, screen-space: a test asserts
   the ambient emitter's count is inside `[40, 120]` at every tick and that
   its positions are in screen space (not world space) — screen-space ambient
   is what makes the ambient layer independent of the camera.
2. the **wind streaks** count is 0–60 and **scaled by the wind force**:
   a test asserts the count is `0` at force `0`, rises monotonically with
   the force, and never exceeds `60`; and that each streak's velocity is
   **aligned to the wind vector** (the test asserts the streak direction
   matches the wind direction within a tolerance), because the wind vector
   is what the player is reading.
3. the **muzzle** effect is 12–24 particles lasting 0.4 s: a test asserts
   the count is inside `[12, 24]` and that every muzzle particle is dead by
   `0.4 s` (± one tick) and none survives past `0.5 s`.
4. the **impact** effect is 16–48 particles scaled by blast radius: a test
   asserts the count is inside `[16, 48]` and that a larger blast radius
   yields **more** particles (monotonic), while the smallest legal radius
   still yields at least 16.
5. the **crater plume** is 8–16 particles for 2 s: a test asserts the count
   is inside `[8, 16]` and that the plume's lifetime is 2 s (± one tick).
6. **screen shake is scaled by damage dealt, not by blast radius**: a test
   asserts the shake magnitude is a monotonic function of the **damage**
   value, and asserts the two-shake case directly — two impacts with the
   **same damage** but **different blast radii** produce the **same** shake
   magnitude, while two impacts with the same radius and different damage
   produce different shakes. That is the whole rule, made testable.
7. the **weather** effects exist per event — lightning flash, force-beam
   shimmer, tornado debris — and are named with **our** names (Beacon,
   Cyclone, Arc, Gale, Warden, Nightsong, Umbra; legal-stance §4.4). A test
   asserts the weather particle registry's keys are exactly our names and
   that no original name (`Force`, `Tornado`, `Lightning`, `Wind`, `Thor`,
   `Moon`, `Eclipse`) appears as a key.
8. the system is **deterministic by seed**: a test asserts that two runs
   with the same seed produce identical particle state (positions, velocities,
   lifetimes), and that two runs with different seeds differ. The seed comes
   from the simulation's PRNG, which the server passes in (PLAN.md §2), not
   from `Math.random()` inside the renderer.
9. **a particle never feeds back into the simulation** (style-bible §8): a
   test asserts the particle modules import no mutator from `shared/`, and
   that stepping the particle system leaves the simulation state deep-equal
   to what it was before.
10. particles are **decoration**: a test asserts no particle is ever the
    only carrier of a gameplay-relevant value — the particle system's
    public surface exposes no read of mobile HP, delay, terrain or projectile
    position that any other module could use as an input.
11. the **particle budget is a hard cap, not a target**: a test asserts that
    spawning a burst of 10 000 impact particles still leaves the live count
    inside the `[16, 48]` band for that emitter — a cap that can be
    exceeded by a pathological spawn is not a cap.
12. MANUAL — the effects look right: the muzzle reads as a short cone of
    sparks and a puff, the impact as debris and a dust ring, the crater as a
    slow long-lived plume, the wind streaks read as wind, and the ambient
    motes drift rather than flicker. **This box has no GPU; the render was
    not seen here and is not claimed.**

## Verify

```bash
./scripts/gate.sh
node --test tests/
```

## Notes

- Style-bible §5's table is the source of every number in criteria 1–5.
  The bands are ranges, not maxima: ambient is *40 to 120*, so the emitter
  must also have a **floor** — an ambient layer that decays to zero reads as
  a bug.
- Style-bible §5: "Screen shake is scaled by damage dealt, not by blast
  radius — a big hit should look bigger *and* feel bigger." Criterion 6 is
  that sentence, and the same-damage/different-radius case is the one that
  actually catches a wrong implementation.
- Style-bible §8: "Parallax and particles are **decoration layers** and must
  live outside the simulation. The sim stays renderer-agnostic and
  deterministic — the art never feeds back into the rules." Criteria 9 and
  10 are that paragraph, automated.
- Style-bible §5: "Lighting on projectiles: every projectile carries its own
  small light, so a shot in a dark scene is the brightest thing on screen."
  The projectile's glow is the renderer's (B24) — but a particle may not
  out-shine the projectile it trails, so the particle system's bright end is
  capped below the projectile light's brightness. Worth stating here so the
  next bead does not "improve" it.
- Style-bible §4's fade rule (layer 4 to 25 % while a projectile is
  airborne) is B24's; particles must not defeat it by drawing an opaque
  foreground either.
- Criterion 8's determinism clause matters because particles sit next to
  gameplay-adjacent visuals (the terrain carve dust tells the player where
  a crater landed). If the visual is gameplay-adjacent, it must be
  reproducible — otherwise two clients see different fights.
- **Tier note:** PLAN.md §9 lists B25 at tier 3 while the queue assigns it
  tier 2. The queue wins for this bead; the PR that lands it should correct
  the PLAN.md index so the two agree (PLAN.md §9 is the plan's own index,
  and STANDING-RULES says every PR updates the plan when its status
  changes).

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
