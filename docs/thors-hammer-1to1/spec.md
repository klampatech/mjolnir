# Mjölnir — the rules spec

*Version 1. 2026-12-28. This is the contract the code implements.*

## The target ruleset — decided 2026-12-28

**The declaration is machine-readable and single-sourced:**
`target-ruleset.json` carries the target's name, the era's window, the
decoded roster and item set, the era witness and the client's SHA-256. The
spec, the tables and the tests read it; where this document or a table
disagrees with it, that is a bug. The declared target name is
`Softnyx Korean Thor's Hammer (classic 겜분노)`.

**Provenance (recorded 2026-12-28):** the client artefact set
(`GunBound.gme` SHA-256
`4af6283dfd151f5256b9bc0da8d07fff16384950c00da3b2baae825f5fc0fcde`,
plus `characterdata.dat`, `itemdata.dat`, `specialdata.dat` and
`stage.dat`), with the 2004 community guide as an **era witness only** —
never as a source of numbers — and the leaked server catalogue that dates
`GunBoundServer2.exe` to 2003-12-01.

**We reconstruct the Softnyx Korean *Thor's Hammer* era of roughly
2003–2004** — the classic *겜분노* ruleset, the one the community's own
guides of that era describe and the one everybody remembers. Not the later
World Champion balance, and not the Western reskins (*GunBound Revolution*,
*GunBound Europe*) — those are the same game re-skinned and re-balanced
later, and "later" is not "more authentic".

**It is not a preference. It is the client we already have.** Every number
in this spec comes from **one** artefact set: the decompiled `GunBound.gme`
(SHA-256 `4af6283d…`) and the `characterdata.dat` / `itemdata.dat` /
`stage.dat` that ship beside it. That is the whole point — one binary, one
set of data files, so every value is traceable to a single source and a
cross-check is possible.

