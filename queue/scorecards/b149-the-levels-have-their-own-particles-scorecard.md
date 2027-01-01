# B149 scorecard — the levels have their own particles

**Bead:** `queue/b149-the-levels-have-their-own-particles.md`
bead: B149

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the scene contract gains an air hook (`buildAir({ theme, motionTime })`) and every scene can return particles | | |
| 2 | the renderer draws the air between the live layer and the front frame, at the parallax the mock-up uses for that level's air | | |
| 3 | the command vocabulary can carry a moving particle — a new command kind or a per-scene draw callback, inside the repo's own mechanism | | |
| 4 | reduce motion stops every particle, and shots still fly | | |
| 5 | the particles are seeded: the same seed gives the same particles every run | | |
| 6 | a level's particles match the mock-up's `motes()` for that level in count, size range, drift velocity and alpha | | |
| 7 | the art never feeds back into the simulation, and no particle is brighter than a shot | | |

**PR:**
**Merge sha:**
**Verdict:**

**Decisions taken**

- The air gets its own hook rather than riding inside `buildLive`, because
  the mock-up draws it as its own layer and eleven level beads depend on
  there being one place for it.
