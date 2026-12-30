# The Warden — the sky satellite (the original's "Thor")

**Written 2026-12-30, while filing B112.** The question this answers: *what
does the ORIGINAL do?* — asked by the designer, who wanted the Warden's
four open decisions (trigger, damage, crater, duration and friendly fire)
answered from the original's own rules rather than invented.

**Our name for the original's "Thor" is Warden** (`legal-stance.md` §4:
*Thor → **Warden**, a persistent satellite*). The protocol bit is already
ours: `shared/weather.js` carries `{ id: "warden", ourName: "Warden",
protocolBit: 17 }` — the original's `EFFECT_THOR`.

---

## 1. What the original's own client proves (`asm` — fact)

The decompilation has the satellite object:

- `GunBound-Decomp/src/battle/SpawnThor.c` — *"Places the THOR satellite
  over the battlefield… Its one caller is `State11_InBattle_OnEnter`, which
  passes a randomised X near the map centre — `g_nCameraBoundX / 2 - 500 +
  rand % 1000` — so it is placed once when the battle starts."*
- `GunBound-Decomp/src/battle/InitThor.c` — the constructor: class id
  `100010`, vtable `0x5565cc`, a `thor` texture, state `normal`, three
  `CValueGuard` cells.
- `GunBound-Decomp/src/battle/DestroyThor.c` / `DeleteThor.c` — the
  teardown.

**So: the satellite is a battle-long object, placed once when the battle
enters — not a per-shot event.** That matches the period sources
("Thor is the satellite that appears above the playing field in each
Gunbound game").

What the client does **not** prove: the trigger, the damage and the crater
are the **server's** decisions, and no original server binary was ever
obtained (B39 failed with that reason; U2 stays open). The client renders
what the server sends.

### The satellite's render path — and what it proves is NOT the client's

The client's Thor object is a **256×256 quad drawn in two passes** (two
textures, two blend modes), clipped to the camera window. Its visibility
and position are **per-frame client state**, set by the server:

| cell | meaning |
|---|---|
| `g_clientContext + 0x23244` | the visibility flag (a byte; cleared at the end of every frame) |
| `+ 0x23248` | the satellite's X |
| `+ 0x2324c` | the satellite's Y |
| `+ 0x23250` | an animation parameter |

**The two textures are render targets, cleared every frame.** They are
`ThorTexture1` and `ThorTexture2` (`src/globals.c:943-944`), preloaded at
`src/rendering/PreloadBattleTextures.c:49-50` and **cleared — locked,
zero-filled, unlocked — every single frame** at
`src/state_machine/State11_InBattle_ClearEffectTextures.c:138-139`. A
preloaded static sprite is not cleared per frame; a *render target* is. So
the client draws the satellite in **two passes into a texture it owns**,
which is where a beam would live, and the beam's content comes from what
the frame drew into it — from the server's per-frame state. The client
composes the picture; it does not decide what the picture means.

**The biggest gap is named.** The satellite's vtable (0x5565cc, five slots:
`DeleteThor`, `ResolveNamedState`, and three more) has slots 2 and 3
**unported** — `0x4abda0` and `0x4abf60`, the per-frame tick and the render.
By the shape of the weather-hazard vtable (whose slots 2/3/4 are the tick,
the render and the lifetime countdown), the satellite's **slot 4 is a
no-op**, so the client does **not** count its lifetime down; the death flag
is set from the server's side. And **nobody in the ported tree writes**
`+0x23244`/`+0x23248`/`+0x2324c` except the end-of-frame clear — the
writer is the unported tick, which is why the position and the visibility
are the server's to give.

**The client never tests bit 17.** `0x20000` / `131072` appears nowhere as
a mask test in the ported tree, and no login-packet parser is ported. The
`EFFECT_THOR` bit's existence therefore rests on **two reimplementations
agreeing** with each other — the protocol field is original's vocabulary,
but the bit-to-name mapping is not a recovered fact. The table's label is
lowered to `adaptation` for that reason.

