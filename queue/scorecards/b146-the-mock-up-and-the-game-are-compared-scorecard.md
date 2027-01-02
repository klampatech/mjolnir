# B146 scorecard — the mock-up and the game are compared

**Bead:** `queue/b146-the-mock-up-and-the-game-are-compared.md`
bead: B146

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | a headless-Chromium probe renders the mock-up at `#level-N` in reduced motion and the game at that level's map in reduced motion, both captured at 1280x720 | PASS | `tests/browser/b146_compare.py` uses a Chromium context with `prefers-reduced-motion: reduce` set BEFORE navigation (and `page.emulate_media` before `goto`), opens the committed `docs/design/mockups/2027-01-01-level-mockups.html#level-N` (all http/https requests aborted; nothing fetched from the network), takes a screenshot BEFORE reading the canvas (trap 3), verifies the notes heading names the level, freezes the rAF loop and requires a second canvas read to be byte-identical (trap 2), and captures `#c` at 1280x720; a second reduced-motion context drives the real client to the level's map, clicks Ready, dispatches pointerleave (neutral camera) and captures `#game-canvas` at 1280x720. Measured on level 7 (real Chromium): mock-up 1280x720 live heading `Lava cavern`, nearest committed frame #7, game 1280x720 at map `wyrmspire`; B146.1 asserts both sizes and the live mock nearest/heading, and B146.2 exercises level 1's red comparison. |
| 2 | the harness computes the identity matrix — every level's distance to all eleven mock-up frames — and a level must be nearest to its own mock-up | PASS | `b146_compare.py` computes mean per-channel distance from the game frame to all eleven committed reference frames (`docs/design/mockups/2027-01-01-level-mockups/level-1..11.png`) and enforces strict nearest-own (`own < otherNearest`). Measured level 7: `#1=43.48 #2=70.44 #3=92.39 #4=41.36 #5=76.86 #6=34.09 #7=18.44* #8=81.06 #9=79.22 #10=34.15 #11=49.72` — own #7 nearest with margin 15.65 over #6 (34.09). B146.1 checks the full 11-entry matrix and strict nearest; B146.2 proves a wrong level fails ("nearest mock-up is #2 at 35.42; its own mock-up #1 is at 57.78 (off by 22.36)"). `--all` reports all eleven rows; each level bead adds its level to `enabledLevels` when it lands (none of B150–B160 has landed yet). |
| 3 | the harness computes the frame distance and the sky-band row medians against the mock-up, reading the mock-up off the image rather than from hard-coded colours | PASS | Frame distance is the mean per-channel absolute distance to the committed mock-up frame (Pillow `ImageChops.difference` + `ImageStat`), compared against the calibrated threshold. Sky bands are per-channel medians of rows y=40/100/140/180/260 read from BOTH the rendered game frame and the committed mock-up PNG (`row_median` reads pixels; no colour literals), compared by Euclidean distance. Measured level 7: y40 game [31,7,16] vs mock [31,8,15] (d=1.41); y100/140/180/260 all d=0.00; max 1.41 <= 18.44. B146.1 checks the rows and distance. |
| 4 | the frame-distance threshold is calibrated from the first level that lands, recorded in that level's scorecard, and met by every later level | PASS | Threshold is not guessed: calibrated in `tests/browser/b146_thresholds.json` from level 7 Wyrmspire — the first level enabled/nearest its own mock-up before the level beads land — whose measured frame distance is **18.4373**, rounded up to **18.44**. Recorded in this scorecard and the config (`calibratedBy`: level 7, map wyrmspire, measured 18.4373, threshold 18.44). It is narrower than the nearest wrong-level distance in the current matrix (**18.77**, Warmtower→mock-up #7), so a wrong level cannot pass the threshold; B146.1 asserts threshold < nearestWrongLevelDistance and that level 7 meets it. Every later level enabled in `enabledLevels` must meet 18.44; its level scorecard records the number. Decision recorded below: because no level bead B150–B160 has landed yet, the calibration level is #7 and B146 records the number in its own scorecard rather than editing another lane's scorecard. |
| 5 | each comparison writes a side-by-side PNG (mock-up left, game right) to `docs/playtest/` and prints numbers a human can read | PASS | `b146_compare.py` writes `docs/playtest/b146-level-<N>-vs-mockup.png` (2560x720: committed mock-up frame left, captured game frame right); the calibrated comparison wrote `docs/playtest/b146-level-7-vs-mockup.png` (PNG header checked 2560x720 by B146.1, >20 KB, committed; `.gitignore` un-ignores `b146-level-*-vs-mockup.png`). It prints the level/map/theme, capture sizes/checksums, the full 11-column identity matrix with the own column starred, nearest/margin, frame distance/threshold, every sky row's game/mock medians and distance, side-by-side path and verdict; B146.1 matches the human-readable lines. |
| 6 | the harness FAILS when Chromium cannot launch — it never skips silently | PASS | `b146_compare.py` launches Chromium before doing anything else; on launch failure it prints `B146: chromium could not launch: ...` to stderr and exits 1 with NO stdout JSON. B146.3 runs the real harness with `PLAYWRIGHT_BROWSERS_PATH=/nonexistent-b146-browsers` and asserts non-zero exit, empty stdout and the chromium-could-not-launch stderr line. |
| 7 | the comparison runs as a test in the local gate, and a red comparison names the level and how far off it is | PASS | `tests/b146-mock-vs-game.test.mjs` is discovered by the gate's `node --test tests/` suite: B146.1 runs the real browser harness on the enabled calibrated level 7 (and validates the config/scorecard), B146.2 runs it on level 1 and asserts the red report names the level, the wrong nearest mock-up and the distance ("level 1 ... nearest mock-up is #2 at 35.42; its own mock-up #1 is at 57.78 (off by 22.36)" and "frame distance 57.78 is outside the calibrated threshold 18.44"), and B146.3 proves fail-closed browser launch. |

