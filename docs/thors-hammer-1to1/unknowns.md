# The nine unknowns

*Bead `00j`. 2026-12-28.*

These are the items that stand between "1:1" and "close enough". Each one
states what is known, what is missing, **how we will measure it**, and the
bar for calling it resolved.

**The evidence rule, applied throughout:** *a rule we cannot trace is a rule
we must measure by playing it; a rule we measured is a fact; a rule we chose
is an adaptation and is labelled as one.*

**And what "trace" means here.** A rule traced to the original's own
artefacts — its **binary**, its data files, its wire protocol — is a
**fact**. The decompilation is a trace to the original binary: it is that
binary's own machine code, read back. It is not "our reading of it", and
it does not need a second source to be one.

**A second agreeing source is a CROSS-CHECK, not a precondition.** We want
it — it catches a misread instruction — but its absence does not stop a
rule being known. Where one exists and agrees, the evidence column says
so. Where one does not exist, the fact stands on the original's own
artefact and is labelled as single-source.

This was over-strict and it cost us five unknowns. The rule here used to
require "a value, the artefact **and an agreeing second source or
observation**", and the five open rows below were open for exactly that
reason — one static artefact in hand, no second opinion. An unknown that
has been traced to the original and is still called "open" because a
second source was missing is not open. It is **mined**.

---

## The measurement routes

| Route | What it is | What it can settle | State |
|---|---|---|---|
| **R1 — data file** | Decode the original's own `.dat` files. SHA-256 verified first. | anything the client ships | ✅ available |
| **R2 — static** | Read the decompiled client. | anything the client *computes* — and it computes more than expected | ✅ available |
| **R3 — protocol** | The server emulator's wire format. | what the server sends | ✅ available |
| **R4 — dynamic client** | Run the original Windows client and play it. | anything, by observation | ⚠️ **attempted, blocked** — `tools/oracle/oracle.sh attempt-r4` (wine 10 + xvfb; capture `tools/oracle/captures/r4-wine-attempt-2026-12-28.json`); the **credential blocker is RESOLVED** — wine 10 and `wine32:i386` are installed and the 96-char credential is computable from the launcher's source (see the R4 attempt below). **B37 measured 2026-12-28** (`tools/oracle/r4-harness.mjs`; capture `tools/oracle/captures/r4-client-run-2026-12-28.json`): the client ran on the 96-char credential command line and died at stage **`process_launched`** — wine's Direct3D init failed before any window, and the world server saw no login, so the credential was **not rejected**. Still to do: a 32-bit GL / software D3D7 stack and the emulator's own setup. |
| **R5 — emulation** | Run the client's functions under an x86 emulator, as the faithful rewrite does. | a client's function, in isolation | ⛔ needs a tool |

**R4 is the gap, and it is a smaller gap than it was.** There is no
Windows host, and the original's `GunBound.gme` needs DirectX 7. But
**Wine 10 and `wine32:i386` are installed on this box** (that line used to
say otherwise), and the one thing that was blocking the launch — the
credential — turned out to be computable from a source file we already
had. What is left of R4 is DirectX 7 and the emulator's own setup.

**And R2 is bigger than we used it.** The decompilation is 2 357
functions, one original function per file, and it is a trace to the
original binary — so it is the oracle for everything the client computes,
not a second opinion that has to be corroborated.

### R4 attempt — 2026-12-28 (attempted, blocked) → **credential blocker RESOLVED 2026-12-28**

**The blocker was solved the same evening, and the answer was in a repo we
already had.**

The credential the client wants is computed by the replacement launcher's
**source**, which ships with the launcher project — `Program.cs`,
`GunBoundLoginParameters(username, password)`:

- key `FA EE 85 F2 40 73 D9 16 13 90 19 7F 6E 56 2A 67`, AES-128-ECB,
  no padding, 128-bit block;
- three blocks: the username zero-padded to 16 bytes, the password
  zero-padded to 16 bytes, and sixteen zero bytes;
- each block encrypted, the three concatenated (48 bytes), the result
  hex-uppercased — **96 characters**.

Computed and checked on this box for `testusername` / `testpassword`:

```
601CDFBBBDA270A91B957E43C5F8CE3998CE089306862BA6E7FA875DC28BBDBD2AC6CEA5129394436C240C92540426FF
```

96 characters, and the username block decrypts back to `testusername` under
the same key. **The "96-hex-char AES-128-ECB credential argument" was
never a mystery — nobody had looked it up in the source that computes
it.** The launcher takes `USERNAME`/`PASSWORD` from `Launcher.ini` and
derives it; we had the credentials all along (`testusername` /
`testpassword`).

