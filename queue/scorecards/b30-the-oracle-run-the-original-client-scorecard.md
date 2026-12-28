# B30 scorecard — the oracle: run the original client

**Bead:** `queue/b30-the-oracle-run-the-original-client.md`
bead: B30
**Lane:** infra · **Tier:** 2 · **Depends on:** B01
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the measurement routes table in `unknowns.md` gains a row for the route that actually ended up working (R4 or R5) with the concrete tool, command and new state — or, if neither can be made to work, a row stating "attempted, blocked" with the blocking reason spelled out | ☐ | |
| 2 | `tools/oracle/` contains a README and a runnable script that performs the measurement setup from a clean shell, with every path outside the repo, and a `--help`/dry-run path that exits 0 without the original present | ☐ | |
| 3 | the original never enters the repo — `git ls-files` shows no file under a `refs/` path and no `.gme`/`.exe`/`.dat` binary, and `git check-ignore` still matches `refs/` at every depth | ☐ | |
| 4 | each item the oracle closes has a machine-readable capture recording the value, the artefact it came from, the method and the date | ☐ | |
| 5 | every one of U1, U2, U3, U5, U6, U7 states either **closed** (value + artefact + an agreeing second source or observation) or **still open** (what was tried and why it failed) — no item left vague | ☐ | |
| 6 | an item closed by measurement is marked `measured` in `spec.md` with the route named; a wiki-only value is marked `adaptation` and labelled there, never silently adopted | ☐ | |
| 7 | `./scripts/gate.sh` exits 0, and the oracle is not invoked by the gate (a mention in a comment is fine; an invocation is not) | ☐ | |
| 8 | every number the oracle writes into a table or doc is traceable to a capture file in the same commit, and every referenced capture file exists on disk | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
