# B145 scorecard — the mock-up is the design of record

**Bead:** `queue/b145-the-mock-up-is-the-design-of-record.md`
bead: B145

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `docs/design/mockups/2027-01-01-level-mockups.html` is committed and is the design of record for the levels, **with the eleven reference frames** at `docs/design/mockups/2027-01-01-level-mockups/level-N.png`, captured from the mock-up at 1280x720 with motion stopped | PASS | PR #351 — the mock and all eleven frames are in the tree; the frames are eleven distinct images, and `level-9.png` was read back and confirmed to be the drawn Windmill meadow (banded sun, three windmills, the oak bough, four mobiles, the Warden) |
| 2 | `docs/design/mockups/20-level-scenes-reference.js` is marked as the first version, superseded by the HTML | PASS | PR #351 — the file's header now says SUPERSEDED, names the HTML as the design of record, and lists the differences that matter |
| 3 | `docs/design/2027-01-01-level-mockups.md` carries the eleven maps, eleven levels, eleven themes, with each level's mock `#level-N` hash | PASS | PR #351 — the doc's table has eleven rows; the map-to-theme assignment was read out of the mock-up's own handoff list and cross-checked against the mock-up's level picker |
| 4 | the design doc carries the mock-up's own rules: layer stack and parallax shares, depth-of-field ratios, ground orientation, contrast, destructible ground, front frame, character light, colour budget, reduce motion, and what the mock-up does not design | PASS | PR #351 — the doc transcribes them, and each was checked against the repo (the parallax shares and the depth-of-field ratios are already what `client/render/parallax.js` and the bakes use; the tilt is `shared/tilt.js`, B102) |
| 5 | the design doc carries the mock-up's handoff list: the five new palettes, the map-to-theme reassignment, the per-level functions to port, the seeds and draw order, and the instruction to update the tests that expect six themes | PASS | PR #351 — the doc carries all five handoff items |
| 6 | nothing outside the docs changed: no theme, map, renderer or test moved | PASS | PR #351 — `git diff --stat dc80e9e^ dc80e9e -- client/ art/ server/ shared/ tests/` is empty |

**PR:** #351
**Merge sha:** dc80e9e0564bb17ecd6fe38eff5e8d95f6d1df74
**Verdict:** closed — merged with the gate green at 6539b48 (local-CI marker written 2027-01-01T17:12:00-06:00); merge commit dc80e9e.

**Decisions taken**

- The HTML is the design of record; the old `.js` reference stays as the
  v1 the first six scenes were ported from, marked superseded.