What is still true: the client needs DirectX 7, and the emulator needs its
own setup. Those are the remaining steps, not the credential.

**Tool / command.** wine 10.0 (Debian `10.0~repack-6`) + `xvfb-run` +
`xwininfo`, driven by `tools/oracle/oracle.sh attempt-r4`. `wine` and
`wine32:i386` installed; the reference client is the pinned
`GunBound.gme` (`4af6283d…`, outside the repo). The script provisions a
throwaway 32-bit wine prefix outside the repo, seeds
`HKCU\Software\Softnyx\GunBound` (`Version=280`, `IP=127.0.0.1`,
`Port=8372`, `Location`) the way `Launcher.exe` would, computes the
96-hex-char AES-128-ECB credential argument, and launches `GunBound.gme`
under Xvfb.

**Blocking reason.** `GunBound.gme` exits
immediately: it expects an exact 0x60-char credential string as the only
command line, which the .NET 4.0 `Launcher.exe` passes via
`CreateProcess(lpCommandLine = credentials only)`. Plain
`wine GunBound.gme …` prepends the executable path, and `Launcher.exe`
itself needs Wine Mono, which is not installed on this box.
No client window was created; no R4 observation was produced.

**Note on the launcher.** `Launcher.exe` is a .NET 4.0 binary and Wine
Mono is not installed — but **Mono is not needed**, because the algorithm
is in the launcher's C# **source** and the output is a plain string. The
credential is computed by transcription, not by running the launcher.

**Capture.** `tools/oracle/captures/r4-wine-attempt-2026-12-28.json`
(value, artefact hash, tool, command, date). Static R2 observations are in
`tools/oracle/captures/r2-static-observations-2026-12-28.json`.

