# B93 scorecard — the playtest matrix covers the roster's projectiles

**Bead:** `queue/b93-the-playtest-matrix-covers-the-rosters-projectiles.md`
bead: B93
**Lane:** infra · **Depends on:** B92

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the sweep runs the sixteen-mobiles projectile scenario: the probe records it and `scripts/playtest.sh`'s scenario list has the matching row; a row the probe did not record is a FAIL, never a skip |  |  |
| 2 | `docs/playtest/matrix.md` carries the projectile row with the tool that proved it, and the header's count is recounted in the matrix and in `scripts/playtest.sh`'s two hard-coded counts |  |  |
| 3 | `tests/b50-playtest.test.mjs`'s pinned scenario count is updated in the same commit with an assertion for the new row, and the test still fails if the matrix loses that row |  |  |
| 4 | `docs/playtest/screenshot-verdicts.md` carries the projectile verdict in that file's own format |  |  |
| 5 | `./scripts/playtest.sh` exits zero with every row PASS in chromium, webkit and firefox — the three engines, not one |  |  |
| 6 | the gate is green |  |  |

**PR:** —
**Merge sha:** —
**Verdict:** —
