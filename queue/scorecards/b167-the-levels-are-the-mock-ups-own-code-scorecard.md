# B167 scorecard — the levels are the mock-up's own code

**Bead:** `queue/b167-the-levels-are-the-mock-ups-own-code.md`
bead: B167
**Lane:** art · **Depends on:** B145, B146

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the committed runtime IS the mock-up: the extractor's `--check` mode passes, and a test runs it | PASS | `tests/mock-scene.test.mjs` test 1 runs `node tools/extract-mock-scene.mjs --check` and asserts exit 0 — "mock-scene: the runtime matches the mock-up". The extractor copies the mock-up's theme table, helpers, level table and V2/V3/V4 revisions verbatim out of `docs/design/mockups/2027-01-01-level-mockups.html`. |
| 2 | all eleven levels render through the mock-up's own code, and the frame says which mock level it draws | PASS | `tests/mock-scene.test.mjs` tests 2–4: the runtime carries 11 levels and 11 themes, every level has `far`/`mid`/`live`/`front` and its own sun; `MOCK_ORDER` maps the maps to the mock-up's own display order (Hollow → the mock-up's level 1); `buildFrame({stage:"hollow"}).mockLevelIndex === 1`. |
| 3 | no hard band: the game's sharpest row-to-row edge is at most the mock-up's own, and never a 24–95 jump at row 339/340 | PASS | Measured on captures of all eleven levels against `docs/design/mockups/2027-01-01-level-mockups/level-N.png`: the game's sharpest edge is now 1–3 per channel (level 11: 18, the same row and the same magnitude as the mock-up's own 18), where before it was **24–95 at row 339/340 in every level** (the four flat `fill.haze` `#FFC24B` bands plus each scene's own opaque backdrop rect with a hard top edge at the same y). |
| 4 | the background is as crisp as the mock-up's: the mean horizontal gradient ratio is at least 0.70 in every level | PASS | The ratio (game ÷ mock-up) measured on the same captures: 0.763, 0.811, 0.711, 0.802, 0.900, 0.761, 0.802, 0.879, 0.865, 0.858, 0.839 — all at or above 0.70, against 0.255–0.812 before. The mock-up's own bake divisors (⅓, ½, ⅓) are used verbatim. |
| 5 | the frame distance is measured and published for all eleven levels, with the side-by-side PNGs | PASS | The mean per-channel distance to the mock-up's own reference frame, measured on the captures: hollow 13.92, harbour-town 16.89, serenity 20.26, skyline 18.23, heros-shore 40.26, deeproot 9.58, wyrmspire 7.58, warmtower 24.50, practice-slope 22.61, starfall 12.39, ironshaft 22.53. The capture harness is `tests/browser/b146_compare.py` (the repo's own), run with a scratch `--out-dir`. |
| 6 | the mock-up can change without the game drifting: the extractor is the only way the runtime changes, and the check is in the gate | PASS | `art/src/scenes/mock/runtime.js` is marked GENERATED and carries the regenerate command in its header; `tools/extract-mock-scene.mjs --check` is exercised by the gate's unit suite (`tests/mock-scene.test.mjs`). |

**PR:**
**Merge sha:**
**Verdict:**

**Decisions taken**

- **The game runs the mock-up's code; it does not describe it again.** The
  previous approach re-implemented every level by hand, which is why the
  animation, the particles, the parallax and the depth never arrived: they
  were not ported, they were approximated.
- **The style bible's four haze bands are gone from the level path.** The
  mock-up has one soft sun-coloured wash behind the terrain; the four flat
  bands were the amber edge at row 340 in every level. The mock-up wins —
  it is the design of record.
- **The mock-up's own bakes are used** (far ⅓, middle ½, front ⅓) — the
  softness is in the design, and the game's canvas path used to make it
  worse by blitting the upscale with smoothing off.
- **The game's scene modules stay as the fallback**, so a failure in the
  mock-up's code degrades to the old path instead of a broken frame.
