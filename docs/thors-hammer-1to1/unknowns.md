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
| **R4 — dynamic client** | Run the original Windows client and play it. | anything, by observation | ⚠️ **attempted, blocked** — `tools/oracle/oracle.sh attempt-r4` (wine 10 + xvfb; capture `tools/oracle/captures/r4-wine-attempt-2026-12-28.json`); the **credential blocker is RESOLVED** — wine 10 and `wine32:i386` are installed and the 96-char credential is computable from the launcher's source (see the R4 attempt below). **B37 measured 2026-12-28** (`tools/oracle/r4-harness.mjs`; capture `tools/oracle/captures/r4-client-run-2026-12-28.json`): the client ran on the 96-char credential command line and died at stage **`process_launched`** — wine's Direct3D init failed before any window, and the world server saw no login, so the credential was **not rejected**. **B41 measured 2026-12-28** (`tools/oracle/r4-harness.mjs`; capture `tools/oracle/captures/r4-client-logs-in-2026-12-28.json`): with the world emulator listening before launch, the client booted to the World List, selected `Python Emulator`, and the server accepted `testusername`/`testpassword`, logging `Fresh login, routing to channel 1` (stage **`logged_in`**, outcome accepted; window `GunBound` 800x600+0+0). Next ladder steps: `in_room` and beyond. |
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

**B38 evidence capture.** The values mined from R2 are recorded with their
artefact, file, line and sha256 in
`tools/oracle/captures/r2-mined-decompilation-2026-12-28.json`; the U2
emulator values are in `tools/oracle/captures/r3-emulator-u2-2026-12-28.json`.
Each section's **Artefact:** names the decompiled file (or emulator) it came
from, and **Second agreeing source:** says whether a second source agrees;
its absence is recorded as single-source, never as a reason to call the row
open.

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

