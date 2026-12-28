# B30 — the oracle: run the original client

**Lane:** infra · **Tier:** 2 · **Depends on:** B01
**Scorecard:** `queue/scorecards/b30-the-oracle-run-the-original-client-scorecard.md`

## Goal

Stand up the measurement oracle. The original is a Windows Game Maker binary (`GunBound.gme`, needs DirectX 7) plus a Python server emulator, both PUBLIC, both living **OUTSIDE the repo** at `/home/kyle/Development/mjolnir-refs/`. This box currently has NO wine, NO unicorn, NO angr, NO qemu — but dpkg has the `i386` architecture enabled, so `wine` + `wine32` is the first try. Fallback if DirectX 7 blocks it: run the client's own functions under an x86 emulator (the sibling `gunbound-recomp` project did exactly this for a mobile's `MainAction`).

**The oracle's job is to close the open items in `docs/thors-hammer-1to1/unknowns.md` (U1, U2, U3, U5, U6, U7) by MEASUREMENT, not by guessing.** A value that comes only from a community wiki does not close an item — it becomes a labelled `adaptation` in `spec.md`.

**The original's assets and binaries must NEVER be copied into the repo.**

## Files (the ownership boundary)

- `tools/oracle/`
- `docs/thors-hammer-1to1/unknowns.md`

## Acceptance criteria — every one must PASS

