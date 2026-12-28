# B36 — the lighting separates the shapes from the background

**Lane:** art · **Tier:** 1 · **Depends on:** B34, B35
**Scorecard:** `queue/scorecards/b36-the-lighting-separates-the-shapes-scorecard.md`

## Goal

Kyle, on the art as it stands: *"I think this is where the lighting will
come into play. Setting apart the shapes from the background. Lean into how
the donkey Kong silhouette stages handle it."*

**Today the mobiles and the terrain are the same colour** — both `near`,
`#120C16`. A mobile standing on the ground in front of a distant mountain
is one blob with a small coloured dot on it. Against the sky it reads; it
is only the sky that saves it.

The reference stages separate their characters from their backgrounds with
**value and light**, never with outline detail. Where the background is
bright, a dark silhouette reads by contrast. Where the background is dark,
the separation comes from **the lit edge** — and that is the tool this game
has not been using.

So: **every silhouette gets a rim light on its lit edge**, in the key
light's colour. The mobile's own outline lights up, the terrain's ridge
lights up, and a near-black shape standing on near-black ground becomes
two shapes again.

The style bible now says this plainly (style-bible §3.3, as of this bead):
**the lighting separates, the splash identifies.** Two jobs, two
mechanisms, never confused — the splash says *whose*, the rim says *where
this ends*.

## The rule that changes with this bead

**THE RIM CARRIES THE LIGHT, NEVER A SEAT COLOUR.** The rim takes the key
light's colour — warm `neutral` `#FFD166` in clear weather, cool
`#5A4A6A` under overcast, storm and eclipse — on the **lit side only**.

The renderer currently strokes the terrain rim in the **seat colour** of
whoever is nearest (`terrainRender(heights, lighting, seatColor)`), and
the style bible used to say both "the seat colour of whoever is closest"
*and* "the rim only carries light" two lines apart. Those cannot both be
true. **The light is the truth**, and it is also better: a rim that
changes hue with the players is not light, it is a label, and a label on
the landscape stops the player reading the landscape.

This bead depends on **B34**, which fixes the rim's lit side and the
mobile's position — without those two, a rim has nothing to sit on.

## Files (the ownership boundary)

- `client/render/canvas2d.js`
- `client/render/lighting.js`
- `client/render/terrain.js`
- `tests/b24-renderer.test.mjs` (or a sibling)

## What already exists — do not rebuild it

- `client/render/lighting.js` — the key light and the cool fill, with
  `lighting.key.vector` (the x component is what decides the lit side).
- `client/render/terrain.js` — `terrainRender(heights, lighting, seatColor)`
  returns the body, the rim and the haze bounce. The rim's `side` is
  already computed from the key light.
- The key light's colours are already in the renderer: warm `#FFD166` in
  clear weather, cool `#5A4A6A` under overcast/storm/eclipse.
- `style-bible.md` §3.3 has the table: splash = identity, rim = separation.

## Acceptance criteria — every one must PASS

1. the mobile silhouette carries a rim light: a test renders a mobile and
   asserts that the pixels along its **lit** edge are the key light's
   colour — and that the pixels along its **unlit** edge are not
2. the rim's colour is the LIGHT, not a seat: a test asserts the rim's
   pixels are `#FFD166` in clear weather and the cool colour under
   overcast, and that they are **none** of the eight seat colours. The
   terrain rim stops taking the seat colour of whoever is nearest
3. the terrain rim is on the lit side only: the rim's pixels exist on the
   lit side of the surface and **not** on the unlit side
4. a near-black shape on near-black ground is still two shapes: the test
   renders a mobile standing against terrain of the **same** fill and
   asserts the two are distinguishable — ink of a different colour along
   the mobile's edge, so the blob is split. This is the criterion that
   states the point of the whole bead
5. the rim does not bleed into the splash: the splash stays a flat fill
   with its 1–2 px keyline, with no rim light of its own and no glow —
   the rim is on the silhouette's edge, not on the identity colour
6. **MANUAL** — a frame is rendered with the rim light on, and a human
   judges: the mobile reads as a shape standing on the ground, and a
   mobile in front of a dark mountain is no longer a blob
7. the existing renderer tests still pass and the gate is green

**Gate:** `./scripts/gate.sh` — and any new test file must be part of the
suite the gate runs.