**The roster confirms it.** Our decoded sixteen — Armor, Mage, Nak, Trico,
Bigfoot, Boomer, Raon, Lightning, JD, ASate, Ice, Turtle, Grub, Dragon,
Knight, Aduka — is **character-for-character the roster the community's own
2004 guide lists** (*GunBound FAQ*, GameFAQs, v1.2, August 2004, whose bot
sections run "Armor, Mage, Nak, Trico, Bigfoot, Boomer, Raon, Lightning,
JD, Asate, Ice, Turtle, Grub, Aduka, Dragon, Knight"). The guide is a
fan document, so it is not evidence of a *number*; it is evidence of
*which era* — and it agrees with our binary.

**And the server that matches this client is identifiable.** The leaked
server files are catalogued by build date, and `GunBoundServer2.exe`
(built **2003-12-01**) is documented as supporting "a range of Thor's
Hammer versions" whose window "came from around 252 GIS Thor's Hammer and
ends right after Aduka got updated" — the roster ending in Aduka is
*ours*. The "Season 1" (2006) and "Season 2" (2007) server binaries
belong to the later Western World Champion clients. **So if exactly one
server binary is decompiled, it should be `GunBoundServer2.exe`.**

**What this decides.** The ruleset's *shape* — turn order by delay, the
three shot types, the delay economy, wind, weather, the item set, terrain
destruction — is stable across every version, and we take it from the
binary. The *balance* is the era's, and the era's balance is the one in
our data files. Where a later version's numbers are known, they are
recorded as the later version's, not ours.

**What it does not decide.** U2 — the server's own endgame rules (sudden
death's threshold, the turn limit, the escalation, the gold awards, the
item-lock timing) — is still **adaptation**. Those live in the server, not
in the client, and our only source so far is a third-party reimplementation.
The target ruleset is now named, which is what makes the triangulation
honest: we are reconstructing *this* game's rules, and we say which game's.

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
| Teams are chosen in the room before the match | room feature (third-party emulator jglim/gunbound-server; adaptation, not fact) | proto | adaptation |
| Tank select, team change, item lock and ready are room features | room features (third-party emulator jglim/gunbound-server; adaptation, not fact) | proto | adaptation |
| Item lock is a **match setup toggle**, not a weather event | emulator adaptation (third-party server emulator jglim/gunbound-server; original server binary not located) — a room toggle, not a weather bit; adaptation, not fact | proto | adaptation |
| The turn order is re-sorted by accumulated delay, ascending, every tick | — | asm | fact |
| The sort swaps **order entries**, never delays | — | asm | fact |
| Equal delays do **not** swap — the comparison is strictly `<` | stable | asm | fact |
| So a tie keeps the order the players already had | — | asm | fact |
| The sort adds the local player's pending-shot delay before sorting and removes it after — a *preview* of where the shot would place them | — | asm | fact |
| That preview applies only when the room object exists and two guarded flags are set | — | asm | fact |
| The turn window is 400 ticks = **20 s** at 20 Hz | `400` ticks = 20 s at 20 Hz (R2: `FinishTurnAndSelectNext.c:351` writes `400`; `GameTick.c:96-97` divides elapsed ms by `0x32` = 50 ms; single-source decompilation; `captures/r2-mined-decompilation-2026-12-28.json`) | asm | measured |
| A time warning fires at 400 ticks | — | asm | fact |
| The turn counter comes from the packet, not the client | — | asm | fact |
| The client raises a notice 10 turns before the limit | — | asm | fact |
| When the turn window expires the queue head is popped and its delay cell is set to `0xffffffff` (no additive delay penalty) | R2: `State11_InBattle_OnTick.c:1679-1690` calls `AdvanceTurnQueue()` at 0; `AdvanceTurnQueue.c:206-208` writes `0xffffffff` into the slot delay cell at `ctx+0xebef4+slot*0x224`; `lines 244-247` set `battle+0x10b4` to `10`; single-source decompilation; `captures/r2-mined-decompilation-2026-12-28.json` | asm | measured |
| Two per-turn shot parameters are seeded from the packet, not the client | — | asm | fact |
| One context counter advances by 3 every 292 000 turns | — | asm | fact |

---

## 2. The delay economy — the core of the game

**This is the game's whole character. Items change your turn order; they do not change your shot.**

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| Delay = `base + seconds × perSecond + shotCost + itemTerm` | R2: `10 × (base + ((400 − timer)/20) × perSecond + shotCost + itemTerm)` — `ComputeTurnDelay.c:110,135`, `CommitTurnDelay.c:103`, `DAT_00e9ba40 = 10`, `DAT_00e55ab8 = 20`; single-source decompilation; `captures/r2-mined-decompilation-2026-12-28.json` | asm | measured |
| `base` is per mobile | 480–550 | data | fact |
| `perSecond` is 10 for every mobile except one | 10 or 12 | data | fact |
| The exception is Turtle | 12 | data | fact |
| `shotCost` for shot type 1 is a flat 250 on every mobile | 250 | data | fact |
| `shotCost` for shot type 2 is 300, 340, 400 or 440 | — | data | fact |
| `shotCost` for the super shot is 800, or 840 on two mobiles | — | data | fact |
| `itemTerm` comes from the carried item's delay value | R2 exact arithmetic: `itemTerm = Peek(mobile+0x989c) + max(0, quantity − 3 × attribute)` (`ComputeTurnDelay.c:111-130`, `CommitTurnDelay.c:131-153`); fired `CommitTurnDelay(1)`: `Peek(mobile+0x989c) + quantity + Peek(mobile+0x9ac0) − 3 × attribute` (`lines 137-166`); `quantity` = `GetItemQuantityByIcon` (100 records, stride `0x9bc`, value cell `+0x58b48c`); single-source decompilation; `captures/r2-mined-decompilation-2026-12-28.json` | asm | measured |
| Items affect **delay, not shot power** | — | asm | fact |
| The client's delay sum also folds in `quantity − 3 × attribute` | R2: quantity does **not** multiply the item's own delay — it is a separate additive term, floored at 0: `max(0, quantity − 3 × attribute)` (non-fired); fired path adds the full `quantity` plus `Peek(mobile+0x9ac0) − 3 × attribute`; single-source decompilation; `captures/r2-mined-decompilation-2026-12-28.json` | asm | measured |
| The delay ordering is re-sorted continuously, not once per turn | — | asm | fact |
| A consumed turn writes `0xffffffff` into the player's delay cell | — | asm | fact |
| Our itemTerm implementation (B11/B18) | itemTerm is the carried item's table delay; the mined quantity/attribute folding is recorded but not yet wired into `shared/delay.js` (unknowns.md U3, U5 — CLOSED) | ours | ours |
| Table base reconciliation (B79) | the mobiles table's `baseDelay` column is the original's per-mobile base 480-550; the table's `presets` are the displayed values (`base + shotCost`) and the stored delay cell is 10 x that (`DELAY_SCALE`); no table value changes and `tools/emit-tables.py` still regenerates them unchanged | data | fact |

