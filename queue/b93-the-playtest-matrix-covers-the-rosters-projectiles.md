# B93 — the playtest matrix covers the roster's projectiles

**Lane:** infra · **Tier:** 2 · **Depends on:** B92
**Scorecard:** `queue/scorecards/b93-the-playtest-matrix-covers-the-rosters-projectiles-scorecard.md`
**Filed by:** Evo, 2026-12-29, from Kyle's silhouette pack (Discord `#mjolnir`).

## The gap

The playtest matrix is the project's honest record of what a player can
actually do. It has **31 rows** and none of them is about a projectile —
because there was never a projectile to test (B92 owns the sixteen shells
and the probe that proves them).

B92's probe is deliberately **not** allowed to edit `scripts/playtest.sh` or
`tests/browser/b50_sweep_probe.py`: those are the infra lane's files, and a
lane that edits another lane's files is how two lanes end up in one PR. So
the probe exists, it proves the shells, and **nothing in the matrix says
so**. A green matrix would then be a matrix that never looked at the thing
Kyle asked about.

## What must be true

1. **The sweep runs the projectile scenario.** `tests/browser/b50_sweep_probe.py`
   gains the sixteen-mobiles scenario (reusing B92's probe), and
   `scripts/playtest.sh`'s scenario list gains the matching row. The
   scenario is fail-closed: a row the probe did not record is a **FAIL**,
   never a skip.

2. **The matrix carries the row.** `docs/playtest/matrix.md` gains the
   projectile row with the tool that proved it, and its header's count is
   recounted — `31/31` becomes the new total — in the matrix **and** in
   `scripts/playtest.sh`'s two hard-coded counts.

3. **The pinned count moves with the claim.** `tests/b50-playtest.test.mjs`
   pins the scenario count; update the pin in the same commit and **add an
   assertion for the new row** so the pin cannot drift back. The updated
   test still fails if the matrix loses the row — a weakened pin is not a
   fix.

4. **The verdict is written down.** `docs/playtest/screenshot-verdicts.md`
   gains the projectile verdict in the file's own format (a human — or the
   agent — saying YES about the pixels, not about the DOM).

5. **The sweep is green.** `./scripts/playtest.sh` exits zero with every
   row PASS in **chromium, webkit and firefox** — the three engines, not
   one.

6. **The gate is green.**

## Out of scope

- the shells themselves — B92 owns those;
- the characters — B89 owns those.

## Note

A matrix row that says "the projectiles are animated" and was measured by a
unit test is exactly the kind of row this project has learned to distrust:
the claim names a thing a player sees, so it is measured with the thing a
player uses — a real browser, real pixels, real shots fired.
