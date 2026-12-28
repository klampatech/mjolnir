# B02 — the palette as data, and the art pipeline

**Lane:** art · **Tier:** 1 · **Depends on:** B01
**Scorecard:** `queue/scorecards/b02-the-palette-as-data-and-the-art-pipeline-scorecard.md`

## Goal

`docs/style-bible.md` §3 is a table in prose. This bead makes it data, and
builds the pipeline that turns our vector source into what the renderer
consumes. Two rules make this the foundation the rest of the art lane stands
on:

1. **The palette is machine-readable.** `art/palette.json` holds exactly the
   colours of style-bible §3 — the sky ramp, the silhouette fills, the
   accents — plus the terrain rule (style-bible §3 "Terrain"). Every colour
   in the game is resolved from this file, so a colour drift is a red gate,
   not a design argument.
2. **The pipeline produces VECTOR PATHS, never rasters** (style-bible §8).
   Both the Canvas 2D renderer and any future `?renderer=three` consume the
   same source. This is the strongest argument for the style: renderer-neutral
   data.

The pipeline is deliberately boring — no framework, no build step, `node`
scripts only (PLAN.md §2 "no build step, no framework").

## Files (the ownership boundary)

- `art/palette.json`
- `art/tools/`
- `art/README.md`
- `art/src/`

## Acceptance criteria — every one must PASS

1. `art/palette.json` contains exactly the colours of style-bible §3 and no
   others: the six sky ramp stops (`zenith #1B1B3A`, `upper #4A2C5C`,
   `mid #A63D5B`, `lower #E86A3C`, `horizon #FFC24B`, `sun core #FFF1C9`),
   the four silhouette fills (`far #5A3A5E`, `mid #331F38`, `near #120C16`,
   `haze #FFC24B` at 12–20 %), and the five accents (`playerA #FF4D4D`,
   `playerB #4DA6FF`, `neutral #FFD166`, `danger #FF2E63`, `heal #7CE38B`).
   A unit test asserts the key set is exactly this list and that every hex
   matches — a stray colour is a failing gate.
2. `art/palette.json` also encodes the two rules that are otherwise prose:
   the **terrain rule** (fill `near`, rim 1–2 px in `playerA`/`playerB` on the
   lit side, a `haze` bounce along the top edge) and the **scarce-accent
   rule** (at most three fully-saturated things in frame at once —
   style-bible §2). Both are read as data by later beads; a test asserts the
   accent cap is `3` and the rim width is within `[1, 2]`.
3. the palette is loaded through exactly one module, `art/src/palette.js`,
   which resolves a colour token to a hex. A test asserts the module exports
   the full token list, that `playerA` is `#FF4D4D` and `playerB` is
   `#4DA6FF`, that the two are distinct, and that the exported tokens are
   **frozen** — a caller cannot reassign a player colour.
4. **the pipeline output is vector, never raster.** `art/tools/` builds the
   assets under `art/src/` into path data (a path string plus a fill rule).
   A test scans every file under `art/` and fails on any raster extension
   (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.bmp`) and on any binary blob —
   so a raster can never enter the art tree unnoticed.
5. every built asset carries a **fill rule resolved from the palette**, never
   a hard-coded hex. A test asserts that no hex literal (`#RRGGBB`) appears
   in the built output modules — a colour must be named as a palette token and
   resolved at draw time.
6. the pipeline is **deterministic**: running it twice on the same source
   produces byte-identical output. The test runs the build twice into two
   temporary directories and compares SHA-256 digests of the outputs.
7. the build is **idempotent and self-checking**: `art/tools/` provides one
   build entry point plus a validator, and the validator exits non-zero on a
   source file with no fill rule, on an unreferenced palette token, or on a
   missing asset. The test runs the validator and asserts it exits `0` on the
   current tree.
8. `art/README.md` documents the pipeline: where the vector source lives, how
   to add a new asset, how to run the build and the validator, and the rule
   that the output is vector paths (style-bible §8) so both renderers consume
   the same source. A test asserts the README names the build command, the
   validator command, and `art/palette.json`.
9. MANUAL — the built assets render as the style bible describes: flat value
   planes, near-black foregrounds against a warm layered sky, no interior
   detail in the foreground. **This box has no GPU; the render was not seen
   here and is not claimed.**

## Verify

```bash
./scripts/gate.sh
node --test tests/
```

## Notes

- Style-bible §3 is the source of truth for every hex above. The palette
  file is a **transcription**, not a design: if the two ever disagree, the
  style bible wins and the palette is the bug.
- Style-bible §2's value structure is a *relationship*, not a colour: far
  25–40 % against sky, mid 55–70 %, near 85–100 %. The renderer needs the
  relationship more than the hex, so `art/palette.json` carries the layer
  role (`far`/`mid`/`near`) next to each fill and the test asserts the role
  set is exactly those three.
- Style-bible §8 is the reason this bead exists: "The art pipeline produces
  vector paths (or a path plus a fill rule), not rasters, so both renderers
  consume the same source." Criterion 4 is that sentence, automated.
- Style-bible §4: player colours are fixed and never reassigned — so
  criterion 3 asserts they cannot be reassigned, not merely that they are
  currently right.
- Nothing here touches `shared/`, `server/` or the simulation: the art never
  feeds back into the rules (style-bible §8, PLAN.md §2).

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
