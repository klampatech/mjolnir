# The level scenes, the ground tilt and the Warden — 2026-12-30

**The design of record for B101–B112.** Written by Evo from the designer's
handoff of 2026-12-30 (`mjolnir-handoff.zip`), which was itself written
against `klampatech/mjolnir` at `86f6f83`.

| File | What it is |
|---|---|
| `docs/design/mockups/20-level-scenes.html` | the mockup — the VISUAL AND MOTION TARGET. Open it in a browser; `#level-1` … `#level-6`. |
| `docs/design/mockups/20-level-scenes-reference.js` | the same script, formatted for reading. Every animation period, position and colour for the six levels is here, in the object `L` — one entry per theme. |
| `docs/design/mockups/20-level-scenes/` | the designer's screenshots: six levels and one Warden strike. |

**The mockup is not production code. Do not paste it in.** It is a single
inline `<script>` in one HTML file with no module structure, no build step
and no separation between the scene data and the scene drawing. It is the
picture of the intention; the game's own modules are the thing that ships.

The mockup's own words: *"The mockup shows how it should look. It is not
production code: do not paste it in."*

---

## 1. The layer stack

The mockup's stack, and the repo's five-layer model side by side. The
repo's layer 3 is the playfield and the fight stays there (style-bible §4);
the mockup's stack has the same idea with the front frame at the top.

| Layer | Scroll | Bake (draw small, scale up) | Content |
|---|---|---|---|
| Sky, sun | 0 (sun 0.05) | none | the theme's five-stop gradient and its sun disc |
| Far | 0.15 | 1/3 | the level's far silhouettes |
| Middle + animated props | 0.40 | 1/2 (the static part only) | the level's structures; the animated part is live |
| Backlight haze | 0 | none | the theme's sun colour, y 340 → 620, alpha 0 → 0.28 (Glacier 0.13) |
| **Terrain, mobiles, shots** | 1.00 | none | the fight. The rim line is the theme's shadow colour, 2 px, alpha 0.4 |
| Particles | 0 | none | above the gameplay. Keep them small |
| Front frame | 1.45 | 1/3 | the top and corners. Alpha 0.25 while a shot is high or near the sides, or the Warden is firing |

**Depth of field is a bake, not a filter.** Far, middle and front are drawn
once at a reduced size and scaled up (1/3, 1/2, 1/3). There is no canvas
blur filter anywhere — `ctx.filter` must not appear in the renderer.

**Geometry.** The layers are 1760×720 with a 240 px left offset, so a layer
can slide without showing a gap. The world is 1280×720. The mockup's camera
pan is ±90 px times the layer's parallax factor.

**Rules that travel with the stack**

- **Surface props belong to a column and vanish when it is carved.**
  Background scenery is never solid.
- **Reduce motion** (the setting and the media query) stops the ambient
  loops and the camera drift. Shots and strikes still play.
- **Parallax geometry must not be derived from the simulation.** The camera
  offset shifts where a layer is drawn, never what it contains
  (style-bible §4, B24 criterion 3).

---

## 2. The ground tilt

The mockup's rule: *"hull, legs, barrel and shadow rotate with the ground
under the mobile, measured 25 units each side and capped at about 46°. Shot
angle is the barrel angle plus the tilt toward the facing direction.
Recompute after every step and crater."*

In a `shared/` function used by the server and the client (the heights are
ROW indices; multiply by `cellSize` = 10):

```
s = atan2(surfaceY(x+25) - surfaceY(x-25), 50)   // screen coords, y down; clamp to ±0.8 rad
worldTheta = (facingRight ? aim : 180 - aim) - degrees(s)
```

- `aim` is the player's barrel angle. The aim clamp and the true-angle band
  apply to **the aim**, never to `worldTheta`.
- `worldTheta` may leave 0..180. `sinDeg` must accept it, and the rounding
  must be consistent on both ends of the wire.
- Rear-facing mobiles (aim 130..170) use the same formula.
- **Muzzle:** take `muzzlePoint`'s offset from the anchor and rotate it by
  `s` before adding the anchor.