**The `itemTerm` arithmetic is mined (B38, 2026-12-28):** see `unknowns.md` §U3 and §U5, and `tools/oracle/captures/r2-mined-decompilation-2026-12-28.json`.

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
| The aim is measured in the **mobile's own frame** — 0 = straight ahead along the facing, 180 = straight back — which is what the rear-facing band means | — | data | fact |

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
| Three mobiles have gravity 90 | Sable, Zephyr, Wyrm | data | fact |

---

### 4.1 The shooting controls

*The controls are the original's, not ours — see
`reference/the-in-match-controls.md` for the sources. Two of the era's
guides describe them; they are `period`, so the behaviour is adopted and
labelled, and every number is `ours`.*

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| the shooting mode is a client setting | one byte, saved with the client's settings and changed from the battle's option menu (Esc) | asm | fact |
| the shooting modes | Slice, Sniper and Dragshot | period | adaptation |
| the power is charged while the shot key is held | the bar fills from 0 to the mobile's maximum while the key is held; the release fires at the power the bar shows | period | adaptation |
| the charge rate | 50 %/s — a full charge in two seconds | ours | ours |
| the power bar's section marks | 25 %, 50 % and 75 % | period | adaptation |
| the power bar marks the last power | a slit at the previous shot's power, so the same shot can be repeated | period | adaptation |
| the in-match keys | Space charges and shoots, ↑ and ↓ adjust the angle, ← and → face and move, F1–F6 use the six items, Esc opens the option menu | period | adaptation |
| the screenshot key | F11 is left to the browser — a web page cannot own it; the game binds F1–F6 to the items only | ours | ours |
| the angle's step | 1° per press | ours | ours |
| the mouse's aim speed | a setting (`MouseSpeed` in the original) that changes how fast the angle follows the pointer | asm | fact |
| our Sniper and Dragshot | Sniper centres the shot on a grey slider mark while the power still charges; Dragshot draws the power with a press-drag-right (release fires; a full drag fires by itself at full power); the guides' Sniper defect and the drag wobble are not reproduced | ours | adaptation |
| the option menu's quit gate | a quit unlocks after enough turns (3 — ours) and costs 100 gold per teammate (period) | ours | adaptation |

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
| The shot launches from the muzzle, not the tank's reference point | `Mobile00_MainAction` passes `SpawnPrimaryShot` (0x42bbb0) X = pair-sum of the mobile's X cell (`m_pad908+4`, byte 0x90c) and its weapon-0 muzzle-offset cell (`m_pad908+0x4af4`, byte 0x53fc), and Y = pair-diff of the mobile's Y cell (`m_pad908+0x228`, byte 0xb30) and its offset (`m_pad908+0x4d18`, byte 0x5620); `SpawnPrimaryShot` reads argument 6 into the projectile X cell (obj+0xf54, 0x42cbaa) and argument 7 into Y (obj+0x1178, 0x42cbf2); S2 uses offsets 0x5844/0x5a68 and SS uses 0x5384/0x55a8 | asm | fact |
| Our muzzle geometry (B91/B102) | the art data's barrel pivot + `muzzleDistance` along the aimed barrel, mirrored by facing and tilted by the aim angle, then rotated by the ground tilt — one `muzzlePoint` + `tiltedLaunch` computation in `art/src/mobiles/rig.js` and `shared/tilt.js`, read by both the renderer's flash and the server's launch | ours | ours |
| **Terrain incline is folded into the native launch angle**: `θ = aim + slope`, or `180 − (aim + slope)` when the mobile faces the other way | `State11_InBattle_HandleFireInput.c:672-719` (all three shot types): `iAngle = aim(+0x273c) + tilt(+0x1476)`, else `180 - tilt(+0x1476) - aim`, then `vx = power·cos(iAngle)`, `vy = power·sin(iAngle)`; the same in `State11_InBattle_HandleMouseInput.c:842-897`; and the absolute angle itself in `AlignMobileToTerrain.c:292-330` (`+0x4d90 = aim(+0x4948) + tilt`, and `180 − (aim + tilt)` when the facing cell +0x1c54 is 0) | asm | fact |
| The shot spawner is handed the **absolute** angle, not the raw aim | `Mobile07_MainAction.c:100-110`: `SpawnPrimaryShot(..., origin x = +0x90c + muzzle(+0x53fc), origin y = +0xb30 − muzzle(+0x5620), angle = +0x4d90, power = +0x7864)` | asm | fact |
| Our tilt launch (B102) | `shared/tilt.js` samples the surface 25 units either side of the mobile (interpolated, capped ±0.8 rad), builds `worldTheta = worldAngleFor(aim, facingRight) − degrees(tilt)`, and rotates the muzzle offset by the same tilt — one `tiltedLaunch` read by both the server's launch and the renderer's flash; the tilt is subtracted from the WORLD angle, never the aim | ours | ours |
| The mobile's model is drawn tilted by the same slope, and the aim indicator at the **world** angle | `RenderMobile.c:171-194` (anchor = mobile + 18·(cos, sin)(90 − tilt(+0x62f8))); `State11_InBattle_Render.c:1655-1665` (`BuildSizedSpriteQuad(..., rotation = −tilt(+0x62f8))`); `:1937-1948` (`BuildRotatedBeamQuad(..., angle = +0x4fb4)`) | asm | fact |
| The **aim clamp** is applied to the aim alone — no terrain term in the comparison | `State11_InBattle_HandleFireInput.c:410-441` clamps the aim against the per-type min/max (characterdata — the source of `tables/mobiles.json`); the comparison contains no terrain term, so the world angle may legitimately leave the band | asm | fact |
| The alignment is recomputed every physics tick, and again after a position restore | `AlignMobileToTerrain` is called from `SimulateMobileFrame`, from the mobile's own tick, and from `RestorePlayerStateSnapshot` — so the tilt follows a walk, a crater and a fall with no special case | asm | fact |
| The tilt is sampled at the mobile's own column and **± half the mobile's width**, in degrees, folded into (−90°, +90°] — never a magnitude clamp | `AlignMobileToTerrain.c:78-168`: three `FindGroundHeightAtColumn` probes at `X`, `X − W/2`, `X + W/2` (W from the per-type stat block at +0xd54); the angle comes from `CalculateAngleFromDelta` (a 256×256 int16 atan2 table) and is folded by subtracting 360 when it exceeds 270 | asm | fact |
| Our tilt sampling and cap (25 units either side, ±0.8 rad) | adaptation — the designer's picks: the original's span is **half the mobile's width**, and it **folds** the angle into (−90°, +90°] rather than clipping a magnitude | ours | adaptation |
| The **true-angle band's** axis — world, or the mobile's own | adaptation — **the original does not settle it**: no impact-angle-vs-band comparison exists in the port, so ours is a decision and is recorded as ours | ours | adaptation |

