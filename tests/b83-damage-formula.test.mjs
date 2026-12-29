// tests/b83-damage-formula.test.mjs — B83: the damage formula is the spec's.
//
// Criterion 1: the blast formula is the spec's measured expression — radius
// 25, components 20 and 20 / max(1, projectile+0xfe5), flag scale
// (radius × 7) / 10, radius bump radius / 5 + radius, strict hit test
// dx² + dy² < radius², components summed per slot.
// Criterion 2: the direct-hit damage for every mobile × every shot type is
// computed by that formula and covered by a table-driven test.
// Criterion 3: the armour/reduction, shield absorption and shield
// regeneration follow the spec's rows (HP and shield are data facts,
// shield regeneration is the table rate, the false-angle multiplier is the
// ours row, death is HP < 1).
// Criterion 4: the spec's measured row is not rewritten: the measurement
// agrees with it, so it stays asm/measured and cites its capture.
// Criterion 5: the conformance matrix's §10 damage-formula cells report
// zero violations.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  DAMAGE_CONSTANTS,
  applyDamage,
  blastDamageAt,
  blastDamageComponents,
  blastFlagScale,
  blastHitRadius,
  createCombatant,
  directHitDamage,
  isDead,
  projectileFieldFor,
  regenerateShield,
  shotDamage,
} from "../shared/damage.js";
import { SHOTS, getTrueAngleBand } from "../shared/aim.js";
import { buildMatrix } from "../scripts/conformance-report.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const TABLES = join(ROOT, "docs", "thors-hammer-1to1", "tables");
const SPEC_PATH = join(ROOT, "docs", "thors-hammer-1to1", "spec.md");

const mobiles = JSON.parse(readFileSync(join(TABLES, "mobiles.json"), "utf8")).mobiles;

function specSection10Rows() {
  const spec = readFileSync(SPEC_PATH, "utf8");
  const section = spec.split(/^## 10\. /m)[1].split(/^## 11\. /m)[0];
  return section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) => line.split("|").slice(1, -1).map((c) => c.trim()));
}

// ------------------------------------------------ 1. the measured expression
test("B83.1 the blast formula is the spec's measured expression with its radius and components", () => {
  const blast = DAMAGE_CONSTANTS.blast;
  assert.equal(blast.radius, 25);
  assert.equal(blast.componentA, 20);
  assert.equal(blast.componentB, 20);

  // 20 / max(1, projectile+0xfe5), summed with the flat 20 per slot.
  for (const [field, expectedA] of [
    [0, 20],
    [1, 20],
    [5, 4],
    [10, 2],
    [20, 1],
    [80, 0],
    [100, 0],
  ]) {
    const comps = blastDamageComponents(0, { projectileField: field });
    assert.equal(
      comps.componentA,
      Math.trunc(20 / Math.max(1, field)),
      `component A for projectile field ${field}`,
    );
    assert.equal(comps.componentA, expectedA, `component A for projectile field ${field}`);
    assert.equal(comps.componentB, 20, "component B is the flat 20");
    assert.equal(comps.total, comps.componentA + comps.componentB);
  }
  assert.equal(blastDamageAt(0), 20, "the default normal-path shot deals 20 inside the radius");
  assert.equal(blastDamageAt(24.9), 20, "the damage is flat inside the radius");
  assert.equal(blastDamageAt(25), 0, "the hit test is strict dx² + dy² < radius²");
  assert.equal(blastDamageAt(26), 0);

  // Flag scale and radius bump from the same measured row.
  assert.equal(blast.flagScaleNumerator, 7);
  assert.equal(blast.flagScaleDenominator, 10);
  assert.equal(blastFlagScale(25), 17);
  assert.equal(blastHitRadius(), 25);
  assert.equal(blast.radiusBumpDivisor, 5);
  assert.equal(blastHitRadius({ radiusBump: true }), 30);
  assert.equal(blastDamageAt(29, { radiusBump: true }), 20);
  assert.equal(blastDamageAt(30, { radiusBump: true }), 0);
});

