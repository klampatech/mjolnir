# B31 scorecard — close the remaining unknowns

**Bead:** `queue/b31-close-the-remaining-unknowns.md`
bead: B31
**Lane:** logic · **Tier:** 3 · **Depends on:** B30
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | every one of U1, U2, U3, U5, U6 and U7 carries an explicit final state: a test asserts that each of the six items in `unknowns.md` states one of CLOSED, ADAPTATION or STILL-OPEN, and that no item is left ambiguous | ☐ | |
| 2 | a CLOSED item carries a value, the artefact that shows it, and a second agreeing source or observation: a test asserts that each CLOSED item names a concrete value, names an artefact (a decoded data file, a decompiled function, a protocol packet or a recorded observation), and names a second, independent source or observation that agrees — and that a CLOSED item whose only source is a community wiki is a FAIL | ☐ | |
| 3 | an ADAPTATION item is labelled in `spec.md`: a test asserts that every item marked ADAPTATION has a corresponding `spec.md` row whose Verdict is `adaptation` and whose Prov names the source the value came from | ☐ | |
| 4 | a STILL-OPEN item carries a reason and a next step: a test asserts each STILL-OPEN item states why it could not be closed and what the next measurement would be | ☐ | |
| 5 | disagreements are recorded, not resolved silently: a test asserts that where the original's artefact and the sibling rewrite differ, `unknowns.md` names both positions, says which one won, and gives the reason — and that at least the known Moon/Eclipse-versus-remake discrepancy is recorded, since the protocol wins there | ☐ | |
| 6 | the spec's provenance columns stay consistent: a test asserts every row of `spec.md` still carries all four columns (Rule, Value, Prov, Verdict), that every Verdict is one of the four legal values, and that no row's Verdict contradicts the item's final state in `unknowns.md` | ☐ | |
| 7 | the tables stay regenerable and their invariants still hold: a test asserts `node tests/thors-hammer-tables.mjs` reports **36/36 checks passed**, and that any table changed in this bead still regenerates from `tools/emit-tables.py` | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
