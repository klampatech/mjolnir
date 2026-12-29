# Legal stance

*Bead `00j`. 2026-12-28.*

Mjölnir is an **original game** whose *rules* are reconstructed from
publicly documented behaviour of a 2002 game. No code, art, audio, name,
map, screen or data file of the original is reproduced.

---

**On the name.** *Mjölnir* was already in use in 2005 by an
open-source server emulator for the original game (*Mjolnir Server*,
soft112, "YGDRASE-1.6.0"). Kyle considered it on 2026-12-28 and cleared
it: that project is a server for the original game, twenty-one years
old, and this is an original game. Recorded here so the clearance is
part of the record rather than a memory.

## 1. The posture

Three sentences that decide every argument:

> **Our code, our art, our names.**
> **The original's assets, data files and client are reference material
> only: read the constants, measure the behaviour, never port the code and
> never ship the assets.**
> **Not a port, a decompilation or a reimplementation of the original's
> code. Not a reproduction of the original's assets, names, screens or
> content.**

**Non-commercial.** No monetisation, no advertising, no in-app purchase.
Gold exists as a progression currency inside the game and has no cash
value.

---

## 2. What is ours

| Thing | Status |
|---|---|
| All source code — client, server, tooling | **ours**, written from scratch |
| All artwork — mobiles, terrain, maps, UI, particles | **ours**, original designs |
| All audio | **ours**, original recordings and synthesis |
| All names — mobiles, items, maps, effects, cosmetics | **ours** (§4) |
| All map layouts and spawn configurations | **ours** (new designs; the original's *spawn-slot structure* is a mechanic, not an asset) |
| The wire protocol | **ours** — a new protocol, not the original's |
| Accounts, OAuth, avatar cosmetics, stats, gold | **ours** |
| The 16 stat roles, the delay economy, the aim clamps, the true-angle bands, the ballistics, the item set, the weather set | **the original's *rules*, reconstructed** — and that is the point of the project |

**A rule is not copyrightable; a specific implementation of art, code and
names is.** That is the line, and we sit on it deliberately: the delay
arithmetic and the aim bands are *rules we measured*, and they are ours to
implement however we like.

---

## 3. What is reference-only

Everything below lives **outside the repository**, at
`~/Development/mjolnir-refs/`, and is never committed:

| Path | What | Rule |
|---|---|---|
| `GunBound-Decomp` | the decompilation | read constants; never port code; never ship assets |
| `gunbound-launcher` | the original client + its `.dat` files | measure behaviour; never ship the binary or the data |
| `gunbound-server` | the server emulator | read the protocol; never ship its code |
| `gunbound-recomp` | the faithful rewrite | a *study*, and itself a derivative — mine its reasoning, not its files |
| `orig-dat` | the four original `.dat` files | decode and measure; never commit |

**Enforcement, not intention:**

- The repo's `.gitignore` excludes anything under a `refs/` path.
- `tools/decode-original-data.py` verifies the SHA-256 of every input file
  **before** it decodes, and it takes a *path* to a copy the reader already
  has. It vendors no original asset and no third-party code.
- Every table in `docs/thors-hammer-1to1/tables/` is **regenerable** by
  running the tool. If a table were an asset copy, it could not be.
- The table's `provenance` field names the *source artefact* and the
  *method*, never a path into a third-party repository.

---

## 4. The rename map

**The join key survives the rename.** Our tables key on `typeId`, the
original's own data-file record index. The original names are retained
**beside** ours for traceability, exactly as a scientific paper retains a
species' original binomial. They are never displayed in the game.

### 4.1 The 16 mobiles

| `typeId` | Original | **Ours** | Role |
|---|---|---|---|
| 0 | Armor | **Bastion** | the balanced one |
| 1 | Mage | **Sable** | glass cannon, no true-angle penalty |
| 2 | Nak | **Antipode** | **rear-facing** |
| 3 | Trico | **Thicket** | narrow super shot |
| 4 | Bigfoot | **Cairn** | heavy, tight bands |
| 5 | Boomer | **Sweep** | the widest aim, the lowest force |
| 6 | Raon | **Marshal** | even bands |
| 7 | Lightning | **Zephyr** | fast, light |
| 8 | JD | **Lance** | the most force, the least HP |
| 9 | A.Sate | **Vesper** | wide bands, middling force |
| 10 | Ice | **Hoarfrost** | the most HP |
| 11 | Turtle | **Carapace** | the only 12-per-second mobile |
| 12 | Grub | **Maw** | even bands, high force |
| 13 | Dragon | **Wyrm** | even bands, light |
| 14 | Knight | **Vanguard** | the widest aim band |
| 15 | Aduka | **Backdraft** | **rear-facing** |

*The two rear-facing mobiles are 2 and 15. Their 130–170° band is a fact of
the original's data and carries over to ours unchanged.*

### 4.2 The 12 items

| # | Original | **Ours** | Effect |
|---|---|---|---|
| 0 | Dual | **Volley** | fires the selected shot twice |
| 1 | Teleport | **Displace** | the shot marks a spot; the mobile moves there |
| 2 | Dual+ | **Salvo** | two *different* weapons in one turn |
| 3 | Blood | **Toll** | spends 8 % energy for +33 % damage |
| 4 | Energy up 1 | **Windfall** | adds energy and a healing bonus |
| 5 | Energy up 2 | **Surge** | +25 % max energy, +5 % healing |
| 6 | Team Teleport | **Relay** | swaps with the weakest team-mate |
| 7 | Change Wind | **Veer** | reverses the wind's direction |
| 8 | Power up | **Empower** | +33 % cannonball power for the turn |
| 9 | Thunder | **Sparkfall** | projectiles land as lightning strikes |
| 10 | Bunge shot | **Undertow** | +25 % damage to buried enemies |
| 11 | `1` | **Cipher** | the original's text was not recovered |

*Item 11's original name is the literal string `1` and no effect text was
found in this asset set. Its behaviour is an open item.*

### 4.3 The 11 maps

| # | Original | **Ours** |
|---|---|---|
| 0 | CAVE (RANDOM) | **Hollow** |
| 1 | MIRAMO TOWN | **Harbour Town** |
| 2 | NIRVANA | **Serenity** |
| 3 | METROPOLIS | **Skyline** |
| 4 | SEA OF HERO | **Hero's Shore** |
| 5 | ADIUMROOT | **Deeproot** |
| 6 | DRAGON | **Wyrmspire** |
| 7 | COZYTOWER | **Warmtower** |
| 8 | DUMMY SLOPE | **Practice Slope** |
| 9 | STARDUST | **Starfall** |
| 10 | META MINE | **Ironshaft** |

*Every layout is redrawn from scratch. Only the spawn-slot structure — 8
slots a side, four position modes — carries over, and that is a mechanic.*

### 4.4 The weather effects

| Original | **Ours** | Note |
|---|---|---|
| Force | **Beacon** | amplifies shots passing through it |
| Tornado | **Cyclone** | |
| Lightning | **Arc** | |
| Wind | **Gale** | |
| Thor | **Warden** | a persistent satellite |
| Moon | **Nightsong** | heals 8 % of max HP — a *fact* |
| Eclipse | **Umbra** | |
| Event 1–4 | **untitled** | the original's protocol leaves them unnamed |

**"Thor" is renamed deliberately.** The original's effect is a satellite that
damages over time; keeping the name would put a Norse deity in a game whose
art direction is explicitly not Norse (`docs/style-bible.md` §7).

---

## 5. The reference-image policy

**Accepted:** UI screens, terrain and map shots, HUD layouts, the room and
inventory screens.

**Not accepted:** artwork of the mobiles, items, effects or characters. For
those, send the **stat tables** instead — which is exactly what this
repository now contains.

The line: an image of a *screen* tells us how a thing works. An image of a
*character* tells us what it looks like, and that is the one thing we are
building ourselves.

---

## 6. Non-infringement rules

1. **No original assets in the repo, ever.** Not as a placeholder, not
   "temporarily", not in a `public/` folder. The `.gitignore` is not a
   suggestion.
2. **No original code.** Constants and measured behaviour are re-expressed
   in our own implementation. Nothing is decompiled into our source tree.
3. **No original names in the game.** §4's map is the complete list. A name
   that appears in the game is one we invented.
4. **No trademark in the title, logo, or marketing.** The project name,
   the logo and the store description are ours. "GunBound" and "Thor's
   Hammer" appear only in *this* legal document, describing what we did not
   copy.
5. **No claim of affiliation.** We are not a sequel, a spiritual successor
   endorsed by anyone, or a fan project of any party.
6. **Attribution to the public record, in the repo, plainly.** Our docs
   name the sources — the decompilation, the server emulator, the faithful
   rewrite and the original's data files — because a reconstruction that
   hides its sources is indistinguishable from a copy. The references live
   outside the repo; the *citation* lives inside it.

---

## 7. What this costs us, stated plainly

The original's feel is partly its art, its audio and its name. **We give
all three up, deliberately**, and buy back the *feel* with our own silhouette
style, our own sound, and a ruleset that is measurably the same. If a
player who knows the original finds our game recognisable, it will be
because the **turn order, the aim clamps and the delay economy** are right —
which is the part that is actually hard.

That is the trade. It is the whole project.