**The client computes no damage, no crater, no timing and no target for the
satellite.** There is no client-side constant for a blast radius, a damage
number, a tick count or a spawn fraction — the numbers that exist in the
third-party remake's `ThorSatellite.cs` (radius 25, base damage 40, +20 per
level, the XP table, the spawn fractions) are **that project's** and are an
**adaptation**, not the original's.

One more client-side fact: the per-turn weather descriptor the client
receives carries only **three** effect slots — firewall, tornado,
lightning. **The satellite is not a per-turn column in the client's model**;
the packet that tells the client the satellite fired was not identified in
the ported tree. So the strike is driven by state the client receives, not
by a per-turn weather row.

The Python and Java server emulators implement **no** satellite gameplay at
all — only the `EFFECT_THOR` bit in the login mask. **Both emulators are
reimplementations**, so anything they decided would be an adaptation
anyway; they decide nothing here.

## 2. What the period documentation proves (`period` — context, never authority)

Three sources, two of them contemporary with the game.

**S1 — "GunBound! — An authoritative study on the many different Mobile's of
GunBound", v1.6, 21 April 2004, Lee T. HaXXXor** (GameFAQs; mirrored on
IGN). It carries a section headed *"A SPECIAL SECTION TO EXPLAIN THOR"*:

> Thor is the satellite that appears above the playing field in each
> Gunbound game. At the start of every game, the Thor satellite begins at
> level 1 with 0 damage points. As the Thor satellite delivers damage, that
> amount of damage is recorded as damage points. Only the damage
> specifically delivered by the Thor laser is recorded, so if you damage
> your opponent both with your regular attack and with the Thor laser, only
> the portion of the damage given by Thor will be recorded. As Thor damage
> gets recorded, Thor's power level increases as well; up to level 6.
> […] There is no extra damage within any level for reaching a few points
> short of the next level.

| Thor level | Damage recorded | AMD per level (S1) |
|---|---|---|
| 1 | 0 to 200 | 100+ |
| 2 | 201 to 700 | 160+ |
| 3 | 701 to 1800 | 220+ |
| 4 | 1801 to 3900 | 300+ |
| 5 | 3901 to 6800 | 400+ |
| 6 | 6801 to beyond | 550+ |

> I cannot be certain about those statistics, so if you have more precise
> measures, feel free to tell.

The same document also says of the original's **#16** (our rear-facing
mobile, `typeId` 15): *"Weapon 2 fires THREE tracer shots … that serve as a
beacon for Thor… The tracer shots do not deal any damage by themselves."*
and of its SS: *"each time that it passes through a mobile, it triggers Thor
to fire a single laser."* — the tracer shots **call the laser** and do no
damage themselves.

**S2 — "Gunbound FAQ 1.1", vgamegirl, 12 August 2004** (SuperCheats
mirror). Its weather list says of Thor:

> Thor- More damage done with shots. You need to watch thor's position in
> reference to yourself and your opponent, otherwise, you might dual on
> thor, and have the beams hit you instead. Ouch. […] There's 6 levels of
> Thor. Initially, Thor's on level one, but by doing lots of damage while
> Thor's active will raise its level. […] Look for the in the sky and it's
> written next to it what level it currently is on.

