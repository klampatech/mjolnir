# The nine unknowns

*Bead `00j`. 2026-12-28.*

These are the items that stand between "1:1" and "close enough". Each one
states what is known, what is missing, **how we will measure it**, and the
bar for calling it resolved.

**The evidence rule, applied throughout:** *a rule we cannot trace is a rule
we must measure by playing it; a rule we measured is a fact; a rule we chose
is an adaptation and is labelled as one.*

---

## The measurement routes

| Route | What it is | What it can settle | State |
|---|---|---|---|
| **R1 — data file** | Decode the original's own `.dat` files. SHA-256 verified first. | anything the client ships | ✅ available |
| **R2 — static** | Read the decompiled client. | anything the client *computes* — and it computes more than expected | ✅ available |
| **R3 — protocol** | The server emulator's wire format. | what the server sends | ✅ available |
| **R4 — dynamic client** | Run the original Windows client and play it. | anything, by observation | ⛔ **not yet available** |
| **R5 — emulation** | Run the client's functions under an x86 emulator, as the faithful rewrite does. | a client's function, in isolation | ⛔ needs a tool |

**R4 is the gap.** There is no Wine on this box and no Windows host, and the
original's `GunBound.gme` needs DirectX 7. `i386` is enabled in dpkg, so
Wine + `wine32` is the obvious first try. Until R4 exists, R5 is the
fallback for anything R2 cannot reach.

**The realisation that reorganised this list:** the client is not a dumb
terminal. It computes **blast damage**, **crater excavation**, **turn
delay**, **turn order** and the **turn timer** locally. So a large part of
what looked "server-side" is in fact readable from the decompilation.

---

## U1 — Death, fall, damage and sudden-death rules

**Status:** open · **Route:** R2 first, R4 to confirm

**Known.** Every mobile has HP (700–1200), a shield and a shield-regen rate
(`data`). The client owns the damage application:

- `ApplyBlastDamage(x, y, flag, damage, componentA, componentB, slot)` —
  walks the player collection, range-tests each mobile against the blast
  point, and writes **two** damage components that are **summed per slot**.
  `flag` pre-scales the damage (`(damage × 7) / …`); `slot` is a 0–7
  player index.
- `ApplyImpactToMobile`, `ApplyImpactToJewel`, `ApplyImpactToMine`,
  `ApplyImpactToItemCase`, `ApplyImpactToBattleEntities` — the other impact
  paths.
- `ApplyCraterExcavation` — the crater carve.

**Missing.** The damage formula's constants; the fall/drown rule; the death
condition; sudden death; the victory condition.

**How we measure.** Read `ApplyBlastDamage` and `ApplyImpactToMobile` to
the instruction level, recovering the exact arithmetic and the two damage
components' meanings. Then R4: fire a known shot at a known range and read
the HP delta.

**Resolved when.** We can state, for a given blast radius, power and shot
type, the exact HP removed — with the decompiled expression quoted, and one
R4 observation matching it.

---

## U2 — Sudden-death, gold and item-lock event rules

**Status:** open · **Route:** R2 + R3

**Known.** The original's server sends a **function-restrict bitmask** on
login — seven named effects (Force, Tornado, Lightning, Wind, Thor, Moon,
Eclipse) and four unnamed event slots (`proto`). **Item lock is a room
feature, not weather** (`proto`) — the study had it wrong.

**Missing.** What the four event slots do. When sudden death starts and
what it changes. Whether gold existed in the original at all.

**How we measure.** R3 first: the emulator's login packet and the room
handler. Then R4: play a long match and watch which bits change.

**Resolved when.** We can name what each of the four event slots does, or
state explicitly that the original's own protocol leaves them unnamed —
in which case they become **ours**.

---

## U3 — The exact `itemTerm` arithmetic

**Status:** open · **Route:** R2

**Known.** `delay = base + seconds × perSecond + shotCost + itemTerm`
(`asm`). The item's delay value is in the data file (`data`). The client's
`ComputeTurnDelay` additionally folds in `quantity − 3 × attribute`
(`asm`) — and the decompilation flags it as not fully understood.

**Missing.** Whether the quantity term is `quantity − 3`, what `attribute`
is, how they combine, and whether item terms stack.

**How we measure.** Read `ComputeTurnDelay` to the instruction level. The
quantities live in the item data, so R1 supplies the inputs and R2 the
formula.

**Resolved when.** We can compute a player's delay from their mobile, their
shot, their carried items and their quantities, and match the original
exactly for every combination we can construct.