Every formula here is confirmed twice: the study, and the faithful rewrite's own `classic_ballistics.gd`. The launch origin is the measured muzzle above; the launch **velocity** formula is unchanged.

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

The server tells the client which effects are enabled by sending a 4-byte bitmask on login. **The only source for this vocabulary is the third-party server emulator `jglim/gunbound-server`, a reimplementation — no original server binary was located; these rows are `adaptation`, not `fact`.**

| Bit | Effect | Prov | Verdict |
|---|---|---|---|
| 1<<4 | Avatar enabled — emulator adaptation (jglim/gunbound-server; adaptation, not fact) | proto | adaptation |
| 1<<13 | Force — emulator adaptation (jglim/gunbound-server; adaptation, not fact) | proto | adaptation |
| 1<<14 | Tornado — emulator adaptation (jglim/gunbound-server; adaptation, not fact) | proto | adaptation |
| 1<<15 | Lightning — emulator adaptation (jglim/gunbound-server; adaptation, not fact) | proto | adaptation |
| 1<<16 | Wind — emulator adaptation (jglim/gunbound-server; adaptation, not fact) | proto | adaptation |
| 1<<17 | Thor — emulator adaptation (jglim/gunbound-server; adaptation, not fact) | proto | adaptation |
| 1<<18 | Moon — emulator adaptation (jglim/gunbound-server; adaptation, not fact) | proto | adaptation |
| 1<<19 | Eclipse — emulator adaptation (jglim/gunbound-server; adaptation, not fact) | proto | adaptation |
| 1<<20–23 | Four unnamed event slots (emulator `jglim/gunbound-server`: `EVENT1_ENABLE..EVENT4_ENABLE`; adaptation, not fact) | proto | adaptation |