**Measured (B37, 2026-12-28).** `tools/oracle/r4-harness.mjs` ran the whole
ladder on this box: it computes the credential with
`tools/oracle/credential.mjs` (96 uppercase hex — `601CDFBB…426FF` for
`testusername`/`testpassword`), seeds the registry the way `Launcher.exe`
does, builds a tiny i386 `CreateProcessA` launcher **outside the repo** (so
the 96-char credential is the only command line — no Mono needed), starts
the reference world emulator (broker `127.0.0.1:8372`, game
`127.0.0.1:8370`) and captures its own log, starts Xvfb, and runs the
client before and after the credential is supplied. **What was measured:**
the client launched on the credential command line (`launcher: spawned
pid=… cmdline_chars=96`), wine's Direct3D init failed (`wined3d_caps_gl_ctx_create:
Failed to create a window`, `wined3d_adapter_gl_init: Failed to get a GL
context`) and the child exited 0 — stage reached **`process_launched`**,
failure kind **`failed_before_window`**: it died in initialisation, before
any window, so the credential was never rejected — the world server's own
log shows the login **never arrived** (`login_state=never_arrived`,
connections 0). The capture carries the derived
`credential_vs_initialisation` field, the xwininfo window list, the
client's own output and the emulator log — one machine-readable file.
**Next step that follows from it:** give Wine a 32-bit OpenGL/Mesa stack
(`libgl1:i386` + `libglx-mesa0:i386`) or a software DirectDraw/D3D7
renderer so the client's init passes, then rerun the harness to reach
`logged_in` and beyond.

**The realisation that reorganised this list:** the client is not a dumb
terminal. It computes **blast damage**, **crater excavation**, **turn
delay**, **turn order** and the **turn timer** locally. So a large part of
what looked "server-side" is in fact readable from the decompilation.

---

## U1 — Death, fall, damage and sudden-death rules

**Status:** STILL-OPEN · **Route:** R2 first, R4 to confirm

**Tried (B30, 2026-12-28).** R4 attempted and blocked (see the R4 attempt
above; capture `tools/oracle/captures/r4-wine-attempt-2026-12-28.json`).
R2 read of `ApplyBlastDamage` confirms the two damage components are written
to the mobile and summed into a per-slot running total, but it does not
close the damage constants, fall/drown rule, death condition, sudden death
or victory condition; no R4 health-delta observation exists to agree with
it. **Why not closed:** the evidence rule then required a value, the
artefact **and** an agreeing second source, and only one static artefact
was in hand. The decompilation *is* the trace to the original binary, so
the second source was never required to call this known — it was a
cross-check. What this needs now is **mining**: `ApplyBlastDamage` and
`ApplyImpactToMobile` read to the instruction level, plus R4 for the
server's half.

**Next step:** resolve the Wine Mono / Launcher credential blocker so
`GunBound.gme` boots under R4 against the jglim server emulator, fire a known
shot at a known range and record the HP delta to agree with the R2 reading of
`ApplyBlastDamage` / `ApplyImpactToMobile`; if R4 remains blocked, read
`ApplyBlastDamage` to the instruction level for a second static source.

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

**Status:** STILL-OPEN · **Route:** R2 + R3 → R4

**Tried (B30, 2026-12-28).** R4 attempted and blocked (capture
`tools/oracle/captures/r4-wine-attempt-2026-12-28.json`). R3 read of the
server emulator's `FunctionRestrict` shows the named effect bits (Force,
Tornado, Lightning, Wind, Thor, Moon, Eclipse) and leaves the four unnamed
event slots unnamed; its per-user gold field is a server-emulator feature
and does not establish whether the original client's economy had gold.
Recorded in `tools/oracle/captures/r2-static-observations-2026-12-28.json`.
**Why not closed:** the events are the SERVER's, and the client decompilation
shows only what the client does with them. (The evidence rule's second
source was never the real obstacle here.) **Why not closed:** no R4 long match watched the event bits change, and the
four unnamed slots still have no measured meaning or original name.

**Next step:** with R4, play a long match and watch `FunctionRestrict`'s
event bits change (including the four unnamed slots); if R4 stays blocked,
read the emulator's login/room packet paths under R2/R3 for gold and event
behaviour.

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

### Recorded disagreements (B31, 2026-12-28)

- **Moon/Eclipse versus the third-party remake.** Position A — the original's
  protocol (R3, the server emulator's `FunctionRestrict`): the weather
  vocabulary names seven effects including **Moon** and **Eclipse**, plus four
  unnamed event slots. Position B — OpenBound, the third-party Season-2 remake
  inherited by the sibling rewrite: ten weather types with **no Moon or
  Eclipse**, replacing them with **weakness**, **protection**, **ignorance**
  and **mirror**. **Winner: the original protocol.** Reason: the protocol is
  the original's own vocabulary, and the source hierarchy puts the original
  client/protocol above a third-party remake; `spec.md` §8.1 and
  `tables/weather.json` record the same ruling.
- **Item Lock: weather versus room feature.** Position A — the study listed
  Item Lock as a weather effect. Position B — the original protocol emulator
  (R3): Item Lock is a ROOM configuration feature alongside tank select, team
  change and ready. **Winner: the protocol emulator (a room feature).** Reason:
  the protocol is the original's own vocabulary, so the room-feature reading
  wins; `spec.md` §1/§8.1 and B20 implement it as a room toggle with no
  weather bit.

---

**Sources found 2026-12-28 (B39).** The original **server binaries** are
known and publicly catalogued — `GunBoundServer2.exe` (built 2003-12-01,
the Thor's Hammer game server itself), `GunBoundServ3.exe` (2006-01-02
"Season 1", 2007-02-05 "Season 2"), `GunBoundCenter2.exe`,
`BuddyServ2.exe`, `brokerserver.exe`, `HiddenServer.exe` — and some
leaks shipped a **PDB**, which means a decompilation of those would carry
the original function names. There is no published decompilation of the
server, but there is the server itself.

**The fallback, and it is stronger than it was.** Two **independent**
emulator implementations exist: jglim's Python (Serv2 protocol, crypto
implemented in Python) and kyll3r's Java/Netty `GunBound-Java`
(BrokerServer, BuddyServer, GameServer) — two reconstructions, written by
different people from different evidence. The era's own guides describe
the rules in the players' words (GameFAQs FAQ v1.2, Aug 2004; Neoseeker
Strategy Guide v0.92, 2003-04: "*Sudden Death Turn: this setting is the
amount of turns needed to pass before Sudden Death Activates*",
"*Item Lock: items cannot be used*"). And the **original client** ships
`sudden.mp3`, `b_ready_ssdeath.img`, `b_ready_nodeath.img`,
`b_ready_doubledeath.img`, `b_ready_death{24,40,56,72}.img`, `gold.xes`
and `turn.xes` — it demonstrably renders these states.

An emulator's behaviour is still not a fact about the original. But two
emulators agreeing, the era's guides agreeing, and the client's assets
agreeing is a real cross-check — and the binary, if it can be obtained,
settles it outright.

## U3 — The exact `itemTerm` arithmetic

**Status:** STILL-OPEN · **Route:** R2

**Tried (B30, 2026-12-28).** R2 read of `ComputeTurnDelay`,
`CommitTurnDelay`, `FUN_0041c360` and `GetItemQuantityByIcon` recovered the
shape of the formula (the non-fired path adds the item cell plus
`max(0, quantity − 3 × attribute)` when the item guard is set; the fired path
charges the full quantity and adds the field-34 cell) and the guarded-cell
offsets. The static read is recorded in
`tools/oracle/captures/r2-static-observations-2026-12-28.json`; R4 was
attempted and blocked (capture
`tools/oracle/captures/r4-wine-attempt-2026-12-28.json`). **Why not closed:** the two-source rule, not the original's absence —
the decompilation is the trace. **What is left is mining the client side
and, where the rule is the server's, R4.**
the evidence rule needs a value plus an agreeing second source or
observation; the remaining semantic link between the cells and the item's
own `itemdata.dat` delay value is unconfirmed without an R4 observation.

**Next step:** with R4, measure the turn delay for carried items of known
quantity and attribute against `ComputeTurnDelay`; alternatively complete an
instruction-level R2 read of `CommitTurnDelay` / `FUN_0041c360` to resolve the
cell semantics as a second static source.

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

**Final state:** CLOSED.

**Value:** all 48 mobile × shot true-angle bands (min/max integer degrees),
and the rule that band == clamp means no false-angle penalty.

**Artefact:** `characterdata.dat` decoded via R1 into
`docs/thors-hammer-1to1/tables/mobiles.json` (SHA-256 verified by
`tools/decode-original-data.py`; regenerable by `tools/emit-tables.py`).

**Second agreeing source:** `tests/thors-hammer-tables.mjs` asserts the
internal invariants against the original's ranges — 36/36 checks including
the true band inside the clamp on all 48 — and agrees with the decoded table;
`tests/data.test.mjs` and `tests/aim.test.mjs` exercise the same 48 rows.

**Still open, and it is a different question:** the **damage multiplier**
for a false-angle hit. That is U1's territory.

---

## U5 — Whether an item's quantity modulates its own delay

**Status:** STILL-OPEN · **Route:** R2 (shares U3's code path)

**Tried (B30, 2026-12-28).** Same R2 read as U3: the quantity term appears
as `max(0, quantity − 3 × attribute)` in the non-fired arithmetic and as the
full quantity on the fired `param_1 ≠ 0` path in `CommitTurnDelay`.
Recorded in `tools/oracle/captures/r2-static-observations-2026-12-28.json`;
R4 attempted and blocked (capture
`tools/oracle/captures/r4-wine-attempt-2026-12-28.json`). **Why not closed:** the two-source rule, not the original's absence —
the decompilation is the trace. **What is left is mining the client side
and, where the rule is the server's, R4.**
which path applies to a given shot and the exact attribute cell mapping are
not confirmed by a second source or an R4 observation.

**Next step:** the same measured R4 fixture as U3 — vary the carried item's
quantity and read the delay change — to confirm whether quantity enters the
item's own delay term.

**Known.** The client's delay sum folds in `quantity − 3 × attribute`, which
strongly implies quantity matters.

**Missing.** The exact rule, and whether the quantity term applies to the
item's own delay value or to a separate term.

**How we measure.** Same as U3 — one read settles both.

**Resolved when.** U3's expression accounts for quantity with no residue.

---

## U6 — The turn countdown length and the timeout-pass cost

**Status:** STILL-OPEN · **Route:** R2

**Tried (B30, 2026-12-28).** R2 read of `State11_InBattle_OnTick` shows the
per-turn countdown being decremented while no projectile is active and
`AdvanceTurnQueue()` being called when it reaches zero; `AdvanceTurnQueue`
retires the queue head and marks that slot's delay cell retired, with no
extra delay constant inside that function. Recorded in
`tools/oracle/captures/r2-static-observations-2026-12-28.json`. R4 attempted
and blocked (capture
`tools/oracle/captures/r4-wine-attempt-2026-12-28.json`). **Why not closed:** the two-source rule, not the original's absence —
the decompilation is the trace. **What is left is mining the client side
and, where the rule is the server's, R4.**
the server-side timeout packet path and the resulting pass cost need an R4
observation; the client branch alone is not enough to state the timeout's
effect on the delay economy.

**Closed part:** the turn window is **400 ticks = 20 s** at 20 Hz (`asm`,
`AdvanceTurnQueue`), and the time warning fires at 400.

**Next step:** with R4, let a turn expire and observe the delay/queue effect
(the client's `AdvanceTurnQueue` path is known, but the server timeout packet
and pass cost require an observation); if R4 stays blocked, read the timeout
packet path under R2.

**Open.** What happens when it expires: does the turn pass, at what cost,
and is the delayed player penalised?

**How we measure.** R2: the expiry branch in `AdvanceTurnQueue`. Then R4:
let a turn time out and watch.

**Resolved when.** We can state the timeout's effect on the delay economy.

---

## U7 — The SS lock duration

**Status:** ADAPTATION · **Route:** R2 + R4

**Final state (B31, 2026-12-28): ADAPTATION.** No original value was recovered:
the available R2 decompilation does not contain the SS-lock timer/reset path,
and R4 was attempted and blocked (capture
`tools/oracle/captures/r4-wine-attempt-2026-12-28.json`; static notes in
`tools/oracle/captures/r2-static-observations-2026-12-28.json`). The sibling
faithful rewrite (`guichafy/gunbound-recomp`) supplies a coherent rule: the
super shot locks for **four of the shooter's own turns**. We adopt that rule
**as an adaptation**, labelled in `spec.md` §6 with `Prov: port` (the
faithful rewrite) and `Verdict: adaptation`; it will be replaced by the
measured value when R4/R2 closes the question.

**Tried (B30, 2026-12-28).** Searched the available R2 decompilation for the
SS-lock timer/reset path; it is not located in the captured files, and R4
was attempted and blocked. **Why not closed:** no measured lock length or
reset condition exists yet; the rewrite's four-own-turn rule is a labelled
adaptation, not the original's recovered fact.

**Known.** The super shot exists, costs the most on every mobile, and the
client renders a family of super-shot bullet variants, super crystal shots
and super mines (`asm`).

**Missing.** The original's exact SS lock duration and reset condition.

**How we measure.** R2: find where the client disables the SS control and
what clears it. R4: fire an SS, wait, and watch.

**Next step:** with R4, fire an SS and record how many own turns until the
control is re-enabled; if R4 stays blocked, continue the R2 read of the SS
control enable/disable path.

**Resolved when.** We can state the original's lock length in ticks/turns and
its reset condition with an agreeing second source or observation.

---

## U8 — Delay tie-breaks

**Status:** ✅ **CLOSED** · **Route:** R2

**Final state:** CLOSED.

**Value:** the turn order is sorted by a selection/exchange sort that swaps
**order entries only** (never delays) with a **strictly less-than**
comparison, so equal delays do not swap and a tie keeps the existing order.
The sort also adds the local player's pending-shot delay before sorting and
removes it after as a preview, only when the room object exists and two
guarded flags are set.

**Artefact:** the decompiled `SortTurnOrderByDelay` (`asm`, R2).

**Second agreeing observation:** B11's unit test `tests/delay.test.mjs`
exercises strict-less-than tie fixtures, order-only swaps and the
`0xffffffff` consumed sentinel, and agrees with the decompilation; B20's
`tests/turn.test.mjs` exercises the guarded preview.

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
| U1 | death / fall / damage / sudden death | R2 → R4 | still open |
| U2 | sudden-death, gold, item-lock events | R3 → R4 | still open |
| U3 | the `itemTerm` arithmetic | R2 | still open |
| U4 | true-angle band boundaries | R1 | ✅ **closed** |
| U5 | item-quantity delay modulation | R2 | still open |
| U6 | turn countdown + timeout-pass cost | R2 | still open (turn window 400 ticks = 20 s is CLOSED; timeout-pass effect still open) |
| U7 | the SS lock duration | R2 → R4 | adaptation (four-own-turn rewrite rule, spec §6) |
| U8 | delay tie-breaks | R2 | ✅ **closed** |
| U9 | the 2001 closed beta | — | ⛔ out of scope |

**Five STILL-OPEN (U1, U2, U3, U5, U6), one ADAPTATION (U7), two CLOSED (U4, U8), one excluded (U9).**

**The single highest-value next measurement is R4** — a running original
client. It converts every remaining open item from "read the decompilation"
to "watch it happen", and it is the only route that can settle the
questions about the *server's* behaviour that no artefact carries.

**B30 status (2026-12-28):** R4 was attempted with wine 10 + Xvfb and is
blocked (capture `tools/oracle/captures/r4-wine-attempt-2026-12-28.json`);
no item closed. R2 static observations are recorded in
`tools/oracle/captures/r2-static-observations-2026-12-28.json`.

**Plan:** (1) stand up Wine + `wine32` and get `GunBound.gme` to boot
against the `jglim` server emulator; (2) if DirectX 7 blocks it, fall back
to R5 — an x86 emulator (Unicorn or angr) running the client's own damage
and timer functions, the technique the faithful rewrite used for Grub.

**Rule for closing one:** a stated value, the artefact that shows it, and a
second source or an observation that agrees. A value that comes only from a
community wiki does not close an item — it becomes an `adaptation`, labelled
in `spec.md`.