- **Draw:** translate to the anchor, rotate(`s`), then mirror. The drop
  shadow offset stays up and right **on screen** — it is applied before the
  rotation, so it never mirrors with the character.
- Sample with interpolation so the tilt does not jump per cell.

**The 25-unit sample and the ±0.8 rad cap are design picks, not values from
the original.**

**The RULE is the original's**, and the second pass over the decompilation
read it straight out of the original's code, at three sites:
`State11_InBattle_HandleFireInput.c:672-719` (all three shot types),
`State11_InBattle_HandleMouseInput.c:842-897`, and
`AlignMobileToTerrain.c:292-330` for the absolute angle itself —
`θ = aim + slope`, or `180 − (aim + slope)` when the mobile faces the
other way (`gunbound-original-mechanics.md` §2.3, **[BINARY]**; `spec.md`
§5). The shot spawner is handed that absolute angle
(`Mobile07_MainAction.c:100-110`), the model is drawn tilted by the same
slope and the aim indicator at the **world** angle
(`RenderMobile.c:171-194`, `State11_InBattle_Render.c:1655-1665`,
`:1937-1948`).

Three details the original settles, and one it does not:

- **The aim clamp is the aim ALONE** — the original's clamp comparison
  carries no terrain term (`HandleFireInput.c:410-441`), so the ground
  changes the world angle and the reach and never the legal aim. ✓
- **The original's span is half the mobile's width** (three probes: the
  mobile's column and ± W/2), so it is **per-mobile**; ours is a fixed 25
  units. The original also **folds** the angle into (−90°, +90°] rather
  than clipping a magnitude — our ±0.8 rad cap is ours.
- **The true-angle band's axis is NOT settled by the original** — no
  impact-angle-vs-band comparison exists in the port — so ours is a
  decision, recorded as `ours` and never claimed as the original's. ✓
- **The original's maths ran CLIENT-side** (it broadcast the resulting
  world velocity); we run a server-authoritative simulation, so both ends
  must derive the identical tilt from the identical heightmap.

See §6.

---

## 3. The Warden

The repo's name for the original's sky satellite is **Warden**
(`legal-stance.md` §4: *Thor → **Warden**, a persistent satellite*). It is
already a weather event (`shared/weather.js`: `{ id: "warden", ourName:
"Warden", protocolBit: 17 }`).

**Shape.** A winged hex core with a downward spike. One `chassis()` holds
the polygons and the per-theme dressing. Drawn at **1.25**.

**Beam colour by theme** (the designer's own values, in the pack's theme
order):

| Theme | Beam |
|---|---|
| Sunset dock | `#ffd978` |
| Moonlit jungle | `#6ff0e0` |
| Glacier | `#2f7fe0` |
| Lava cavern | `#ff7a18` |
| Toxic swamp | `#d4ff3d` |
| Neon dusk | `#ff4fd8` |

**Per-level dressing.** Dock: sails and lamps. Jungle: horns and vines.
Glacier: crystals. Lava: furnace pods and chains. Swamp: dripping tanks.
Neon: antennae and a spinning halo.

**Sequence.** Idle: hovers at y ≈ 135, drifts x 410 → 870, a small scanning
tilt. Strike: **0.9 s** of turning to the target with a dotted sight line
and a charge, then a **0.45 s** beam. The body rotates so the spike follows
the beam; the hanging dressing (chains, vines, lamps) stays gravity-down.
The beam stops at the first ground it meets.

**In the game it is gameplay, not scenery.** Draw it at parallax **1** (the
mockup uses 0.8), and have the **server** decide the target, the first
ground hit, the damage and the crater. The client only plays the event
back.

**No hammer, no lightning, no Norse motifs** (`GOAL.md` §2,
`legal-stance.md`).

---

## 4. The six levels

The pack's theme order and the mockup's `L` order are the same, and each
level's maps are the repo's maps that name that theme
(`shared/terrain.js` `MAP_SOURCES`).