**Two corrections to the study fall out of this:** the emulator's protocol vocabulary names **Moon** and **Eclipse**, which the remake's ten do not contain; and **Item Lock is a room feature, not weather**. The source is the third-party emulator `jglim/gunbound-server`; it is a reimplementation, so these are adaptations, not facts (U2, `captures/r3-emulator-u2-2026-12-28.json`).

### 8.2 Stage hazards

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| Three hazard types, eight spawn slots each | tornado, amplification, electricity | asm | fact |
| The record holds six parallel 8-element arrays — most likely X/Y pairs | — | asm | fact |
| Eight boolean stage toggles: Force, Gust, Electric, Wind, Return, Heal, Fog, Version | — | asm | fact |
| **Return** swaps two players' positions; the client plays a `teleport1` sound at both ends | — | asm | fact |
| The client draws: water (100), tornado (500), fire wall (501), lightning (502), projectile lightning (503) | — | asm | fact |
| **Our hazard spawn placement** (the stage.dat per-map coordinates are undecoded) | eight deterministic slots per hazard type on the map surface, seeded from the map seed (`shared/stage.js`) | ours | adaptation |
| **Our Return pads** (the stage.dat pad layout is undecoded) | two pads per stage at 15 % and 85 % of the stage width; stepping onto one swaps with a player on the matching pad (`shared/stage.js`) | ours | adaptation |
| **Stage Wind toggle** | on: the §8.3 wind rule runs; off: wind is calm (force 0) and does not roll | ours | adaptation |

### 8.3 The wind

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| Initial force | 0–25 (OpenBound, Season 2 — the later remake) | remake | adaptation |
| Force re-rolled by a weather event | 0–26 (OpenBound, Season 2 — the later remake) | remake | adaptation |
| Wire parameter range | 0–34 (OpenBound, Season 2 — the later remake) | remake | adaptation |
| Per-turn oscillation cycle, clamped to 0–26 | `[−1,0,+1,0,+1,0,−1,0]` (OpenBound, Season 2 — the later remake) | remake | adaptation |
| Per-turn disturbance: force −2..+1, angle −3..+2°, **skipped half the time** | — (OpenBound, Season 2 — the later remake) | remake | adaptation |
| The Moon heals 8 % of max HP | — | asm | fact |

