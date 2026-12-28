# Weather and wind — what the original proves, and what a remake supplies

*Reference for bead `00j`. Written 2026-12-28.*

The mobiles and items tables are backed by the original's own data files, so
they are `fact`. **Weather and wind are not.** This document says plainly
which parts are original-backed and which are inherited from a third-party
remake — because the project's goal is 1:1, and an unlabelled adaptation
would be a silent lie.

---

## 1. The evidence classes we adopt

The faithful rewrite (`guichafy/gunbound-recomp`) grades every rule it
ports. Its `docs/PORTE.md` states the source hierarchy, and its ADR-132
(2026-10-27, a user decision) is the sharpest statement of it:

> OpenBound is another version of the game (Season 2) and goes out of
> scope: **it is not a source of rule, data or art.** … The hierarchy
> becomes *proven client* > *jglim projects* > *declared adaptation*.
> Rules and assets inherited from that phase remain active **as
> adaptation** until they are replaced.

Its four classes:

| Class | Meaning |
|---|---|
| **Comprovada** (proven) | read from the ASM, the tables or the client's data, with the real consumer located |
| **Derivada** (derived) | calculated from proven data, with the derivation recorded |
| **Adaptada** (adapted) | inherited from an earlier phase, or decided locally, because proof is missing |
| **Pendente** (pending) | not yet investigated |

We keep the study's provenance tags for *where a number came from*, and
add this ladder for *how much the number is worth*. Every row in
`tables/weather.json` carries both.

**The uncomfortable finding:** the Godot rewrite's weather module is
**not** derived from the original client. `scripts/weather.gd` opens with:

> OpenBound weather, wind and Thor state (`MatchMetadata.cs`,
> `WeatherDisplay.cs`, `WeatherHandler.cs`, `WeatherEffect/*.cs`,
> `ThorSatellite.cs`).

So the weather model everyone has been treating as "the faithful rewrite's
reading of the original" is in fact **OpenBound's reading** — a C#
MonoGame remake of Season 2. The port's own ADRs say so:

- **ADR-045** — adopted: 2D wind from OpenBound (force/angle, per-round
  perturbation, Wind weather).
- **ADR-046** — weather and Thor live in the model and the common flight
  loop; **a round is 2 total turns**.
- **ADR-048** — the classic Miramo A preset gives weight 0 to
  Thor/Mirror/Weakness/Ignorance, so Thor never appears on it; the port
  added a "all effects" toggle with equal weights.
- **ADR-077** — the wind's drift during a fall follows the C#'s *intent*,
  because the C#'s literal behaviour is irregular (it zeroes the
  accumulator in two different places).

That is a good, honest methodology. It is also a warning: **the weather
table we can assemble today is a remake's table.** It is a perfectly good
game design, and it is not the original's.

---

## 2. What the original client *does* prove

### 2.1 Stage hazards — `fact`

`stage.dat` carries, per stage:

- **Three hazard types, eight spawn slots each** — tornado/whirlwind
  (`회오리`), amplification / damage-boost zone (`증폭`), and electricity /
  shock zone (`전기`). The record holds **six** parallel 8-element arrays
  (roughly `+0xa4`–`+0x164`, 32 bytes apart) — most likely X/Y coordinate
  pairs for those three types' spawn points.
- **Eight boolean feature toggles** — Force, Gust, Electric, Wind, Return,
  Heal, Fog, Version.

One of these is **independently confirmed in the client**: the **Return**
gimmick. `GunBound.gme` plays a `teleport1` sound at *both* endpoints when
two players' positions are swapped — step on a return pad, swap places with
whoever stands on the matching pad. The decompilation found this while
chasing a sound-effect name it had misdocumented as a chat command.

**Caveat, and it is the same caveat as `characterdata.dat`:** every
`stage.dat` field the client reads is fed straight into the checksum
accumulator, and no client-side consumer was found. The toggle block's
byte offset is **not** pinned down. The decompilation also recorded that a
clean 1:1 case-number-to-gimmick map probably *does not exist* client-side,
because the case values behave like combinable status-effect bits rather
than a single hazard type.

### 2.2 The client's hazard vocabulary — `fact`

From the decompilation's `src/rendering/RenderWeatherHazards.c`, the object
types the original can actually draw:

| Layer key | Hazard |
|---|---|
| 100 | water / terrain effect |
| 500 | tornado (`s_TornadoTexture`) |
| 501 | fire wall (`s_FirewallTexture`) |
| 502 | lightning (`s_LightningTexture`) |
| 503 | projectile lightning |
| > 1000 | end of list |

Each hazard object carries world-X position, width, lifetime in ticks, and
an animation frame counter.

This is a **shorter** vocabulary than the weather-event table below — which
is the first hint that the two are different systems.

### 2.3 The ballistics — `rewrite`, confirmed

Checked line for line against the faithful port's
`scripts/classic_ballistics.gd`:

```
STEP  = 0.05 s            20 Hz
SCALE = 256               8 fractional bits
sine LUT: 360 float32
angle LUT: int16, 65536 entries

launch:  vx = q(sin(theta + 90) * P << 8, 10)
         vy = -q(sin(theta) * P << 8, 10)
accel:   ax = q(W * sin(phi + 90) << 8, 100)
         ay = q((G - W * sin(phi)) << 8, 100)
power:   P = clamp(int(clamp(percent, 0, 100) * forceMax / 10), 1, 10 * forceMax)
```

