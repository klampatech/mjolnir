# Mjölnir style bible

*The one art decision, made once. Kyle, 2026-12-28.*

**Decision: silhouette art, in the lineage of the Donkey Kong Country
silhouette stages.** Foreground objects are near-black shapes against a
warm, layered sky. The work goes into the *background* — parallax layers,
atmospheric depth, lighting, and particles — not into the silhouettes
themselves.

This is the "one decision, made once" `GOAL.md` §6 requires, and it settles
the art question that would otherwise block every asset.

---

## 1. Why this style

- **It is legible.** An artillery game needs terrain, craters and mobile
  silhouettes to read instantly at gameplay scale. Black-on-bright is the
  cheapest possible read, and it survives being scaled down to a phone.
- **It is cheap to produce well.** The silhouettes are few, bold and
  repeatable; the polish budget goes into lighting and motion, where the
  eye actually spends its time. A small team can hit it; a small AI-assisted
  pipeline can hit it.
- **It is ours.** It is not a genre's house style in the way "2002 pixel
  art" would be — it is a way of building a picture out of value
  relationships rather than detail.
- **It keeps us clear of the original.** The original's art is 2D
  pixel-sprite work with detail. Ours is silhouette-and-light. Nobody will
  confuse the two, which is exactly what `GOAL.md` §2 asks for.

**Kyle's note, and it is the working brief:** *"Makes the art easy and
will look good. We can put good work into the background animations,
parallax, and particles effects / lighting to amp up the visual
fidelity."*

That is the whole thesis: **the background is the art.**

---

## 2. The value structure

Every frame is built from a small number of flat value planes. Nothing in
the foreground carries interior detail.

| Plane | Value | Role |
|---|---|---|
| Sky | gradient, warm to cool | the light source and the mood |
| Far silhouettes | 25–40 % against sky | distance, scale, place |
| Mid silhouettes | 55–70 % | the readable action plane |
| Near silhouettes | 85–100 % (near black) | the stage the fight happens on |
| Accent | fully saturated | **only** the things that matter right now |
| Projectiles + muzzle flash | brightest in frame | the thing you are tracking |

**Rule: the accent colour is a scarce resource.** At most three things in
a frame are fully saturated at once — the two players' mobile and whatever
is in flight. If everything is bright, nothing is.

---

## 3. Palette

Warm tropical dusk, with a cold counterpoint. Values are given as the
**silhouette fill** and the **sky behind it**, because that relationship is
what the style is made of.

### Sky ramp (top → horizon)

| Stop | Hex | Note |
|---|---|---|
| zenith | `#1B1B3A` | deep indigo |
| upper | `#4A2C5C` | violet |
| mid | `#A63D5B` | rose |
| lower | `#E86A3C` | orange |
| horizon | `#FFC24B` | amber |
| sun core | `#FFF1C9` | the hot centre |

### Silhouette fills

| Name | Hex | Use |
|---|---|---|
| `far` | `#5A3A5E` | distant hills, far foliage |
| `mid` | `#331F38` | mid-ground structures, trees |
| `near` | `#120C16` | the playfield terrain, foreground props |
| `haze` | `#FFC24B` at 12–20 % | atmospheric wash between layers |

### Accents (scarce)

| Name | Hex | Use |
|---|---|---|
| `playerA` | `#FF4D4D` | player 1's mobile, their shots, their HUD |
| `playerB` | `#4DA6FF` | player 2's mobile, their shots, their HUD |
| `neutral` | `#FFD166` | wind, weather, ambient light |
| `danger` | `#FF2E63` | incoming damage, lethal states |
| `heal` | `#7CE38B` | heals, positive events |

**Player colours are fixed and never reassigned.** A player must be
identifiable by colour alone at a glance, from across the screen, with the
terrain on fire.

### Terrain

Terrain is `near` silhouette fill, with a 1–2 px `playerA`/`playerB` rim on
the lit side and a soft `haze` bounce along the top edge, so a ridge reads
as solid ground rather than a hole in the sky. Craters cut into terrain
inherit the same treatment.

---

## 4. Parallax and depth

Five layers, back to front. The camera scrolls; the fight happens on
layer 3.

