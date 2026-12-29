// tests/damage.test.mjs
//
// B15 — damage, death and victory.
//
// Asserts the table's HP/shield/regen facts, blast distance falloff, the
// ours false-angle multiplier applied via shared/aim.js, the fall rule and
// removal at HP <= 0, death/victory/sudden death, the `ours` spec rows, and
// the single swappable constants block.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  DAMAGE_CONSTANTS,
  MOBILE_DEFENSES,
  applyDamage,
  applyFallDamage,
  applySuddenDeath,
  blastDamageAt,
  blastDamageComponents,
  blastFlagScale,
  blastHitRadius,
  createCombatant,
  defenseFor,
  fallDamage,
  isAlive,
  isDead,
  isOutOfWorld,
  killByFall,
  isSuddenDeathDue,
  livingCombatants,
  regenerateShield,
  shotDamage,
  suddenDeathTick,
  winnerOf,
} from "../shared/damage.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const TABLES = join(ROOT, "docs", "thors-hammer-1to1", "tables");
const diskMobiles = JSON.parse(
  readFileSync(join(TABLES, "mobiles.json"), "utf8"),
).mobiles;
const SPEC = join(ROOT, "docs", "thors-hammer-1to1", "spec.md");

// ---------------------------------------------------------------- 1. data facts
test("HP, shield and shield regen come from the data module, not constants", () => {
  assert.equal(MOBILE_DEFENSES.length, 16);
  let zeroShieldSeen = 0;
  for (const mobile of diskMobiles) {
    const row = MOBILE_DEFENSES.find((d) => d.typeId === mobile.typeId);
    assert.ok(row, `MOBILE_DEFENSES missing typeId ${mobile.typeId}`);
    const tableStats = defenseFor(mobile.typeId);
    assert.equal(tableStats.hp, mobile.hp, `typeId ${mobile.typeId} hp`);
    assert.equal(tableStats.shield, mobile.shield, `typeId ${mobile.typeId} shield`);
    assert.equal(
      tableStats.shieldRegen,
      mobile.shieldRegen,
      `typeId ${mobile.typeId} shieldRegen`,
    );
    assert.equal(row.hp, mobile.hp);
    assert.equal(row.shield, mobile.shield);
    assert.equal(row.shieldRegen, mobile.shieldRegen);
    assert.ok(mobile.hp >= 700 && mobile.hp <= 1200);

    const combatant = createCombatant(mobile.typeId);
    assert.equal(combatant.hp, mobile.hp);
    assert.equal(combatant.shield, mobile.shield);
    assert.equal(combatant.shieldRegen, mobile.shieldRegen);

    if (mobile.shield === 0) {
      zeroShieldSeen += 1;
      const before = combatant.shield;
      assert.equal(regenerateShield(combatant), 0);
      assert.equal(combatant.shield, before);
    }
  }
  assert.ok(zeroShieldSeen > 0, "expected at least one mobile with shield 0 in the table");
});

