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

## 0. The 2026-12-29 interface amendment (B54)

*Kyle's new UI design, received 2026-12-29. The design of record is
`docs/design/2026-12-29-ui-mockups.md` and `docs/design/mockups/`.*

The interface was re-drawn from the ground up. This section amends the
palette, the panel language and the type for the **interface**; it does not
contradict the style's principles. **Silhouette first. Light is painted.
Slow and cozy.** Those three survive verbatim, as does every technique rule
in §3.1–§3.3 and the lighting/parallax/particle discipline in §4–§6. The scene's own palette
(§3's sky ramp and accents) remains the renderer's palette until the battle
scene bead reskins it; the interface palette below is the one screens use.

### The new palette

`art/palette.json` carries these tokens in its `design` category (exact
hexes from the design document §3) and the mockups' extra colours in `ui`:

| Token | Hex | Role |
|---|---|---|
| `design.night` | `#1c0d10` | silhouettes; panel fills at 93 %; dark ink |
| `design.sand` | `#ffe6c4` | text, headings, watermark pattern |
| `design.sun` | `#f7bb3d` | primary action, counters, power bar |
| `design.coral` | `#c4161c` | commit action |
| `design.rim` | `#ffd56a` | character light; the inverted drop shadow |
| `design.ember` | `#ee7a2a` | the 3 px torn panel edge |
| `design.dusk` | `#3b3462` | menu gradient first stop (20 %) |
| `design.plum` | `#8a3440` | menu gradient middle stop (52 %) |
| `design.clay` | `#c65a26` | menu gradient last stop (80 %) |
| `design.sky` | `#625d8c` | stage 1 sky |
| `design.teamRed` | `#8f1d1a` | red team name plate |
| `design.teamViolet` | `#453e70` | violet team name plate |

The mockups' extras — rule `#5a2a24`, hover `#4a201e` at 94 %, dark edge
`#2b161a`, muted rule `#6b3a34`, deep rule `#8a3222`, live `#e8232b`, warm
mid `#c4553f`, ember deep `#a92d1c`, alert `#ff5a4d`, and the battle HUD's
cold ink set (`#14181d`, `#eef3f6`, `#08222b`, `#7ee7ff`) plus the white
mark `#ffffff` — are `ui.*` tokens in `art/palette.json`.

**The accent budget survives**: at most three fully saturated things in
frame (`rules.scarceAccent` stays 3). `sun` and `coral` are the interface's
two action accents; the scene keeps to one.

### Panels are cut paper

Every panel is the same torn-paper rectangle: `night` at 93 %, a **3 px
`ember` rule** along the top, and **one** torn `clip-path` polygon
(`art/src/ui/design.js` `PANEL_POLYGON`, mirrored in `client/styles.css`'s
`--mjolnir-panel-clip`). The torn edge is the language, not a per-panel
decoration; there are no rounded corners or soft shadows.

### The type

**Rowdies 700** is the display face — titles, section heads, buttons.
**Figtree 500** is the body face — body, labels, chat, at 16 px by default.
The sizes are named once in `client/styles.css` `:root`: 110 px wordmark,
30 px panel title, 24 px section head, 20 px button/card headline, 16 px
body (plus the 48 px results headline). Both families ship as woff2 subsets
in `client/fonts/` under the OFL.

### The inverted drop shadow

The signature: a `rim`-coloured copy of a silhouette sits **behind** the
black shape, offset about **3 %** toward the light, hard edge and **no
blur**. The offset mirrors when the character faces the other way. It is
the same separation trick as B35/B36's rim, in the new palette
(`art/src/ui/invertedShadow.js`).

### Motion

Every timing the design names is named once — in `art/src/ui/motion.js`
and the `--mjolnir-motion-*` custom properties — and **Reduce motion stops
every loop**: both the `prefers-reduced-motion: reduce` media query and the
in-game *Reduce motion* setting (`data-reduce-motion="true"`) disable all
ambient animations and transitions.

### The hammer watermark

The log-in screen's watermark is a **hammer** (the design's own note:
*"Icon: hammer."*). §7 below still holds: **no Thor/Norse/thunder theme**.
The mockup's hammer is a generic construction hammer, not a Norse one, and
it is Kyle's own artwork; it is implemented as the design shows it (the
newest word from the designer), and the question is raised with Kyle in the
design document §12. If he prefers, swapping it for another of the seven
menu icons leaves §7 untouched.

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

