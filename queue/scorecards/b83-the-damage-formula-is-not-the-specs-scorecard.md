# B83 scorecard — the damage formula is not the spec's

**Bead:** `queue/b83-the-damage-formula-is-not-the-specs.md`
bead: B83
**Lane:** logic · **Depends on:** B51, B46

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the damage formula is the spec's measured expression, with its blast radius and component counts | PASS | PASS — `shared/damage.js` `DAMAGE_CONSTANTS.blast` now holds the measured R2 row: `radius: 25`, `componentA: 20`, `componentB: 20`, `flagScaleNumerator: 7`, `flagScaleDenominator: 10`, `radiusBumpDivisor: 5`, projectile field 80/100. `blastDamageComponents()` computes component A = `trunc(20 / max(1, projectileField))` (the original's integer `iVar5 / local_ae8`, from `DetonateProjectile.c:333-349`), component B = flat 20, sums them per slot, and applies the original's strict hit test `dx² + dy² < radius²` (boundary and beyond are 0); `blastHitRadius()` implements the `radius / 5 + radius` bump and `blastFlagScale()` the `(radius × 7) / 10` flag scale. `tests/b83-damage-formula.test.mjs` B83.1 asserts constants, the projectile-dependent term at fields 0/1/5/10/20/80/100, flat damage inside the radius (no falloff), the strict boundary, the bump radius 30 and the flag scale 17. |
| 2 | the direct-hit damage for every mobile against every shot type is computed by that formula and is covered by a table-driven test | PASS | PASS — `projectileFieldFor(typeId, shot)` reads the measured per-shot projectile field at `projectile+0xfe5` (`SpawnPrimaryShot`/`SpawnSuperShot` store their per-shot argument there; `Mobile.cpp` passes `m_pad908[0x5c14] == 1 ? 100 : 80`, normal path 80). `directHitDamage(typeId, shot)` evaluates the measured formula at the blast centre with an angle inside the true-angle band. `tests/b83-damage-formula.test.mjs` B83.2 is the 16 mobile × 3 shot type table (48 cells): for every cell it computes the independent measured expression `20 + trunc(20 / max(1, projectile + 0xfe5))` = 20, asserts `projectileFieldFor` = 80, `directHitDamage` = 20, the same value at distance 0 and 24 (flat inside radius), and 0 at the strict boundary 25; it also checks the ours false-angle row gives 12 = 20 × 0.6. |
| 3 | the armour, the shield absorption and the shield regeneration follow the spec's rows | PASS | PASS — `tests/b83-damage-formula.test.mjs` B83.3 parses spec.md §10 and checks: HP (row 1, data/fact) and shield + shield regeneration rate (row 2, data/fact) come from the tables for all 16 mobiles; `applyDamage()` absorbs into the shield first and spills the overflow to HP (Sable: 20 damage → shield 200, HP unchanged; 220 more → shield 0, HP 710); `regenerateShield()` adds the table rate per turn capped at the table maximum (Sable 30/turn to 220) and a shield-0 mobile never regenerates; death at HP < 1 (row 4, asm/measured); the false-angle multiplier (row 5, verdict ours) is 0.6× and is the spec's only damage-reducing multiplier row. |
| 4 | the spec's row is updated if — and only if — a measurement of the original contradicts it, and the update cites the measurement | PASS | PASS — the spec's §10 damage-formula row is NOT rewritten: the R2 measurement (`captures/r2-mined-decompilation-2026-12-28.json`: `ApplyBlastDamage.c`, `DetonateProjectile.c:333-349`, `WinMain.c` seeds 25 / 0x14 / 0xa) agrees with the row's radius 25, components 20 and 20 / max(1, projectile+0xfe5), flag scale, radius bump, hit test and its capture citation. `tests/b83-damage-formula.test.mjs` B83.4 asserts the row is still `asm` / `measured`, cites `captures/r2-mined-decompilation-2026-12-28.json`, and matches `DAMAGE_CONSTANTS.blast`. No measurement contradicts it, so no update was made. |
| 5 | the conformance matrix's §10 damage cells report zero violations | PASS | PASS — `node scripts/conformance-report.mjs` regenerated `docs/playtest/conformance-matrix.md` and `docs/playtest/conformance.json`: all three `spec.md §10 row 3` (The damage formula) cells are now PASS — blast radius 25/25, first component 20/20, second component 20/20 — and the row has zero VIOLATION cells (`tests/b83-damage-formula.test.mjs` B83.5 asserts zero VIOLATION for every cell citing `spec.md §10 row 3`). The one remaining §10 violation is row 6 (fall/drown rule), which is B84's bead, not this one. |
| 6 | the gate is green | PASS | PASS — `./scripts/gate.sh` GATE GREEN at this branch head. |