// ---------------------------------------------------------------- 2. measured formula
test("the blast is the spec's measured formula: radius 25, components 20 and 20 / max(1, projectile+0xfe5)", () => {
  const radius = DAMAGE_CONSTANTS.blast.radius;
  assert.equal(radius, 25);
  assert.equal(DAMAGE_CONSTANTS.blast.componentA, 20);
  assert.equal(DAMAGE_CONSTANTS.blast.componentB, 20);

  // Inside the radius the two components are summed per slot; the hit test
  // is the original's strict dx² + dy² < radius² (boundary and beyond are 0).
  const comps = blastDamageComponents(0);
  const defaultField = DAMAGE_CONSTANTS.blast.projectileFieldDefault;
  assert.equal(comps.componentA, Math.trunc(20 / Math.max(1, defaultField)));
  assert.equal(comps.componentB, 20);
  assert.equal(comps.total, comps.componentA + comps.componentB);
  assert.equal(blastDamageAt(0), 20);
  assert.equal(blastDamageAt(24.9), 20);
  assert.equal(blastDamageAt(radius), 0, "the boundary is outside the strict < hit test");
  assert.equal(blastDamageAt(radius + 1), 0);
  assert.equal(blastDamageAt(radius + 100), 0);
  const compsBeyond = blastDamageComponents(radius + 1);
  assert.equal(compsBeyond.componentA, 0);
  assert.equal(compsBeyond.componentB, 0);
  assert.equal(compsBeyond.total, 0);

  // The projectile-dependent term is 20 / max(1, projectile+0xfe5), integer
  // division as in the original's `iVar5 / local_ae8`.
  assert.equal(blastDamageAt(0, { projectileField: 5 }), 20 + Math.trunc(20 / 5));
  assert.equal(blastDamageAt(0, { projectileField: 1 }), 40);
  assert.equal(blastDamageAt(0, { projectileField: 0 }), 40);
  assert.equal(blastDamageAt(0, { projectileField: 20 }), 21);

  // The measured flag scale and radius bump.
  assert.equal(blastFlagScale(radius), Math.trunc((radius * 7) / 10));
  assert.equal(blastHitRadius(), radius);
  assert.equal(blastHitRadius({ radiusBump: true }), Math.trunc(radius / 5) + radius);
  assert.equal(blastDamageAt(29, { radiusBump: true }), 20);
  assert.equal(blastDamageAt(30, { radiusBump: true }), 0);
});

// ---------------------------------------------------------------- 3. false-angle ours
test("the false-angle multiplier is applied from shared/aim.js and is labelled ours", () => {
  const mult = DAMAGE_CONSTANTS.falseAngleMultiplier;
  assert.equal(typeof mult, "number");
  assert.ok(mult > 0 && mult < 1, "false-angle multiplier should reduce damage");

  // typeId 0, S1: clamp 10..55, true band 25..40. Same distance, angle in vs out.
  const inTrue = shotDamage(0, "S1", 30, 0);
  const outTrue = shotDamage(0, "S1", 10, 0);
  const full = blastDamageAt(0);
  assert.equal(inTrue, full, "a true-angle shot does full damage");
  assert.ok(outTrue < inTrue, "a false-angle shot does less damage");
  assert.equal(outTrue, full * mult);
  assert.equal(shotDamage(0, "S1", 30, 0), shotDamage(0, "S1", 30, 0));

  // The multiplier constant lives in the single constants block.
  assert.ok(Object.prototype.hasOwnProperty.call(DAMAGE_CONSTANTS, "falseAngleMultiplier"));

  // spec.md §10 marks the false-angle row ours.
  const spec = readFileSync(SPEC, "utf8");
  const section = spec.split(/^## 10\. /m)[1].split(/^## 11\. /m)[0];
  const rows = section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) => line.split("|").slice(1, -1).map((c) => c.trim()));
  const falseAngleRow = rows.find((cells) => /false-angle/i.test(cells[0]));
  assert.ok(falseAngleRow, "spec.md §10 has no false-angle row");
  assert.equal(falseAngleRow[3], "ours");
});

// ---------------------------------------------------------------- 4. fall rule
test("the measured fall/drown rule is an instant dead state with no fall-damage number", () => {
  // Spec.md §10 row 6 (asm, measured): crossing the bottom bound resolves
  // the mobile as dead outright; there is no fall-damage number.
  assert.equal(DAMAGE_CONSTANTS.fall.instantDeath, true);
  assert.equal(DAMAGE_CONSTANTS.fall.damageNumber, 0);
  assert.equal(fallDamage(0), 0);
  assert.equal(fallDamage(110), 0);
  assert.equal(fallDamage(300), 0);
  assert.equal(fallDamage(5000), 0, "there is no fall-damage number at any distance");
  assert.equal(isOutOfWorld(719, 720), false);
  assert.equal(isOutOfWorld(720, 720), true);
  assert.equal(isOutOfWorld(900, 720), true);

  // A mobile that falls out is dead outright: no HP or shield subtraction —
  // the instant dead state, not a damage number.
  const combatant = createCombatant(0, { id: "armor", side: "left" });
  const hpBefore = combatant.hp;
  const shieldBefore = combatant.shield;
  assert.equal(killByFall(combatant), true);
  assert.equal(isDead(combatant), true);
  assert.equal(isAlive(combatant), false);
  assert.equal(combatant.hp, hpBefore, "no fall-damage number was subtracted from HP");
  assert.equal(combatant.shield, shieldBefore);
  assert.equal(applyFallDamage(combatant), false, "an already-dead mobile is not killed twice");
  assert.deepEqual(livingCombatants([combatant]), []);
});

