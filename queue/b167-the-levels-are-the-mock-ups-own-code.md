# B167 — the levels are the mock-up's own code

**Lane:** art · **Tier:** 1 · **Depends on:** B145, B146
**Scorecard:** `queue/scorecards/b167-the-levels-are-the-mock-ups-own-code-scorecard.md`
**Filed by:** Evo, 2027-01-02, from Kyle's playtest of the dev build.

## Kyle's words

> *I want to be clear, the levels all still lack the animation, particles,
> parallax, and depth from the mock. I don't know how else to tell you to
> just recreate the mock as the levels. It should honestly be a near
> painless process considering we're developing in JS and HTML and I
> literally handed you an HTML mock. I don't understand how it could be so
> hard to just recreate the rendering functions used in the mock in our
> game?*
>
> *Either way, we CANNOT say levels are "done" if they still look like the
> screen shot I sent.*

## The gap

The mock-up is **one HTML file** and its level drawing code is inside it:
`far`, `mid`, `live`, `front`, `prop` and `air` per level, plus the
helpers, the seeds and the bake divisors. The lanes **re-implemented** each
level by hand as new drawing commands in `art/src/scenes/*.js`, so the
levels never carried the mock-up's animation, its particles, its parallax
or its depth — and the acceptance threshold (B146: a mean per-channel
distance of 18.44) let frames through that look nothing like the design.

Three measurable symptoms, measured on the deployed build (`bbd1528`):

| symptom | the game | the mock-up |
|---|---|---|
| the hard amber band | a 24–95 per-channel edge at row **339/340** in **all eleven** levels | no edge at 340; its sharpest edge is 1–26, elsewhere |
| the background's sharpness | 0.255–0.812 of the mock-up's (1.2×–3.9× softer) | the reference |
| the level's own look | a hand translation | the design of record |

The band's cause: `client/render/parallax.js` `HAZE_BANDS` (four bands, and
each is a FLAT rect of `fill.haze` = `#FFC24B` clipped to the ground side of
the horizon) plus each scene's own opaque backdrop rect with a hard top edge
at the same y. The mock-up has **one** soft sun-coloured wash behind the
terrain and no band stack at all.

## What this bead does

**The game runs the mock-up's code.** No re-implementation, no second
description of the same level:

1. `tools/extract-mock-scene.mjs` lifts the mock-up's level code out of the
   HTML **verbatim** — the theme table, the drawing helpers, the level
   table and every later revision of it (V2, V3, V4) — into
   `art/src/scenes/mock/runtime.js`. Its `--check` mode exits non-zero when
   the committed runtime and the mock-up differ.
2. `client/render/mock-scene.js` draws that code in the mock-up's own
   order: the level's sky, its own sun, the far bake at ⅓, the middle at
   ½, the **live** layer, the **one** soft sun-coloured haze behind the
   terrain, the **air**, and the **front frame** — with the mock-up's own
   seeds, its own bake divisors and its own camera mapping.
3. `client/render/canvas2d.js` takes the mock-up's path for every level.
   The playfield — the terrain and the mobiles — is drawn in the middle of
   that order, exactly where the mock-up draws it. If the mock-up's code
   ever throws, the game falls back to its own layers rather than drawing a
   broken frame.

## The criteria (all measurable)

1. **The committed runtime IS the mock-up.** A test runs the extractor's
   `--check` mode and fails when the mock-up and the runtime differ.
2. **All eleven levels render through the mock-up's own code**, and the
   frame says which mock level it is drawing.
3. **No hard band.** For every level, the game's sharpest row-to-row edge
   is at most the mock-up's own sharpest edge (measured: 1–3 per channel,
   against the mock's 1–26) and never a 24–95 jump at row 339/340.
4. **The background is as crisp as the mock-up's.** The mean horizontal
   gradient ratio (game ÷ mock-up) is at least 0.70 in every level
   (measured 0.71–0.90; it was 0.255–0.812).
5. **The frame distance is measured and published** for all eleven levels
   against the committed reference frames, and the side-by-side PNGs are in
   `docs/playtest/`.
6. **The mock-up can change without the game drifting**: the extractor is
   the only way the runtime changes, and the check is in the gate.

## Constraints

- The mock-up stays the design of record. Nothing here re-designs a level.
- The game's own scene modules (`art/src/scenes/*.js`) stay as the
  fallback; the mock-up's path is the primary one.
- The ground, the mobiles and the Warden stay the game's own drawing —
  they are the playfield, and the mock-up draws them too.
