# B149 — the levels have their own particles

**Lane:** art · **Tier:** 2 · **Depends on:** B145
**Scorecard:** `queue/scorecards/b149-the-levels-have-their-own-particles-scorecard.md`
**Filed by:** Evo, 2027-01-01, from the newest level mock-ups.

## The gap

Every level in the mock-up has an **`air`** function — its own particles,
in its own colour, with its own drift:

| level | air |
|---|---|
| Sunset dock | warm gold motes drifting across the frame |
| Moonlit jungle | fireflies that pulse on their own phase |
| Glacier | snow at two depths — a near, fast fall and a far, slow one |
| Lava cavern | embers rising out of the lake |
| Toxic swamp | acid-green motes, with the fog kept behind the terrain |
| Neon dusk | pink motes |
| Rosewreck shore | pale rose motes |
| Terracotta noon | warm motes over the town |
| Windmill meadow | light motes over the meadow |
| Starfall crater | star motes |
| Iron headframe | grey motes |

The repo has **no per-level particle system**. The scene contract is
`buildFar` / `buildMidStatic` / `buildLive` / `buildFrontStatic` /
`buildFrontLive` / `props`, and `buildLive` returns a static command list
— there is no hook for something that moves every frame.

So "the levels carry the mock's animation, particles and lighting" was
closed for the *first* version of the mock, where the particles lived
inside the live layer. The current mock keeps them separate, and they
need their own place in the stack.

## What the bead must fix

1. **The scene contract gains an air hook** — `buildAir({ theme,
   motionTime })` — that returns this level's particles.
2. **The renderer draws them** between the live layer and the front
   frame, which is where the mock-up draws them, and at the parallax the
   mock-up uses (some air is pinned to the frame, some drifts with the
   middle layer).
3. **The command vocabulary can carry them.** The scene system draws
   static geometry; a particle needs a position, a radius, a colour and
   an alpha that change every frame. Either a new command kind or a
   per-scene draw callback — either is fine, but the mechanism must be
   the repo's, not a bypass.
4. **Reduce motion stops them.** The mock-up's own rule: *"ambient loops
   and camera drift stop. Shots still fly."* A particle that keeps moving
   under reduce motion is a bug.
5. **The particles are seeded.** The simulation is deterministic and
   `shared/` has no `Math.random()`; the same seed must give the same
   particles every run, so a comparison against the mock-up is
   reproducible.
6. **The mock-up's `motes()` helper is the reference** for the count,
   the size range, the drift velocity and the alpha.

## Constraints

- **The art never feeds back into the simulation.** Particles are
  decoration; they cannot affect a shot, a hit or the terrain.
- **Scenery glows stay smaller and dimmer than player accents and
  shots** — a particle is never brighter than a shot.
- **The fight happens on parallax layer 3.** Particles are decoration on
  the other layers.
- **No glow.** A particle that wants to glow is painted as a disc, the
  way B58's rule says.

## Why this bead comes before the level beads

Eleven level beads each have a criterion that says "this level's air
matches the mock-up's". Without a home for the air, that criterion cannot
be met by any of them, and eleven lanes would each invent their own.