// ---------------------------------------------------------------- 5. death + victory
test("death and victory are implemented and spec.md §10 labels the rows ours", () => {
  const a = createCombatant(0, { id: "a", side: "left" });
  const b = createCombatant(1, { id: "b", side: "right" });

  assert.equal(isDead(a), false);
  assert.equal(winnerOf([a, b]), null, "two alive is not a decided victory");

  // HP <= 0 is dead and out of the match.
  applyDamage(b, b.hp + b.shield + 10, { bypassShield: true });
  assert.ok(b.hp <= 0);
  assert.equal(isDead(b), true);
  assert.equal(isAlive(b), false);
  assert.deepEqual(livingCombatants([a, b]).map((c) => c.id), ["a"]);
  assert.equal(winnerOf([a, b]), a, "the last mobile standing is the winner");

  // Manually setting HP to 0 is already death.
  const c = createCombatant(0, { id: "c" });
  c.hp = 0;
  assert.equal(isDead(c), true);

  // spec.md §10: the client's damage formula, fall/drown rule and death
  // condition are mined from the decompilation (B38: measured, Prov asm),
  // sudden death is labelled adaptation from the third-party emulator, and
  // the false-angle multiplier and victory condition stay ours.
  const spec = readFileSync(SPEC, "utf8");
  const section = spec.split(/^## 10\. /m)[1].split(/^## 11\. /m)[0];
  const rows = section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) => line.split("|").slice(1, -1).map((c) => c.trim()));
  for (const [name, pattern] of [
    ["damage formula", /damage formula/i],
    ["fall/drown rule", /fall\/drown/i],
    ["death condition", /death condition/i],
  ]) {
    const row = rows.find((cells) => pattern.test(cells[0]));
    assert.ok(row, `spec.md §10 has no ${name} row`);
    assert.equal(row[3], "measured", `spec.md §10 ${name} row must be verdict measured`);
    assert.equal(row[2], "asm", `spec.md §10 ${name} row must be Prov asm`);
    assert.match(row[1], /captures\/r2-mined-decompilation-2026-12-28\.json/, `${name} must name its capture`);
  }
  for (const [name, pattern] of [
    ["false-angle multiplier", /false-angle/i],
    ["victory condition", /victory condition/i],
  ]) {
    const row = rows.find((cells) => pattern.test(cells[0]));
    assert.ok(row, `spec.md §10 has no ${name} row`);
    assert.equal(row[3], "ours", `spec.md §10 ${name} row must be verdict ours`);
  }
  const sudden = rows.find((cells) => /sudden death/i.test(cells[0]));
  assert.equal(sudden[3], "adaptation");
  assert.match(sudden[1], /jglim\/gunbound-server/);
  // The two facts stay facts.
  assert.equal(rows.find((cells) => /has HP/i.test(cells[0]))[3], "fact");
  assert.equal(
    rows.find((cells) => /has a shield/i.test(cells[0]))[3],
    "fact",
  );
});