| # | Theme | Maps | Shadow | Designer's notes |
|---|---|---|---|---|
| 1 | Sunset dock | Hollow, Hero's Shore | `#ffd978` | *Harbor at golden hour: two depths of cranes and moored boats.* / *Sun rays turn slowly, the reflection shimmers, a cargo crate swings and gulls cross.* / *Nets, ropes and a piling frame the view; lanterns sway from the cables.* / *The warm gold drop shadow and the low sun make this the clearest read. Use it as the baseline map.* |
| 2 | Moonlit jungle | Harbour Town | `#6ff0e0` | *Moonlit canopy with a half-buried stone idol.* / *The idol's eyes wake and dim, vines sway, fireflies pulse and a pair of eyes blinks in the brush.* / *Oversized fern fronds in all four corners give the deepest sense of looking through the jungle.* / *Cyan drop shadow against deep teal. Fireflies stay above the ground line and well below shot brightness.* |
| 3 | Glacier | Serenity, Practice Slope | `#ffffff` | *Ice shelf with a whale frozen inside the middle-distance glacier.* / *Aurora ribbons roll, a glint sweeps across the ice over the whale, and snow falls at two depths.* / *Icicles hang from the top, longest at the edges.* / *White drop shadow on a pale sky is the weakest contrast of the six. Keep mobiles below the horizon line and darken the sky behind them if testing shows loss.* |
| 4 | Lava cavern | Wyrmspire, Warmtower | `#ff5a1f` | *Ruined forge hall inside a volcano, lit from below.* / *Two lavafalls pour, bubbles swell, a hanging cage swings and embers rise.* / *Heavy stalactites and boulders make this the tightest, most enclosed frame.* / *Orange under-light and drop shadow. The cavern ceiling is scenery only, so high-angle shots must pass through it freely.* |
| 5 | Toxic swamp | Deeproot, Ironshaft | `#d4ff3d` | *Drowned mangroves and a rusted outflow pipe.* / *Lantern pods bob and glow, the pipe drips, fog drifts in three bands and gas bubbles rise.* / *Twisted roots and reeds frame the sides and leave the top center open.* / *Acid-green shadow. Keep fog behind the terrain so it never hides a mobile. Ironshaft could push the pipework further.* |
| 6 | Neon dusk | Skyline, Starfall | `#ff4fd8` | *Rooftops against a striped retro sun.* / *Windows switch on and off, a monorail crosses, a neon ring stutters and a star falls.* / *Sagging cables, a fire-escape mast and a street lamp.* / *Magenta shadow. Pink and cyan scenery competes with Sable, Vesper and Zephyr, so dim the windows if playtests confuse them.* |

The per-level recipe — the far shapes, the middle structures, the live
animation, the front frame, the surface props and the airborne particles —
is in `20-level-scenes-reference.js`, object `L`. That file is the
**recipe**; this document is the **rule**.

---

## 5. What the mockup and the game disagree about

| The mockup | The game | Decision |
|---|---|---|
| Mobiles drawn at 0.72 | 1 pack unit = 1 px (B89) | **The game's scale stands.** The pack's ground anchor (105, 128) and the mobile's size are pinned by B89/B99; the mockup's 0.72 is a mock-only choice. The muzzle, the hit tests and the renderer must agree on the game's scale. |
| A 12 px gap between the feet and the surface | B99 owns that gap | **B99 first.** The tilt rotates about the pack's ground anchor, so the gap must be settled before the rotation. |
| A smooth fake terrain profile in pixels | the real seeded heightmap | **The game's heightmap stands.** The smoothing is visual only, and craters must still read true against the real profile. |
| Four mobiles (Bastion, Wyrm, Marshal, Hoarfrost) | sixteen | **All sixteen tilt and aim.** |
| Illustrative barrel, ballistics, crater size, shot speed | the game's own | **The game's rules stand.** The mockup is a picture, not a ruleset. |
| Front frame at 1.45× | the repo's layer 4 was 1.60× (style-bible §4, pinned by B24's tests) | **B139: the mockup's 1.45 stands.** B139 explicitly names the front frame at 1.45 so the pointer pan separates depths exactly as the mockup's `p = f => -cam * 90 * f` does; the B24/B45/B46/B58/B104/B124 tests were updated with it. |
| Fonts and controls | the game's own UI | **The game's UI stands.** The mockup is not a UI design. |

---