**Rule: the scene is unsaturated. The saturated things are the players and
the shot.** Nothing in the landscape competes with the eight player accents
and the projectile. The accents are small, they are *keyed* (§3.1), and they
never bleed — so a frame can carry eight of them and still read as a
silhouette picture.

**The eight-player problem.** In a 4v4 there are eight mobiles on screen.
If they were all near-black, the frame would be eight black blobs on a
landscape and nobody could tell whose shot was whose. So **each mobile
carries a signature splash of colour** — the technique the reference art
uses, and the reason it reads at a glance: the body stays black, and the
*identity* is one small bright shape on it.

### 3.1 The signature splash

**The splash's SHAPE belongs to the mobile. The splash's HUE belongs to the
player.**

- The **shape** (a scarf, a bandana, a visor, a fin, a tail-tip, a
  shoulder-guard) is part of the mobile's design. It is what makes a mobile
  recognisable at a glance, alongside its outline.
- The **hue** is the player's seat colour. So in an 8-player match, all
  eight are distinguishable by colour alone — **even when two players pick
  the same mobile**, which is exactly the case the shape alone cannot solve.

**THE ACCENT IS A DETAIL OF THE MODEL, NOT A BADGE APPLIED TO IT.**

A splash is not a geometric primitive stamped onto a silhouette. It is not
a triangle, a circle or a diamond parked on the hull. It is a **part of
the mobile** — the fin that grows out of the hull, the plume that trails
from the exhaust, the bandana around the neck with its tail flying, the
visor band that follows the curve of the canopy.

Three rules, and they are what make the technique read:

1. **It flows with the body.** The accent's lines follow the model's own
   lines — the same curve language, the same weight, the same corner. A
   splash that could be moved to any other mobile and still fit is a
   sticker, not a detail.
2. **It changes the silhouette.** The accent is part of the outline where
   it meets the sky. A mobile's character is its outline *plus* its
   accent; you should be able to name the mobile from the outline alone.
3. **It is one form.** One connected shape, not three triangles in a row.
   It may be compound, but it reads as one thing.

This is the reference *technique*, never the reference *art*: a cloth
around the neck with its tail flying in the wind, not a triangle stuck to
a chest.

**Every splash is bounded by a 1–2 px near-black keyline.** This is the
detail that makes the technique work. Without the keyline, a red splash on
a near-black body against an amber sky loses its edge. With it, the splash
holds against any sky, any terrain, and any other splash.

**A splash is a shape, never a glow.** No rim-light, no bloom, no gradient
inside the splash. It is a flat fill with a dark keyline — the same
discipline as the silhouettes themselves.

### 3.2 The eight seat colours

Spread across the wheel, high chroma, chosen to be told apart at 40 px and
at full screen.

| Seat | Name | Hex |
|---|---|---|
| 1 | Signal Red | `#FF3B5C` |
| 2 | Ember Orange | `#FF7A1A` |
| 3 | Sun Yellow | `#FFD60A` |
| 4 | Lime | `#9BFF3D` |
| 5 | Spring | `#00E88F` |
| 6 | Cyan | `#22D3EE` |
| 7 | Azure | `#4C8DFF` |
| 8 | Magenta | `#E85CFF` |

**Seat 1 is Signal Red and seat 2 is Azure**, because those are the two a
first-time player will look for. The rest are assigned by seat and never
reassigned mid-match.

**Yellow and orange are the weak pair** against an amber horizon. That is
why the keyline is not optional — and why the sky ramp (§3.3) keeps the
horizon band narrow rather than letting it fill the frame.

### 3.3 The sky ramp (top → horizon)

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

### Accents (the scene's non-player colour)

The eight **seat colours** are in §3.2 — those belong to players and to
nothing else. These are the colours the *world* is allowed to use, and they
are deliberately few and deliberately duller than the seat colours, so a
player accent always wins.

| Name | Hex | Use |
|---|---|---|
| `neutral` | `#FFD166` | wind, weather, ambient light, the sun's glow |
| `danger` | `#FF2E63` | incoming damage, lethal states |
| `heal` | `#7CE38B` | heals, positive events |
| `keyline` | `#0B0810` | the 1–2 px keyline around every splash |

