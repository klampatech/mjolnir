# B04 — the terrain and map silhouettes

**Lane:** art · **Tier:** 2 · **Depends on:** B02
**Scorecard:** `queue/scorecards/b04-the-terrain-and-map-silhouettes-scorecard.md`

## Goal

Terrain is `near` silhouette fill with a 1–2 px player-coloured rim on the
lit side and a soft `haze` bounce along the top edge, **so a ridge reads as
solid ground rather than a hole in the sky** (style-bible §3). Craters
inherit the same treatment. Plus the parallax layer art for layers 0, 1, 2
and 4 — layer 3 is the playfield and belongs to the renderer bead (B24).

The map NAMES are ours (legal-stance §4.3), but **every LAYOUT is redrawn
from scratch**; only the spawn-slot structure carries over — 8 slots a side,
four position modes (spec.md §9). That structure is a mechanic, not an
asset (legal-stance §2).

## Files (the ownership boundary)

- `art/terrain/`
- `art/src/terrain/`
- `art/src/parallax/`

## Acceptance criteria — every one must PASS

1. terrain is rendered with the **exact three-part treatment** of
   style-bible §3: `near` silhouette fill, a rim of 1–2 px in `playerA` /
   `playerB` on the lit side, and a soft `haze` bounce along the top edge. A
   unit test asserts the terrain material declares the `near` fill token, a
   rim width inside `[1, 2]`, the rim colour resolved from the player accent
   tokens, and a `haze` top-bounce.
2. the rim colour is **per player**: a test asserts the terrain material
   resolves `playerA`'s terrain rim to `#FF4D4D` and `playerB`'s to
   `#4DA6FF`, and that the two are never swapped (style-bible §3: "Player
   colours are fixed and never reassigned").
3. **craters inherit the same treatment** (style-bible §3, second sentence):
   a test asserts the crater material uses the same fill token, the same rim
   width range and the same rim colour resolution as the terrain material —
   a crater is cut *into* the terrain and must not look like a different
   substance.
4. the parallax art covers layers **0, 1, 2 and 4** (style-bible §4). A test
   asserts one art module per layer index, that the scroll factors are
   exactly `0.00`, `0.15`, `0.40`, `1.60` for layers 0/1/2/4, and that
   **no art module exists for layer 3** — layer 3 is the playfield
   (terrain, mobiles, projectiles), which is the renderer's job (B24), not
   the art lane's.
5. layer content matches style-bible §4's table: layer 0 is sky (gradient,
   sun, cloud bands), layer 1 is far mountains / city / canopy, layer 2 is
   mid trees / structures / distant figures, layer 4 is near foreground
   foliage, vines, grass, rain. A test asserts each layer's art module
   declares its role from that table.
6. **the 11 map names are ours** (legal-stance §4.3): Hollow, Harbour Town,
   Serenity, Skyline, Hero's Shore, Deeproot, Wyrmspire, Warmtower, Practice
   Slope, Starfall, Ironshaft. A test asserts the map manifest holds exactly
   these 11 names and that none of the original's names (CAVE, MIRAMO TOWN,
   NIRVANA, METROPOLIS, SEA OF HERO, ADIUMROOT, DRAGON, COZYTOWER, DUMMY
   SLOPE, STARDUST, META MINE) appears anywhere under `art/`.
7. **every layout is redrawn from scratch** (legal-stance §4.3): a test
   asserts each map's terrain is *generated* from our own parameters (a
   seed plus generator parameters) and that no map asset is a copied data
   blob — each map module declares a generator seed and a terrain profile,
   and the test re-runs the generator and asserts it reproduces the stored
   profile byte-for-byte.
8. the **spawn-slot structure carries over**: 8 slots a side (16 per map),
   each with `x_min`, `x_max`, `y`, and four position modes, one of which is
   random, plus the small-mode variant below a player threshold (spec.md
   §9). A test asserts each map's spawn table has 16 slots with those three
   fields, that the slot count is 8 per side, and that the position-mode
   list has exactly four entries including the random mode.
9. the terrain art is **vector** (style-bible §8, via B02): a test scans
   `art/terrain/` and `art/src/terrain/` and asserts there is no raster
   asset and no binary file under them.
10. MANUAL — a ridge reads as solid ground rather than a hole in the sky, the
    crater rim matches the terrain rim, and the four parallax layers read as
    distinct depth planes behind the playfield. **This box has no GPU; the
    render was not seen here and is not claimed.**

## Verify

```bash
./scripts/gate.sh
node --test tests/
```

## Notes

- Style-bible §3's terrain paragraph is the entire reason this bead exists.
  The failure it names — a ridge that reads as a hole in the sky — is a
  silhouette-style failure mode: without a rim and a haze bounce, a dark
  ground shape and a dark sky shape are the same value.
- Style-bible §4 fixes the layer set and the scroll factors. **Layer 3 is
  excluded from the art lane on purpose**: it is the playfield, and the
  fight happens there. Criterion 4 asserts the absence of a layer-3 art
  module, because a decorative layer-3 asset would be a parallax layer
  carrying gameplay information — style-bible §4: "Parallax is decoration,
  never information."
- Style-bible §4 also fixes the layer-4 rule: "Any foreground element that
  would cross the playfield fades to 25 % alpha when a projectile is in the
  air." The art for layer 4 must be authored so that fade is possible
  (separate, occludable elements, not one baked sheet) — the enforcement is
  B24's renderer criterion, but the art must not foreclose it.
- Spec.md §9: "Each side has 8 spawn slots, each with `x_min`, `x_max`, `y`"
  and "four spawn-position modes, one of which is random, plus a small-mode
  variant below a player threshold". That structure is a mechanic and is
  carried; the pixels are not.
- Legal-stance §4.3: "Every layout is redrawn from scratch. Only the
  spawn-slot structure — 8 slots a side, four position modes — carries over,
  and that is a mechanic." Criterion 7 makes "redrawn from scratch"
  testable: a generated terrain from our parameters, reproducible, not a
  copied blob.
- The maps are not flat: "Not flat. A silhouette style with no light, no
  depth and no motion is a styleboard, not a game" (style-bible §7). The
  depth comes from the four parallax layers plus the haze that sits between
  every pair of layers (style-bible §4), which B24 renders.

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
