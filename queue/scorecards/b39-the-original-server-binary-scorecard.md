# B39 scorecard — the original server binary

**Bead:** `queue/b39-the-original-server-binary.md`
bead: B39
**Lane:** infra · **Tier:** 1 · **Depends on:** B38
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the server binaries are obtained, **hashed** (SHA-256) and recorded: file name, PE build timestamp, size, the source of the copy, and the date obtained — in `reference/server-binary.md`, with the binaries themselves kept in the refs tree **outside** the repository | ☐ | |
| 2 | the game server is **decompiled**: a headless Ghidra or radare2 run over `GunBoundServer2.exe` or `GunBoundServ3.exe`, producing a function list and, for the rule-bearing functions, the expressions — and if the binary is .NET, an IL disassembly instead, with the PDB symbols used if the leak includes them | ☐ | |
| 3 | the server's rules are extracted into `tables/server-rules.json`: the sudden-death turn count, the turn limit, the item-lock rule, the gold awards, the delay rules, and any balance constant the binary carries — each row naming the artefact it came from, the function or offset, and the expression | ☐ | |
| 4 | every extracted value is **cross-checked** against the two emulators and the era's guides: agreement is recorded as agreement, and **disagreement is recorded as disagreement**, with both values and both sources — a cross-check that quietly drops the losing value is not a cross-check | ☐ | |
| 5 | the values land in `spec.md` as `measured` with the route named, or, if the binaries could not be obtained, as `adaptation` with the emulator named as the source — **an emulator's behaviour is never recorded as a fact about the original** | ☐ | |
| 6 | the binaries never enter the repo: `git ls-files` shows no `.exe`, `.pdb` or server binary, and the gate is green | ☐ | |
| 7 | the gate is green | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
