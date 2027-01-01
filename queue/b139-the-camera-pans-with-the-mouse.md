# B139 — the camera pans with the mouse, as the mockup does

**Lane:** art · **Tier:** 2 · **Depends on:** B131
**Scorecard:** `queue/scorecards/b139-the-camera-pans-with-the-mouse-scorecard.md`
**Filed by:** Evo, 2026-12-31, from Kyle's playtest of the deployed build.

## What Kyle said

*"Add the parallax screen movement from mouse (just like the design mock nailed it)"*

## The gap

The mockup's camera **is pointer-driven** — `docs/design/mockups/20-level-scenes-reference.js`:

```js
c.onpointermove = e => aim = at(e)[0] / 640 - 1 || .01;
...
cam += ((aim || (still ? 0 : Math.sin(t * .25) * .6)) - cam) * .05;
const p = f => -cam * 90 * f;
```

⇒ The camera **eases toward the pointer** (a 0.05 lerp), each layer is drawn at
**±90 px times its own parallax factor**, and when the pointer is still the
mockup falls back to a slow sine drift. `docs/design/2026-12-30-level-scenes.md:45`
states the geometry: *"The mockup's camera pan is ±90 px times the layer's
parallax factor."*

⇒ **The game has none of it.** `client/render/parallax.js` (B24) is **time-based
only** — its layers *crawl* on a clock, and there is **no pointer→camera mapping
anywhere in the renderer**. ⇒ Kyle's *"just like the design mock nailed it"* is
exactly right: the mock nailed it and the game did not take it.

⇒ The design's own rule still binds: **the camera offset shifts where a layer is
drawn, never what it contains** — the parallax geometry must not be derived from
the simulation (style-bible §4, B24 criterion 3).

## The criteria

1. the camera **pans with the pointer** — it eases toward the pointer's x with the mockup's own 0.05 lerp, and the pan is **±90 px times each layer's parallax factor**, measured against the mockup's `p = f => -cam * 90 * f`
2. the pan **is** the camera's, and the layers keep their own factors — the middle stack at 0.40, the front frame at 1.45, the terrain and the mobiles at 1.00 — so the layers separate by depth exactly as the mockup does
3. **the parallax geometry is not derived from the simulation** — the camera offset shifts where a layer is *drawn*, never what it contains (style-bible §4, B24 criterion 3), and the shot's landing is unaffected by the pan
4. with the pointer **still**, the mockup's slow idle drift plays — the camera does not freeze dead
5. *Reduce motion* stops the ambient loops **and the camera drift**, and the shot and strike animations still play
6. a browser probe proves it by **pixels**: with the pointer at the left and at the right of the canvas, the background layers are drawn at different offsets, and the offset difference matches ±90 px × the layer's factor
