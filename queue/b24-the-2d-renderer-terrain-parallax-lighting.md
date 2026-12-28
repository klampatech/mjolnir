# B24 — the 2D renderer: terrain, parallax, lighting

**Lane:** art · **Tier:** 2 · **Depends on:** B04, B23
**Scorecard:** `queue/scorecards/b24-the-2d-renderer-terrain-parallax-lighting-scorecard.md`

## Goal

The Canvas 2D renderer — the default and the fallback (PLAN.md §2). Five
parallax layers (scroll factors 0.00× sky, 0.15× far, 0.40× mid, 1.00×
**playfield**, 1.60× near), the key light with a weak fill, the atmospheric
haze between layers, and the sky's colour drift over a match so a long match
visibly progresses (style-bible §4).

Two hard rules from style-bible §4 shape every decision here:

- **The fight happens on layer 3.** Parallax is **decoration, never
  information** — if a gameplay-relevant position can only be read on a
  parallax layer, that is a bug.
- **Layer 4 may occlude but must never hide a mobile in flight** — any
  foreground element crossing the playfield fades to 25 % alpha while a
  projectile is airborne.

## Files (the ownership boundary)

- `client/render/canvas2d.js`
- `client/render/terrain.js`
- `client/render/parallax.js`
- `client/render/lighting.js`

## Acceptance criteria — every one must PASS

1. there are exactly **five** parallax layers with scroll factors `0.00`,
   `0.15`, `0.40`, `1.00`, `1.60` (style-bible §4's table). A unit test
   asserts the layer count, the factors, and that the layer indices are
   `0,1,2,3,4` in back-to-front order.
2. **the fight happens on layer 3**: a test asserts the terrain, the mobiles
   and the projectiles are drawn only by the layer-3 pass — the layer-0/1/2/4
   passes are asserted to draw no gameplay entity. A gameplay-relevant
   position readable only on a parallax layer is a bug, so this is asserted
   structurally, not by eyeballing a frame.
3. **parallax is decoration, never information**: a test asserts no
   parallax layer's geometry is derived from the simulation's terrain grid,
   mobile positions or projectile positions — the parallax modules take the
   camera offset and the palette, and nothing else. A test asserts the
   parallax modules import nothing from `shared/` that carries game state.
4. **layer 4 fades to 25 % alpha while a projectile is airborne** (style-bible
   §4): a test asserts that with a projectile in flight the near layer's
   alpha is exactly `0.25`, and that with no projectile in flight it is
   `1.0`. The fade is what keeps a foreground element from ever hiding a
   mobile in flight.
5. **layer 4 never hides a mobile in flight**: a test asserts the near layer
   is skipped entirely for any pixel region overlapping an in-flight mobile
   **or** the fade in criterion 4 is in force — the renderer must not be
   able to draw an opaque foreground over a mobile.
6. the **key light with a weak fill** (style-bible §5): a test asserts the
   lighting module computes one dominant key light from the sun's position
   and one weaker fill from the opposite side, and asserts the fill's
   intensity is strictly less than the key's — the fill is a fill, not a
   second key.
7. **shadows fall consistently**: a test asserts that shadow direction is
   derived from the key light's vector alone (one source of truth), so that
   changing the sun moves every shadow together — a map must be able to look
   like three different times of day without redrawing the terrain
   (style-bible §5).
8. **haze sits between every pair of layers, stronger toward the back**
   (style-bible §4): a test asserts there are four haze bands (0–1, 1–2, 2–3,
   3–4) and that their opacities are non-increasing from back to front.
9. **the sky's colour drift over a match** (style-bible §4: "Layers 0–2
   drift in colour over a match (dawn → dusk → night) so a long match visibly
   progresses without any gameplay change"): a test asserts the sky ramp
   colour is a pure function of a match-progress value, that it changes
   monotonically across the match, and that it is **deterministic** — the
   same progress value always yields the same colour, so the drift is
   reproducible and cannot leak into the simulation.
10. **Canvas 2D is the default and the fallback**, and a `?renderer=three`
    path must not change the 2D path's behaviour (PLAN.md §2, style-bible
    §8). A test asserts the 2D renderer's output is identical with and
    without the `?renderer=three` flag present in the URL — the 2D path's
    output must hash identically whether or not the 3D path exists.