1. **the measurement routes table in `unknowns.md` gains a row for the route that actually ended up working.** The table gains an entry for R4 (dynamic client) or R5 (emulation) with the concrete tool, the command, and its new state. Asserted by reading the table back: the row exists, names a real command, and its state is not "not yet available". If neither route can be made to work on this box, the row is added with the state "attempted, blocked" **and the blocking reason spelled out** — a route that was tried and failed is a finding; a route that was never tried is not.
2. **a documented, repeatable way to run the original exists.** `tools/oracle/` contains a README and a runnable script that performs the measurement setup (install steps, the emulator/server start, the client launch, the capture) from a clean shell, with every path outside the repo. Asserted by the script existing, being executable, and by a `--help`/dry-run path that exits 0 without needing the original present.
3. **the original never enters the repo.** Asserted two ways: (a) `git status --porcelain` and `git ls-files` show no file under a `refs/` path and no `.gme`/`.exe`/`.dat` binary; (b) `git check-ignore` still matches `refs/` at every depth (B01's rule, still live). No original binary, asset or data file may be added under any name, including as a placeholder.
4. **the measurement produces a recorded, re-readable value.** For each item the oracle closes, the captured value is written to a file in `docs/thors-hammer-1to1/` (or a machine-readable capture under `tools/oracle/`) with: the value, the artefact it came from, the method, and the date. Asserted by the capture existing and parsing, not by prose in the unknowns file.
5. **every open item gets one of two honest outcomes.** For each of U1, U2, U3, U5, U6, U7, `unknowns.md` states either **closed** (with the value, the artefact and a second source or observation that agrees) or **still open** (with what was tried and why it failed). No item may be left in a vague state. Asserted by reading each item's status line back.
6. **an item closed by measurement is marked `measured` in `spec.md`,** with the measurement route named. An item that could only be sourced from a community wiki is marked **`adaptation`** in `spec.md` and labelled there — never silently adopted. Asserted by scanning `spec.md` for the newly closed rows and checking each carries a verdict of `measured` or `adaptation`.
7. **the gate still passes and the oracle is not in the gate.** `./scripts/gate.sh` exits 0. The oracle is **not** wired into the gate: it needs wine and the original, so it can never be the thing that blocks a commit. Asserted by grepping `scripts/gate.sh` for `oracle` and finding no execution of it (a mention in a comment is fine; an invocation is not).
8. **the tool never asserts a value it did not measure.** Any number the oracle writes into a table or a doc must be traceable to a capture file in the same commit. Asserted by a check that every capture file referenced in `tools/oracle/`'s output exists on disk.

## Verify

```bash
node --test tests/
./scripts/gate.sh
ls -la ~/Development/mjolnir-refs/
git ls-files | grep -Ei 'refs/|\.gme$|\.exe$|\.dat$' && echo "LEAK" || echo "clean"
```

## Notes

- **What is on this box, verified 2026-12-28:** `dpkg --print-foreign-architectures` → `i386` (enabled, so `wine32` is installable). No `wine`, no `wine32`, no `qemu-system-i386`, no unicorn, no angr on PATH. `~/Development/mjolnir-refs/` holds `GunBound-Decomp/`, `gunbound-launcher/`, `gunbound-server/`, `orig-dat/`, `recomp-src/`. So the first move is `wine` + `wine32`, and the fallback is an x86 emulator (unicorn or angr — whichever installs without a kernel fight).
- **The order of attack follows the routes table.** R1 (data file) and R2 (static, the decompilation) and R3 (protocol, the server emulator) are all **available** and settle a lot: U3 and U5 are explicitly R2 routes, and U6's turn-window half is already closed by R2. The oracle bead's highest-value new route is **R4** (run the client), because it is the only one that settles the *server's* behaviour and the damage/sudden-death questions (U1, U2) that no artefact carries. Do not spend the bead's whole budget re-deriving what R2 already answers — read the decompilation for U3/U5/U7 first, then build R4 for U1/U2.
- **`GunBound.gme` needs DirectX 7.** That is the known blocker for R4. If the client refuses to render under wine, the fallback is R5: run the client's own functions under an x86 emulator in isolation — exactly what the faithful rewrite did for a mobile's `MainAction`. `unknowns.md` §U1 already names the target functions (`ApplyBlastDamage`, `ApplyImpactToMobile`, `ApplyCraterExcavation`).
- **The evidence rule is the whole point.** `unknowns.md` §Summary: "**Rule for closing one:** a stated value, the artefact that shows it, and a second source or an observation that agrees. A value that comes only from a community wiki does not close an item — it becomes an `adaptation`, labelled in `spec.md`." A wiki-sourced number that sneaks in unmarked is the single worst failure mode of this bead, and criterion 6 is the machine check for it.
- **Legal.** `legal-stance.md` §3: everything under `~/Development/mjolnir-refs/` is reference-only — "measure behaviour; never ship the binary or the data". The oracle's captures must record **values and observations**, not files. If a capture would embed an original asset, it is wrong: record the number and the method instead. And the original's own names must not travel into our tables — the join key is `typeId` (`legal-stance.md` §4), with `originalName` kept beside `ourName` for traceability and never displayed.
- **`tools/oracle/` is our tooling, not the original's.** The scripts are ours. Anything read out of the decompilation is re-expressed as our own constant with a provenance line — never decompiled source pasted into our tree ("No original code. Constants and measured behaviour are re-expressed in our own implementation").
- **U9 stays out of scope.** There is no 2001 beta artefact; excluded, recorded, not reopened.
- **The oracle is a research tool, not a build step.** It is deliberately *not* in the gate: a commit must never be blocked on wine, on a download, or on the original's presence. If the oracle cannot run on the box that is doing the commit, the bead still ships — as long as the route table records the attempt and the outcome honestly.
- **B31 owns the remaining unknowns.** B30 builds the capability and closes what it can; B31 closes the rest, using B30's harness.

## Standing rules — never deviate

- NEVER push to main. Branch (`feat/<bead-id>-<slug>`), commit, PR, stop. Never merge.
- Git identity: `set -a; . ~/.hermes/git-identity.env; set +a` before committing.
- The authoritative gate is `./scripts/gate.sh`. Hosted CI never goes green on this account — a red hosted run is NOT a regression.
- Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason. A ticked scorecard is a claim.
- A visual acceptance criterion is written as MANUAL — this box has no GPU. Never claim a render you never saw.
- One bead per iteration. If a bead needs more than one sitting, stop and split it in the PR body rather than half-implementing it.
- Never ask the user a question in chat. Write the assumption into the PR body instead.
- The law: no original assets, no original code, no original names in the game. See `docs/thors-hammer-1to1/legal-stance.md`.
- The full rules: `queue/STANDING-RULES.md`.

## When you are done

1. `./scripts/gate.sh` is green.
2. Commit with `feat: <bead id> - <title>` on a branch named `feat/<bead id>-<slug>`.
3. Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason.
4. Open the PR (app token, REST — the commands are in the standing rules) and report the URL.
5. Append what you learned to `progress.txt` under the `## Codebase Patterns` heading if you found a reusable pattern.