**Measured (B41, 2026-12-28).** The next rung ran on this box and
**`logged_in` is reached**. `tools/oracle/r4-harness.mjs` starts the
reference world emulator (broker `127.0.0.1:8372`, game `127.0.0.1:8370`)
and waits for `WORLD READY` before launching the client under Xvfb
(`800x600x16`, the client's own `SetDisplayMode(800,600,16)`), with Wine's
`Drivers\Display=x11` and no virtual desktop. The registry values are
seeded in **`HKLM\Software\Softnyx\GunBound`** — the actual
`RegOpenKeyExA` in the binary passes the HKLM pseudo-handle `0x80000002`
(the decompilation's `HKEY_CURRENT_USER` label was wrong); with only HKCU
seeded the client popped the "Grahpic datas has been modified - 0, 280"
dialog. With the 32-bit OpenGL/Mesa stack (`libgl1:i386`, `libglx-mesa0:i386`,
`libgl1-mesa-dri:i386`) the DirectX 7 path initialises on llvmpipe and the
client boots. The harness clicks the first server entry and `SERVER` via
`xdotool`; the emulator log records the session: `RECV> SVC_LOGIN/ADMIN`,
`Username: testusername RX Password: testpassword DB Password: testpassword`,
`Client version 280`, `SEND>> 0x1012 …`, `Fresh login, routing to channel 1`.
The capture names the game window from `xwininfo`: `GunBound`,
`800x600+0+0`, class `gunbound.gme` — distinct from the `CCommEngine` /
`CCommP2P` helper windows. Stage **`logged_in`**, failure kind **`none`**;
credential outcome **accepted**. Capture:
`tools/oracle/captures/r4-client-logs-in-2026-12-28.json`.

**The realisation that reorganised this list:** the client is not a dumb
terminal. It computes **blast damage**, **crater excavation**, **turn
delay**, **turn order** and the **turn timer** locally. So a large part of
what looked "server-side" is in fact readable from the decompilation.

---

## U1 — Death, fall, damage and sudden-death rules

**Status:** ✅ **CLOSED** · **Route:** R2 (client half)

**Final state (B38, 2026-12-28): CLOSED for the client half.** The
decompilation is the original's own machine code; the client's damage
constants, fall/drown rule and death condition are now mined from it. The
server's sudden-death/gold/item-lock event rules are U2 and stay an
**adaptation** (the emulator is a reimplementation).

**Value:** The client's blast and impact arithmetic, from R2:

- **Blast constants.** `DetonateProjectile.c:333-349` calls
  `ApplyBlastDamage(x, y, 0, Peek(DAT_007949c8), Peek(DAT_00e55ab8) / local_ae8,
  Peek(DAT_00e55ab8), slot)` where `local_ae8 = max(1, param_1[0xfe5])`. The
  globals are seeded in `WinMain.c`: `DAT_007949c8 = 0x19 = 25` (radius),
  `DAT_00e55ab8 = 0x14 = 20` (component B and component A's numerator),
  `DAT_00e9ba40 = 10` and `DAT_00796aa0 = 100` (the percent divisor).
- **`ApplyBlastDamage.c`.** When `param_3 != 0` the step is
  `local_8bc = (param_4 * 7) / 10` (`lines 89-94`); the range test is
  `local_8b8[0] * local_8b8[0] + iVar6 * iVar6 < iVar10 * iVar10` (`line 156`),
  with `iVar10 = param_4 / 5 + param_4` when a guarded bool is set (`lines
  122-125`); on a hit it writes `param_5` to `mobile +0xb0bc`, `param_6` to
  `+0xb2e0`, `param_4` to `+0xb504` (`lines 180-186`), stamps `param_7` at
  `+0x2c2b`, and adds `param_5 + param_6` into the per-slot running total
  (`lines 206-218`).
- **`ApplyImpactToMobile.c`.** The hit radius is
  `projectile+0x24c0 / 2 + 10` for category 0, `+0x26e4 / 2 + 10` for 1 and
  `+0x2908 / 2 + 10` for 2; the test is
  `param_3 * param_3 + iVar6 * iVar6 < iVar7 * iVar7`. The target defense cell
  `+0x1948` is reduced by `1/5` when guard `+0xbfd6` is set, adjusted by ±4
  from element flags, and the damage is `(defense * base) / 100` where
  `base = ((p+0x139c + 100 + (p+0x15c0)/2) * ((p+0x17e4 * local_31d4)/100)) / 100`.
- **Fall/drown rule.** `SimulateMobileFrame.c:321-336`: when the mobile's y
  cell (`param_1 + 0x2cc`) is `>= g_nCameraBoundY`, guard `+0xbff4 == 1` and
  battle mode (`g_clientContext + 0x45354`) is 1 or 3, the client resolves
  state `"dead"` (`DAT_00555c90`), calls `QueueOutgoingPacketField(5)`, and
  sets `mobile +0x2b85 = 1`. There is no fall-damage number — crossing the
  bottom bound is an instant dead state.
- **Death condition.** `ApplyImpactToMobile.c:458-470`: after
  `EncodeChecksumDeltaSub(param_2 + 0x1bf5, ..., iVar7)`, if the HP cell is
  `< 1` the client calls `QueueOutgoingPacketField(0)`, else it sends the
  remaining HP. The same `< 1` rule is in `FUN_0045ea40.c:72-79` and
  `FUN_0048f300.c:214-222`.
- **Crater extent.** `ApplyCraterExcavation.c:79-90` rejects impacts outside
  `[0, cameraBoundX) x [0, cameraBoundY)` (writing `0xffffffff` into the
  terrain context) and otherwise calls `CarveTerrainCrater(impactX, impactY,
  radius, ..., terrainCtx)` with the radius selected by state 0/1/2 and records
  `impactY ± radius / 2`.

**Artefact:** `GunBound-Decomp/src/battle/ApplyBlastDamage.c` (sha256
`6ae5dbad941cac4c15dca9d5908d9ce23b9d5bdd1003e9df76aa500f647615ab`),
`ApplyImpactToMobile.c` (`5416d30887a06e4e40d0ac80be4e9df2a53d33b21d5a10dc613084b9fef44d4f`),
`ApplyImpactToBattleEntities.c` (`fa27180326825630680f9a6d1cd8d52199f8572f8df9f0f401f415c71995db0e`),
`ApplyCraterExcavation.c` (`ab42ebc5d14a05880963b3d1b2fd5117136f92fa820598e257ff874a2b31e0f6`),
`DetonateProjectile.c` (`affbeb60d985c526839a480134680c9fdf670f0bb8e91459d7e870fc8b289139`),
`SimulateMobileFrame.c` (`a09a6c100e179b25774e3cd7f6beb4925c90ee255053254652e7d70b1c877be1`),
and `WinMain.c` (`6be838ad7d2e1f002943095a1e9d89630d8facb167c51438519c25a40056b856`);
capture `tools/oracle/captures/r2-mined-decompilation-2026-12-28.json`.

**Second agreeing source:** none recorded — **single-source** (R2, the
original client's own machine code). A second source is a cross-check, not a
precondition. The R4 attempt is still recorded in
`tools/oracle/captures/r4-wine-attempt-2026-12-28.json` (attempted, blocked).

**Tried (B30, 2026-12-28).** R4 attempted and blocked (capture
`tools/oracle/captures/r4-wine-attempt-2026-12-28.json`). R2 read of
`ApplyBlastDamage` confirmed the two damage components are written to the
mobile and summed per slot; the old two-source rule left the item open.

**How we measure.** Read the decompiled client's damage and mobile functions
to the instruction level (R2); R4 remains the route for the server's half.

---

## U2 — Sudden-death, gold and item-lock event rules

**Status:** ADAPTATION · **Route:** R3 → R4

**Final state (B38, 2026-12-28): ADAPTATION.** Sudden death, gold and
item-lock events are the **server's** decisions. No original server binary was
located: the reference tree contains only the third-party Python emulator
`jglim/gunbound-server` (and the client launcher), not an original server
executable. The emulator is a **reimplementation** — so by the evidence ladder
its values are **adaptations, not facts**, and the spec's rows say so in
those words, naming `jglim/gunbound-server` as the source.

**Value:** From the third-party emulator (`gameserver.py`): `FunctionRestrict`
names `AVATAR_ENABLED = 1<<4`, `EFFECT_FORCE = 1<<13`, `EFFECT_TORNADO =
1<<14`, `EFFECT_LIGHTNING = 1<<15`, `EFFECT_WIND = 1<<16`, `EFFECT_THOR =
1<<17`, `EFFECT_MOON = 1<<18`, `EFFECT_ECLIPSE = 1<<19` and four unnamed
slots `EVENT1_ENABLE..EVENT4_ENABLE = 1<<20..1<<23`; it stores `gold` as
`999999` by default and sends it as a 4-byte field in the login packet
(`int_to_bytes(client_session.user.gold, 4)  # gold`); and its README lists
item lock among the room features (tank select, team change, item lock,
ready), not weather. The emulator weaves no sudden-death threshold of its own;
our turn-28 / 45-HP rule is an adaptation, not a fact.

**Artefact:** `gunbound-server/GunBoundServer/gameserver.py` (sha256
`173ad4255b7d378fd1d1369c38a5b40be2ff2251bcbe5915767ff3b09529f1ad`),
`coordinator.py` (`c0912ada248711846865ad24d309fc63bda71ca15d02e6d198ac38c90ae5f9d3`)
and `README.md` (`7908d61ef2b3d5461ea7347cbff291a244200e07614e4c8712ed1fda7c780643`);
capture `tools/oracle/captures/r3-emulator-u2-2026-12-28.json`.

**Second agreeing source:** none — **single-source** (the third-party
emulator, a reimplementation). R4 remains blocked
(`tools/oracle/captures/r4-wine-attempt-2026-12-28.json`).

**Tried (B30, 2026-12-28).** R4 attempted and blocked (capture
`tools/oracle/captures/r4-wine-attempt-2026-12-28.json`). R3 read of the
server emulator's `FunctionRestrict` shows the named effect bits and leaves
the four event slots unnamed; its per-user gold field is a server-emulator
feature. Recorded in
`tools/oracle/captures/r2-static-observations-2026-12-28.json`.

**Next step.** Run an original server binary under R3/R4 if one is ever
located; until then the emulator rows stay labelled **adaptation**.

### Recorded disagreements (B31, 2026-12-28)

- **Moon/Eclipse versus the third-party remake.** Position A — the server
  emulator's protocol (`FunctionRestrict`): the weather vocabulary names
  seven effects including **Moon** and **Eclipse**, plus four unnamed event
  slots. Position B — OpenBound, the third-party Season-2 remake inherited by
  the sibling rewrite: ten weather types with **no Moon or Eclipse**,
  replacing them with **weakness**, **protection**, **ignorance** and
  **mirror**. **Winner: the original protocol.** Reason: the protocol is the
  original's own vocabulary, and the source hierarchy puts the original
  client/protocol above a third-party remake; `spec.md` §8.1 and
  `tables/weather.json` record the same ruling. (B38 notes the protocol
  vocabulary's only surviving carrier is the third-party emulator, so §8.1
  rows are labelled `adaptation` in `spec.md`.)
- **Item Lock: weather versus room feature.** Position A — the study listed
  Item Lock as a weather effect. Position B — the server emulator (R3): Item
  Lock is a ROOM configuration feature alongside tank select, team change and
  ready. **Winner: the protocol emulator (a room feature).** Reason: the
  protocol is the original's own vocabulary, so the room-feature reading wins;
  `spec.md` §1/§8.1 and B20 implement it as a room toggle with no weather bit.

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

**Status:** ✅ **CLOSED** · **Route:** R2

**Final state (B38, 2026-12-28): CLOSED.** The exact arithmetic is mined from
`ComputeTurnDelay.c` and `CommitTurnDelay.c`.

**Value:** The client's internal delay sum is
`base + ((400 - mobile+0x8bc4) / 20) * perSecond + shotCost + itemTerm`
(`ComputeTurnDelay.c:110`; `CommitTurnDelay.c:103`), returned multiplied by
`Peek(DAT_00e9ba40) = 10` (`WinMain.c:94`). The item term, when the item guard
`Peek(mobile + 0x8bb4) == 1`, is:

    itemTerm = Peek(mobile + 0x989c) + max(0, quantity - 3 * attribute)

(`ComputeTurnDelay.c:111-130`; the non-fired `CommitTurnDelay.c:131-153` path
is identical). Exact expression:

    iVar6 = iVar6 + iVar3 + iVar5;
    iVar3 = PeekPacketChecksumState((void *)(regEax + 0x989c));
    iVar5 = GetItemQuantityByIcon(g_clientContext, *(undefined2 *)(regEax + 0xbfbc));
    if (iVar5 + iVar4 * -3 < 0) { iVar5 = 0; } else { iVar5 = iVar5 + iVar4 * -3; }
    iVar4 = PeekPacketChecksumState((void *)(g_clientContext + 0x50cf4 + (*(int *)(regEax + 8) & 7U) * 0x1120));

`quantity` is the value `GetItemQuantityByIcon` returns: it walks 100 item
records with stride `0x9bc`, matches the icon id at `ctx + 0x58b8e0 +
i*0x9bc`, and returns the cell at `ctx + 0x58b48c + i*0x9bc` (else 0)
(`GetItemQuantityByIcon.c:27-39`). `FindItemRecordByIcon` walks the same
table and returns `&g_abItemRecords + ctx + i*0x9bc`. `BuildItemLoadout.c`
reads the 64-bit loadout mask at `ctx + 0x457a1` (bit `0x80 >> (index % 8)`),
resets slots below index `0xb`, and caps the selected count at `0xb` (11).
`attribute` is `Peek(ctx + 0x50cf4 + (slot & 7) * 0x1120)` (the per-player
avatar-stat array, cell 5; `ApplyAvatarStatBonuses.c`). `FUN_0041c360.c`
maps characterdata field 33 (`values 0 / 30 / 25 / 50 / 70 / 70` on
Boomer/Turtle/Grub/Dragon/Knight) to `mobile +0x989c` and field 34 (`200` on
all 16) to `mobile +0x9ac0`.

On the **fired** path (`CommitTurnDelay(1, mobile)`, `CommitTurnDelay.c:137-166`)
the term changes to:

    itemTerm = Peek(mobile + 0x989c) + quantity + Peek(mobile + 0x9ac0) - 3 * attribute

**Artefact:** `GunBound-Decomp/src/battle/ComputeTurnDelay.c` (sha256
`1f64ebaf82ccf07067e52b032fc3fe279ce4fc278a2858724cf7870cb36c8973`),
`CommitTurnDelay.c` (`2a6591ff7496da1a84236c7488aaf1342d2338f9b26a94bb5df7549ebd0dbf39`),
`GetItemQuantityByIcon.c` (`39cec7fd54cf072e17f6c637b56bd34b049b9b53432b05ee7662b54e1498521a`),
`FindItemRecordByIcon.c` (`3177ef0cabf9c0175c9f366003062c098679415eb84950441149bf575831fd07`),
`BuildItemLoadout.c` (`bac605306e637665eb808abe10d284bfc364259d90111f7e16b361c00f393b6b`),
`FUN_0041c360.c` (`fd1bca1921d7695338cd028a2645e81ec61bd42c1ce066f9ac6bdbc151713ee9`);
capture `tools/oracle/captures/r2-mined-decompilation-2026-12-28.json`.

**Second agreeing source:** none recorded — **single-source** (R2, the
original binary's own machine code).

**Tried (B30, 2026-12-28).** R2 read of `ComputeTurnDelay`,
`CommitTurnDelay`, `FUN_0041c360` and `GetItemQuantityByIcon` recovered the
shape of the formula and the guarded-cell offsets; R4 was attempted and
blocked (`tools/oracle/captures/r4-wine-attempt-2026-12-28.json`). The old
two-source rule left the item open.

**Note on the cell name.** `GetItemQuantityByIcon` is the decompilation's
descriptive name for the walk; the cell it returns is loaded from itemdata
field `0x24` (field 9, our table's item delay/value) by `LoadGameDataFiles.c`
into `ctx + 0x58b48c`. The arithmetic above is unchanged by the naming.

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

**Status:** ✅ **CLOSED** · **Route:** R2

**Final state (B38, 2026-12-28): CLOSED.** The question is answered plainly:
**No — an item's quantity does not modulate its own delay.** Quantity is not a
multiplier of the item's delay value; it is a separate additive term, floored
at zero in the non-fired arithmetic:

    itemTerm = Peek(mobile + 0x989c) + max(0, quantity - 3 * attribute)

(`ComputeTurnDelay.c:111-130`; `CommitTurnDelay.c:131-153`). On the fired
`CommitTurnDelay(1, mobile)` path the quantity is added in full and the
`Peek(mobile + 0x9ac0) - 3 * attribute` term is added (`lines 137-166`):

    itemTerm = Peek(mobile + 0x989c) + quantity + Peek(mobile + 0x9ac0) - 3 * attribute

**Value:** Quantity **does** change the total delay (it is an addend in the
item term above), but it never scales or replaces the item's own delay cell
`mobile +0x989c`; when `quantity - 3 * attribute` is negative the floor
clamps it to 0. `quantity` is the value from `GetItemQuantityByIcon` (100
records, stride `0x9bc`, icon id at `+0x58b8e0`, value cell at `+0x58b48c`).

**Artefact:** `GunBound-Decomp/src/battle/ComputeTurnDelay.c` (sha256
`1f64ebaf82ccf07067e52b032fc3fe279ce4fc278a2858724cf7870cb36c8973`),
`CommitTurnDelay.c` (`2a6591ff7496da1a84236c7488aaf1342d2338f9b26a94bb5df7549ebd0dbf39`),
`GetItemQuantityByIcon.c` (`39cec7fd54cf072e17f6c637b56bd34b049b9b53432b05ee7662b54e1498521a`);
capture `tools/oracle/captures/r2-mined-decompilation-2026-12-28.json`.

**Second agreeing source:** none recorded — **single-source** (R2, the
original binary's own machine code).

**Tried (B30, 2026-12-28).** Same R2 read as U3; R4 attempted and blocked
(`tools/oracle/captures/r4-wine-attempt-2026-12-28.json`). The two-source rule
left the item open even though the arithmetic was in hand.

---

## U6 — The turn countdown length and the timeout-pass cost

**Status:** ✅ **CLOSED** · **Route:** R2

**Final state (B38, 2026-12-28): CLOSED.** The countdown length, its tick
rate and the timeout-pass cost are stated from the decompilation.

**Value:** `FinishTurnAndSelectNext.c:351` writes the per-turn countdown
`*(undefined4 *)(param_1 + 0x23cc) = 400;`. `GameTick.c:96-97` converts
elapsed milliseconds to ticks with `uVar10 = (DVar3 - DAT_007934e0) / 0x32;`
and `GameTick.c:468` rounds the tick clock with `% 0x32` — `0x32` = 50 ms,
so the client ticks at **20 Hz** and **400 ticks = 20 s**. The delay
arithmetic uses the same window and divisor:
`iVar6 = ((400 - iVar3) / iVar4) * iVar5 + iVar6;`
(`ComputeTurnDelay.c:110`, with `iVar4 = Peek(DAT_00e55ab8) = 0x14 = 20`,
`WinMain.c:100`). `State11_InBattle_OnTick.c:1679-1690` decrements the
countdown by 1 per tick **only while** the active-projectile cell
(`g_clientContext + 0x6240c`) is `-1`; when it reaches 0 it stores `-1` and
calls `AdvanceTurnQueue()`.

**Timeout-pass cost.** `AdvanceTurnQueue.c:206-208` writes
`0xffffffff` into the retiring head's delay cell
(`(slot & 0x80000007) * 0x224 + 0xebef4 + g_clientContext`) — the consumed
sentinel, which sorts last — and pops the queue; **no additive delay penalty
is added inside `AdvanceTurnQueue`**. It then sets `battle +0x10b4` to
`Peek(DAT_00e9ba40) = 10` (`lines 244-247`, `WinMain.c:94`). The client's
timeout-event packet `GB_ACT_TURN_TIMEOUT` (0xc305) sets `DAT_006a647c` to
`0x11` / `0x10` / `0xb5` by difficulty flag `g_clientContext + 0x45127`,
plays `sudden.mp3`, announces mode 5 and shows localized string `0x267`
(`State11_InBattle_ProcessBattleAction.c:960-981`).

**Artefact:** `GunBound-Decomp/src/battle/FinishTurnAndSelectNext.c` (sha256
`3d14e605ec3fe51e40393551a90be3c36bd72072318ca34156c4cb1e4ab27faa`),
`entry/GameTick.c` (`a633b9b91b5a9839244fe08a7dbeae5ca8dc9b0f82ebaac5380bca63fda078fb`),
`state_machine/State11_InBattle_OnTick.c`
(`6828130c59401726cecfb43247f0ec3cfed1f85ad28ae2c8910d8ebc48c0bcd4`),
`battle/AdvanceTurnQueue.c`
(`011a2460b95bb11a7f2ce42e5a40bd5a085bb52c808e6346009a0df315a8f3f0`),
`state_machine/State11_InBattle_ProcessBattleAction.c`
(`18e78b2e3fb2a1981fae07b12ffbca438c04ce0d8a50b679fd756656e392f938`),
`entry/WinMain.c` (`6be838ad7d2e1f002943095a1e9d89630d8facb167c51438519c25a40056b856`);
capture `tools/oracle/captures/r2-mined-decompilation-2026-12-28.json`.

**Second agreeing source:** none recorded — **single-source** (R2, the
original binary's own machine code).

**Tried (B30, 2026-12-28).** R2 read of `State11_InBattle_OnTick` showed the
countdown decrementing while no projectile is active and
`AdvanceTurnQueue()` being called at zero; R4 attempted and blocked
(`tools/oracle/captures/r4-wine-attempt-2026-12-28.json`).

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

## U10 — The Warden's (the original's "Thor") server-side numbers

**Status:** 🟡 **behaviour and ladder recovered (period); the server's exact
formula is not**

**What the original's own artefacts prove** (`asm`, via the decompilation):

- The satellite is **one battle-long object**, placed once when the battle
  enters, over the map centre at a randomised x (`SpawnThor.c`).
- The **client computes nothing** about it: a 256×256 quad in two passes,
  drawn from per-frame state the server sets (a visibility flag at
  `g_clientContext+0x23244`, X at +0x23248, Y at +0x2324c). No client-side
  blast radius, damage, tick count or spawn fraction exists.
- It is **not a per-turn weather column** in the client's model — the
  per-turn weather descriptor carries three effect slots only (firewall,
  tornado, lightning).
- **The biggest gap is named**: the satellite's vtable (0x5565cc) has
  slots 2 and 3 **unported** — `0x4abda0` (the per-frame tick) and
  `0x4abf60` (the render). By the shape of the weather-hazard vtable
  (tick / render / lifetime countdown), the satellite's **slot 4 is a
  no-op**, so the client does not count its lifetime down.
- **The two textures are render targets**: `ThorTexture1`/`ThorTexture2` are
  cleared — locked, zero-filled, unlocked — **every frame**
  (`State11_InBattle_ClearEffectTextures.c:138-139`). The client composes
  the picture in two passes; it does not decide what the picture means.
- **Nobody in the ported tree writes** `+0x23244`/`+0x23248`/`+0x2324c`
  except the end-of-frame clear, so the visibility and the position are the
  server's to give.

**So the trigger, the damage, the crater and the timing are the original
SERVER's decisions**, and the server binary was never obtained (B39, U2).
Neither server emulator implements any of it — they implement only the
`EFFECT_THOR` bit in the login mask.

**What the period documentation of the original gives** (the 2004
*Authoritative Study* and the 2004 *Gunbound FAQ*, plus StrategyWiki's
*GunBound Classic/Weather Effects*):

- **Trigger:** a projectile that hits the land or a player fires the laser
  at the point of impact; a shot that hits nothing does not.
- **Damage:** the satellite's power level rises with the damage the laser
  itself has delivered, through six levels (thresholds 0–200 / 201–700 /
  701–1800 / 1801–3900 / 3901–6800 / 6801+), and the level sets the damage
  per hit — **100+ / 160+ / 220+ / 300+ / 400+ / 550+** in the *Authoritative
  Study*, **150+ / 175+ / 200+ / 250+ / 275+ / 300+** in the FAQ. The two
  agree on the thresholds and **disagree on the per-hit damage**; both are
  recorded in `reference/warden-the-satellite.md` and the disagreement is
  not resolved.
- **Crater:** the laser creates a hole in the land in the way of the beam.
  **The hole's size is undocumented by any source.**
- **Duration and friendly fire:** the effect lasts the number of players at
  the start of the game (6 in a 3v3); the beam hits whatever is in the way,
  including the shooter's own team and the shooter.

**Verdict:** the behaviour is answered for the remake — the four rows in
`spec.md` §8.5, labelled `period` / `adaptation`, with the two numbers that
are ours (the hole's size, the beam's visible duration) labelled `ours`.
**What stays unknown is the original server's exact damage formula and the
hole's radius** — no artefact carries them, and no claim about them is
made.

---

## U11 — The ground tilt's two open corners

**Status:** 🟡 **the rule recovered (asm); two corners of it not**

**What the original's own client proves** (`asm`, second pass over the
decompilation, 2026-12-30):

- The launch angle is `aim + slope`, or `180 − (aim + slope)` when the
  mobile faces the other way — at three independent sites
  (`State11_InBattle_HandleFireInput.c:672-719`,
  `State11_InBattle_HandleMouseInput.c:842-897`,
  `AlignMobileToTerrain.c:292-330`), and the shot spawner is handed that
  absolute angle (`Mobile07_MainAction.c:100-110`).
- The model is drawn tilted by the same slope and the aim indicator at the
  **world** angle (`RenderMobile.c:171-194`,
  `State11_InBattle_Render.c:1655-1665`, `:1937-1948`).
- The **aim clamp** is applied to the aim alone — no terrain term in the
  comparison (`HandleFireInput.c:410-441`).
- The alignment is recomputed every physics tick and after a position
  restore; the tilt is sampled at the mobile's column and ± half its
  width, in degrees, folded into (−90°, +90°] rather than clipped.

**Two corners stay open:**

1. **How the three probe heights are combined into the angle.** The port
   drops the probe results and the lookup table's arguments
   (`AlignMobileToTerrain.c:92, 121, 168, 195`), so the exact
   height-to-angle combination is not recoverable from it. The probe
   *positions* are.
2. **The true-angle band's axis** — compared in world space, or in the
   mobile's own frame. **No impact-angle-vs-band comparison exists
   anywhere in the port**, so the original does not settle it, and ours is
   a decision (labelled `ours` in `spec.md` §5).

**A correction, recorded here rather than quietly dropped.** The divisor
at `+0xbff0` was read as a per-mobile scale on the tilt. It is
`m_type13Field` (`src/cxx/Mobile.h:170`) — 2 for the type-13 constructor,
**0** for the other fifteen types — so the division is a divide-by-zero
for fifteen of sixteen mobiles: **a decompilation artifact, divisor 1**.
The original does **not** scale the tilt per mobile.

---

## Summary

| # | Item | Route | State |
|---|---|---|---|
| U1 | death / fall / damage / sudden death | R2 → R4 | ✅ **closed** (client half mined via R2; server half in U2) |
| U2 | sudden-death, gold, item-lock events | R3 → R4 | **adaptation** (third-party emulator jglim/gunbound-server is the source; not a fact) |
| U3 | the `itemTerm` arithmetic | R2 | ✅ **closed** (mined via R2) |
| U4 | true-angle band boundaries | R1 | ✅ **closed** |
| U5 | item-quantity delay modulation | R2 | ✅ **closed** (mined via R2 — quantity is additive, not a multiplier) |
| U6 | turn countdown + timeout-pass cost | R2 | ✅ **closed** (mined via R2; 400 ticks = 20 s; pass writes `0xffffffff`) |
| U7 | the SS lock duration | R2 → R4 | adaptation (four-own-turn rewrite rule, spec §6) |
| U8 | delay tie-breaks | R2 | ✅ **closed** |
| U9 | the 2001 closed beta | — | ⛔ out of scope |
| U10 | the Warden's server-side numbers | R2 → period docs | 🟡 behaviour + ladder recovered (period); the server's exact formula and the hole's radius are not |
| U11 | the ground tilt's two open corners | R2 → decompilation | 🟡 the rule recovered (asm); the height-to-angle combination and the true-angle band's axis are not |

**Six CLOSED (U1 client half, U3, U4, U5, U6, U8), two ADAPTATION (U2, U7),
zero STILL-OPEN, one excluded (U9), two partly answered (U10, U11).** Every
closed or adapted value is single-source labelled in its section (artefact +
sha256 + capture, and whether a second source agrees — its absence is
recorded, not used to reopen the item).

**B30 status (2026-12-28):** R4 was attempted with wine 10 + Xvfb and is
blocked (capture `tools/oracle/captures/r4-wine-attempt-2026-12-28.json`);
R2 static observations are recorded in
`tools/oracle/captures/r2-static-observations-2026-12-28.json`.

**B38 status (2026-12-28):** the decompilation was mined for U1, U3, U5 and
U6 — captures
`tools/oracle/captures/r2-mined-decompilation-2026-12-28.json` and
`tools/oracle/captures/r3-emulator-u2-2026-12-28.json`; U2 is labelled
adaptation, with the emulator named as the source.

**Plan:** (1) stand up Wine + `wine32` and get `GunBound.gme` to boot
against the `jglim` server emulator for R4 observations; (2) if DirectX 7
blocks it, fall back to R5 — an x86 emulator (Unicorn or angr) running the
client's own damage and timer functions, the technique the faithful rewrite
used for Grub; (3) for U2, decompile an original server binary if one is
ever located.

**Rule for closing one:** a stated value and the artefact that shows it. A
second source is a cross-check, not a precondition; a value that comes only
from a community wiki does not close an item — it becomes an `adaptation`,
labelled in `spec.md`.
