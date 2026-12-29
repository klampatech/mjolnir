# B46 — the scene comes alive: light, depth, air

**Lane:** art · **Tier:** 2 · **Depends on:** B24, B25, B36
**Scorecard:** `queue/scorecards/b46-the-scene-comes-alive-scorecard.md`

## Goal

Kyle, on the art direction: *"i assume we have more refinement planned
for the background / silhouette part? like lighting, parallax, more
layers, subtle animations, depth of field, stuff to really bring it to
life with our simple palette."*

**Yes — and this bead is that work.** The palette stays exactly as it is
(fifteen tokens, `art/palette.json`). The depth comes from **value,
atmosphere and motion**, not from new colours: that is the whole
discipline of docs/style-bible.md, and it is what makes a flat palette
look deep.

The title screen already has the composition (shaped ridges, lit rims,
a five-band gradient, haze bands — `art/src/title-art.js`). **The battle
scene must use the same language.** One decision, made once.

## The five things the frame needs

1. **PARALLAX.** At least four background layers that move with the
   camera at different rates — the far ridge, the mid ridge, the tree
   line, the near ground — plus the silhouettes themselves. The camera
   pans; the layers must not move as one slab.

2. **DEPTH OF FIELD / ATMOSPHERIC DEPTH.** The far layers sit behind
   haze: lower contrast, shifted toward the sky's value, less detail.
   The near silhouettes are crisp and near-black. A viewer must be able
   to read the depth ORDER from a still frame.

3. **LIGHT.** The key light is the warm sun. It rims the silhouettes (the
   art lane already has the rule — B36) and it decides which side of the
   terrain is lit. The lit side reads; the shadow side falls to the
   near-black. There is one light, and everything agrees about where it
   comes from.

4. **SUBTLE ANIMATION.** The haze drifts; the sun's glow breathes; the
   parallax crawls; the particles drift (B25). Nothing bounces, nothing
   spins, nothing draws the eye. The frame should feel ALIVE when it is
   still and quiet.

5. **THE SILHOUETTES STAY SILHOUETTES.** Near-black bodies, the
   signature accent as a *detail of the model* (B35), no interior
   detail. The polish budget goes into the background, not the shapes.

## Acceptance criteria — every one must PASS

1. **the frame has depth**: a screenshot of a live battle shows at least
   four layers separated by value AND by atmosphere, and a viewer can
   name the depth order from the still
2. **the parallax moves**: a test pans the camera and asserts the layers
   move by DIFFERENT amounts (the far layer less than the near layer) —
   and the frame rate holds (assert the render loop's median frame time
   is under 33 ms over 60 frames in a real browser)
3. **the haze is real**: a test samples the pixels of the far and the near
   layers and asserts the far layer's contrast against the sky is lower
   than the near layer's
4. **the key light is consistent**: a test asserts the rim on the
   silhouettes is on the same side as the sun's position in the sky, on
   every map
5. **the frame is alive but calm**: a test captures two frames a second
   apart and asserts the pixels DIFFER (something moves) and that the
   difference is small (nothing is distracting)
6. **the palette did not grow**: a test asserts `art/palette.json` still
   holds exactly its fifteen tokens
7. **the title screen and the battle frame share one art direction**: a
   test asserts the battle frame uses `art/src/title-art.js`'s
   composition — the same gradient, the same haze treatment
8. **the whole path is asserted in a real browser**: the Playwright
   probe plays a shot and captures the frame; zero console errors
9. **the gate is green**

## Files (the ownership boundary)

- `client/render/canvas2d.js`, `client/render/terrain.js`,
  `client/render/lighting.js`
- `art/src/parallax/`, `art/src/particles/`, `art/src/title-art.js`
- `art/palette.json` — only if a token is genuinely missing, and then the
  test in criterion 6 is updated with the reason

## Out of scope

- The HUD's layout (B45).
- The rules. Nothing here may change a measured rule.
- The out-of-game menus: functional only (Kyle does those later).

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app[bot]@users.noreply.github.com>