**Seat colours are fixed and never reassigned.** A player must be
identifiable by colour alone at a glance, from across the screen, with the
terrain on fire. **The world never uses a seat colour** — no amber sky, no
green foliage, no red foliage. If the landscape wore the player's colour,
the player would stop reading.

### Terrain

Terrain is `near` silhouette fill, with a 1–2 px rim on the lit side and a
soft `haze` bounce along the top edge, so a ridge reads as solid ground
rather than a hole in the sky. Craters cut into terrain inherit the same
treatment.

**THE RIM CARRIES THE LIGHT, NEVER A SEAT COLOUR.** The rim takes the key
light's colour — warm `neutral` `#FFD166` in clear weather, cool `#5A4A6A`
under overcast, storm and eclipse — on the **lit side only**. It does not
take a player's colour, and it does not take the colour of whoever is
nearest. A rim that changes hue with the players is not light, it is a
label — and a label on the landscape stops the player reading the
landscape. (The rule here used to say "the seat colour of whoever is
closest" and then, two lines later, that the rim "only carries light".
Those cannot both be true. The light is the truth.)

### 3.3 Lighting separates; the splash identifies

**Two different jobs, two different mechanisms.** This is the whole reason
the game is legible, and the two must never be confused.

- The **splash identifies**: *whose* mobile is this. It is the only
  saturated colour on a body — a flat shape with a keyline.
- The **lighting separates**: *where* this shape ends. The rim light on the
  lit edge of a silhouette is what makes a near-black form readable
  against a near-black ground.

A near-black body standing on a near-black mountain is one blob. The rim
light draws the edge, and the shape comes back. This is the reference
technique: the silhouette stages separate their characters from their
backgrounds with **value and light**, never with outline detail — and
where the background is dark, the separation comes from the lit edge
rather than from making the character lighter.

| | splash | rim light |
|---|---|---|
| job | identity | separation |
| where | on the body, integrated into the model | on the silhouette's lit edge |
| colour | the player's seat colour | the key light's colour |
| form | flat fill, 1–2 px keyline | a 1–2 px stroke, lit side only |
| never | a glow, a gradient, a badge | a seat colour, a halo |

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
| 4 | Near | 1.45× | foreground foliage, vines, grass, rain | frames the action; must not hide a mobile |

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
- **The body is always `near` (#120C16).** Every mobile is a near-black
  silhouette. The body never takes a colour of its own.
- **Each mobile carries exactly one signature splash** — a small shape
  (a scarf, a bandana, a visor, a fin, a tail-tip, a shoulder-guard) in
  the **seat colour** of whoever is driving it, with a 1–2 px `keyline`
  border. This is the rule that makes a 4v4 legible: eight near-black
  mobiles, each with one bright keyed shape, all distinguishable at a
  glance.
- The splash's **shape belongs to the mobile** and its **hue belongs to the
  player** (§3.1). Two players may pick the same mobile; the silhouettes
  match and the splashes do not.
- **Rear-facing mobiles face the other way** — a deliberate, readable
  signal, and a real tactical tell (spec.md §3). Two of our sixteen are
  rear-facing.
- The splash must be large enough to read at 40 px and small enough that
  the silhouette still reads as a silhouette. If the splash is more than
  roughly a fifth of the body, it is too big.
- No mobile may be drawn as a hammer, a thunderbolt, a winged helmet, or
  anything else that reads as Norse mythography (`GOAL.md` §2).

### 6.1 The reference technique, in one paragraph

The reference art solves this the same way we are solving it: a pure black
body, one small saturated shape — a red bandana, a pink scarf, a white
mask — placed where the eye lands first, and the shape carries a dark edge
so it survives whatever is behind it. The body stays a silhouette; the
identity is the splash. That is the whole trick, and it is why a 2D
silhouette style can carry eight players, a HUD and a whole weather system
without the frame turning to mud.

---

## 7. What we do not do

- **Not 2002 pixel art.** A pixel-art homage drifts toward the original's
  presentation and invites the comparison we are avoiding.
- **Not a Thor/Norse/thunder theme.** No hammers, no lightning-bolt logos,
  no runes, no Norse HUD. The original's "Thor" weather becomes our own
  object with our own name (see `legal-stance.md`). (The 2026-12-29 log-in
  watermark is a generic construction hammer, the designer's own artwork;
  see §0 and the design document §12. It is not a Norse icon and no
  Thor/Norse imagery ships.)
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
