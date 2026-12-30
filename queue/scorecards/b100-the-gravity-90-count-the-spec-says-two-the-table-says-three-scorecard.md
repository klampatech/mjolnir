# B100 scorecard — the gravity-90 count: the spec says two, the table says three

**Bead:** `queue/b100-the-gravity-90-count-the-spec-says-two-the-table-says-three.md`
bead: B100
**Lane:** logic · **Depends on:** —

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the gravity-90 count is settled against the REFERENCE material — the reference decides it, not our table and not our spec | PASS | The reference lives at `~/Development/mjolnir-refs/`. `python3 tools/decode-original-data.py --dat-dir ~/Development/mjolnir-refs/orig-dat --json` decodes the original `characterdata.dat` and gives gravity 90 to **three** mobiles: typeId 1 (Mage), 7 (Lightning), 13 (Dragon) — their values across all 16 are `98,90,98,98,98,98,98,90,98,98,98,98,98,90,98,94`. The reference port `~/Development/mjolnir-refs/recomp-src/scripts_mobiles.gd` `GRAVITY_NATIVE` agrees: `{1:90, 8:90, 14:90}` under its numbering. The count is **three**. |
| 2 | whichever document is wrong is corrected and the other follows: the table and the generated `art/mobiles/*.json` (if the reference says two), or the spec's §4 row 6 (if it says three) | PASS | Reference says three, so the **spec** was wrong: `docs/thors-hammer-1to1/spec.md` §4 row 6 now reads `Three mobiles have gravity 90 | Sable, Zephyr, Wyrm | data | fact`. The table `docs/thors-hammer-1to1/tables/mobiles.json` already gives gravity 90 to typeIds 1, 7, 13 and is unchanged (it matches the reference); the generated `art/mobiles/*.json` carry no gravity field and are unchanged. |
| 3 | the spec's rule text is quoted correctly, the row keeps its `Prov`/`Verdict` columns, and the names it lists are OUR mobiles' names | PASS | Row 6's Rule cell is "Three mobiles have gravity 90", Value "Sable, Zephyr, Wyrm" (from `shared/data.js` `MOBILE_RENAMES`: 1 Sable, 7 Zephyr, 13 Wyrm — no reference names), Prov `data`, Verdict `fact`. Hardcoded in `tests/b100-gravity-90-count.test.mjs` B100.2 via `parseSpec`. |
| 4 | the conformance matrix reports ZERO violations for §4 row 6 — and the assertion `g90.length === 2` is corrected to the settled count, NOT weakened to `>= 2` | PASS | `scripts/conformance-report.mjs` asserts `g90.length === 3` (the old `=== 2` corrected, not weakened to a lower bound), subject "three mobiles have gravity 90", expected "3", specKey "Three mobiles have gravity 90"; the cell is PASS with observed `3 (Sable, Zephyr, Wyrm)`. `tests/b100-gravity-90-count.test.mjs` B100.3 proves the cell is PASS, its observed value is the three our mobiles, §4 row 6 has zero VIOLATION cells, and the source contains `=== 3` and no `>=`. |
| 5 | `node scripts/conformance-report.mjs` says zero violations, and `docs/playtest/conformance.json` is regenerated and committed | PASS | `node scripts/conformance-report.mjs` prints `conformance: 1914 cells — 1876 PASS, 0 VIOLATION, 38 NOT ESTABLISHED (0 violating spec rows)` and rewrote `docs/playtest/conformance-matrix.md` + `conformance.json` (`"violations": 0`, `"violationRows": []`). B100.4 asserts the committed JSON and markdown say zero violations. |
| 6 | the gate is green | PASS | `./scripts/gate.sh` GATE GREEN at the branch head: unit suite 589/589, table invariants 36/36, spec layout, layout check, watchdog drift, the law, syntax. |

**Findings (measured, 2026-12-30):** The reference material IS on this host
at `~/Development/mjolnir-refs/`. The reference's decoded original
`characterdata.dat` and the reference port's `GRAVITY_NATIVE` both give
gravity 90 to **three** mobiles: typeId 1 Mage / Sable, 7 Lightning / Zephyr,
13 Dragon / Wyrm. So the spec's "Two mobiles have gravity 90 | Lightning,
Dragon" was wrong in both the count and the naming; the table was right.
After amending §4 row 6 and correcting the matrix assertion to `=== 3`, the
conformance matrix is **1914 cells — 1876 PASS, 0 VIOLATION, 38 NOT
ESTABLISHED**.

**Decisions taken**

- **The reference decides three; only the spec changes.** Both the decoded
  original `characterdata.dat` and the recomp-src port agree on three
  gravity-90 mobiles, so the brief's "if the reference says three" branch
  applies. `tables/mobiles.json` already matches the reference and is left
  untouched; `art/mobiles/*.json` carry no gravity field. No pinned
  trajectory or delay changed.
- **Row 6 names our mobiles.** The row now lists Sable, Zephyr, Wyrm
  (`MOBILE_RENAMES` for typeIds 1/7/13), satisfying the legal stance's "no
  original names in the game" while keeping the reference-decoded `data` /
  `fact` columns. §4 row 5's "Aduka" and §3 row's reference-name list are
  outside this bead's row-6 scope and were not touched.
- **The count assertion is exact, not a floor.** The matrix cell now reads
  `g90.length === 3`, pinned by B100.3; the brief forbids weakening it to
  `>= 2`.
- **Gate flakiness note.** Two early gate runs failed timing-sensitive
  B46/B78 browser-watcher tests while other lanes' full suites were
  saturating the box; each failed test passed alone and a full clean run
  passed 589/589 (`GATE GREEN`). `docs/playtest/battle.png` was regenerated
  as a browser-probe side-effect and reverted — B100 names no screenshot.

**PR:** #236
**Merge sha:** d3f6231973416ebc519f6e7fc8ec921b685f5d1f
**Verdict:** closed — merged; gate green; 589/589 tests.