// ---------------------------------------------------------------- 6. sudden death
test("sudden death begins at the turn limit with both sides alive and applies its stated effect", () => {
  const { turnLimit, damagePerTurn } = DAMAGE_CONSTANTS.suddenDeath;
  const left = createCombatant(0, { id: "left", side: "left" });
  const right = createCombatant(1, { id: "right", side: "right" });

  assert.equal(isSuddenDeathDue(turnLimit - 1, [left, right]), false);
  const before = suddenDeathTick(turnLimit - 1, [left, right]);
  assert.equal(before.active, false);
  assert.equal(left.hp, left.maxHp);

  assert.equal(isSuddenDeathDue(turnLimit, [left, right]), true);
  const hpLeftBefore = left.hp;
  const hpRightBefore = right.hp;
  const tick = suddenDeathTick(turnLimit, [left, right]);
  assert.equal(tick.active, true);
  assert.equal(tick.damagePerCombatant, damagePerTurn);
  assert.equal(left.hp, hpLeftBefore - damagePerTurn);
  assert.equal(right.hp, hpRightBefore - damagePerTurn);
  assert.ok(tick.totalDamage >= damagePerTurn * 2);

  // Only one side alive at the limit: no sudden death.
  const solo = createCombatant(0, { id: "solo", side: "left" });
  assert.equal(isSuddenDeathDue(turnLimit, [solo]), false);
  const soloResult = suddenDeathTick(turnLimit, [solo]);
  assert.equal(soloResult.active, false);

  // spec.md §10 sudden-death row is an adaptation naming the emulator.
  const spec = readFileSync(SPEC, "utf8");
  const section = spec.split(/^## 10\. /m)[1].split(/^## 11\. /m)[0];
  const row = section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) => line.split("|").slice(1, -1).map((c) => c.trim()))
    .find((cells) => /sudden death/i.test(cells[0]));
  assert.equal(row[3], "adaptation");
  assert.match(row[1], /jglim\/gunbound-server/);
});

// ---------------------------------------------------------------- 7. one constants block
test("one constants object holds every tunable and no module-level literal duplicates them", () => {
  assert.ok(Object.isFrozen(DAMAGE_CONSTANTS));
  assert.ok(Object.isFrozen(DAMAGE_CONSTANTS.blast));
  assert.ok(Object.isFrozen(DAMAGE_CONSTANTS.fall));
  assert.ok(Object.isFrozen(DAMAGE_CONSTANTS.suddenDeath));

  for (const key of [
    "blast",
    "falseAngleMultiplier",
    "fall",
    "deathThreshold",
    "victoryRule",
    "suddenDeath",
  ]) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(DAMAGE_CONSTANTS, key),
      `DAMAGE_CONSTANTS missing ${key}`,
    );
  }
  assert.equal(typeof DAMAGE_CONSTANTS.blast.radius, "number");
  assert.equal(typeof DAMAGE_CONSTANTS.blast.componentA, "number");
  assert.equal(typeof DAMAGE_CONSTANTS.blast.componentB, "number");
  assert.equal(typeof DAMAGE_CONSTANTS.fall.instantDeath, "boolean");
  assert.equal(typeof DAMAGE_CONSTANTS.fall.damageNumber, "number");
  assert.equal(typeof DAMAGE_CONSTANTS.suddenDeath.turnLimit, "number");
  assert.equal(typeof DAMAGE_CONSTANTS.suddenDeath.damagePerTurn, "number");
  assert.equal(DAMAGE_CONSTANTS.deathThreshold, 0);
  assert.equal(DAMAGE_CONSTANTS.victoryRule, "last-standing");

  // No other module-level literal duplicates the tunables: strip the
  // DAMAGE_CONSTANTS declaration and confirm each distinctive value is gone
  // from the rest of the source.
  const src = readFileSync(join(ROOT, "shared", "damage.js"), "utf8");
  const constantsBlock = /export const DAMAGE_CONSTANTS = Object\.freeze\(\{[\s\S]*?\n\}\);/.exec(src);
  assert.ok(constantsBlock, "DAMAGE_CONSTANTS declaration not found");
  const rest = src.replace(constantsBlock[0], "");
  const distinctive = [
    String(DAMAGE_CONSTANTS.blast.radius),
    String(DAMAGE_CONSTANTS.blast.componentA),
    String(DAMAGE_CONSTANTS.blast.componentB),
    String(DAMAGE_CONSTANTS.falseAngleMultiplier),
    String(DAMAGE_CONSTANTS.suddenDeath.turnLimit),
    String(DAMAGE_CONSTANTS.suddenDeath.damagePerTurn),
    DAMAGE_CONSTANTS.victoryRule,
  ];
  for (const value of distinctive) {
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(?<![\\d.])${escaped}(?![\\d.])`);
    assert.ok(
      !regex.test(rest),
      `value ${value} is duplicated outside DAMAGE_CONSTANTS`,
    );
  }
});