// ------------------------------------------- 2. table-driven direct-hit table
test("B83.2 every mobile against every shot type computes the direct-hit damage by the measured formula (16 × 3 table)", () => {
  assert.equal(mobiles.length, 16);
  assert.deepEqual([...SHOTS], ["S1", "S2", "SS"]);

  // The independent expression written down in spec.md §10 row 3:
  //   component B + integer(component A / max(1, projectile + 0xfe5))
  const measuredExpression = (projectileField) =>
    20 + Math.trunc(20 / Math.max(1, projectileField));

  let cells = 0;
  for (const mobile of mobiles) {
    for (const shot of SHOTS) {
      const projectileField = projectileFieldFor(mobile.typeId, shot);
      assert.equal(
        projectileField,
        80,
        `typeId ${mobile.typeId} ${shot}: the normal-path spawner value at projectile+0xfe5`,
      );
      const expected = measuredExpression(projectileField);
      assert.equal(expected, 20, `typeId ${mobile.typeId} ${shot}: measured expression`);

      const actual = directHitDamage(mobile.typeId, shot);
      assert.equal(
        actual,
        expected,
        `typeId ${mobile.typeId} ${shot}: direct-hit damage ${actual} != ${expected}`,
      );

      // The same value at distance 0 and just inside the radius (flat, no
      // falloff), and zero at the strict boundary.
      const band = getTrueAngleBand(mobile.typeId, shot);
      const inBandAngle = Math.floor((band.min + band.max) / 2);
      assert.equal(shotDamage(mobile.typeId, shot, inBandAngle, 0), expected);
      assert.equal(shotDamage(mobile.typeId, shot, inBandAngle, 24), expected);
      assert.equal(shotDamage(mobile.typeId, shot, inBandAngle, 25), 0);
      cells += 1;
    }
  }
  assert.equal(cells, 48, "the table covers all 16 mobiles × 3 shot types");

  // The false-angle row (ours) still reduces the measured total by 0.6×.
  assert.equal(DAMAGE_CONSTANTS.falseAngleMultiplier, 0.6);
  // Bastion S1: true band 25..40, clamp 10..55.
  assert.equal(shotDamage(0, "S1", 30, 0), 20);
  assert.equal(shotDamage(0, "S1", 10, 0), 12);
});

// --------------------------------------- 3. armour, shield absorption, regen
test("B83.3 the shield absorbs first and the shield regenerates per the spec's rows", () => {
  const rows = specSection10Rows();
  const hpRow = rows.find((cells) => /every mobile has hp/i.test(cells[0]));
  const shieldRow = rows.find((cells) => /has a shield and a shield regeneration/i.test(cells[0]));
  const deathRow = rows.find((cells) => /death condition/i.test(cells[0]));
  const falseAngleRow = rows.find((cells) => /false-angle/i.test(cells[0]));
  assert.ok(hpRow && shieldRow && deathRow && falseAngleRow);

  // Row 1 (HP, data fact): the table's HP for every mobile.
  for (const mobile of mobiles) {
    const c = createCombatant(mobile.typeId);
    assert.equal(c.hp, mobile.hp);
    assert.equal(c.maxHp, mobile.hp);
  }

  // Row 2 (shield + regeneration, data fact): the table's shield/regen.
  // Sable (typeId 1): hp 730, shield 220, shieldRegen 30.
  const sable = createCombatant(1);
  assert.equal(sable.shield, 220);
  assert.equal(sable.shieldRegen, 30);

  // Shield absorbs the hit before HP is touched; overflow spills to HP.
  assert.equal(applyDamage(sable, 20), 20);
  assert.equal(sable.shield, 200, "the shield absorbed the 20-damage hit");
  assert.equal(sable.hp, 730, "HP is untouched while the shield holds");
  assert.equal(applyDamage(sable, 220), 220);
  assert.equal(sable.shield, 0);
  assert.equal(sable.hp, 710, "the 20 beyond the shield's 200 reached HP");
  assert.equal(isDead(sable), false);

  // Regeneration: the table's rate per turn, capped at the table's maximum.
  assert.equal(regenerateShield(sable, 1), 30);
  assert.equal(regenerateShield(sable, 1), 60);
  assert.equal(regenerateShield(sable, 100), 220, "capped at the mobile's max shield");
  assert.equal(regenerateShield(sable, 1), 220);

  // A shield-0 mobile has no shield to absorb and never regenerates.
  for (const mobile of mobiles.filter((m) => m.shield === 0)) {
    const c = createCombatant(mobile.typeId);
    assert.equal(applyDamage(c, 20), 20);
    assert.equal(c.hp, mobile.hp - 20, "all damage goes straight to HP");
    assert.equal(regenerateShield(c, 5), 0);
  }

  // Row 4 (death condition, asm/measured): HP < 1 is dead.
  const victim = createCombatant(0);
  victim.hp = 1;
  applyDamage(victim, 20);
  assert.equal(victim.hp, 0);
  assert.equal(isDead(victim), true);

  // Row 5 (false-angle multiplier, ours): the spec's only damage-reducing
  // multiplier row — 0.6× outside the true-angle band.
  assert.equal(falseAngleRow[3], "ours");
  const angle = getTrueAngleBand(0, "S1");
  assert.equal(shotDamage(0, "S1", angle.min, 0), 20);
  assert.equal(shotDamage(0, "S1", angle.min - 1, 0), 20 * 0.6);

  // The spec's rows contain no separate armour stat or armour column in the
  // decoded mobiles table: the damage is reduced only by the measured
  // formula and the ours false-angle row (recorded in the B83 scorecard).
  for (const mobile of mobiles) {
    assert.equal("armor" in mobile, false);
    assert.equal("armour" in mobile, false);
    assert.equal("defense" in mobile, false);
  }
});