with its own damage table (the author credits "Kyle Chao for Thor level and
damage info"):

| Thor level | Damage recorded | Average damage per level (S2) |
|---|---|---|
| 1 | 0 to 200 | 150+ |
| 2 | 201 to 700 | 175+ |
| 3 | 701 to 1800 | 200+ |
| 4 | 1801 to 3900 | 250+ |
| 5 | 3901 to 6800 | 275+ |
| 6 | 6801 + | 300+ |

It also records, per map, a **Thor count** (Thor-1, Thor-2, Thor-3) — the
original's per-map weather preset, like our per-map weights.

**S3 — StrategyWiki, "GunBound Classic/Weather Effects"** (archived
snapshot 2025-07-09), §5 *Thor*:

> A blue satellite known as Thor hovers in the air on all levels. While this
> weather effect is active, Thor is active: any projectile which hits the
> land or a player causes Thor to fire a laser at the point of impact. The
> laser deals additional damage it it hits a player. If there is land in the
> way of the laser, the laser will create a hole in the land.

and, in §1 *General mechanics*:

> The duration of an effect is always equal to the number of players at the
> start of the game. For example, 3v3 games have 6 players, so the duration
> is 6 turns.

and, on "GunBound/Gameplay", the one-line version: *"Thor - Thor shoots a
beam wherever the shot hits."*

## 3. The four questions, answered

| # | Question | The original's rule | Where it comes from |
|---|---|---|---|
| 1 | **When does it strike?** | **Any projectile that hits the land or a player makes it fire a laser at the point of impact.** A shot that leaves the map without hitting anything does not. | S3 verbatim; S2 ("Thor shoots a beam wherever the shot hits"); the designer's mock-up draws exactly this ("the mockup follows every shot") |
| 2 | **How much damage?** | The laser deals **additional** damage to a player it hits. The satellite's **power level rises with the damage it has itself delivered**, through six levels, and the level sets the damage per hit. Only the damage the laser itself delivered counts towards the ladder. | S1 and S2 (thresholds agree; the per-hit damage **disagrees** — see §4) |
| 3 | **How big is the crater?** | **The laser creates a hole in the land** when land is in the way of the beam — it digs down through the ground above the impact point. The hole's **size is not documented anywhere**. | S3 verbatim; the size is ours (the designer's mock-up draws 42 px) |
| 4 | **How long, and can it hit its own team?** | The **effect's duration is the number of players at the start of the game** (6 in a 3v3). The beam hits **whatever is in the way** — including a team-mate, and including the shooter, if they are standing in it. | S3 (duration) and S2 ("you might dual on thor, and have the beams hit you instead"; "it might end up that someone else is in the way of Thor, so when you shoot, you might do considerable damage to a teammate also") |

**The friendly-fire answer is unambiguous: yes.** The original's community
guides treat it as a hazard to be watched for, not a bug.

## 4. The recorded disagreement

S1 and S2 agree on the **damage thresholds** that raise the level
(0–200, 201–700, 701–1800, 1801–3900, 3901–6800, 6801+) and disagree on
the **damage per level**:

| Level | S1 (April 2004) | S2 (August 2004) |
|---|---|---|
| 1 | 100+ | 150+ |
| 2 | 160+ | 175+ |
| 3 | 220+ | 200+ |
| 4 | 300+ | 250+ |
| 5 | 400+ | 275+ |
| 6 | 550+ | 300+ |

Both are period, both are approximate ("AMD per level", "Average damage per
level", and S1's author says *"I cannot be certain about those
statistics"*), and neither is a measurement of the original's binary. **The
disagreement is recorded, not resolved.** We take S1's ladder (the earlier
and more detailed account, with the same thresholds) and label the row
`period` / `adaptation`.

## 5. The original's ground alignment — the tilt is the original's rule

The designer's point, 2026-12-30: *"the character models should be relative
to the angle the ground is they stand on. On flat ground for example, they
wouldn't be able to shoot at a higher angle as efficiently as someone on an
incline facing up hill. The original game did this as well, so we should
too, it also added strategy for the terrain for different angles and
characters."*

**It did, and the rule is now read straight out of the original's own
code.** Three independent sites, all in the original's client:

```
state_machine/State11_InBattle_HandleFireInput.c:672-719   (all three shot types)
  if (facing != 0)  iAngle = aim(+0x273c) + tilt(+0x1476);
  else               iAngle = 180 - tilt(+0x1476) - aim;
  vx = power * cos(iAngle);  vy = power * sin(iAngle)

state_machine/State11_InBattle_HandleMouseInput.c:842-897   (the same, a second record)
  iAngle = aim(+0x9cf0) + tilt(+0x51d8);   /   180 - tilt(+0x51d8) - aim

battle/AlignMobileToTerrain.c:292-330        (the absolute angle itself)
  +0x4d90 = aim(+0x4948) + tilt
  if (facing == 0):  +0x4d90 = 180 - (aim + tilt)
```

