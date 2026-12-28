# B34 — the renderer drops the mobile's position and the rim's lit side

**Lane:** art · **Tier:** 1 · **Depends on:** B24
**Scorecard:** `queue/scorecards/b34-the-renderer-drops-position-and-lit-side-scorecard.md`

## Goal

**Every mobile in the game is drawn in the top-left corner, on top of each
other, and the terrain's rim runs along its whole outline instead of its
lit side.**

Both are one-line omissions in `client/render/canvas2d.js`, and both are
invisible to the current tests — because the tests assert on the
**command stream** `buildFrame` produces, and never on the **pixels** the
renderer draws from it. Everything a command carries that the renderer
does not read is untested by construction.

### Bug 1 — `cmd.at` is never read

`buildFrame` puts the mobile's world position on every mobile command:

```js
commands.push({ kind: "fill", gameplay: true, layer: 3, path: shape.path,
                fill: m.seatColor, at: [m.x, m.y] });
```

and `drawCommand` ignores it:

```js
function drawCommand(ctx, cmd) {
  const path = typeof Path2D === "function" ? new Path2D(cmd.path) : cmd.path;
  if (cmd.kind === "fill") { ctx.fillStyle = cmd.fill; ... ctx.fill(path); }
  ...
}
```

So every mobile is drawn at the origin. In a 4v4 the four teams' tanks
are one black blob in the corner, and the player cannot see their own
mobile at all.

### Bug 2 — `cmd.side` is never read

`terrainRender` returns the **whole surface polyline** as the rim path
and says which half is lit in a separate field:

```js
rim: Object.freeze({
  path: surface,                                       // EVERY column
  side: lighting.key.vector[0] >= 0 ? "right" : "left",
  width: 1,
}),
```

`drawCommand` strokes `cmd.path` and never looks at `cmd.side`. So the
terrain's entire top edge gets a 1 px stroke in one player's seat
colour. The style bible (§5) says the rim is on the **lit side** only —
a full-length rim puts one player's colour around the whole battlefield,
which is exactly the ambiguity §5 warns about.

## Evidence

Reproduced in a real browser against the repo's own modules — the game's
renderer, the repo's palette and the repo's mobile art, driven by
headless Chromium:

- with three mobiles at x = 250, 620 and 930, **all three are drawn at
  (0, 0)**, stacked in the top-left corner;
- the terrain's rim runs the full width of the surface.

`tests/b24-renderer.test.mjs` passes throughout, because it asserts that
the command stream *carries* `at` and `side` — not that the renderer
*honours* them.

## Files (the ownership boundary)

- `client/render/canvas2d.js`
- `tests/b24-renderer.test.mjs` (or a new sibling test file)

## What a fix must do

- `drawCommand` must apply `cmd.at` — a translate by the command's
  position — for **both** the fill and the stroke, so the body and its
  keyline stay together. The accent splash and its 1–2 px keyline are
  two commands at the same `at`; they must land on the same pixel.
- The rim must be stroked on the **lit side only**. Either the terrain
  module hands back a lit-side-only path, or the renderer clips the
  stroke to the lit side. Whichever you choose, the style bible's rule
  is the one that decides: the rim is 1–2 px, on the lit side, in the
  seat colour of whoever is closest.

## Acceptance criteria — every one must PASS

1. the renderer honours the position: a test renders a frame with a
   mobile at a known position and asserts that **pixels** are drawn there
   — not that a command carries `at`. A pixel test, a canvas read, an
   assertion on where the ink is
2. the mobiles are where the state says: the same test asserts **two**
   mobiles at different positions produce ink at **two different places**,
   and that the ink is absent where neither mobile is
3. the splash and its keyline travel together: the test asserts the
   accent splash's pixels and the keyline's pixels are **adjacent** —
   the keyline is drawn around the splash, not somewhere else
4. the rim is on the lit side only: the test asserts the terrain's rim
   pixels exist on the lit side of the surface and **do not** exist on
   the unlit side
5. the whole thing is checked on **pixels**, not on the command stream:
   a test that only reads `buildFrame`'s output is what let this bug
   through; the new assertions must read the canvas
6. nothing else moved: the existing renderer tests still pass, and the
   gate is green

**Gate:** `./scripts/gate.sh` — and the new test file must be part of the
suite the gate runs.
