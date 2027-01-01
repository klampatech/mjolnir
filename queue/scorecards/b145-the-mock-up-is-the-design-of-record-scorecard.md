# B145 scorecard — the mock-up is the design of record

**Bead:** `queue/b145-the-mock-up-is-the-design-of-record.md`
bead: B145

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `docs/design/mockups/2027-01-01-level-mockups.html` is committed and is the design of record for the levels, **with the eleven reference frames** at `docs/design/mockups/2027-01-01-level-mockups/level-N.png`, captured from the mock-up at 1280x720 with motion stopped | | |
| 2 | `docs/design/mockups/20-level-scenes-reference.js` is marked as the first version, superseded by the HTML | | |
| 3 | `docs/design/2027-01-01-level-mockups.md` carries the eleven maps, eleven levels, eleven themes, with each level's mock `#level-N` hash | | |
| 4 | the design doc carries the mock-up's own rules: layer stack and parallax shares, depth-of-field ratios, ground orientation, contrast, destructible ground, front frame, character light, colour budget, reduce motion, and what the mock-up does not design | | |
| 5 | the design doc carries the mock-up's handoff list: the five new palettes, the map-to-theme reassignment, the per-level functions to port, the seeds and draw order, and the instruction to update the tests that expect six themes | | |
| 6 | nothing outside the docs changed: no theme, map, renderer or test moved | | |

**PR:**
**Merge sha:**
**Verdict:**

**Decisions taken**

- The HTML is the design of record; the old `.js` reference stays as the
  v1 the first six scenes were ported from, marked superseded.
