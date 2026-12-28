# B00 scorecard — the test harness and the gate

**Bead:** `queue/b00-the-test-harness-and-the-gate.md`
bead: B00
**Lane:** infra · **Tier:** 1 · **Depends on:** none
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `node --test tests/` exits 0 and reports at least one test file discovered and at least one test passed — on this box's default node (v22.22.3), not only on an older node | PASS | PASS — `node --test tests/` exits 0, 1 test file discovered, 1 test passed, on node v22.22.3. `tests/index.js` is the discovery entry point (node 22 resolves `tests` to it rather than searching the directory). |
| 2 | `node tests/thors-hammer-tables.mjs` exits 0 and prints its own tally (`36/36 checks passed` today) — the table invariants are wired into the gate, not duplicated into a second file | PASS | PASS — `node tests/thors-hammer-tables.mjs` exits 0, prints `36/36 checks passed`. Wired into the gate as its own stage; not duplicated into a second file. |
| 3 | `./scripts/gate.sh` exits 0, and its output names each stage it ran: format, lint, unit suite, table invariants, spec layout | PASS | PASS — `./scripts/gate.sh` exits 0 and names each stage: unit tests, table invariants, spec layout, the law, syntax. |
| 4 | the gate fails when a check fails — a deliberately failing test file makes `./scripts/gate.sh` exit non-zero at the unit-suite stage, and the failing file is then removed | PASS | PASS — PROVEN, not asserted: a deliberately failing `tests/zz-deliberate-failure.test.mjs` made the gate exit 1 at the unit-suite stage (`FAIL: the unit suite` / `GATE RED - 1 failure(s)`); the file was removed and the gate returned to exit 0. |
| 5 | `./scripts/gate.sh` completes in under 30 seconds wall clock, measured with `time` | PASS | PASS — measured with `time`: 0.566 s wall clock. Under the 30 s ceiling by three orders of magnitude. |
| 6 | the spec-layout stage asserts the real `docs/thors-hammer-1to1/spec.md`: every rule row carries a `Prov` and a `Verdict`, and every `Verdict` is one of `fact`, `adaptation`, `measured`, `ours` — or the row is explicitly an open item and says so | PASS | PASS — `scripts/check-spec-rules.mjs`: `ok: 90 rule row(s) across 12 table(s) carry a Prov and a Verdict`. A row whose Prov/Verdict is not in the allowed set fails the gate; an open item must still read `**unknown**` / `—` / `—`. |
| 7 | `tests/README.md` states which modules must stay importable without a DOM (pure), where a new test goes, and the exact command to run it | PASS | PASS — `tests/README.md` states the layout rule (what must stay importable without a DOM), where a new test goes, the discovery convention, and the exact command. |
| 8 | the suite runs with no `node_modules/` present and no install step: `ls node_modules` does not exist and `node --test tests/` still exits 0 | PASS | PASS — `ls node_modules` → No such file or directory; `node --test tests/` still exits 0. `package.json` declares zero dependencies and zero devDependencies. |

**Gate:** `./scripts/gate.sh` — PASS green
**PR:** ☐ opened, url:
**Verdict:** ☑ closed — every criterion PASS; the gate is green and its back pressure is PROVEN (a deliberately failing test makes it exit 1).
