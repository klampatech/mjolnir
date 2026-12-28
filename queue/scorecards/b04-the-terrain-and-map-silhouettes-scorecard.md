# B04 scorecard — the terrain and map silhouettes

**Bead:** `queue/b04-the-terrain-and-map-silhouettes.md`
bead: B04
**Lane:** art · **Tier:** 2 · **Depends on:** B02
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | terrain is rendered with the **exact three-part treatment** of style-bible §3: `near` silhouette fill, a rim of 1–2 px in `playerA` / `playerB` on the lit side, and a soft `haze` bounce along the top edge. A unit test asserts the terrain material declares the `near` fill token, a rim width inside `[1, 2]`, the rim colour resolved from the player accent tokens, and a `haze` top-bounce. | ☐ | |
| 2 | the rim colour is **per player**: a test asserts the terrain material resolves `playerA`'s terrain rim to `#FF4D4D` and `playerB`'s to `#4DA6FF`, and that the two are never swapped (style-bible §3: "Player colours are fixed and never reassigned"). | ☐ | |
| 3 | **craters inherit the same treatment** (style-bible §3, second sentence): a test asserts the crater material uses the same fill token, the same rim width range and the same rim colour resolution as the terrain material — a crater is cut *into* the terrain and must not look like a different substance. | ☐ | |
| 4 | the parallax art covers layers **0, 1, 2 and 4** (style-bible §4). A test asserts one art module per layer index, that the scroll factors are exactly `0.00`, `0.15`, `0.40`, `1.60` for layers 0/1/2/4, and that **no art module exists for layer 3** — layer 3 is the playfield (terrain, mobiles, projectiles), which is the renderer's job (B24), not the art lane's. | ☐ | |
| 5 | layer content matches style-bible §4's table: layer 0 is sky (gradient, sun, cloud bands), layer 1 is far mountains / city / canopy, layer 2 is mid trees / structures / distant figures, layer 4 is near foreground foliage, vines, grass, rain. A test asserts each layer's art module declares its role from that table. | ☐ | |
| 6 | **the 11 map names are ours** (legal-stance §4.3): Hollow, Harbour Town, Serenity, Skyline, Hero's Shore, Deeproot, Wyrmspire, Warmtower, Practice Slope, Starfall, Ironshaft. A test asserts the map manifest holds exactly these 11 names and that none of the original's names (CAVE, MIRAMO TOWN, NIRVANA, METROPOLIS, SEA OF HERO, ADIUMROOT, DRAGON, COZYTOWER, DUMMY SLOPE, STARDUST, META MINE) appears anywhere under `art/`. | ☐ | |
| 7 | **every layout is redrawn from scratch** (legal-stance §4.3): a test asserts each map's terrain is *generated* from our own parameters (a seed plus generator parameters) and that no map asset is a copied data blob — each map module declares a generator seed and a terrain profile, and the test re-runs the generator and asserts it reproduces the stored profile byte-for-byte. | ☐ | |
| 8 | the **spawn-slot structure carries over**: 8 slots a side (16 per map), each with `x_min`, `x_max`, `y`, and four position modes, one of which is random, plus the small-mode variant below a player threshold (spec.md §9). A test asserts each map's spawn table has 16 slots with those three fields, that the slot count is 8 per side, and that the position-mode list has exactly four entries including the random mode. | ☐ | |
| 9 | the terrain art is **vector** (style-bible §8, via B02): a test scans `art/terrain/` and `art/src/terrain/` and asserts there is no raster asset and no binary file under them. | ☐ | |
| 10 | MANUAL — a ridge reads as solid ground rather than a hole in the sky, the crater rim matches the terrain rim, and the four parallax layers read as distinct depth planes behind the playfield. **This box has no GPU; the render was not seen here and is not claimed.** | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
