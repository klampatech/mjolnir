# B147 scorecard — the five new palettes

**Bead:** `queue/b147-the-five-new-palettes.md`
bead: B147

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the five palettes are in `art/pack/roster-2026-12-29/level-themes.json` with `level`, `shadow`, `sky`, `sun`, `hills`, `shadowOffset` and `wardenBeam` | PASS | `art/pack/roster-2026-12-29/level-themes.json` carries 11 entries; the five new ones (Rosewreck shore, Terracotta noon, Windmill meadow, Starfall crater, Iron headframe) each carry exactly `level`, `shadow`, `sky`, `sun`, `hills`, `shadowOffset`, `wardenBeam` with the brief's values; `tests/b147-five-new-palettes.test.mjs` B147.1 asserts each field and the exact key set. |
| 2 | `art/src/themes/build.mjs` was run and the five generated themes are in `art/src/themes/` | PASS | `node art/src/themes/build.mjs` emits 12 files (11 theme modules + index.js); the five new modules `art/src/themes/rosewreck-shore.js`, `terracotta-noon.js`, `windmill-meadow.js`, `starfall-crater.js`, `iron-headframe.js` exist and `THEMES`/`THEME_BY_ID`/`THEME_BY_NAME` resolve them (B147.2 + fresh-build byte-identity in B147.6). |
| 3 | `shadowOffset` is `[2.5, -2.5]` for all five, the offset the mock-up draws every mobile's drop shadow with | PASS | All five pack entries and generated themes carry `shadowOffset: [2.5, -2.5]` (B147.3, and the mock-up HTML uses the same offset). |
| 4 | each `hills` is a colour the mock-up uses for that level's ground band: `#a8607e`, `#b9604c`, `#79b9a4`, `#222b5c`, `#606c74` | PASS | Generated `hills`: rosewreck-shore `#a8607e`, terracotta-noon `#b9604c`, windmill-meadow `#79b9a4`, starfall-crater `#222b5c`, iron-headframe `#606c74`; B147.4 asserts each value and that the colour string is painted by the mock-up HTML. |
| 5 | each `wardenBeam` is the mock-up's `BEAM` colour for that level: `#ff7f9a`, `#ffb45a`, `#fff27a`, `#a9b8ff`, `#ff4a3d` | PASS | Generated `wardenBeam`: `#ff7f9a`, `#ffb45a`, `#fff27a`, `#a9b8ff`, `#ff4a3d`; B147.5 parses the mock-up's `BEAM` array plus `BEAM.push` out of `2027-01-01-level-mockups.html` and asserts the five new colours equal them (the three where BEAM disagrees with shadow take BEAM). |
| 6 | the pack is still the source and every theme is still generated from it | PASS | The pack is the source: B147.6 runs `build.mjs --src` into two temp dirs, asserts twice-run SHA-256 identity and that every committed module equals the fresh output, and mutates the new Iron headframe `hills` in a temp pack to prove the generated module follows the pack. B90.1 stays green too. |
| 7 | the six existing themes are unchanged — a byte-for-byte comparison of their generated output before and after | PASS | B147.7 pins the SHA-256 of the six existing generated theme modules to their pre-B147 bytes (`sunset-dock.js` 64f2b48a…, `moonlit-jungle.js` 3655e07e…, `glacier.js` 57810fc5…, `lava-cavern.js` ea87b1a3…, `toxic-swamp.js` 76cdd4f5…, `neon-dusk.js` 4c20a09a…) and all six pass unchanged. |
| 8 | the tests that expected six themes now expect eleven | PASS | Tests updated from six themes to eleven: `tests/b90-level-themes.test.mjs` (B90.1 11 pack/theme modules + 12 files; B90.2/B90.3/B90.6 mapped-theme set; B90.7 per mapped theme), `tests/browser/b90_probe.py` exposes the themes and filters to mapped ones until B148, `tests/b104-baked-layers-depth.test.mjs` B104.10 expects 11 themes/6 scenes, `tests/b118`–`b123` theme-id lists include the five new ids, `tests/b124-warden.test.mjs` B124.1/B124.2 expect 11 pack entries + the five new beam colours with six existing dressings, `tests/b58-battle-scene.test.mjs` B58.9 compares painted skies to mapped themes. New `tests/b147-five-new-palettes.test.mjs` runs 8/8 PASS. |

**PR:** #361
**Merge sha:** 85100c5f95aa9ccde8061aed02b77dcdc3850fd6
**Verdict:** closed — all 8 criteria PASS; gate green at c7fc3d2 (861/861 tests), merged with merge commit 85100c5.

**Decisions taken**

- The mock-up's `BEAM` array wins over its own `wardenBeam: shadow` push: `BEAM` is what the mock-up renders, and the handoff names it as the source.
- The five new themes are not in the v1 mockup reference, so `build.mjs` takes their sun discs from the newest `docs/design/mockups/2027-01-01-level-mockups.html` final scene suns (`NEW_MOCKUP_SUN_DISCS`): rosewreck `[620,480,80]`, terracotta `[960,210,105]` (the v4 far-layer painted disc; `L.sun` is r=0), windmill `[250,160,55]`, starfall `[300,180,90]` (the v4 painted crescent; `L.sun` is r=0), iron `[700,190,50]`. This keeps every generated theme complete for B144's renderer without adding a pack field the brief does not name.
- The maps still name the six existing themes until B148 (infra) reassigns them; B90.2/B90.3/B90.6/B90.7/B58.9 therefore assert each *mapped* theme paints its own values rather than requiring all 11 to be mapped now, while B90.1/B147 assert the pack and generated module set is eleven.
