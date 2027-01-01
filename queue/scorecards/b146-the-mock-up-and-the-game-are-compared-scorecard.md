# B146 scorecard — the mock-up and the game are compared

**Bead:** `queue/b146-the-mock-up-and-the-game-are-compared.md`
bead: B146

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | a headless-Chromium probe renders the mock-up at `#level-N` in reduced motion and the game at that level's map in reduced motion, both captured at 1280x720 | | |
| 2 | the harness computes the identity matrix — every level's distance to all eleven mock-up frames — and a level must be nearest to its own mock-up | | |
| 3 | the harness computes the frame distance and the sky-band row medians against the mock-up, reading the mock-up off the image rather than from hard-coded colours | | |
| 4 | the frame-distance threshold is calibrated from the first level that lands, recorded in that level's scorecard, and met by every later level | | |
| 5 | each comparison writes a side-by-side PNG (mock-up left, game right) to `docs/playtest/` and prints numbers a human can read | | |
| 6 | the harness FAILS when Chromium cannot launch — it never skips silently | | |
| 7 | the comparison runs as a test in the local gate, and a red comparison names the level and how far off it is | | |

**PR:**
**Merge sha:**
**Verdict:**

**Decisions taken**

- The identity matrix is the primary criterion; the frame-distance
  threshold is secondary and is calibrated by the first level that lands,
  so no threshold is invented up front.
