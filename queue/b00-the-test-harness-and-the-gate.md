# B00 — the test harness and the gate

**Lane:** infra · **Tier:** 1 · **Depends on:** none
**Scorecard:** `queue/scorecards/b00-the-test-harness-and-the-gate-scorecard.md`

## Goal

Give every later bead a machine-checkable acceptance criterion. Node's built-in test runner needs no npm install, so this is cheap: a `node --test tests/` suite for pure logic, the existing `tests/thors-hammer-tables.mjs` invariants wired in, and `scripts/gate.sh` running everything.

**This is the back-pressure bead.** A loop over a codebase with no test harness has no back pressure at all: the contract "run the checks, do not commit if they fail" silently degrades to "commit whatever" (PLAN.md §6). Every lane's first bead — B10 on the logic side, B02 on the art side — is downstream of this one.

## Files (the ownership boundary)

- `tests/`
- `scripts/gate.sh`
- `tests/README.md`

## Acceptance criteria — every one must PASS

1. `node --test tests/` exits 0 and reports at least one test file discovered and at least one test passed — **on this box's default node (v22.22.3)**, not only on an older node. (`node --test tests/ <dir>` stopped *searching* a directory in node 22: it resolves the path and tries to load it as a file. A `tests/index.js` discovery entry point that imports every `tests/**/*.test.mjs` it finds makes the one command work on both node 20 and node 22.)
2. `node tests/thors-hammer-tables.mjs` exits 0 and prints its own tally (`36/36 checks passed` today) — the table invariants are **wired into the gate, not duplicated** into a second file.
3. `./scripts/gate.sh` exits 0, and its output names each stage it ran: format, lint, unit suite, table invariants, spec layout.
4. **The gate fails when a check fails.** Proven, not asserted: adding a deliberately failing test file makes `./scripts/gate.sh` exit non-zero at the unit-suite stage, and the failing file is then removed. (This is the criterion that proves back pressure exists.)
5. `./scripts/gate.sh` completes in **under 30 seconds** wall clock, measured with `time`. A gate that takes minutes turns the loop into a token pump (PLAN.md §6).
6. the spec-layout stage asserts the **real** `docs/thors-hammer-1to1/spec.md`: every rule row carries a `Prov` and a `Verdict`, and every `Verdict` is one of `fact`, `adaptation`, `measured`, `ours` — or the row is explicitly an open item and says so. A row that quietly loses its verdict fails the gate.
7. `tests/README.md` states which modules must stay importable without a DOM (pure), where a new test goes, and the exact command to run it — so later beads know where to put logic and how to prove it.
8. the suite runs with **no `node_modules/` present** and no install step: `ls node_modules` does not exist and `node --test tests/` still exits 0. (No framework, no build step — PLAN.md §2, STANDING-RULES §Code conventions.)

## Verify

```bash
node --test tests/
node tests/thors-hammer-tables.mjs
./scripts/gate.sh
time ./scripts/gate.sh
ls node_modules 2>&1 | head -1   # must say: No such file or directory
```

## Notes

- **`tests/thors-hammer-tables.mjs` already exists and passes 36/36.** Do not duplicate it, do not rewrite it, do not move it. B00's job is to *wire it in*. It is a standalone script (`node tests/…`), not a `node:test` file, so the gate runs it as a separate stage — that is why PLAN.md §7 lists two commands.
- **The `node --test tests/` pitfall is real on this box.** Verified here: with node v22.22.3 the bare directory argument dies with `Error: Cannot find module '/home/kyle/Development/mjolnir/tests'`. The sibling pool-game lane hit the same wall and solved it with a `tests/index.js` discovery entry point. Prefer that over a glob, because a glob does not work the same on node 20 and node 22.
- The gate's stages map one-to-one onto PLAN.md §7: fmt, lint, the unit suite, the table invariants, the spec layout. A browser smoke check is listed there too — it needs a headless browser and is **not** part of this bead (there is no client yet). When B01 lands the static server and B23 the client, the smoke check joins the gate.
- The spec-layout stage is the one that enforces STANDING-RULES §The law: "Every rule you implement cites its provenance." `spec.md` carries a `Prov` and a `Verdict` per row, and the open rows (`—`) must stay visibly open rather than silently losing their verdict.
- The repo also has a stale empty `test/` directory (singular). PLAN.md §2 specifies `tests/`. Leave the stray directory alone in this bead; B01 owns the skeleton and may remove it.
- **`scripts/gate.sh` is the only authority on "done."** Hosted CI never goes green on this account, so a red hosted run is not a regression and is never a reason to skip the local gate.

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
