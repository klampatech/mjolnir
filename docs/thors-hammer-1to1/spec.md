# Mjölnir — the rules spec

*Version 1. 2026-12-28. This is the contract the code implements.*

## How to read a line

Every rule is one row. Four columns:

| Column | Meaning |
|---|---|
| **Rule** | what happens, in one line |
| **Value** | the number or behaviour |
| **Prov** | where the value came from |
| **Verdict** | `fact` · `adaptation` · `measured` · `ours` |

**Prov** — the source:

| Tag | Source |
|---|---|
| `data` | the original's own `characterdata.dat` / `itemdata.dat`, SHA-256 verified and decoded |
| `asm` | the original client's code, via the decompilation |
| `proto` | the original's wire protocol, via the server emulator |
| `port` | the faithful rewrite (a *rewrite* of the original, not the original) |
| `remake` | OpenBound — a third-party Season-2 remake, via the faithful rewrite |
| `period` | period documentation and community wikis — context, never authority |
| `ours` | our decision, not the original's |

**Verdict** — how much it is worth:

| Verdict | Meaning |
|---|---|
| `fact` | the original's own artefact says so |
| `measured` | measured by running the original |
| `adaptation` | a remake's rule, adopted because the original's is unrecovered — **labelled, never silent** |
| `ours` | our own design decision |

**The rule of the project:** an unlabelled adaptation is a lie. Anything that is not `fact` says so on the line.

---

## 1. Match structure

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| A match is played by up to 8 players | 8 | asm | fact |
| Teams are chosen in the room before the match | room feature | proto | fact |
| Tank select, team change, item lock and ready are room features | room features | proto | fact |
| Item lock is a **match setup toggle**, not a weather event | — | proto | fact |
| The turn order is re-sorted by accumulated delay, ascending, every tick | — | asm | fact |
| The sort swaps **order entries**, never delays | — | asm | fact |
| Equal delays do **not** swap — the comparison is strictly `<` | stable | asm | fact |
| So a tie keeps the order the players already had | — | asm | fact |
| The sort adds the local player's pending-shot delay before sorting and removes it after — a *preview* of where the shot would place them | — | asm | fact |
| That preview applies only when the room object exists and two guarded flags are set | — | asm | fact |
| The turn window is 400 ticks = **20 s** at 20 Hz | 20 s | asm | fact |
| A time warning fires at 400 ticks | — | asm | fact |
| The turn counter comes from the packet, not the client | — | asm | fact |
| The client raises a notice 10 turns before the limit | — | asm | fact |
| The timeout-pass effect after the turn window expires | **unknown** — see unknowns.md U6 | — | — |
| Two per-turn shot parameters are seeded from the packet, not the client | — | asm | fact |
| One context counter advances by 3 every 292 000 turns | — | asm | fact |

---

## 2. The delay economy — the core of the game

**This is the game's whole character. Items change your turn order; they do not change your shot.**

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| Delay = `base + seconds × perSecond + shotCost + itemTerm` | — | asm | fact |
| `base` is per mobile | 480–550 | data | fact |
| `perSecond` is 10 for every mobile except one | 10 or 12 | data | fact |
| The exception is Turtle | 12 | data | fact |
| `shotCost` for shot type 1 is a flat 250 on every mobile | 250 | data | fact |
| `shotCost` for shot type 2 is 300, 340, 400 or 440 | — | data | fact |
| `shotCost` for the super shot is 800, or 840 on two mobiles | — | data | fact |
| `itemTerm` comes from the carried item's delay value | — | asm | fact |
| Items affect **delay, not shot power** | — | asm | fact |
| The client's delay sum also folds in `quantity − 3 × attribute` | not fully understood | asm | fact |
| The delay ordering is re-sorted continuously, not once per turn | — | asm | fact |
| A consumed turn writes `0xffffffff` into the player's delay cell | — | asm | fact |
| Our itemTerm implementation (B11/B18) | itemTerm is the carried item's table delay; the quantity/attribute folding is not implemented (unknowns.md U3, U5) | ours | ours |

**Where the arithmetic is still open:** the exact `itemTerm` and `quantity − 3 × attribute` folding. See `unknowns.md` §U3.

---

## 3. Aiming

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| Aim is an integer angle in degrees | 0–180 | port | fact |
| Each mobile has its own aim **clamp**, per shot type | 16 × 3 bands | data | fact |
| Each mobile has its own **true-angle band**, per shot type | 16 × 3 bands | data | fact |
| The true-angle band lies inside the aim clamp on every mobile × shot | 48/48 | data | fact |
| Where the true band equals the clamp, that shot type has no false-angle penalty | — | data | fact |
| **Two** mobiles are rear-facing and their bands are 130–170 | Nak, Aduka | data | fact |
| Not every mobile has a true-angle band narrower than its clamp | — | data | fact |
| The native angle LUT resolves a velocity angle to a multiple of 3° | 3° | port | adaptation |
| The UI still presents integer degrees | — | port | fact |

