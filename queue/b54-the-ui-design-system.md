# B54 — the UI design system: the palette, the type, the components

**Lane:** art · **Tier:** 2 · **Depends on:** B02, B05, B45
**Scorecard:** `queue/scorecards/b54-the-ui-design-system-scorecard.md`

## Goal

Kyle, 2026-12-29, sending the new UI mockups: *"Attached is the new UI
design mocks. Obviously the actual character shapes / backgrounds of the
matches are going to vary based on what is chosen and we aren't locked into
the color scheme, but in general i think it's a great start."*

This is a **reskin**, not a rewrite. The design of record is
`docs/design/2026-12-29-ui-mockups.md` and the mockups under
`docs/design/mockups/`. The screen-by-screen work is B55, B56 and B57; this
bead builds the **system** they are made of, so each of those beads is a
translation rather than an invention.

## The design, in one page

- **Palette:** warm and beachy. `night #1c0d10` (silhouettes), `sand #ffe6c4`
  (text), `sun #f7bb3d` (primary action), `coral #c4161c` (commit action),
  `rim #ffd56a` (character light), `ember #ee7a2a` (panel edge), a
  dusk→plum→clay menu gradient, `sky #625d8c`, and two team name-plate
  colours.
- **Type:** **Rowdies** 700 for titles, section heads and buttons; **Figtree**
  500 for body, labels and chat at 16 px.
- **Panels are cut paper**: `night` at 93 %, a 3 px `ember` rule along the top,
  and ONE torn-paper `clip-path` polygon on every panel.
- **Three button kinds:** primary (`sun`), commit (`coral`), secondary.
- **Every menu sits on its own scene**: a rotating dusk gradient with a
  drifting icon pattern, and each screen has its own icon.
- **The inverted drop shadow** is the signature: a `rim`-coloured copy of a
  silhouette behind it, offset ~3 % toward the light, hard edge, no blur.

The exact hexes, sizes, polygons and timings are in the design document and
in the mockups' own markup — **read them; do not re-derive them from the
prose above.**

## What already exists — do not rebuild it

| Bead | What it owns | Where |
|---|---|---|
| B02 | the palette as data, published as CSS custom properties | `art/palette.json`, `art/src/palette.js`, `client/boot.js` |
| B05 | the UI kit — button, panel, value bar, tooltip, item slot, roster | `art/src/ui/` |
| B24/B34 | the renderer, the lighting, the rim | `client/render/` |
| B35/B36 | the accent as a detail of the model; the lighting that separates the shapes | `art/src/mobiles/` |
| — | the kit's stylesheet | `client/styles.css` |

## What is missing

1. **The new palette is not in `art/palette.json`.** It still carries the old
   dusk-and-amber values.
2. **The two typefaces are not wired.** The woff2 files are in
   `client/fonts/` with their OFL licences; nothing declares the `@font-face`
   rules and nothing uses them.
3. **There is no cut-paper panel.** The kit's panel is a rounded rectangle
   with a 2 px accent border.
4. **There is no menu background.** No gradient, no watermark pattern, no
   per-screen icon.
5. **There is no inverted drop shadow.** B35's accent and B36's rim are the
   old techniques in the old palette.
6. **The motion timings are not named.** The design gives every loop a
   duration, and the settings screen has a *Reduce motion* toggle that
   nothing honours.

## The acceptance bar

A screen built out of the kit looks like the mockup: the right colours, the
right type, the right torn edge, on the right background. Nothing about the
game's behaviour changes.

## Acceptance criteria — every one must PASS

1. **the palette is data, and it is the design's palette**:
   `art/palette.json` carries every token the design names (§3 of the design
   document) plus the extras the mockups use, and a test asserts each token's
   hex is exactly the design's hex — the design document's table and the
   palette must not drift
2. **a colour has one home**: `client/styles.css` and every `client/ui/*`
   module resolve their colours from the palette's CSS custom properties, and
   the existing scan (`tests/b40-complete-ui.test.mjs` B40.9) still finds
   **zero** literal hexes, `rgb()`/`rgba()`/`hsl()` colour functions in the
   UI modules
3. **the typefaces are wired and served**: `client/styles.css` declares the
   `@font-face` rules for **Rowdies** and **Figtree** against
   `/fonts/*.woff2`, and a test that fetches each declared `src` over the
   real server gets a 200 and a `font/woff2` body — a font that 404s is a
   FAIL, not a near-miss
4. **the type scale is the design's**: a test asserts the display family is
   Rowdies, the body family is Figtree, and that the design's sizes (110 /
   30 / 24 / 20 for the display face, 16 for the body) are named once, in one
   place, and used from there
5. **the panel is a cut-paper shape**: the kit's panel carries the design's
   torn `clip-path` polygon and its 3 px `ember` top rule, and a test asserts
   that **one** polygon constant is used everywhere — the shape is the
   language, not a per-panel decoration
6. **the three button kinds exist** in the kit — primary (`sun` on `night`
   text), commit (`coral` on `sand` text), secondary — and a test asserts
   each renders with the design's fill and ink
7. **the menu background is ONE system**: the kit exposes the rotating
   dusk→plum→clay gradient and the drifting icon pattern as one component
   that takes the screen's icon as an argument, and a test asserts all seven
   menu icons the design names (hammer, globe, chat, flag, hat, trophy, gear)
   are available and that the background is not implemented seven times
8. **the inverted drop shadow is a primitive**: a test asserts a mobile drawn
   with it puts a `rim`-coloured (`#ffd56a`) copy behind the black shape,
   offset about 3 % toward the light, with a hard edge and no blur — and that
   the offset mirrors when the character faces the other way
9. **the motion is named and it stops**: every timing the design names is a
   named constant, and a test asserts that with *Reduce motion* on — and
   under `prefers-reduced-motion: reduce` — **no** ambient loop runs
10. **the style bible is amended, not contradicted**:
    `docs/style-bible.md` records the new palette, the cut-paper panel
    language and the type, and keeps the rules that survive (silhouette
    first, light is painted, slow and cozy, and §7's "not a Thor/Norse
    thunder theme" — which the design's own hammer watermark raises; see the
    design document §12)
11. **the layout still holds**: B40's layout invariants still pass (1024 px
    minimum, 1280 px breakpoint, 1920 px maximum, no horizontal scroll) and
    the new panel and background do not change any screen's box model
12. **the gate is green**

## Files (the ownership boundary)

- `art/palette.json`, `art/src/palette.js` — the palette as data
- `art/src/ui/` — the kit: the panel, the buttons, the background, the
  inverted drop shadow
- `client/styles.css` — the stylesheet (the type scale, the panel rules)
- `client/fonts/` — the woff2 files and their licences (already committed)
- `docs/style-bible.md` — the style bible
- `tests/` — this bead's own tests

**Not this bead's:** `client/ui/*.js` (the screens — B55/B56/B57),
`client/render/` (the scene — B57), `server/`, `shared/`, any measured rule.

## Out of scope

- The screens themselves: B55, B56, B57.
- The audio suggestions in the design — they are suggestions, and B07's audio
  pass stands.
- The battle scene's own background — B57's.
- Any change to the rules, the physics or the server.

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app@users.noreply.github.com>