## 6. The open decisions — ANSWERED, from the original

The designer's handoff said plainly: *"ask the designer; do not invent."*
And then: *"You should be able to answer 1-4 from the original gunbound:
thors hammer rules. That's how i want it o function. We can tweak it from
there, but let's start there."*

**So the four questions are answered from the original's own record** — the
period documentation of the original (2004), the decompilation of the
original's client, and our own traced rule. The full write-up, with every
source named and the one recorded disagreement:
**`docs/thors-hammer-1to1/reference/warden-the-satellite.md`**. The rule
rows, with their `Prov` and `Verdict`: **`spec.md` §8.5**.

| # | Question | The original's rule | Where it comes from |
|---|---|---|---|
| 1 | **When does it strike?** | **A projectile that hits the land or a player makes the satellite fire a laser at the point of impact.** A shot that hits nothing does not. | the 2004 guides: *"any projectile which hits the land or a player causes Thor to fire a laser at the point of impact"* |
| 2 | **How much damage?** | The satellite's **power level rises with the damage the laser itself has delivered**, through six levels — thresholds 0–200 / 201–700 / 701–1800 / 1801–3900 / 3901–6800 / 6801+ — and the level sets the damage per hit: **100+ / 160+ / 220+ / 300+ / 400+ / 550+**. | the *Authoritative Study* (April 2004). **The two period sources agree on the thresholds and disagree on the per-hit damage** (the FAQ gives 150+/175+/200+/250+/275+/300+); both are recorded and the disagreement is not resolved |
| 3 | **How big is the crater?** | **The laser creates a hole in the land in the way of the beam** — it digs down through the ground above the impact point. **The hole's size is undocumented by any source.** | the behaviour is the original's; the 42 px is the mock-up's, and ours |
| 4 | **How long, and can it hit its own team?** | The **effect lasts the number of players at the start of the game** (6 in a 3v3). The beam hits **whatever is in the way** — including a team-mate, and including the shooter. | the 2004 guides: *"you might dual on thor, and have the beams hit you instead"* |

**And the ground tilt is the original's too, not a design pick.** The
designer's second point — *"the character models should be relative to the
angle the ground is they stand on … The original game did this as well"* —
is the rule the original's own client implements in
`AlignMobileToTerrain` (0x0045ba50): a mobile is aligned to the terrain
once per physics tick, the slope is derived from three ground columns
around it, and it is **mirrored by the facing flag** — negated and +180°
when the flag is clear. That is exactly `θ = aim + slope`, or
`180 − (aim + slope)` when the mobile faces the other way
(`gunbound-original-mechanics.md` §2.3, **[BINARY]**; `spec.md` §5).

The consequence, and the strategy the designer describes: the aim and the
true-angle band stay in the **player's own frame**, and the ground is
added on top — so the same mobile, at the same aim, launches at a higher
world angle when it faces uphill, and **reaches further**. Flat ground
cannot reach as high.

**Still open, and still the designer's:**

3. **The mobile draw scale** — settled above: the game's scale stands.
4. **Not designed at all:** stage hazards, the other weather events, sound,
   and narrow-screen cropping.

**The tweaks we may want later** are listed in B112 — the hole's size, the
per-hit damage ladder, the beam's visible duration. The original's
behaviour is the baseline; those three are the knobs.

---

## 7. The bead map

| Bead | Lane | What |
|---|---|---|
| B101 | logic | the shot leaves the way the barrel points — the left-facing fix, first |
| B102 | logic | the ground tilts the shot — the shared tilt, the server's launch |
| B103 | art | the mobile tilts with the ground |
| B104 | art | the scenes' baked layers and their depth |
| B118 | art | the sunset dock scene |
| B119 | art | the moonlit jungle scene |
| B120 | art | the glacier scene |
| B121 | art | the lava cavern scene |
| B122 | art | the toxic swamp scene |
| B123 | art | the neon dusk scene |
| B124 | art | the Warden |
| B112 | logic | the Warden's rules |

**One bead per PR.** The six scenes are six beads because the designer's
handoff asks for one theme per PR, and because a scene is a big enough piece
of work to review on its own.