**Per-mobile bands are in `tables/mobiles.json`** — 16 rows, every shot type, every field.

---

## 4. Power

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| Power is a percentage | 0–100 | port | fact |
| `P = clamp(int(clamp(percent, 0, 100) × forceMax / 10), 1, 10 × forceMax)` | — | port | fact |
| `forceMax` is per mobile | 35–50 | data | fact |
| Gravity is per mobile, not global | 90–98 | data | fact |
| The only mobile with gravity 94 is the rear-facing one | Aduka | data | fact |
| Two mobiles have gravity 90 | Lightning, Dragon | data | fact |

---

## 5. Ballistics

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| The simulation ticks at 20 Hz | 0.05 s | port | fact |
| Fixed point with 8 fractional bits | scale 256 | port | fact |
| A 360-entry sine LUT and a 65 536-entry int16 angle LUT | — | port | fact |
| Launch: `vx = q(sin(θ+90)·P << 8, 10)`, `vy = −q(sin(θ)·P << 8, 10)` | — | port | fact |
| Acceleration: `ax = q(W·sin(φ+90) << 8, 100)`, `ay = q((G − W·sin(φ)) << 8, 100)` | — | port | fact |
| Wind enters the **same** acceleration as gravity | — | port | fact |
| Wind angle 90° means straight up | — | port | fact |

Every formula here is confirmed twice: the study, and the faithful rewrite's own `classic_ballistics.gd`.

---

## 6. Shot types

Three per mobile. Each has its own cost, its own aim clamp, and its own true-angle band.

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| Three shot types: normal, alternate, super | — | data | fact |
| The super shot costs the most on every mobile | S1 < S2 < SS | data | fact |
| The super shot has a lock after use | the shooter's next 4 own turns (faithful rewrite; unknowns.md U7) | port | adaptation |
| The client renders many super-shot bullet variants, super crystal shots, super mines, bombs, drop bombs and item projectiles | — | asm | fact |
| A shot that hits terrain destroys it | — | asm | fact |

---

## 7. Items

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| The data file holds 100 fixed item slots | 100 | data | fact |
| 12 slots are populated | 12 | data | fact |
| Each item has a delay value, an icon id and an effect | — | data | fact |
| The original's own item text reads 25 % for Energy Up 2 | not 30 % | data | fact |
| …and 33 % for Power Up | not 30 % | data | fact |
| The item list is per character type | — | data | fact |

**Per-item rows are in `tables/items.json`.**

---

## 8. Weather and wind

### 8.1 What the original's protocol says

The server tells the client which effects are enabled by sending a 4-byte bitmask on login. **This is the original's own vocabulary.**

| Bit | Effect | Prov | Verdict |
|---|---|---|---|
| 1<<4 | Avatar enabled | proto | fact |
| 1<<13 | Force | proto | fact |
| 1<<14 | Tornado | proto | fact |
| 1<<15 | Lightning | proto | fact |
| 1<<16 | Wind | proto | fact |
| 1<<17 | Thor | proto | fact |
| 1<<18 | Moon | proto | fact |
| 1<<19 | Eclipse | proto | fact |
| 1<<20–23 | Four unnamed event slots | proto | fact |

**Two corrections to the study fall out of this:** the original's protocol names **Moon** and **Eclipse**, which the remake's ten do not contain; and **Item Lock is a room feature, not weather**.

### 8.2 Stage hazards

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| Three hazard types, eight spawn slots each | tornado, amplification, electricity | asm | fact |
| The record holds six parallel 8-element arrays — most likely X/Y pairs | — | asm | fact |
| Eight boolean stage toggles: Force, Gust, Electric, Wind, Return, Heal, Fog, Version | — | asm | fact |
| **Return** swaps two players' positions; the client plays a `teleport1` sound at both ends | — | asm | fact |
| The client draws: water (100), tornado (500), fire wall (501), lightning (502), projectile lightning (503) | — | asm | fact |

### 8.3 The wind

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| Initial force | 0–25 | remake | adaptation |
| Force re-rolled by a weather event | 0–26 | remake | adaptation |
| Wire parameter range | 0–34 | remake | adaptation |
| Per-turn oscillation cycle, clamped to 0–26 | `[−1,0,+1,0,+1,0,−1,0]` | remake | adaptation |
| Per-turn disturbance: force −2..+1, angle −3..+2°, **skipped half the time** | — | remake | adaptation |
| The Moon heals 8 % of max HP | — | asm | fact |

