# B161 — the ground is the level's own

**Lane:** art · **Tier:** 2 · **Depends on:** B145, B146, B147, B148
**Scorecard:** `queue/scorecards/b161-the-ground-is-the-levels-own-scorecard.md`
**Filed by:** Evo, 2027-01-02, from the B163 loop health check, which found
that this bead was in the plan but had no brief — so the art lane was
waiting on something no lane could ever pick up.

## The gap

Five elements are drawn under the playfield, and four of them are the same
in every level:

| element | where | what it uses |
|---|---|---|
| `TERRAIN_DEPTH.far` | `client/render/terrain.js` | `fill.far` (`#5A3A5E`, mauve) |
| `TERRAIN_DEPTH.mid` | `client/render/terrain.js` | `fill.mid` (`#331F38`, mauve) |
| `TERRAIN_STRATA.upper` | `client/render/terrain.js` | `fill.mid` at 0.85 |
| `TERRAIN_STRATA.lower` | `client/render/terrain.js` | `fill.far` at 0.4 |
| `groundRim` | `client/render/terrain.js` | the level's `theme.shadow`, 2 px, 0.4 |

The first four are **global palette tokens**, so every level gets the same
mauve ridges and the same mauve strata under the playfield. The mock-up —
the design of record (B145) — has **none** of them. Its ground is exactly
two things:

- **one flat body**, filled `#140806` — the repo's own `fill.near`, so the
  body already matches the mock-up exactly; and
- **one rim**, the level's own `th.shadow`, `lineWidth 2`, `globalAlpha .4`,
  along the surface polyline — which is exactly `groundRim`.

The mock-up has **no strata anywhere**. And the level's own ground SHAPES
and COLOURS are not missing art — they are already in the repo, in each
level's own **middle layer** (`art/src/scenes/<theme>.js`, `buildMidStatic`):
sunset dock's quay band in the level's colours, glacier's ice shelf, and so
on. Those are the ridges the mock-up draws, at the mock-up's parallax.

So the mauve bands are not the ground. They are a **duplicate** of the
level's own middle layer, painted in the wrong colours, in the wrong place,
underneath the real thing.

## What the bead must fix

1. **Delete the four global-token ground items.** `TERRAIN_DEPTH`,
   `TERRAIN_STRATA`, `terrainDepthPath`, `terrainStrataPath`, their `depth`
   and `strata` members in `terrainRender`, and the two depth fills and the
   strata loop in `client/render/canvas2d.js`.
2. **Keep what already matches the mock-up**: the flat `fill.near` body, the
   `groundRim` (2 px, 0.4, `theme.shadow`), `terrain-rim` and
   `terrain-bounce`.
3. **The ground must differ between levels.** With two themes in
   `state.theme`, `ground-rim`'s stroke equals that theme's `shadow`, and
   the two frames' ground colours differ.
4. **The level's own ground colour must be present**, carried by the
   level's own layer-2 ground command — not by a palette token.
5. **No new colour anywhere.** `art/palette.json` is unchanged and no hex
   literal appears in `client/render/terrain.js` or `canvas2d.js` (B69.3).
6. **The existing art-lane ground assertions are updated in the same
   change** — `tests/b69-drawn-battlefield.test.mjs` and
   `tests/browser/b69_probe.py` assert `terrain-far`/`terrain-mid`/strata
   exist and that `resolve("fill.far")` is under the playfield, and
   `tests/b88-mobiles-readable.test.mjs` compares luma against
   `fill.far`/`fill.mid`. All of those now assert the opposite of what they
   asserted, and must be rewritten to the level's own ground.
7. **Visual proof against the design of record** — `tests/browser/
   b146_compare.py --level N`: the level is nearest its own mock-up, the
   frame distance is inside B146's calibrated threshold (18.44), and the
   side-by-side PNG is committed to `docs/playtest/`.
8. **Measured pixels, no mauve.** A browser probe samples the canvas
   between the horizon and the terrain surface: the colour there is not the
   old mauve blend and is the level's own layer colour.

## Constraints

- **The mock-up is the design of record** (B145). `docs/design/2026-12-29-ui-mockups.md` and the v1 `20-level-scenes-reference.js` are
  superseded by `2027-01-01-level-mockups.html`.
- **The interim state is FORCED by the dependency graph, and must be
  measured and recorded.** The level's own ground lives in the level's own
  scene, and the scenes are ported by B150–B160, which depend on THIS bead.
  So this bead lands first, and the five themes that have no scene yet
  (of eleven) will show the flat near-black ground until their scene
  beads land. That is not a choice to be made here — it is what the
  dependency order produces — so the scorecard must MEASURE it and say so
  plainly rather than let it read as a finished look.
- **B148 lands first** (it is a dependency): until each map is assigned its
  own theme, the ground cannot be "the level's own" for the levels that
  still carry the pre-swap theme.
- **Two adjacent elements are out of scope**: the lit-side `terrain-rim`
  and the `terrain-bounce` `fill.haze` stroke have no mock-up counterpart
  either. They are left alone here and are to be filed as their own bead.
