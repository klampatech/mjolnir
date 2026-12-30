# B90 scorecard — the six level themes paint the scene

**Bead:** `queue/b90-the-six-level-themes-paint-the-scene.md`
bead: B90
**Lane:** art · **Depends on:** B89

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the six themes are generated art data from `art/pack/roster-2026-12-29/level-themes.json` by a deterministic script, never hand-edited, and each carries the sky's five stops, the sun colour, the hills colour and the shadow colour | PASS | `art/src/themes/build.mjs` reads `art/pack/roster-2026-12-29/level-themes.json` and generates frozen `art/src/themes/<id>.js` + `index.js`; each theme carries the parsed five sky stops (`{offset,color}`), `sun`, `hills` and `shadow` from the pack. B90.1: twice-run byte-identical + committed files hash-match a fresh build (never hand-edited), values equal the pack, generator has no clock/random. |
| 2 | every one of the game's eleven maps names one of the six themes, and no map is left without one | PASS | `shared/terrain.js` `MAP_SOURCES` adds `theme` to all 11 maps: hollow/heros-shore= sunset-dock, harbour-town=moonlit-jungle, serenity/practice-slope=glacier, wyrmspire/warmtower=lava-cavern, deeproot/ironshaft=toxic-swamp, skyline/starfall=neon-dusk; default map hollow= sunset-dock. B90.2 asserts every map names a known theme, all six themes are used, none is missing. |
| 3 | the battle scene draws the theme's sky gradient, its sun disc, its hill silhouette and its shadow colour, and the parallax layers read the current map's theme rather than a hard-coded palette sky | PASS | `client/render/canvas2d.js` builds the layer-0 sky gradient from `theme.sky` stops, fills the sun disc with `theme.sun`, draws the `HILLS` silhouette on layer 1 with `theme.hills`, and paints the mobile drop shadow with `theme.shadow`; `buildLayerStack` carries the resolved theme, `client/app.js` resolves it from the map, and `art/src/stage-art.js` no longer carries a palette sky (`STAGE1_SKY`/stage.sky removed). B90.3 asserts per map: stops/offsets = theme, sun/hills/shadow fills = theme, hills on layer 1, stack theme = map theme, six distinct skies/suns/hills/shadows, and no hex literal or pack import in the renderer. |
| 4 | two clients in one room paint the same theme — the theme the client paints is the theme the server's map names | PASS | B90.4 starts a real `GameServer` on each of the 11 maps and sends the wire-validated `room:stage` (whose `mapId` is the protocol carrier; `turn:state` does not carry `mapId` over encode) + `turn:state` to two shells; both clients hold the server map and `buildRenderState`/`buildFrame` paint `MAP_BY_ID[mapId].theme` identically. B90.7 real browser: two clients per theme report the same `rendered.theme.id` and it equals the server map's theme. |
| 5 | the sky is built from the theme's five stops by parsing the gradient; six skies are not hard-coded | PASS | B90.5 compares the generator's `parseSky` output with an independent parse of every pack gradient string (five stops with offsets), mutates a temp pack sky to a new 5-stop gradient and proves the regenerated module carries the new stops, and paints a custom 5-stop theme through `buildFrame`; the renderer has no theme hex literals and no hard-coded six skies. |
| 6 | the mobile's drop shadow colour is the current theme's shadow colour and changes with the map, proven by a test that switches maps and reads the colour the renderer used | PASS | B90.6 switches maps on the renderer and reads the `mobile-shadow` commands: every map's shadow fill equals `MAP_BY_ID[map.id].theme`'s shadow (#ffd978 hollow → #ffffff serenity → #ff5a1f wyrmspire; six distinct shadows across the eleven maps), plus an explicit neon-dusk frame shadow #ff4fd8. B90.7 live probe also finds theme-shadow pixels in the chrome of each theme match. |
| 7 | six committed screenshots — one per theme, taken in a real browser against a live match — plus a committed contact sheet | PASS | Committed `docs/playtest/themes/{sunset-dock,moonlit-jungle,glacier,lava-cavern,toxic-swamp,neon-dusk}.png` (one 1280×720 screenshot per theme from `tests/browser/b90_probe.py`, six live two-client matches on maps naming each theme) plus `docs/playtest/themes/contact-sheet.png` (1920×720, 3×2 labelled). B90.7 runs the probe live (fail-closed Chromium, zero console errors) and checks every committed PNG's signature/size; verdicts appended to `docs/playtest/screenshot-verdicts.md`. |
| 8 | the gate is green | PASS | `./scripts/gate.sh` green at the branch head (572 tests incl. B90; table invariants, spec/layout checks, watchdog drift, law, syntax). |

**Decisions taken:** the map → theme pairing is fixed in `shared/terrain.js`
`MAP_SOURCES` (all six themes used; default map hollow = Sunset dock); the
client resolves the theme from the server's authoritative `room:stage.mapId`
(the wire protocol does not carry `mapId` on `turn:state`), so both clients in
a room paint one theme; the renderer reads the generated `art/src/themes/`
modules (never the raw pack) and builds the sky gradient from the parsed
five stops; the old hard-coded stage sky was removed from `art/src/stage-art.js`
while `art/palette.json`'s menu/UI sky tokens are kept per the brief; the
themed hills silhouette replaces the `far-ridge` command role; pinned tests
whose claim changed were updated in-commit (B34.4 excludes the themed sun disc
from the terrain-rim pixel scan; B45/B46/B58 unit + live claims now assert the
theme sky/sun/hills/shadow; B58's live probe checks the theme drop shadow
instead of the removed gold rim; B87.3's stale B87 anchor formula was updated
to B89's pack ground anchor (105,128)); `.gitignore` un-ignores
`docs/playtest/themes/*.png` so the six screenshots and contact sheet are
committed evidence.

**PR:** —
**Merge sha:** —
**Verdict:** —
