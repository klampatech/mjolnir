# B39 — the original server binary exists; obtain it and decompile it

**Lane:** infra · **Tier:** 1 · **Depends on:** B38
**Scorecard:** `queue/scorecards/b39-the-original-server-binary-scorecard.md`

## Goal

**Kyle:** *"is there no decomped server binary out there anywhere?"*

There is no published **decompilation** of the server. But there is something
better: **the original server binaries themselves are known and have been
publicly catalogued since the community got hold of them.**

From a RageZone moderator's compatibility list (Kimberly, "Leaked server
files client compatibility list"), three server generations leaked, with
their PE build timestamps:

| File | Built | What it is |
|---|---|---|
| `GunBoundServer2.exe` | 2003-12-01 | the **Thor's Hammer** game server itself |
| `GunBoundCenter2.exe` | 2003-11-24 | its centre |
| `GunBoundServ3.exe` | 2006-01-02 | "Season 1" |
| `GunBoundServ3.exe` | 2007-02-05 | "Season 2" |
| `BuddyServ2.exe` | 2005-10-05 | the buddy server |
| `brokerserver.exe` | 2006-01-02 | the broker |
| `HiddenServer.exe` | — | Season 2's hidden server |

Some leaks even shipped **a PDB** — symbol files — which means a
decompilation of those would carry the **original function names**.

The server's rules are exactly the rules we could not reach from the
client: sudden death and its turn count, the turn limit, item lock, the
gold awards, the delay rules. U2 is the server's, so U2 can become a
**fact** instead of an adaptation.

**If exactly ONE server binary is decompiled, it should be
`GunBoundServer2.exe` (2003-12-01).** The leaked servers are catalogued
by build date, and `GunBoundServer2.exe` is documented as supporting "a
range of Thor's Hammer versions" whose window "came from around 252 GIS
Thor's Hammer and ends right after Aduka got updated" — the roster
ending in Aduka is **ours**. The "Season 1" (2006) and "Season 2" (2007)
binaries belong to the later Western World Champion clients, and their
balance had already moved.

**And if the binaries cannot be obtained, the fallback Kyle proposed
stands — and it is now much better equipped than it was an hour ago:**

- **two independent emulator implementations** — jglim's Python (Serv2
  protocol, crypto in Python) and kyll3r's Java/Netty
  (`kyll3r/GunBound-Java`, cloned into the refs tree: BrokerServer,
  BuddyServer, GameServer). Two reconstructions written by different
  people, from different evidence, agreeing on a value is a real
  cross-check;
- **the era's own guides** — GameFAQs' FAQ v1.2 (Aug 2004), Neoseeker's
  Strategy Guide v0.92 (2003-04), supercheats and StrategyWiki — which
  describe the rules in the players' own words ("*Sudden Death Turn: this
  setting is the amount of turns needed to pass before Sudden Death
  Activates*", "*Item Lock: items cannot be used*");
- **the original client's own assets** — it ships `sudden.mp3`,
  `b_ready_ssdeath.img`, `b_ready_nodeath.img`, `b_ready_doubledeath.img`,
  `b_ready_death{24,40,56,72}.img`, `gold.xes` and `turn.xes`, so the
  client demonstrably renders these states;
- **the original server's config tables** — `FuncRestrict` (the
  function-restriction mask), the `Event*.txt` event tables, and the game
  configuration byte.

## Files (the ownership boundary)

- `tools/oracle/server/` (the decompilation workspace)
- `tools/oracle/captures/` (the captures)
- `docs/thors-hammer-1to1/reference/server-binary.md` (provenance and
  hashes)
- `docs/thors-hammer-1to1/tables/server-rules.json` (the extracted values)
- `docs/thors-hammer-1to1/spec.md` (the rows)

## Acceptance criteria — every one must PASS

1. the server binaries are obtained, **hashed** (SHA-256) and recorded:
   file name, PE build timestamp, size, the source of the copy, and the
   date obtained — in `reference/server-binary.md`, with the binaries
   themselves kept in the refs tree **outside** the repository
2. the game server is **decompiled**: a headless Ghidra or radare2 run
   over `GunBoundServer2.exe` or `GunBoundServ3.exe`, producing a function
   list and, for the rule-bearing functions, the expressions — and if the
   binary is .NET, an IL disassembly instead, with the PDB symbols used if
   the leak includes them
3. the server's rules are extracted into `tables/server-rules.json`: the
   sudden-death turn count, the turn limit, the item-lock rule, the gold
   awards, the delay rules, and any balance constant the binary carries —
   each row naming the artefact it came from, the function or offset, and
   the expression
4. every extracted value is **cross-checked** against the two emulators and
   the era's guides: agreement is recorded as agreement, and **disagreement
   is recorded as disagreement**, with both values and both sources — a
   cross-check that quietly drops the losing value is not a cross-check
5. the values land in `spec.md` as `measured` with the route named, or,
   if the binaries could not be obtained, as `adaptation` with the
   emulator named as the source — **an emulator's behaviour is never
   recorded as a fact about the original**
6. the binaries never enter the repo: `git ls-files` shows no `.exe`,
   `.pdb` or server binary, and the gate is green
7. the gate is green

**Gate:** `./scripts/gate.sh` — and any new test file must be part of the
suite the gate runs.
