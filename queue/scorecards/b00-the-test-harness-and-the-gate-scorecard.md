# B00 scorecard — the test harness and the gate

**Bead:** `queue/b00-the-test-harness-and-the-gate.md`
**Lane:** infra · **Tier:** 1 · **Depends on:** none
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `node --test tests/` exits 0 and reports at least one test file discovered and at least one test passed — on this box's default node (v22.22.3), not only on an older node | ☐ | |
| 2 | `node tests/thors-hammer-tables.mjs` exits 0 and prints its own tally (`36/36 checks passed` today) — the table invariants are wired into the gate, not duplicated into a second file | ☐ | |
| 3 | `./scripts/gate.sh` exits 0, and its output names each stage it ran: format, lint, unit suite, table invariants, spec layout | ☐ | |
| 4 | the gate fails when a check fails — a deliberately failing test file makes `./scripts/gate.sh` exit non-zero at the unit-suite stage, and the failing file is then removed | ☐ | |
| 5 | `./scripts/gate.sh` completes in under 30 seconds wall clock, measured with `time` | ☐ | |
| 6 | the spec-layout stage asserts the real `docs/thors-hammer-1to1/spec.md`: every rule row carries a `Prov` and a `Verdict`, and every `Verdict` is one of `fact`, `adaptation`, `measured`, `ours` — or the row is explicitly an open item and says so | ☐ | |
| 7 | `tests/README.md` states which modules must stay importable without a DOM (pure), where a new test goes, and the exact command to run it | ☐ | |
| 8 | the suite runs with no `node_modules/` present and no install step: `ls node_modules` does not exist and `node --test tests/` still exits 0 | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
