# B90 — the six level themes paint the scene

**Lane:** art · **Tier:** 2 · **Depends on:** B89
**Scorecard:** `queue/scorecards/b90-the-six-level-themes-paint-the-scene-scorecard.md`
**Filed by:** Evo, 2026-12-29, from Kyle's silhouette pack (Discord `#mjolnir`).

## The gap

The pack's `level-themes.json` carries six looks — **Sunset dock**,
**Moonlit jungle**, **Glacier**, **Lava cavern**, **Toxic swamp**,
**Neon dusk** — and each one has a five-stop sky gradient, a sun, a hill
colour and, the part that matters to the characters, **the shadow colour**.
B89 makes the characters read the level's shadow colour; this bead gives
that colour a level to come from, and paints the sky it sits against.

Right now every level is the same dusk-and-amber sky from
`art/palette.json`, so a shadow colour would be the same on every map and
the design's best trick — the silhouette changing colour with the ground —
would never fire.

## What must be true

1. **The themes are art data.** The six themes land as generated art data
   (`art/src/themes/`, generated from `art/pack/roster-2026-12-29/level-themes.json`
   by a deterministic script — never hand-edited). Each theme carries the
   sky's five stops, the sun colour, the hills colour and the shadow colour.

2. **Every map has a theme.** The game's eleven maps each name one of the
   six themes (`shared/terrain.js`'s `MAPS` — the map list is the simulation's
   and stays authoritative; the theme is a per-map field). The default map
   gets a theme like all the others. No map is left without one.

3. **The scene is painted from the theme.** The battle scene draws the
   theme's sky gradient, its sun (or moon) disc, its hill silhouette and its
   shadow colour. The parallax layers read the theme of the map the match is
   on — not a hard-coded palette sky.

4. **Both players see the same theme.** The theme comes from the server's
   map, so two clients in one room are on one theme. A test asserts it: the
   theme the client paints is the theme the server's map names.

5. **The gradient is parsed, not guessed.** The pack's sky is a five-stop
   vertical gradient (`#8d6f8f,#e8805a 55%,#ffb054 79%,#b9472f 80%,#6e2420`).
   The renderer builds it from the stops; it does not hard-code six skies.

6. **The mobile's drop shadow reads the level.** B89's shadow colour is the
   current theme's shadow colour, and it changes with the map — proven by a
   test that switches maps and reads the colour the renderer used.

7. **Evidence.** One committed screenshot per theme (six), taken in a real
   browser against a live match on a map with that theme, and a committed
   contact sheet. The gate is green.

## Out of scope

- the characters themselves — B89 owns those;
- the projectiles — B92 owns those;
- new maps. The eleven maps stay; they gain a theme.

## Note

`art/palette.json`'s sky tokens are the **menu / UI** sky, not the battle
scene's. Do not delete them; the cut-paper design still uses them.
