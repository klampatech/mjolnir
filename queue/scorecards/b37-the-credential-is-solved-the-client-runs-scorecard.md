# B37 scorecard — the credential is solved; the original client runs

**Bead:** `queue/b37-the-credential-is-solved-the-client-runs.md`
bead: B37
**Lane:** infra · **Tier:** 1 · **Depends on:** B30
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the credential is computed by a tool in the repo: `tools/oracle/` gains a script that takes a username and a password and prints the 96-char credential; a test asserts it produces **exactly** the string recorded in `unknowns.md` for the recorded credentials, and that the length is 96 and the characters are uppercase hex | ☐ | |
| 2 | the harness runs the client and records a machine-readable capture: the capture names the deepest stage reached, the process exit status, the window list from `xwininfo`, and the client's own output — a capture that says "died at `process_launched`" is a real capture and counts | ☐ | |
| 3 | the harness **distinguishes a rejected credential from a failed initialisation**: the capture carries a field saying which, and the tool derives it rather than guessing — the client's behaviour before and after the credential is supplied is the evidence | ☐ | |
| 4 | the harness starts the world server: the emulator's own log is captured alongside the client's, so a login that never arrives is distinguishable from a login that was refused | ☐ | |
| 5 | the capture is complete and re-readable: value or stage, the artefact it came from, the tool, the command and the date — in one machine-readable file, in the same commit as anything it feeds | ☐ | |
| 6 | `unknowns.md`'s R4 row and the R4 attempt section are **updated with what was measured**, not with what was hoped for — including the stage reached and the next step that follows from it | ☐ | |
| 7 | the original never enters the repo: `git ls-files` shows no `.gme`, `.exe` or `.dat` binary, and the reference client stays in the refs tree outside the repository | ☐ | |
| 8 | the gate is green | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