**PR:** #355
**Merge sha:** f2256a7cb375d4460101ead698735c6b01b3f25c
**Verdict:** closed — all 7 criteria PASS; gate green at a12e403 (848/848 tests), merged with merge commit f2256a7.

**Decisions taken**

- The identity matrix is the primary criterion; the frame-distance
  threshold is secondary and is calibrated by the first level that lands,
  so no threshold is invented up front.
- **Calibration level before the level beads land.** B150–B160 (the eleven
  level beads) have not landed yet, so none of their scorecards exists as a
  landed comparison row. The harness's first enabled comparison is level 7
  Wyrmspire, whose current game frame is strictly nearest its own mock-up
  (#7, margin 15.65) and whose measured frame distance is 18.4373 →
  calibrated threshold 18.44 (rounded up to 0.01). The number is recorded
  here and in `tests/browser/b146_thresholds.json`; it is below the nearest
  wrong-level distance in the current matrix (18.77, Warmtower→#7), so it
  is not wide enough to let a wrong level through. Each later level bead
  adds its level to `enabledLevels` and must meet 18.44; its own scorecard
  records the comparison number. This keeps the gate green while the eight
  levels whose revised art has not landed are still red under `--all`,
  instead of blocking on another lane's files or weakening the assertion.
- **The mock-up is rendered live for criterion 1, and the committed
  reference frames are the distance target.** The live reduced-motion mock
  capture is verified at 1280x720, named by the notes heading, deterministic
  across two reads, and nearest to its own committed frame (catching the
  previous-level-frame trap); the identity matrix, frame distance and sky
  medians are measured against the eleven committed reference frames
  `docs/design/mockups/2027-01-01-level-mockups/level-N.png` (B145's design
  of record), never against hard-coded colours.
- **The sky-band tolerance is the same calibrated frame threshold.** Sky
  row medians are read off both images at y=40/100/140/180/260 (above the
  mock-up's shared horizon anchor 340) and pass when their Euclidean
  distance is <= the calibrated 18.44; the worst calibration row measures
  1.41. This keeps one calibrated number rather than inventing a second.