**So the launch angle is `aim + slope`, or `180 − (aim + slope)` when the
mobile faces the other way** — the rule our repo already recorded as
**[BINARY]** (`gunbound-original-mechanics.md` §2.3). The mock-up's formula
is that rule written for screen coordinates:
`worldTheta = (facingRight ? aim : 180 - aim) - degrees(s)`, with
`s = atan2(surfaceY(x+25) - surfaceY(x-25), 50)`. The two are the same
rule: the original stores its tilt **negated** (`local_ad4 = -iVar3`), so
adding it is subtracting the screen-space slope.

**The shot spawner is handed that absolute angle** — not the raw aim:

```
battle/Mobile07_MainAction.c:100-110
  SpawnPrimaryShot(..., origin x = +0x90c + muzzle(+0x53fc),
                        origin y = +0xb30 - muzzle(+0x5620),
                        angle   = +0x4d90,  power = +0x7864)
```

**The model is drawn tilted by the same angle**, and the aim indicator is
drawn at the **world** angle:

```
battle/RenderMobile.c:171-194                       anchor = mobile + 18 * (cos, sin)(90 - tilt(+0x62f8))
state_machine/State11_InBattle_Render.c:1655-1665   BuildSizedSpriteQuad(..., rotation = -tilt(+0x62f8))
state_machine/State11_InBattle_Render.c:1937-1948   BuildRotatedBeamQuad(..., angle = +0x4fb4)   ← the world angle
```

**And the aim clamp is applied to the AIM ONLY** — `HandleFireInput.c:410-441`
clamps the aim against the per-type min/max (characterdata, the same source
as our `tables/mobiles.json`) with **no terrain term anywhere in the
comparison**. So the legal aim is the barrel's angle against the mobile,
and the world angle may legitimately leave the clamp band. That is exactly
what makes *"flat ground cannot shoot as high as an incline facing uphill"*
true.

### The alignment routine

`GunBound-Decomp/src/battle/AlignMobileToTerrain.c` (0x0045ba50):

- **It runs once per physics tick** — from `SimulateMobileFrame`, from the
  mobile's own tick, and again from `RestorePlayerStateSnapshot` after a
  position restore. The alignment is recomputed as the ground changes, not
  fixed at spawn — which is why the rule survives a walk, a crater and a
  fall with no special case.
- **It probes the ground at THREE columns: the mobile's own column and
  ± half the mobile's width** (`+0xd54` = the width, from the per-type
  stat block). The span is therefore **per-mobile**.
- **It derives the angle with `CalculateAngleFromDelta`** — an atan2 lookup
  table — **in degrees**: the result is folded into (−90°, +90°] by
  subtracting 360 when it exceeds 270. There is **no magnitude clamp**.
- **It writes the tilt into the mobile's tilt cells** (+0x1e78, +0x62f8,
  +0x51d8, +0x4fb4, +0x60d4, +0x4d90) and **mirrors it by the facing flag**
  at +0x1c54: with the flag set the tilt is used as it stands; with it
  clear the tilt is **negated and 180° is added**.

**ONE CORRECTION TO AN EARLIER CLAIM.** An earlier reading of this
decompilation took the line `iVar3 = iVar3 / *(int *)(param_1 + 0xbff0)` as
a **per-mobile scale** on the tilt. It is not: `+0xbff0` is `m_type13Field`
(`src/cxx/Mobile.h:170`), set to **2** by the type-13 constructor and **0**
for the other fifteen types — so the division would be a divide-by-zero
for fifteen of the sixteen mobiles. **It is a decompilation artifact; the
divisor is 1.** The original does **not** scale the tilt per mobile. (The
original's *sampling* is per-mobile — the span is half the mobile's width
— and that is where the per-mobile character difference lives.)

