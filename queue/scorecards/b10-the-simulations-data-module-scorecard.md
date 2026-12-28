# B10 scorecard — the simulation's data module

**Bead:** `queue/b10-the-simulations-data-module.md`
bead: B10
**Lane:** logic · **Tier:** 1 · **Depends on:** B00, B01
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the loader reads the three tables from `docs/thors-hammer-1to1/tables/` at runtime and exposes them frozen: a test asserts `Object.isFrozen` on the exported mobiles, items and weather, that a mutation attempt throws under strict mode, and that the exported rows deep-equal the JSON on disk | ☐ | |
| 2 | display uses `ourName` and the original's name survives only as a join key: a test asserts all 16 mobiles carry the `ourName` named in `legal-stance.md` §4.1 (Bastion … Backdraft), that no `ourName` equals any `originalName`, and that the tables' deliberate `ourName: null` is filled from the legal stance rather than by editing the tables | ☐ | |
| 3 | `typeId` is the join key and the PROTOCOL tank index differs for typeIds 13, 14 and 15: a test asserts typeId 13 → index 14 (Wyrm), 14 → 15 (Vanguard), 15 → 13 (Backdraft), that the other 13 rows have index === typeId, and that a lookup by PROTOCOL index 13 resolves to typeId 15 | ☐ | |
| 4 | the loader validates every row and refuses a bad table: a test feeds a mutated table (an S2 cost below S1) and asserts the thrown error names both the violated rule and the offending typeId | ☐ | |
| 5 | the simulation reads its numbers from the tables and holds no copy: a test loads a fixture table with one changed gravity and asserts the exported value follows the fixture, so a regenerated table changes the simulation without editing `shared/` | ☐ | |
| 6 | the two modules are deterministic: a source-scan test asserts `shared/data.js` and `shared/protocol.js` contain no `Date.now()` and no `Math.random()` | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