**Two perturbations, not one.** An implementation that only does the oscillation is subtly wrong every other turn.

### 8.4 Weather rounds

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| A weather round is 2 total turns | — (OpenBound, Season 2 — the later remake) | remake | adaptation |
| The forecast shows 4 entries: the active one plus 3 | — (OpenBound, Season 2 — the later remake) | remake | adaptation |
| Weather weights are per map | — (OpenBound, Season 2 — the later remake) | remake | adaptation |
| A new type wipes the others | — (OpenBound, Season 2 — the later remake) | remake | adaptation |

Full table, with every row's provenance: `tables/weather.json`.

### 8.5 The Warden (the sky satellite — the original's "Thor")

**Our name** (`legal-stance.md` §4): *Thor → **Warden**, a persistent
satellite*. The protocol bit is already ours: `shared/weather.js` carries
`{ id: "warden", ourName: "Warden", protocolBit: 17 }` — the original's
`EFFECT_THOR`.

The full write-up, with every source named and the one recorded
disagreement: `reference/warden-the-satellite.md`.

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| The satellite is a battle-long object, placed once when the battle enters — over the map centre, at a randomised x | the client's spawn call is the battle's enter handler, and nothing spawns or destroys it mid-battle | asm | fact |
| The client computes **no** damage, crater, timing or target for the satellite | it draws a 256×256 quad in two passes (two textures, two blend modes) from per-frame state — the visibility flag at `g_clientContext+0x23244`, X at +0x23248, Y at +0x2324c — and computes nothing else | asm | fact |
| The satellite is **not** a per-turn weather column in the client's model | the per-turn weather descriptor carries three effect slots only (firewall, tornado, lightning); the packet that tells the client the satellite fired was not identified in the ported tree | asm | fact |
| A projectile that hits the land or a player makes the satellite fire a laser at the point of impact | a shot that hits nothing does not | period | adaptation |
| The laser's blast hits whatever is in the way — including the shooter's own team and the shooter | — | period | adaptation |
| The satellite's power level rises with the damage the laser itself has delivered, through six levels | thresholds 0–200 / 201–700 / 701–1800 / 1801–3900 / 3901–6800 / 6801+ | period | adaptation |
| The damage the laser deals per hit, by level | 100+ / 160+ / 220+ / 300+ / 400+ / 550+ — the two period sources disagree (150+ / 175+ / 200+ / 250+ / 275+ / 300+); **both are recorded and the disagreement is not resolved** | period | adaptation |
| Only the damage the laser itself delivered counts towards the ladder — the shell's own damage does not | — | period | adaptation |
| The laser creates a hole in the land in the way of the beam | the beam digs down through the ground above the impact point | period | adaptation |
| The hole's size | 42 px (the designer's mock-up; no source documents the original's radius) | ours | ours |
| The effect's duration | the number of players at the start of the game (6 in a 3v3) | period | adaptation |
| The beam's visible duration | 0.45 s (the designer's mock-up) | ours | ours |
| The satellite's current level is shown next to it in the sky | — | period | adaptation |
| The original's rear-facing tracer shots call the laser and deal no damage themselves | our `typeId` 15 (the original's #16) | period | adaptation |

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
| The damage formula | R2: blast radius `25`, components `20` and `20 / max(1, projectile+0xfe5)`, flag scale `(radius × 7) / 10`, radius bump `radius / 5 + radius`, hit test `dx² + dy² < radius²`; `ApplyBlastDamage.c` writes `+0xb0bc`, `+0xb2e0`, `+0xb504` and sums `param_5 + param_6` per slot; `DetonateProjectile.c:333-349`; single-source decompilation; `captures/r2-mined-decompilation-2026-12-28.json` | asm | measured |
| The death condition | R2: after `EncodeChecksumDeltaSub(param_2 + 0x1bf5, ..., iVar7)`, if the HP cell is `< 1` the client queues outgoing field `0` (death), else the remaining HP; `ApplyImpactToMobile.c:458-470`, `FUN_0045ea40.c:72-79`, `FUN_0048f300.c:214-222`; single-source decompilation; `captures/r2-mined-decompilation-2026-12-28.json` | asm | measured |
| The false-angle damage multiplier | 0.6× on a shot outside the true-angle band (`DAMAGE_CONSTANTS.falseAngleMultiplier`, ours) | ours | ours |
| The fall/drown rule | R2: when mobile Y (`+0x2cc`) `>= g_nCameraBoundY`, guard `+0xbff4 == 1` and battle mode `+0x45354` is `1` or `3`, the client resolves `"dead"`, queues outgoing field `5`, and sets `+0x2b85 = 1` — an instant dead state, no fall-damage number; `SimulateMobileFrame.c:321-336`; single-source decompilation; `captures/r2-mined-decompilation-2026-12-28.json` | asm | measured |
| Sudden death | **adaptation** — the third-party server emulator `jglim/gunbound-server` is the source (sudden death is a server decision); our turn-28 / 45-HP-per-turn rule is an adaptation, not a fact (`DAMAGE_CONSTANTS.suddenDeath`; `captures/r3-emulator-u2-2026-12-28.json`) | proto | adaptation |
| Victory condition | last mobile standing wins (`last-standing`) | ours | ours |
| Gold in the original's server protocol | **adaptation** — the third-party server emulator `jglim/gunbound-server` is the source: a 4-byte `gold` field in the login packet, default `999999`; original server binary not located — adaptation, not fact (`captures/r3-emulator-u2-2026-12-28.json`) | proto | adaptation |
| Sudden-death, gold and item-lock event rules (U2) | **adaptation** — the third-party server emulator `jglim/gunbound-server` is a reimplementation and is the source; these rows are adaptation, not fact; no original server binary was located (`captures/r3-emulator-u2-2026-12-28.json`) | proto | adaptation |