### What stays ours, and what stays unknown

| Thing | Whose | Note |
|---|---|---|
| `worldTheta = (facingRight ? aim : 180 - aim) + tilt` | **the original's** | the three sites above |
| the model and the aim indicator drawn at the same slope | **the original's** | `RenderMobile.c`, `State11_InBattle_Render.c` |
| the aim clamp applied to the aim alone | **the original's** | `HandleFireInput.c:410-441` |
| the 25-unit sample either side | **ours** | the original's span is **half the mobile's width** — per-mobile |
| the ±0.8 rad cap | **ours** | the original **folds** into (−90°, +90°] and never clips a magnitude |
| the true-angle band's axis (world, or the mobile's own) | **ours — the original does not settle it** | no impact-angle-vs-band comparison exists in the port |
| how the three probe heights are combined into the angle | **unknown** | the port drops the probe results and the LUT's arguments |
| whether the launch origin (muzzle) is rotated by the slope | **unknown** | only the drawn anchor is provably rotated |

**The consequence, as a rule.** The aim is the barrel's angle against the
mobile, and the ground is added on top. So the same mobile, at the same
aim, launches at a **higher world angle** when it faces uphill — and the
range follows the world angle. Flat ground cannot reach as high; an incline
facing uphill can. That is the strategy the designer describes, and it is
the original's.

**One difference from the original: where the maths runs.** The original
computed this **client-side** and broadcast the resulting world velocity
(`HandleFireInput.c:684-730`, `:830-833`); neither server emulator contains
any ballistics at all. We run a **server-authoritative** simulation, so both
ends must derive the identical tilt from the identical heightmap — same
span, same convention, same fold — or the shot will diverge.

## 6. What is still unknown

- **The hole's size.** No source gives a radius. The designer's mock-up
  draws 42 px; that number is ours until measured.
- **The beam's own duration** (how long the laser is visible) — the
  mock-up's 0.45 s is ours. What the original's *effect* lasts is known
  (S3: the player count in turns).
- **Whether the beam stops at the first ground or digs to the impact
  point.** S3 says it creates a hole in the land in the way, which reads as
  digging; S2's Nirvana-B comment ("might have to dig through land, or it
  might end up that someone else is in the way") reads the same way. We
  implement: the beam descends, destroying the land it passes through, and
  stops at the first mobile or the ground.
- **The original's exact server-side damage formula** — the server binary
  was never obtained (B39). The ladder above is the community's
  measurement of it.

## 7. What this changes in the repo

- `spec.md` §8.5 — the rule rows, with `Prov` and `Verdict` on each.
- `queue/b112-the-wardens-rules.md` — the bead is no longer blocked on a
  design decision: the answers come from the original's rule.
- `queue/b102-the-ground-tilts-the-shot.md` and
  `queue/b103-the-mobile-tilts-with-the-ground.md` — the tilt is the
  original's rule, cited as such, with the reach and the legality of the
  aim spelled out as criteria.
- `docs/design/2026-12-30-level-scenes.md` §6 — the open decisions are
  closed, with the sources named.
- `docs/thors-hammer-1to1/tables/weather.json` — the
  `serverProtocolEffects` label drops from `fact` to `adaptation` (the
  bit-to-name mapping rests on two reimplementations agreeing, and no
  ported client code tests bit 17). The **mask bits are unchanged**; the
  table's data guard
  (`tests/unknowns.test.mjs`) now compares a table's DATA exactly while
  letting a provenance *claim* be corrected in a PR — the same narrowing
  B42 made for the `targetRuleset` block, for the same reason.
- `docs/thors-hammer-1to1/unknowns.md` — U10 grows with the satellite's
  render-target and unported-vtable findings, and U11 records the tilt's
  two open corners (the height-to-angle combination, and the true-angle
  band's axis).
