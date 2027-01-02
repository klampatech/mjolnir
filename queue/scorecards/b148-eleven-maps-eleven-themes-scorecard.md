# B148 scorecard — eleven maps, eleven themes

**Bead:** `queue/b148-eleven-maps-eleven-themes.md`
bead: B148

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `shared/terrain.js` carries the mock-up's map-to-theme assignment exactly, including the Hollow and Harbour Town swap | PASS | `shared/terrain.js` `MAP_SOURCES` carries the mock-up's exact eleven-map assignment — Hollow `moonlit-jungle`, Harbour Town `sunset-dock`, Serenity `glacier`, Skyline `neon-dusk`, Hero's Shore `rosewreck-shore`, Deeproot `toxic-swamp`, Wyrmspire `lava-cavern`, Warmtower `terracotta-noon`, Practice Slope `windmill-meadow`, Starfall `starfall-crater`, Ironshaft `iron-headframe` — including the Hollow/Harbour Town swap. `tests/b148-eleven-maps-eleven-themes.test.mjs` B148.1 compares the whole map→theme object and asserts one distinct theme per map. |
| 2 | every map resolves to a theme that exists, and the fallback path still works for a theme that does not | PASS | B148.2 asserts `themeFor(map.theme)` is non-null and equals the map's theme for all eleven maps and `buildRenderState({mapId})`/`buildFrame` resolve it; the fallback path is exercised separately (`themeFor("no-such-theme") === null`, a frame with an unknown theme paints `DEFAULT_THEME`/`sunset-dock`, an unknown map falls back to `DEFAULT_MAP`/Hollow) and no map needs it. |
| 3 | nothing counts six themes any more — every table, test, switch and generated module that assumed six now handles eleven | PASS | `art/src/themes/build.mjs` emits eleven theme modules (`generated 11 theme modules`), `THEMES`/`THEME_BY_ID` carry eleven, `art/src/scenes/index.js` `LEVEL_SCENES` carries eleven slots (`SCENES` twelve with the Warden), and `build.mjs` resolves the old six reference suns by reference level order instead of the now-reassigned `maps:` grouping. Tests updated: B90.1/B90.2/B90.3/B90.6/B90.7 (all eleven live themes, 4×3 contact sheet), B104.10, B118.1, B119.1, B120.1–B123.1, B149.1/B149.2, B58.9, B146.2, and the browser probes. B148.3 runs a fresh generator build and asserts 11 modules/imports. |
| 4 | the scene registry has a slot for the five new themes and does not silently fall back to the sunset dock for them | PASS | `art/src/scenes/index.js` registers the five new scene slots (`rosewreck-shore.js`, `terracotta-noon.js`, `windmill-meadow.js`, `starfall-crater.js`, `iron-headframe.js` via `slot.js`): each has `id`/`theme` equal to its theme id, `kind: "level"`, `solid: false`, `artPending: true`, the B90 hills silhouette in the theme's own `hills` colour, and the B149 air particles. `sceneFor(id)` returns the theme's own slot, never the sunset dock; B148.4 asserts this for all five and that the frame for each map carries its own slot with no dock/crane fallback commands. No new level art is added — the level beads (B150–B160) fill the builders. |
| 5 | the theme the client resolves from the server's map matches the map's assignment end to end | PASS | B148.5 renders the room screen's map picker and asserts every picker option's `data-theme` equals `MAPS[].theme`, then runs the real server → `room:stage` wire → client shell → `buildRenderState` → `buildFrame` path for all eleven maps and asserts the frame's `theme` and `scene` equal the map's assigned theme. `client/boot.js` also carries `data-stage-theme` on the stage screen. B90.7's live two-client run now covers all eleven themes, one per map. |
| 6 | no map id, name, seed or terrain profile changed, and no bar membership changed | PASS | B148.6 pins every map's id, name, mapIndex, seed and SHA-256 of the generated height profile to its pre-B148 value (`MAPS` seeds/heights unchanged); this bead edits only the `theme` field and its comment in `shared/terrain.js`. No playtest-matrix row, bar-watch list or other lane's file is touched (B148.6 checks P40/P53 remain in the matrix). |

**PR:** #370
**Merge sha:** dfbfc9ae4d811b155543da30cdcf69801fc0a00e
**Verdict:** closed — all 6 criteria PASS; gate green at d546b9d (884/884 tests); merged with merge commit dfbfc9a (PR #370).

**Decisions taken**

- The mock-up's assignment wins over the repo's, including the Hollow and
  Harbour Town swap: the mock-up's Harbour Town is the sunset dock and
  Hollow is the moonlit jungle.
- **The five new scenes are registry slots, not new art** (`artPending: true`):
  each owns its theme id, draws only the shared hills ridge in its own
  `hills` colour plus the B149 air, and leaves the mock-up's far/mid/live/
  front art to its level bead (B150–B160). This keeps the resolver from
  falling back to the sunset dock without painting uncommissioned art.
- **`build.mjs` maps the old six reference suns by reference level order**,
  not by their `maps:` strings: B148 reassigns those maps, so the old
  grouping no longer identifies the six original themes. The five new
  themes keep their `NEW_MOCKUP_SUN_DISCS` values.
- **The live B90 evidence now covers all eleven themes** (`docs/playtest/
  themes/<theme>.png` + a 4×3 2560×1080 contact sheet): the new themes'
  frames show the theme sky/sun/hills/air and terrain; their detailed level
  art is the level beads' work.
- **B146's red example is still level 1, for the frame distance**: after B148
  Hollow names Moonlit jungle so level 1's own mock-up is nearest, but its
  frame distance (24.55) is outside the calibrated threshold (18.44) until
  B150 lands the revised art; B146.2 asserts the red reason honestly.