---

## U4 — The true-angle band boundaries

**Status:** ✅ **CLOSED** · **Route:** R1

**Resolved.** All 48 mobile × shot true-angle bands are in
`tables/mobiles.json`, recovered from `characterdata.dat`. Each lies inside
its aim clamp; where band == clamp, that shot type has no false-angle
penalty — which is exactly the study's "not every mobile has one".

**Still open, and it is a different question:** the **damage multiplier**
for a false-angle hit. That is U1's territory.

---

## U5 — Whether an item's quantity modulates its own delay

**Status:** open · **Route:** R2 (shares U3's code path)

**Known.** The client's delay sum folds in `quantity − 3 × attribute`, which
strongly implies quantity matters.

**Missing.** The exact rule, and whether the quantity term applies to the
item's own delay value or to a separate term.

**How we measure.** Same as U3 — one read settles both.

**Resolved when.** U3's expression accounts for quantity with no residue.

---

## U6 — The turn countdown length and the timeout-pass cost

**Status:** **partially closed** · **Route:** R2

**Closed.** The turn window is **400 ticks = 20 s** at 20 Hz (`asm`,
`AdvanceTurnQueue`), and the time warning fires at 400.

**Open.** What happens when it expires: does the turn pass, at what cost,
and is the delayed player penalised?

**How we measure.** R2: the expiry branch in `AdvanceTurnQueue`. Then R4:
let a turn time out and watch.

**Resolved when.** We can state the timeout's effect on the delay economy.

---

## U7 — The SS lock duration

**Status:** open · **Route:** R2 + R4

**Known.** The super shot exists, costs the most on every mobile, and the
client renders a family of super-shot bullet variants, super crystal shots
and super mines (`asm`).

**Missing.** How long the super shot is unavailable after use, and what
re-enables it.

**How we measure.** R2: find where the client disables the SS control and
what clears it. R4: fire an SS, wait, and watch.

**Resolved when.** We can state the lock's length in ticks and its reset
condition.

---

## U8 — Delay tie-breaks

**Status:** ✅ **CLOSED** · **Route:** R2

**Resolved.** The turn order is sorted by a **selection sort** that swaps
**order entries** (never delays) using a **strictly less-than** comparison
(`asm`, `SortTurnOrderByDelay`). Equal delays therefore **do not swap**: the
sort is stable with respect to the order array, so a tie keeps the order the
players already had.

One more thing the sort does, and it is easy to miss: it **adds the local
player's pending-shot delay before sorting and subtracts it after**. That is
not a fairness bias — it is a *preview* of where the player would land if
they fired right now. It applies only when the room object exists and two
guarded flags are set.

---

## U9 — The 2001 closed-beta build

**Status:** ⛔ **out of scope — no artefact survives**

**There is no 2001 beta build to measure.** No binary, no data files, no
capture. Every date in the original's own data resolves to the 2002 Korean
open beta (28 May 2002). Any claim about the 2001 build would be invention.

**Action:** excluded from the spec, recorded here so it is not reopened.

---

## Summary

| # | Item | Route | State |
|---|---|---|---|
| U1 | death / fall / damage / sudden death | R2 → R4 | open |
| U2 | sudden-death, gold, item-lock events | R3 → R4 | open |
| U3 | the `itemTerm` arithmetic | R2 | open |
| U4 | true-angle band boundaries | R1 | ✅ **closed** |
| U5 | item-quantity delay modulation | R2 | open |
| U6 | turn countdown + timeout-pass cost | R2 | **half closed** |
| U7 | the SS lock duration | R2 → R4 | open |
| U8 | delay tie-breaks | R2 | ✅ **closed** |
| U9 | the 2001 closed beta | — | ⛔ out of scope |

**Six open, two closed, one half-closed, one excluded.**

**The single highest-value next measurement is R4** — a running original
client. It converts every remaining open item from "read the decompilation"
to "watch it happen", and it is the only route that can settle the
questions about the *server's* behaviour that no artefact carries.

**Plan:** (1) stand up Wine + `wine32` and get `GunBound.gme` to boot
against the `jglim` server emulator; (2) if DirectX 7 blocks it, fall back
to R5 — an x86 emulator (Unicorn or angr) running the client's own damage
and timer functions, the technique the faithful rewrite used for Grub.

**Rule for closing one:** a stated value, the artefact that shows it, and a
second source or an observation that agrees. A value that comes only from a
community wiki does not close an item — it becomes an `adaptation`, labelled
in `spec.md`.
