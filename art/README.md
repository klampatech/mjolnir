# art

Owned by the ART lane (B02-B07, B24-B27).

**The art pipeline produces VECTOR PATHS, never rasters** (style-bible §8):
every asset is a path string plus a fill rule, so the Canvas 2D renderer and
any future `?renderer=three` consume the same source. There are no image
files here, and a test fails the gate if a raster extension or binary blob
ever enters `art/`.

## The palette is data

`art/palette.json` is the single transcription of `docs/style-bible.md` §3:
the sky ramp, the four silhouette fills (`far`/`mid`/`near` with their layer
role, plus `haze` with its 12–20 % alpha), the five accents, the terrain
rule and the scarce-accent rule (at most three fully-saturated things in
frame). Every colour in the game resolves through the one module
`art/src/palette.js`:

```js
import { resolve, TOKENS, RULES } from "./art/src/palette.js";

resolve("fill.near");        // the near-black terrain fill
resolve("accent.playerA");   // player 1's fixed colour
RULES.terrain.rim.widthPx;   // { min: 1, max: 2 }
```

Tokens are category-qualified because `sky.mid` and `fill.mid` are different
colours. The exported `TOKENS` map is frozen — player colours are fixed and
never reassigned. No module or built asset may hard-code a hex literal; a
colour must be named as a palette token and resolved at draw time.

## Where the vector source lives

Hand-authored vector source is in `art/src/vectors/<id>.json`. The build
turns it into ES modules in `art/src/generated/` (one module per asset plus
`index.js`). Never edit `art/src/generated/` by hand — it is generated and
the validator checks that it is fresh.

A source file looks like:

```json
{
  "id": "terrain-ridge",
  "viewBox": [0, 0, 1280, 720],
  "shapes": [
    {
      "name": "terrain-body",
      "path": "M0 620 L180 580 L1280 550 V720 H0 Z",
      "fill": "fill.near",
      "fillRule": "nonzero"
    }
  ]
}
```

Every shape carries a `path`, a `fill` named as a token from
`art/palette.json`, and a `fillRule` (`nonzero` or `evenodd`). The built
module keeps the token name; the renderer resolves it through
`art/src/palette.js` at draw time.

## How to add a new asset

1. Create `art/src/vectors/<id>.json` with a lowercase-hyphen `id` matching
   the filename, a `viewBox`, and at least one shape. Use only palette token
   names in `fill`; use no hex literals.
2. Run the build (below). It is deterministic: the same source always
   produces byte-identical output.
3. Run the validator (below) and make sure it exits `0`.

## Build and validator

```bash
# build art/src/vectors/ -> art/src/generated/
node art/tools/build.mjs

# check the source, palette and generated output (exits non-zero on problems)
node art/tools/validate.mjs
```

Both commands accept `--src <dir> --palette <file> --out <dir>` so a test
can build into a temporary directory. The validator fails on a source shape
with no fill rule, an unreferenced palette token, a missing or stale built
asset, or a hex literal in the built output. The built output is vector path
data, never a raster (style-bible §8).