**Two perturbations, not one.** An implementation that only does the oscillation is subtly wrong every other turn.

### 8.4 Weather rounds

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| A weather round is 2 total turns | — | remake | adaptation |
| The forecast shows 4 entries: the active one plus 3 | — | remake | adaptation |
| Weather weights are per map | — | remake | adaptation |
| A new type wipes the others | — | remake | adaptation |

Full table, with every row's provenance: `tables/weather.json`.

---

## 9. Terrain and destruction

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| Shots carve terrain | — | asm | fact |
| Craters are carved on impact | — | asm | fact |
| The exact carving algorithm | **unknown** | — | — |
| Our carving algorithm (a clean deterministic circular crater in `shared/terrain.js`) | adaptation until **unknowns.md U1** replaces it with the measured carve | ours | adaptation |
| Maps are per-match configurations with named spawn slots | — | proto | fact |
| The server carries 11 maps with English and Korean names | — | proto | fact |
| Each side has 8 spawn slots, each with `x_min`, `x_max`, `y` | — | proto | fact |
| There are four spawn-position modes, one of which is random, plus a small-mode variant below a player threshold | — | proto | fact |

---

## 10. Damage, death and victory

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| Every mobile has HP | 700–1200 | data | fact |
| Every mobile has a shield and a shield regeneration rate | — | data | fact |
| The damage formula | ours: two components (`componentA + componentB × (1 − distance/radius)`) summed per slot; zero beyond the blast radius (`DAMAGE_CONSTANTS.blast`) | ours | ours |
| The death condition | HP ≤ 0 is dead and out of the match (`DAMAGE_CONSTANTS.deathThreshold`) | ours | ours |
| The false-angle damage multiplier | 0.6× on a shot outside the true-angle band (`DAMAGE_CONSTANTS.falseAngleMultiplier`, ours) | ours | ours |
| The fall-damage rule | `(fallDistance − safeDistance) × damagePerUnit` beyond the safe drop, shield-bypassing (`DAMAGE_CONSTANTS.fall`) | ours | ours |
| Sudden death | begins at turn 28 with both sides alive; 45 HP per turn to every living mobile (`DAMAGE_CONSTANTS.suddenDeath`) | ours | ours |
| Victory condition | last mobile standing wins (`last-standing`) | ours | ours |

This is the weakest half of the spec. See `unknowns.md` §U1, §U2.

---

## 11. Our additions

Everything in §11 is **ours**. None of it is in the original, and none of it may be presented as a reconstruction.

| Rule | Value | Verdict |
|---|---|---|
| Accounts with an OAuth sign-in | GitHub + Google | ours |
| Accounts carry avatar cosmetics, stats and gold | — | ours |
| Gold is earned from matches | — | ours |
| The host is a public server; dev is tailnet-only | — | ours |
| Match history and per-character stats | — | ours |
| The item lock is a room toggle (the original's behaviour, kept) | — | fact |

---

## 12. Art direction

**One decision, made once: silhouette art in the lineage of the Donkey Kong Country silhouette stages.** Foreground objects are near-black shapes against a warm layered sky; the polish goes into parallax, lighting and particles. Full rules: `docs/style-bible.md`.

| Rule | Verdict |
|---|---|
| Silhouette foregrounds; the background carries the craft | ours |
| At most three fully-saturated things in frame at once | ours |
| Player 1 is `#FF4D4D`, player 2 is `#4DA6FF`, fixed and never reassigned | ours |
| Five parallax layers; the fight happens on layer 3 | ours |
| Projectiles carry their own light — a shot is the brightest thing on screen | ours |
| No Thor, no hammers, no lightning-bolt logos, no runes | ours |
| Art never feeds back into the simulation | ours |

---

## 13. What is deliberately not reconstructed

- The original's **assets** — art, audio, animations, fonts. All of ours.
- The original's **names** — every mobile, item, map and effect gets our own. See `legal-stance.md`.
- The original's **client, server and protocol** — we write our own.
- The original's **code**. Nothing is ported; constants are measured.

---

## Appendix — where the numbers live

| Data | File | Rows |
|---|---|---|
| Per mobile | `tables/mobiles.json` | 16 |
| Per item | `tables/items.json` | 12 |
| Weather, wind, stage hazards | `tables/weather.json` | 10 event types, 7 protocol effects, 3 hazard types, 8 toggles |
| Open items | `unknowns.md` | 9 |
| Legal posture and rename map | `legal-stance.md` | 16 mobiles, 12 items, 11 maps |
| How the numbers were recovered | `reference/original-data-decode.md` | — |
| Weather and wind, in depth | `reference/weather-and-wind.md` | — |
