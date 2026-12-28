# B24 scorecard — the 2D renderer: terrain, parallax, lighting

**Bead:** `queue/b24-the-2d-renderer-terrain-parallax-lighting.md`
bead: B24
**Lane:** art · **Tier:** 2 · **Depends on:** B04, B23
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | there are exactly **five** parallax layers with scroll factors `0.00`, `0.15`, `0.40`, `1.00`, `1.60` (style-bible §4's table). A unit test asserts the layer count, the factors, and that the layer indices are `0,1,2,3,4` in back-to-front order. | ☐ | |
| 2 | **the fight happens on layer 3**: a test asserts the terrain, the mobiles and the projectiles are drawn only by the layer-3 pass — the layer-0/1/2/4 passes are asserted to draw no gameplay entity. A gameplay-relevant position readable only on a parallax layer is a bug, so this is asserted structurally, not by eyeballing a frame. | ☐ | |
| 3 | **parallax is decoration, never information**: a test asserts no parallax layer's geometry is derived from the simulation's terrain grid, mobile positions or projectile positions — the parallax modules take the camera offset and the palette, and nothing else. A test asserts the parallax modules import nothing from `shared/` that carries game state. | ☐ | |
| 4 | **layer 4 fades to 25 % alpha while a projectile is airborne** (style-bible §4): a test asserts that with a projectile in flight the near layer's alpha is exactly `0.25`, and that with no projectile in flight it is `1.0`. The fade is what keeps a foreground element from ever hiding a mobile in flight. | ☐ | |
| 5 | **layer 4 never hides a mobile in flight**: a test asserts the near layer is skipped entirely for any pixel region overlapping an in-flight mobile **or** the fade in criterion 4 is in force — the renderer must not be able to draw an opaque foreground over a mobile. | ☐ | |
| 6 | the **key light with a weak fill** (style-bible §5): a test asserts the lighting module computes one dominant key light from the sun's position and one weaker fill from the opposite side, and asserts the fill's intensity is strictly less than the key's — the fill is a fill, not a second key. | ☐ | |
| 7 | **shadows fall consistently**: a test asserts that shadow direction is derived from the key light's vector alone (one source of truth), so that changing the sun moves every shadow together — a map must be able to look like three different times of day without redrawing the terrain (style-bible §5). | ☐ | |
| 8 | **haze sits between every pair of layers, stronger toward the back** (style-bible §4): a test asserts there are four haze bands (0–1, 1–2, 2–3, 3–4) and that their opacities are non-increasing from back to front. | ☐ | |
| 9 | **the sky's colour drift over a match** (style-bible §4: "Layers 0–2 drift in colour over a match (dawn → dusk → night) so a long match visibly progresses without any gameplay change"): a test asserts the sky ramp colour is a pure function of a match-progress value, that it changes monotonically across the match, and that it is **deterministic** — the same progress value always yields the same colour, so the drift is reproducible and cannot leak into the simulation. | ☐ | |
| 10 | **Canvas 2D is the default and the fallback**, and a `?renderer=three` path must not change the 2D path's behaviour (PLAN.md §2, style-bible §8). A test asserts the 2D renderer's output is identical with and without the `?renderer=three` flag present in the URL — the 2D path's output must hash identically whether or not the 3D path exists. | ☐ | |
| 11 | the renderer is **deterministic**: a test asserts that rendering the same state twice produces byte-identical output (no `Math.random()`, no `Date.now()` in the render path — the sim seeds the PRNG and passes it in, PLAN.md §2). | ☐ | |
| 12 | **the renderer never writes back into the simulation**: a test asserts the render modules import no mutator from `shared/` and that a render call leaves the simulation state deep-equal to what it was before (style-bible §8: the art never feeds back into the rules). | ☐ | |
| 13 | MANUAL — the frame reads as the style bible describes: flat value planes, near-black foreground against a warm layered sky, the depth bands reading as depth, and the sky visibly progressing over a long match. **This box has no GPU; the render was not seen here and is not claimed.** | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