Every formula in the study's §6 is confirmed. One detail the study does not
carry: the native int16 angle LUT resolves a velocity angle to a **multiple
of 3°** (`3 * int((raw + 1) / 3)`). The UI still uses integer degrees; the
*physics* is 3°-granular.

### 2.4 The Moon heal — `fact`

The original's own Lua heals **8 % of max HP**, guarded by the mobile's
flag `+0x8bb4 == 1`. That is a fact, and it does not match the remake's
flat `PROTECTION_HEAL = 35`.

---

## 3. What the remake supplies — `adaptation`

### 3.1 The wind

| | Value | Class |
|---|---|---|
| initial force | 0–25 | adaptation |
| initial angle | 0–359° | adaptation |
| force re-rolled by a weather event | 0–26 | adaptation |
| wire parameter range | 0–34 | adaptation |
| per-turn oscillation cycle | `[-1, 0, +1, 0, +1, 0, -1, 0]`, clamped 0–26 | adaptation |
| per-turn disturbance | force −2..+1, angle −3..+2°, **skipped 50 % of the time** | adaptation |

**The second perturbation is the thing to notice.** The oscillation cycle is
the obvious one, but the wind also gets a force/angle jitter rolled once per
round, applied half the time. A faithful implementation that only does the
oscillation will be subtly wrong every other turn.

The port marks the oscillation as "original" in a code comment — but ADR-132
says inherited rules stay **adaptation** until a proof replaces them, and no
proof exists. So: *adaptation, with a strong claim on being right.*

### 3.2 The weather event set

Ten types, from OpenBound's `Map.cs` weather preset:

`force · tornado · electricity · wind · weakness · protection · ignorance ·
thor · mirror · random`

Five are randomizable (`force`, `tornado`, `electricity`, `weakness`,
`mirror`); a `random` event resolves to one of those five. Weights are
**per map**. A **round is 2 total turns**. The HUD keeps **four** entries:
the active one plus a three-deep forecast. A new type wipes the others, and
Thor deactivates when a different type takes over. Overlapping same-type
columns merge at their mean position with scales summed; `random` never
merges.

Concrete numbers the remake supplies: Thor radius 25, damage 40 + 20/level,
XP table `[800, 1400, 2000, 2400, 3000]`; lightning crater radius 10 with no
damage, shock radius 30 dealing 30; tornado minimum speed 25; protection
heal 35.

### 3.3 The two naming sets do not line up

The period documentation and the community wikis name the classic weather
set: **Force, Moon, Lightning, Item Lock, Wind Change, Thor, Hurricane**.

The remake's ten are a different vocabulary. The mapping is *not* one-to-one
— the remake has `weakness`, `ignorance`, `mirror` and `protection`, which
the classic set does not name at all; and the classic set has `Item Lock`
and `Moon`, which the remake's names do not obviously cover.

**The classic names are context, never authority.** And note that the one
number we can check — the Moon's heal — is **8 % of max HP** in the original
and a flat **35** in the remake. The remake is not a neutral restatement of
the original's weather.

---

## 4. What this means for "1:1"

| Area | Evidence | 1:1 achievable from artefacts alone? |
|---|---|---|
| Per-mobile stats, aim clamps, true-angle bands | the original's data file | **yes** — done |
| Item delays and effects | the original's data file | **yes** — done |
| Ballistics, power scale, wind's *form* | the client's code | **yes** — confirmed |
| Stage hazards and gimmicks | the client's data file + editor | **mostly** — the toggle block's offset is unpinned |
| The turn-weather event set and its numbers | a **remake** | **no** — needs the oracle, or a decision |
| The false-angle damage multiplier | server-side | **no** — needs the oracle |

So the project's headline goal — *ruleset 1:1* — is **firm on the half of
the game that is about turn order, aim and power**, and **soft on the half
that is about weather**. That is worth knowing now rather than at the end.

---

## 5. Open questions

1. **The false-angle damage multiplier.** The band is a fact; the penalty
   is server-side.
2. **The turn-weather event set.** The remake's ten, or the oracle's.
3. **The stage.dat toggle block's byte offset**, so per-map hazard
   configuration can be decoded rather than merely documented.
4. **Whether a weather round is 2 turns in the original** or only in the
   remake (ADR-046 says 2, inherited).
5. **The Moon's 8 % heal** needs a home in our event set if we adopt the
   classic names.

---

## 6. Sources

| Source | What it gave | Class |
|---|---|---|
| `colemancda/GunBound-Decomp` — `FILEFORMATS.md`, `src/rendering/RenderWeatherHazards.c`, `src/battle/ComputeTurnDelay.c` | stage.dat layout, hazard render types, the Return gimmick, the delay formula | fact |
| `colemancda/GunBound-Decomp` — `CONSTANTS.md` | the eight stage-gimmick labels, from the `Shinji.exe` editor dialog | fact |
| `guichafy/gunbound-recomp` — `docs/PORTE.md`, ADR-045/046/048/077/132 | the source hierarchy, the evidence classes, and the disclosure that the weather model is OpenBound's | methodology + provenance |
| `guichafy/gunbound-recomp` — `scripts/classic_ballistics.gd` | the ballistics, confirmed | rewrite |
| `guichafy/gunbound-recomp` — `scripts/weather.gd` | the wind and weather-event model | adaptation |
| `jglim/gunbound-server` | where the server-side rules live | pending — needs reading |
