# B02 scorecard — the palette as data, and the art pipeline

**Bead:** `queue/b02-the-palette-as-data-and-the-art-pipeline.md`
bead: B02
**Lane:** art · **Tier:** 1 · **Depends on:** B01
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `art/palette.json` contains exactly the colours of style-bible §3 and no others: the six sky ramp stops (`zenith #1B1B3A`, `upper #4A2C5C`, `mid #A63D5B`, `lower #E86A3C`, `horizon #FFC24B`, `sun core #FFF1C9`), the four silhouette fills (`far #5A3A5E`, `mid #331F38`, `near #120C16`, `haze #FFC24B` at 12–20 %), and the five accents (`playerA #FF4D4D`, `playerB #4DA6FF`, `neutral #FFD166`, `danger #FF2E63`, `heal #7CE38B`). A unit test asserts the key set is exactly this list and that every hex matches — a stray colour is a failing gate. | ☐ | |
| 2 | `art/palette.json` also encodes the two rules that are otherwise prose: the **terrain rule** (fill `near`, rim 1–2 px in `playerA`/`playerB` on the lit side, a `haze` bounce along the top edge) and the **scarce-accent rule** (at most three fully-saturated things in frame at once — style-bible §2). Both are read as data by later beads; a test asserts the accent cap is `3` and the rim width is within `[1, 2]`. | ☐ | |
| 3 | the palette is loaded through exactly one module, `art/src/palette.js`, which resolves a colour token to a hex. A test asserts the module exports the full token list, that `playerA` is `#FF4D4D` and `playerB` is `#4DA6FF`, that the two are distinct, and that the exported tokens are **frozen** — a caller cannot reassign a player colour. | ☐ | |
| 4 | **the pipeline output is vector, never raster.** `art/tools/` builds the assets under `art/src/` into path data (a path string plus a fill rule). A test scans every file under `art/` and fails on any raster extension (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.bmp`) and on any binary blob — so a raster can never enter the art tree unnoticed. | ☐ | |
| 5 | every built asset carries a **fill rule resolved from the palette**, never a hard-coded hex. A test asserts that no hex literal (`#RRGGBB`) appears in the built output modules — a colour must be named as a palette token and resolved at draw time. | ☐ | |
| 6 | the pipeline is **deterministic**: running it twice on the same source produces byte-identical output. The test runs the build twice into two temporary directories and compares SHA-256 digests of the outputs. | ☐ | |
| 7 | the build is **idempotent and self-checking**: `art/tools/` provides one build entry point plus a validator, and the validator exits non-zero on a source file with no fill rule, on an unreferenced palette token, or on a missing asset. The test runs the validator and asserts it exits `0` on the current tree. | ☐ | |
| 8 | `art/README.md` documents the pipeline: where the vector source lives, how to add a new asset, how to run the build and the validator, and the rule that the output is vector paths (style-bible §8) so both renderers consume the same source. A test asserts the README names the build command, the validator command, and `art/palette.json`. | ☐ | |
| 9 | MANUAL — the built assets render as the style bible describes: flat value planes, near-black foregrounds against a warm layered sky, no interior detail in the foreground. **This box has no GPU; the render was not seen here and is not claimed.** | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