| # | Layer | Scroll | Content | Notes |
|---|---|---|---|---|
| 0 | Sky | 0.00× | gradient, sun, cloud bands | slow colour drift over a match |
| 1 | Far | 0.15× | mountain / city / canopy silhouettes | lowest contrast |
| 2 | Mid | 0.40× | trees, structures, distant figures | the "place" layer |
| 3 | **Playfield** | 1.00× | **terrain, mobiles, projectiles** | the only layer with crisp edges |
| 4 | Near | 1.60× | foreground foliage, vines, grass, rain | frames the action; must not hide a mobile |

**Rules**

- Layer 4 may occlude, but never a mobile in flight. Any foreground element
  that would cross the playfield fades to 25 % alpha when a projectile is
  in the air.
- Layers 0–2 drift in colour over a match (dawn → dusk → night) so a long
  match visibly progresses without any gameplay change.
- Haze sits between every pair of layers, stronger toward the back.
- Parallax is **decoration, never information**. If a gameplay-relevant
  position can only be read on a parallax layer, that is a bug.

---

## 5. Lighting, particles, and effects

This is where the polish goes.

**Lighting.** One dominant key light per map, from the sun's position,
plus a weak fill from the opposite side. Shadows fall consistently. When
the weather changes (overcast, storm, eclipse), the key light's direction
and colour shift and every silhouette re-lights. A single map must be able
to look like three different times of day without redrawing the terrain.

**Particles**

| Where | What | Budget |
|---|---|---|
| ambient | drifting motes, pollen, embers, rain, snow | 40–120, screen-space |
| wind | streaks along the wind vector, aligned to the force | scales with force, 0–60 |
| muzzle | short cone of sparks + a smoke puff | 12–24, 0.4 s |
| impact | debris + dust ring, scaled by blast radius | 16–48 |
| crater | slow dust plume, long-lived | 8–16, 2 s |
| weather | lightning flash, force beam shimmer, tornado debris | per-event |

**Screen shake is scaled by damage dealt, not by blast radius** — a big
hit should look bigger *and* feel bigger.

**Lighting on projectiles**: every projectile carries its own small light,
so a shot in a dark scene is the brightest thing on screen. That single
rule does more for readability than anything else in this document.

---

## 6. Characters and mobiles

Our 16 mobiles are **original designs** occupying the original's 16 stat
roles. They are silhouettes too — which is what makes 16 of them
affordable, and what keeps them clear of the original's sprite art.

- Each mobile is a **distinct, readable outline**. Silhouette means the
  outline IS the character design, so it must be unmistakable at 40 px
  tall and identifiable from its back.
- Each carries a **one-accent detail** (a plume, a lens, a banner) so the
  silhouette has a focal point.
- Rear-facing mobiles (two of them) face the other way — a deliberate,
  readable signal, and a real tactical tell.
- No mobile may be drawn as a hammer, a thunderbolt, a winged helmet, or
  anything else that reads as Norse mythography (`GOAL.md` §2).

---

## 7. What we do not do

- **Not 2002 pixel art.** A pixel-art homage drifts toward the original's
  presentation and invites the comparison we are avoiding.
- **Not a Thor/Norse/thunder theme.** No hammers, no lightning-bolt logos,
  no runes, no Norse HUD. The original's "Thor" weather becomes our own
  object with our own name (see `legal-stance.md`).
- **Not traced from the original's assets.** Reference screenshots are used
  for *layout and interaction* only. Character art is never referenced —
  we take the stat tables instead (`GOAL.md` §6).
- **Not flat.** A silhouette style with no light, no depth and no motion
  is a styleboard, not a game.

---

## 8. Rendering implications

The style is renderer-agnostic on purpose.

- **Canvas 2D is the default and the fallback** (`GOAL.md` §8). Every
  silhouette is a filled path; every parallax layer is one draw call with a
  translate; every particle is a small sprite. The whole style is cheap in
  2D.
- **`?renderer=three` may exist behind a flag** and never changes the 2D
  path's behaviour. The 2D path's output must hash identically whether or
  not the 3D path exists — this is the same rule Crater Kings learned the
  hard way with its `?renderer=three` spike.
- The art pipeline produces **vector paths** (or a path plus a fill rule),
  not rasters, so both renderers consume the same source. This is the
  strongest argument for the style: it is renderer-neutral data.
- Parallax and particles are **decoration layers** and must live outside
  the simulation. The sim stays renderer-agnostic and deterministic
  (`GOAL.md` §8) — the art never feeds back into the rules.
