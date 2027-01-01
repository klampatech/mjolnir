# The level mock-ups — the design of record

**Date:** 2027-01-01 · **Status:** design of record for the levels
**Supersedes:** `docs/design/mockups/20-level-scenes-reference.js` (the
first version of the mock-up, six levels, one art pass)

The mock-up itself is `docs/design/mockups/2027-01-01-level-mockups.html`
— one HTML file with all eleven levels, a level picker, and each level's
own design notes. The eleven reference frames captured from it live in
`docs/design/mockups/2027-01-01-level-mockups/level-N.png`, one per
level, at 1280×720 with motion stopped.

This doc records what the mock-up says, so a lane building a level does
not have to read the mock-up's source to find out.

---

## The eleven levels

| # | map | theme | mock's level name | reference frame |
|---|---|---|---|---|
| 1 | Hollow | `moonlit-jungle` | Moonlit jungle | `level-1.png` |
| 2 | Harbour Town | `sunset-dock` | Sunset dock | `level-2.png` |
| 3 | Serenity | `glacier` | Glacier | `level-3.png` |
| 4 | Skyline | `neon-dusk` | Neon dusk | `level-4.png` |
| 5 | Hero's Shore | `rosewreck-shore` | Rosewreck shore | `level-5.png` |
| 6 | Deeproot | `toxic-swamp` | Toxic swamp | `level-6.png` |
| 7 | Wyrmspire | `lava-cavern` | Lava cavern | `level-7.png` |
| 8 | Warmtower | `terracotta-noon` | Terracotta noon | `level-8.png` |
| 9 | Practice Slope | `windmill-meadow` | Windmill meadow | `level-9.png` |
| 10 | Starfall | `starfall-crater` | Starfall crater | `level-10.png` |
| 11 | Ironshaft | `iron-headframe` | Iron headframe | `level-11.png` |

The mock-up's own `#level-N` hash selects a level, and it selects them in
**this** order. The map-to-theme assignment is the mock-up's: **Hollow and
Harbour Town swap** — the repo has them the other way round today, so the
game's Hollow shows a dock.

## The mock-up's rules for every level

These are the mock-up's own words.

**Layer stack and parallax** (share of camera movement): sky 0, far 0.15,
middle 0.4, terrain and mobiles 1, front frame 1.45.

**Depth of field:** bake far, middle and front layers once, by drawing
small and scaling up (far ⅓, middle ½, front ⅓). No per-frame blur or
canvas filters. Terrain and mobiles stay sharp.

**Ground orientation:** hull, legs, barrel and shadow rotate with the
ground under the mobile, measured 25 units each side and capped at about
46°. Shot angle is the barrel angle plus the tilt toward the facing
direction. Recompute after every step and crater. The shared and client
code has tilt handling (`shared/tilt.js`, B102) and it must be recomputed
after every step and crater.

**Contrast:** a soft haze in the level's sun colour sits behind the
terrain, and a thin rim in the shadow colour traces the ground.

**Destructible ground:** only the heightmap is solid. Surface props belong
to their column and vanish when it is carved. Background scenery is never
solid.

**Front frame:** stays at the top and corners, has no collision, and fades
to 25% when a shot passes behind it.

**Character light:** the pack's hard drop shadow in the level colour, a
faint light pool behind each mobile, and a flash on impact. The active
player's pool breathes.

**Colour budget:** scenery glows stay smaller and dimmer than player
accents and shots. Neon and lava need checking with eight players on
screen.

**Reduce motion:** ambient loops and camera drift stop. Shots still fly.

**Not designed here:** stage hazards, weather events, sound and
narrow-screen cropping. The terrain uses each map's real profile from the
repo.

## What the mock-up's handoff asks for

1. **Add the five new palettes** (the last five entries pushed to `T`, the
   beam colours in `BEAM`) to
   `art/pack/roster-2026-12-29/level-themes.json`, then run
   `art/src/themes/build.mjs`.
2. **Set each map's theme** as the table above — including the Hollow and
   Harbour Town swap.
3. **Port each level's `far`, `mid`, `live`, `front`, `prop` and `air`
   functions** into `client/render`. The art was revised in layers, so
   port what ends up running, not the first definition.
   `Object.assign` and later assignments replace functions, and some later
   blocks wrap the earlier one. Starfall's `live` redraws the baked middle
   layer over the meteors so they pass behind the rim, so keep both parts.
   Skyline's wrapper mutes `g.arc` to hide the old ring; in the game,
   delete the ring instead.
4. **Keep the mock-up's seeds and draw order** so the bakes match. Update
   tests that expect six themes.
5. **Check mobile contrast** on Windmill meadow, Terracotta noon and
   Serenity with eight players.

## What changed in the first six

The mock-up is the **fourth** art pass. The repo carries the first.

- **All levels now use their real map terrain.**
- **Harbour:** varied boats, a lighthouse, cargo on a real crane jib.
- **Jungle:** rooted trees and a carved head seated on temple steps.
- **Glacier:** the whale sits *inside* the ice; icicles hang only from
  overhangs.
- **Lava:** a coiled spire, flowing falls into a lake, a cage hung from
  rock.
- **Swamp:** lanterns hang from boughs; the pipe drains a tank.
- **Neon:** the floating ring is now a rooftop billboard.

## The Warden

The mock-up's sky satellite is **our** Warden (`art/src/scenes/warden.js`,
B124) — the repo's name for it, with no hammer shape and no lightning.

- **Shape:** a winged core and a lower spike. The whole body rotates so
  the spike points down the beam. Chains, vines and lamps keep hanging
  with gravity.
- **Sequence:** idle drift and scan, then 0.9 s of turning to the target
  with a dotted sight line and charge, then a 0.45 s beam. The beam stops
  at the first ground it meets.
- **Per level:** Dock has sails and lamps, Jungle horns and vines, Glacier
  crystals, Lava furnace pods and chains, Swamp dripping tanks, Neon
  antennae and a spinning halo. The core takes the level's beam colour.
- **For the game:** strike timing, damage, crater size and whether it
  follows every shot are rules decisions. The mock-up's values are for
  show.

## Two decisions this doc makes

**Light is painted, not glowed.** The mock-up draws its glows with radial
gradients (`glow()` → `createRadialGradient`). The repo's rule is the
opposite and it is not new: *"Light is painted, not glowed: no radial
gradients, no shadow blur, no breathing glow"* — B58, and the v1 mock-ups
were ported the same way. **The mock-up's composition is the target; its
technique is not.** A glow becomes concentric painted discs and layered
washes.

**The mock-up is a design document, not production code.** It is not
pasted into `client/`. The game's renderer and scene system stay, and the
mock-up's *functions* are ported into them.

## The mock-up's own contradictions, and how they are resolved

The mock-up disagrees with itself in three places. The resolutions:

| where | the mock-up says | resolution |
|---|---|---|
| the five new themes' `wardenBeam` | it pushes them with `wardenBeam: shadow`, but its `BEAM` array is what its renderer actually draws, and its handoff says *"beam colors in `BEAM`"* | **`BEAM` wins** — it is the colour in the frame the mock-up draws |
| the five new themes' `hills` | the mock-up's `T` has no `hills` for them | each takes a colour the mock-up itself uses for that level's ground band (B147) |
| the sun of Terracotta noon and Starfall crater | the mock-up sets radius `0` and draws those suns as a banded disc and a crescent in the far layer | the sun is **not** a disc for those two levels; it is part of the far layer |
