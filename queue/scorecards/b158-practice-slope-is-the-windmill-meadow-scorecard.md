# B158 scorecard — Practice Slope is the windmill meadow

**Bead:** `queue/b158-practice-slope-is-the-windmill-meadow.md`
bead: B158

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the level's far, middle, live and front-frame layers are the mock-up's own drawing, ported into `art/src/scenes/windmill-meadow.js` — every element the mock draws for this level is present and placed where the mock puts it | | |
| 2 | the level's air (particles) matches the mock-up's `air` for this level in count, colour, drift and depth, and they stop under reduce motion | | |
| 3 | the level's sun is at the mock-up's own `[250, 160, 55]` — position and radius | | |
| 4 | the level's props are the mock-up's, each belongs to its own column and vanishes when that column is carved, and no scenery is solid | | |
| 5 | a headless-Chromium probe compares the game at this level's map (motion stopped, 1280x720) with this level's committed reference frame `docs/design/mockups/2027-01-01-level-mockups/level-9.png`: this level is the nearest of all eleven to its own reference frame, and the frame distance is inside B146's calibrated threshold; the side-by-side PNG is committed | | |
| 6 | the mock-up's four design notes for this level are recorded in this scorecard and in the scene's comment | | |
| 7 | nothing outside this level changes: no other theme, map, scorecard or bar membership moves | | |

**PR:**
**Merge sha:**
**Verdict:**

**Decisions taken**

- The mock-up is the design of record; `docs/design/mockups/20-level-scenes-reference.js`
  is the first version and is superseded by it (B145).
- The mock-up's radial-gradient `glow()` is ported as PAINTED light (B58's
  rule), the way the v1 mock-ups were.
