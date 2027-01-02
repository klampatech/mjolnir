# B161 scorecard — the ground is the level's own

**Bead:** `queue/b161-the-ground-is-the-levels-own.md`
bead: B161

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the four global-token ground items are gone: no `fill.far`/`fill.mid` under the playfield in `client/render/terrain.js` or in the playfield branch of `client/render/canvas2d.js` | | |
| 2 | what already matched the mock-up is kept: the flat `fill.near` body, the `groundRim` (2 px, 0.4, the level's `theme.shadow`), `terrain-rim` and `terrain-bounce` | | |
| 3 | the ground is no longer identical in every level: with two themes in `state.theme`, `ground-rim`'s stroke equals that theme's `shadow` and the two frames' ground colours differ | | |
| 4 | the level's own ground colour is present, carried by the level's own layer-2 ground command and not by a palette token | | |
| 5 | no new colour anywhere: `art/palette.json` is unchanged and no hex literal appears in `client/render/terrain.js` or `client/render/canvas2d.js` | | |
| 6 | the existing art-lane ground assertions are updated in the same change: `tests/b69-drawn-battlefield.test.mjs`, `tests/browser/b69_probe.py` and `tests/b88-mobiles-readable.test.mjs` now assert the level's own ground | | |
| 7 | visual proof against the design of record: `tests/browser/b146_compare.py` puts the level nearest its own mock-up, inside the calibrated threshold (18.44), and the side-by-side PNG is committed to `docs/playtest/` | | |
| 8 | measured pixels, no mauve: a browser probe samples the canvas between the horizon and the terrain surface, and the colour there is the level's own layer colour and not the old mauve blend | | |
| 9 | the interim state is measured and recorded: the five themes that have no scene yet show the flat near-black ground, and the scorecard says so plainly | | |

**PR:**
**Merge sha:**
**Verdict:**

**Decisions taken**

- The mock-up is the design of record (B145); the ground is its flat
  `#140806` body plus its 2 px, 0.4-alpha rim in the level's own shadow.
- The level's own ground SHAPES and COLOURS are not new art — they are
  already in each level's middle layer (`buildMidStatic`). The mauve bands
  were a duplicate of that layer, in the wrong colours, in the wrong place.
- The interim state for the five sceneless themes is forced by the
  dependency order (the scenes are ported by B150–B160, which depend on
  this bead), so it is measured and recorded rather than designed around.
- `terrain-rim` and `terrain-bounce` are left alone: they have no
  mock-up counterpart either, and folding them in would widen the bead.