11. the renderer is **deterministic**: a test asserts that rendering the same
    state twice produces byte-identical output (no `Math.random()`, no
    `Date.now()` in the render path — the sim seeds the PRNG and passes it
    in, PLAN.md §2).
12. **the renderer never writes back into the simulation**: a test asserts
    the render modules import no mutator from `shared/` and that a render
    call leaves the simulation state deep-equal to what it was before
    (style-bible §8: the art never feeds back into the rules).
13. MANUAL — the frame reads as the style bible describes: flat value
    planes, near-black foreground against a warm layered sky, the depth
    bands reading as depth, and the sky visibly progressing over a long
    match. **This box has no GPU; the render was not seen here and is not
    claimed.**

## Verify

```bash
./scripts/gate.sh
node --test tests/
```

## Notes

- Style-bible §4 is this bead: the five layers, the factors, the haze rule,
  the fade rule, the colour drift, and the "parallax is decoration, never
  information" rule. Criteria 1–5 and 8–9 are that section, one row each.
- Style-bible §5: "One dominant key light per map, from the sun's position,
  plus a weak fill from the opposite side. Shadows fall consistently. When
  the weather changes (overcast, storm, eclipse), the key light's direction
  and colour shift and every silhouette re-lights." Criteria 6 and 7 make
  "shadows fall consistently" a property of the code: one key vector
  drives them all, so a weather change re-lights without a redraw.
- Style-bible §4's layer table puts terrain, mobiles and projectiles on
  layer 3, the "only layer with crisp edges". The renderer must therefore not
  anti-alias or blur the playfield the way it may blur the background.
- The B04 art supplies the layer art; this bead renders it. The seam: B04
  owns the vector assets and the terrain/spawn data; B24 owns the camera,
  the layer composition, the light model and the draw order. One owner per
  module (PLAN.md §3).
- Style-bible §8's renderer-agnostic requirement means the renderer's
  *inputs* are plain data (camera, entities, palette) and never a DOM or
  Canvas type — otherwise a `?renderer=three` path could not consume it.
- The fade-to-25 % rule (criterion 4) is exactly the original's own "may
  occlude, but never a mobile in flight", and it is a *readability* rule
  first: the projectile is the brightest thing on screen (style-bible §5),
  and a foreground at full opacity would break that.
- The `?renderer=three` path is a **may, not a must** (PLAN.md §10) —
  criterion 10 asserts only that its *presence* does not change the 2D
  path, which is cheap to guarantee and expensive to discover later.

## Standing rules — never deviate

- NEVER push to main. Branch (`feat/<bead-id>-<slug>`), commit, PR, stop. Never merge.
- Git identity: `set -a; . ~/.hermes/git-identity.env; set +a` before committing.
- The authoritative gate is `./scripts/gate.sh`. Hosted CI never goes green on this account — a red hosted run is NOT a regression.
- Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason. A ticked scorecard is a claim.
- A visual acceptance criterion is written as MANUAL — this box has no GPU. Never claim a render you never saw.
- One bead per iteration. If a bead needs more than one sitting, stop and split it in the PR body rather than half-implementing it.
- Never ask the user a question in chat. Write the assumption into the PR body instead.
- The law: no original assets, no original code, no original names in the game. See `docs/thors-hammer-1to1/legal-stance.md`.
- The full rules: `queue/STANDING-RULES.md`.

## When you are done

1. `./scripts/gate.sh` is green.
2. Commit with `feat: <bead id> - <title>` on a branch named `feat/<bead id>-<slug>`.
3. Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason.
4. Open the PR (app token, REST — the commands are in the standing rules) and report the URL.
5. Append what you learned to `progress.txt` under the `## Codebase Patterns` heading if you found a reusable pattern.
