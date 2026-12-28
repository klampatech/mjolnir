# B37 — the credential is solved; the original client runs under Wine

**Lane:** infra · **Tier:** 1 · **Depends on:** B30
**Scorecard:** `queue/scorecards/b37-the-credential-is-solved-the-client-runs-scorecard.md`

## Goal

**The thing that was blocking the original client was never a mystery —
it was a source file we already had.**

Kyle: *"Does that mean you haven't TRIED to run it on your machine with
wine yet? How else can we verify the missing data we need?"*

Wine WAS tried — that was B30, and it got as far as the client exiting
immediately, because the client wants an exact **0x60-char credential
string** as its only command line. The blocker was recorded as "the .NET
4.0 launcher computes it and Wine Mono is not installed".

But the launcher's **source** ships with the launcher project, and the
credential is a plain string computed by three AES blocks:

- key `FA EE 85 F2 40 73 D9 16 13 90 19 7F 6E 56 2A 67`, AES-128-ECB,
  no padding, 128-bit block;
- blocks: the username zero-padded to 16 bytes, the password zero-padded
  to 16 bytes, sixteen zero bytes;
- each encrypted, the three concatenated (48 bytes), hex-uppercased — 96
  characters.

Computed and checked on this box for `testusername` / `testpassword`:

```
601CDFBBBDA270A91B957E43C5F8CE3998CE089306862BA6E7FA875DC28BBDBD2AC6CEA5129394436C240C92540426FF
```

96 characters; the username block decrypts back to `testusername` under the
same key. **Mono is not needed** — the algorithm is in the C# source and
the output is a string. Wine 10 and `wine32:i386` are already installed;
`unknowns.md` used to claim otherwise.

So this bead turns "blocked" into "measured", stage by stage.

## Files (the ownership boundary)

- `tools/oracle/` (the credential tool and the R4 harness)
- `tools/oracle/captures/` (the captures)
- `docs/thors-hammer-1to1/unknowns.md` (the R4 row and the capture record)

## The stages — the capture names the deepest one reached

```
credential_computed → process_launched → window_created → logged_in
                    → in_room → shot_fired → hp_delta_captured
```

**The distinction that matters.** "The client exited immediately" was
ambiguous: it could mean the credential was rejected, or it could mean
the client died during initialisation (it wants **DirectX 7**, and that is
a different problem with a different fix). The capture must say which —
and the tool must be able to tell them apart.

## Acceptance criteria — every one must PASS

1. the credential is computed by a tool in the repo: `tools/oracle/` gains
   a script that takes a username and a password and prints the 96-char
   credential; a test asserts it produces **exactly** the string recorded
   in `unknowns.md` for the recorded credentials, and that the length is
   96 and the characters are uppercase hex
2. the harness runs the client and records a machine-readable capture: the
   capture names the deepest stage reached, the process exit status, the
   window list from `xwininfo`, and the client's own output — a capture
   that says "died at `process_launched`" is a real capture and counts
3. the harness **distinguishes a rejected credential from a failed
   initialisation**: the capture carries a field saying which, and the
   tool derives it rather than guessing — the client's behaviour before
   and after the credential is supplied is the evidence
4. the harness starts the world server: the emulator's own log is captured
   alongside the client's, so a login that never arrives is
   distinguishable from a login that was refused
5. the capture is complete and re-readable: value or stage, the artefact
   it came from, the tool, the command and the date — in one machine-
   readable file, in the same commit as anything it feeds
6. `unknowns.md`'s R4 row and the R4 attempt section are **updated with
   what was measured**, not with what was hoped for — including the stage
   reached and the next step that follows from it
7. the original never enters the repo: `git ls-files` shows no `.gme`,
   `.exe` or `.dat` binary, and the reference client stays in the refs
   tree outside the repository
8. the gate is green

**Gate:** `./scripts/gate.sh` — and any new test file must be part of the
suite the gate runs.