// ----------------------------------------------------- 4. the spec's row kept
test("B83.4 the spec's measured damage row is unchanged because the measurement agrees with it", () => {
  const rows = specSection10Rows();
  const row = rows.find((cells) => /^the damage formula$/i.test(cells[0]));
  assert.ok(row, "spec.md §10 has the damage formula row");
  assert.equal(row[2], "asm", "Prov is asm");
  assert.equal(row[3], "measured", "Verdict is measured");
  assert.match(row[1], /blast radius `25`/);
  assert.match(row[1], /components `20` and `20 \/ max\(1, projectile\+0xfe5\)`/);
  assert.match(row[1], /flag scale `\(radius × 7\) \/ 10`/);
  assert.match(row[1], /radius bump `radius \/ 5 \+ radius`/);
  assert.match(row[1], /dx² \+ dy² < radius²/);
  assert.match(
    row[1],
    /captures\/r2-mined-decompilation-2026-12-28\.json/,
    "the row cites the measurement that contradicts an implementation, not the other way round",
  );
  // Our constants are the row's values — no contradiction, so no rewrite.
  assert.equal(DAMAGE_CONSTANTS.blast.radius, 25);
  assert.equal(DAMAGE_CONSTANTS.blast.componentA, 20);
  assert.equal(DAMAGE_CONSTANTS.blast.componentB, 20);
});

// ----------------------------------------------- 5. conformance §10 damage
test("B83.5 the conformance matrix's §10 damage-formula cells report zero violations", () => {
  const matrix = buildMatrix();
  const damageFormulaCells = matrix.cells.filter(
    (cell) => cell.spec === "spec.md §10 row 3",
  );
  assert.ok(damageFormulaCells.length >= 3);
  for (const cell of damageFormulaCells) {
    assert.notEqual(
      cell.verdict,
      "VIOLATION",
      `cell "${cell.subject}" is still a VIOLATION: expected ${cell.expected}, observed ${cell.observed}`,
    );
  }
  const bySubject = new Map(damageFormulaCells.map((cell) => [cell.subject, cell]));
  for (const subject of [
    "the blast radius",
    "the blast damage's first component",
    "the blast damage's second component",
  ]) {
    const cell = bySubject.get(subject);
    assert.ok(cell, `the matrix has no "${subject}" cell`);
    assert.equal(cell.verdict, "PASS", `${subject}: ${cell.observed} vs ${cell.expected}`);
  }
});