**PR:** ☑ merged — https://github.com/klampatech/mjolnir/pull/206
**Merge sha:** `da5d4b593bd65de42793e761d078f0a91d2b78e1`
**Verdict:** ☑ closed — every criterion PASS; the gate is green (533/533).

## Decisions taken

- **The projectile field is the normal-path 80 for every mobile × shot type.**
  `Mobile.cpp` passes `m_pad908[0x5c14] == 1 ? 100 : 80` into both the primary
  and the super shot spawners, which store it at `projectile+0xfe5`
  (`SpawnPrimaryShot.c:804`, `SpawnSuperShot.c:577`); `WinMain.c:115,121`
  seeds those guard cells to 80 and 100. Our server has no equivalent fire
  byte, so the normal path (80) is used. Both 80 and 100 give the same
  integer result (`20 / 80 = 0`, `20 / 100 = 0`), so every one of the 48
  mobile × shot direct-hit values is 20; the table-driven test fixes that.
- **"Armour" has no separate spec row or decoded mobile column.** Spec §10
  names HP, shield/shield-regeneration, the measured damage formula, the
  death condition, the false-angle multiplier (ours), the fall rule, sudden
  death and victory; the decoded `mobiles.json` has no defense/armour
  column, and the original's impact defense cell (`mobile +0x1948`) is
  seeded to 0 by `InitMobile.c:261` with no per-mobile value recovered. So
  no invented armour statistic was added; criterion 3 is proved for the
  spec's rows that do exist — shield absorption before HP, shield
  regeneration at the table rate capped at the table maximum, HP < 1 death,
  and the 0.6× false-angle reduction.
- **Criterion 5 is scoped to the §10 damage-formula cells.** The conformance
  matrix's "Damage — defence, hits, death" family still carries the §10
  row-6 fall/drown violation; that rule is explicitly B84's bead ("falling
  into a crater does not kill", which owns the instant-dead-state rule) and
  was not touched here. Every cell citing the §10 damage formula (row 3)
  reports PASS.
- **The measured rule changed the test geometry, and two logic-lane tests
  were re-expressed for it.**
  - `tests/b62-live-power.test.mjs` + `tests/browser/b62_probe.py`: the hit
    shot was re-aimed from (25°, 60%) (landed 34.5 px from the target — now
    outside the measured 25 px radius) to (30°, 55%), which lands 14.1 px
    from slot 1 and deals the measured 20; the miss shot is unchanged.
  - `tests/b47-game-plays.test.mjs` + `tests/browser/b47_probe.py`: under
    the measured rule one hit deals 20 (12 false-angle) inside radius 25,
    and the 40 px crater then lowers the ground under a stationary target,
    so a natural 950-effective-HP Sable cannot be hit more than twice at one
    position — a 48-hit match is impossible before B84 wires falling.
    B47.7 tests the PATH (a whole match reaches the results screen), so its
    fixture starts the right-side Sable one measured hit from death (HP 20,
    shield 0) and the probe plays a real miss, two real off-map passes, then
    a real in-band hit (35°, 53°, ~13.4 px) that kills it through the
    unchanged server damage → death → `result` → results-screen path.
  - `tests/b81-roster-server-hp.test.mjs` + `tests/browser/b81_probe.py`
    (merged from main while this branch was open): B81's live hit shot was
    re-aimed from (25°, 60°) (34.5 px — outside the measured radius) to
    (30°, 55°) (15.1 px, in-band, 20 damage). Because the measured formula
    makes the live hit HP whole (980), the live tests no longer require a
    fractional `hpAfter` (B81.1/B81.2 still cover fractional rendering with
    synthetic 512.25/734.7/700.4 values), and the bar-movement threshold is
    0.2 px because a 2% loss on the 22 px bar is ~0.44 px while the exact
    fraction assertion is unchanged.
- **The B50 sweep probe was not re-run.** `tests/browser/b50_sweep_probe.py`
  and the sweep's `docs/playtest/matrix.md` evidence are infra-lane
  artefacts and not part of the gate; the sweep will need re-running by that
  lane once the rule change is on main.