The client half is mined from the decompilation (B38, `unknowns.md` §U1: blast constants, fall/drown rule, death condition are `measured`); the server's sudden-death, gold and item-lock rules are `adaptation` with the third-party emulator `jglim/gunbound-server` named as the source (`unknowns.md` §U2, `captures/r3-emulator-u2-2026-12-28.json`).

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
| Walking costs stamina, not delay (B71; explicit adaptation — no walking rule is recovered in the original's tables/spec) | step 20 px, 10 stamina per move, 100 stamina budget per mobile, climb ≤ 10 px, never off-map or into solid ground | adaptation |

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

### 12.1 Our interface rules (B130–B136)

| Rule | Value | Prov | Verdict |
|---|---|---|---|
| The angle readout is coloured by the true-angle band | `accent.heal` inside the band, `accent.danger` outside it — the same band state as `data-state` | ours | ours |
| The angle readout shows the true-angle band, not the aim clamp | the band's min–max in degrees (e.g. `25-40`) | ours | ours |
| The character-select background is tinted by the picked mobile's own accent | the mobile's own accent colour at strength 0.75; no pick is the neutral gradient | ours | ours |
| The sixteen character-select tints are distinct | 16 mobiles, 16 distinct accent colours | ours | ours |
| The battle HUD frame scales on the contain fit and the canvas on the cover fit | contain `fitStage` for the HUD, uniform `coverTransform` for the 1280×720 scene | ours | ours |
| The canvas backing store follows the frame and the device pixel ratio | width = round(frame width × dpr), height = round(frame height × dpr) | ours | ours |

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
