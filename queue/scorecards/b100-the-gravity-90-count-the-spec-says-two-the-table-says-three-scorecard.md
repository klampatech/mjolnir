# B100 scorecard — the gravity-90 count: the spec says two, the table says three

**Bead:** `queue/b100-the-gravity-90-count-the-spec-says-two-the-table-says-three.md`
bead: B100
**Lane:** logic · **Depends on:** —

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the gravity-90 count is settled against the REFERENCE material — the reference decides it, not our table and not our spec |  |  |
| 2 | whichever document is wrong is corrected and the other follows: the table and the generated `art/mobiles/*.json` (if the reference says two), or the spec's §4 row 6 (if it says three) |  |  |
| 3 | the spec's rule text is quoted correctly, the row keeps its `Prov`/`Verdict` columns, and the names it lists are OUR mobiles' names |  |  |
| 4 | the conformance matrix reports ZERO violations for §4 row 6 — and the assertion `g90.length === 2` is corrected to the settled count, NOT weakened to `>= 2` |  |  |
| 5 | `node scripts/conformance-report.mjs` says zero violations, and `docs/playtest/conformance.json` is regenerated and committed |  |  |
| 6 | the gate is green |  |  |

**Findings (measured, 2026-12-29):** `spec.md` §4 row 6 says "Two mobiles
have gravity 90 | Lightning, Dragon"; `tables/mobiles.json` gives gravity 90
to three — Sable, Zephyr, Wyrm. The matrix's cell reports exactly one
violation for §4 row 6. The reference material is not on this host.

**PR:** —
**Merge sha:** —
**Verdict:** —
