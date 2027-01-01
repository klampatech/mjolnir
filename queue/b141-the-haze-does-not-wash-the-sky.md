# B141 — the haze does not wash the sky

**Lane:** art · **Tier:** 2 · **Depends on:** B118, B120, B135
**Scorecard:** `queue/scorecards/b141-the-haze-does-not-wash-the-sky-scorecard.md`
**Filed by:** Evo, 2027-01-01, from a measured side-by-side of the deployed
build against the designer's six level mockups.

## The gap

Every one of the six level scenes renders **the same warm tan sky**, no
matter which theme it is. The Glacier scene paints olive where the mockup
paints blue; Neon dusk paints brown where the mockup paints magenta. The
theme colours are right in the data and wrong on the screen.

| scene | theme sky (the data) | mockup, measured | **the build, measured** |
|---|---|---|---|
| Sunset dock | `#8d6f8f` mauve | `#977189` | `#c29064` **tan** |
| Moonlit jungle | `#0d1d3f` navy | — | tan |
| Glacier | `#5f8fc4` blue | `#5aa8c0` blue | `#aeab8f` **olive** |
| Lava cavern | `#1b0710` black-red | `#210911` | `#875c29` **amber** |
| Toxic swamp | `#1f2a22` dark green | `#2c3d20` | `#897535` **olive** |
| Neon dusk | `#1a0b33` deep purple | `#351a49` | `#876043` **brown** |

The mockup-vs-build colour error is **65–134** RGB units — the whole point
of the six distinct themes is gone.

## The cause — the haze bands stack over the sky

`client/render/parallax.js` carries **four** haze bands, one between each
pair of layers:

```js
export const HAZE_BANDS = Object.freeze([
  Object.freeze({ between: Object.freeze([0, 1]), opacity: 0.20 }),
  Object.freeze({ between: Object.freeze([1, 2]), opacity: 0.16 }),
  Object.freeze({ between: Object.freeze([2, 3]), opacity: 0.12 }),
  Object.freeze({ between: Object.freeze([3, 4]), opacity: 0.08 }),
]);
```

`client/render/canvas2d.js`'s `drawHaze` fills the **FULL FRAME** with
`fill.haze` (`#FFC24B`, amber) at that band's opacity:

```js
function drawHaze(ctx, band) {
  ctx.save();
  ctx.globalAlpha = band.opacity;
  ctx.fillStyle = resolve("fill.haze");
  ctx.fill(typeof Path2D === "function" ? new Path2D(FULL_FRAME) : FULL_FRAME);
  ctx.restore();
}
```

The bands are **not** clipped to the gap between their two layers, so the
sky — which is behind all of them — is washed by **every** band. The
cumulative alpha over the sky is

```
1 − (1 − 0.20)(1 − 0.16)(1 − 0.12)(1 − 0.08) = 0.456
```

**45.6 % amber over the theme's own sky colour.** Measured, the build's sky
is *exactly* the theme sky mixed with `#FFC24B` at 45.6 %:

| scene | predicted (theme + 45.6 % amber) | measured in the frame | error |
|---|---|---|---|
| Sunset dock | `#c19570` | `#c3956d` | 4 |
| Glacier | `#a8a68d` | `#a8a78c` | 1 |
| Lava cavern | `#835c2b` | `#835b29` | 2 |
| Toxic swamp | `#856f35` | `#857033` | 2 |
| Neon dusk | `#825e3e` | `#835e3e` | 1 |

**The proof that this is the cause** — on a scratch worktree, setting the
four band opacities to `0` and re-capturing the Glacier scene:

| y | with haze | **with haze off** | theme sky |
|---|---|---|---|
| 60 | `#9a967c` olive | **`#6087b1` blue** | `#5f8fc4` |
| 100 | `#b1af91` olive | **`#72a1ce` blue** | `#5f8fc4` |

Zero the bands and the glacier is blue again. The scratch worktree was
discarded; **no change to `main` has been made.**

## Why the mockup has one haze and the game has four

The designer's own reference implementation
(`docs/design/mockups/20-level-scenes-reference.js`) draws **one** wash —
the backlight haze, in the theme's **sun** colour, from y 340 to y 620:

```js
const hz = g.createLinearGradient(0, 340, 0, 620);
hz.addColorStop(0, th.sun + '00');
hz.addColorStop(1, th.sun + (cur == 2 ? '22' : '48'));
rect(g, 0, 340, W, 380, hz);
```

There is **no** amber full-frame wash anywhere in the mockup. The mockup's
sky is the theme's five-stop gradient and nothing else — which is exactly
what the measured mockup column shows.

The repo's style bible (§4) says *"Haze sits between every pair of layers,
stronger toward the back"*, and the palette says `fill.haze` is
`#FFC24B` at **12–20 %** — that range is **per band**, and the repo's own
test asserts it (`tests/art-pipeline.test.mjs`: `haze.min >= 0.12`,
`haze.max <= 0.20`). Four of them at those alphas is 45.6 %, which no
one ever intended.

## What the bead must fix

The sky must carry the **theme's own gradient**, so each of the six levels
reads as the level it is.

- The haze must not stack over the sky. Either clip each band to the gap
  between its own two layers, or the bands must be drawn so the sky is
  washed by at most one of them.
- The sky's colour must be measured on the **screen**, not in the data —
  the themes were right all along and every test still passed.
- A test must fail when a scene's rendered sky drifts from its theme's
  gradient. `tests/b120-glacier-scene.test.mjs` asserts the *scene* is
  selected and the *modules* carry the data; nothing asserts what the
  pixels are.

## Also seen, for the record (not this bead)

- **The sun is one sun for six levels.** The renderer draws a fixed disc
  (`SUN_RADIUS = 120` at `horizonY = 340`) for every theme. The mockup
  gives each level its own sun — position *and* radius: Sunset dock
  `[900, 520, 75]`, Moonlit jungle `[330, 190, 70]`, Glacier
  `[1040, 170, 42]`, Lava cavern `[640, 610, 90]`, Toxic swamp
  `[880, 230, 60]`, Neon dusk `[640, 470, 130]`. The mockup also gives the
  sun a **glow** (`glow(g, a + p(.05), b, r * 4, th.sun, .5)`); the repo
  deliberately has no glows (`canvas2d.js`: *"Light is painted, not
  glowed: no radial gradients"*). The mockup's Glacier sun is a small
  pale moon high in the sky; the build paints a 120 px white disc on the
  horizon in every level.
- **The scene props are in the frame but not on the screen.** The Glacier
  frame carries the whale (6 commands), the aurora (3), 6 ice spikes, 30
  icicles and the snow at two depths — but the **whale is invisible**,
  hidden behind the ice shelf, and the build has no ice *wall* with the
  whale in it the way the mockup does.
