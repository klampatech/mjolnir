// tests/thors-hammer-tables.mjs
//
// The tables in docs/thors-hammer-1to1/tables/ are transcribed from the
// original game's own data files (see reference/original-data-decode.md).
// This file asserts their INTERNAL INVARIANTS and their agreement with the
// original's stated ranges.
//
// It does NOT assert agreement with a table we wrote. Where a number is
// still an open question, the number is not here.
//
//   node --test tests/thors-hammer-tables.mjs
//   node tests/thors-hammer-tables.mjs      (report only, no assertions)

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";

const HERE = dirname(fileURLToPath(import.meta.url));
const TABLES = join(HERE, "..", "docs", "thors-hammer-1to1", "tables");

const mobilesDoc = JSON.parse(readFileSync(join(TABLES, "mobiles.json"), "utf8"));
const itemsDoc = JSON.parse(readFileSync(join(TABLES, "items.json"), "utf8"));
const MOBILES = mobilesDoc.mobiles;
const ITEMS = itemsDoc.items;

// ---- the original's own ranges, read out of the decoded data file.
const RANGES = {
  baseDelay: [480, 550],
  forceMax: [35, 50],
  gravity: [90, 98],
  hp: [700, 1200],
  perSecond: [10, 12],
  s1Cost: [250, 250],   // flat 250 for every mobile
  s2Cost: [300, 440],
  ssCost: [800, 840],
};

const inRange = (v, [lo, hi]) => v >= lo && v <= hi;
const SHOTS = ["S1", "S2", "SS"];

const checks = [];
function check(name, fn) {
  try {
    fn();
    checks.push({ name, ok: true });
  } catch (err) {
    checks.push({ name, ok: false, err });
  }
}

// ---------------------------------------------------------------- shape
check("exactly 16 mobiles", () => {
  assert.equal(MOBILES.length, 16, `expected 16 mobiles, got ${MOBILES.length}`);
});

check("type ids are 0..15 and unique", () => {
  assert.deepEqual(MOBILES.map((m) => m.typeId).sort((a, b) => a - b),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
});

check("mobile names are unique", () => {
  const names = MOBILES.map((m) => m.originalName);
  assert.equal(new Set(names).size, names.length, "duplicate mobile name");
});

// ---------------------------------------------------------------- per-mobile invariants
check("every mobile carries the full field set", () => {
  for (const m of MOBILES) {
    for (const f of ["typeId", "originalName", "hp", "shield", "baseDelay",
                     "perSecond", "shotCost", "aim", "trueAngle", "forceMax",
                     "gravity"]) {
      assert.ok(m[f] !== undefined, `mobile ${m.originalName} is missing ${f}`);
    }
    for (const s of SHOTS) {
      assert.ok(m.shotCost[s] !== undefined, `${m.originalName}: missing shotCost.${s}`);
      assert.ok(m.aim[s] !== undefined, `${m.originalName}: missing aim.${s}`);
      assert.ok(m.trueAngle[s] !== undefined, `${m.originalName}: missing trueAngle.${s}`);
    }
  }
});

check("aim limits are ordered (min <= max)", () => {
  for (const m of MOBILES) {
    for (const s of SHOTS) {
      const b = m.aim[s];
      assert.ok(b.min <= b.max,
        `${m.originalName} ${s}: aim min ${b.min} > max ${b.max}`);
    }
  }
});

check("true-angle bands are ordered (min <= max)", () => {
  for (const m of MOBILES) {
    for (const s of SHOTS) {
      const b = m.trueAngle[s];
      assert.ok(b.min <= b.max,
        `${m.originalName} ${s}: true-angle min ${b.min} > max ${b.max}`);
    }
  }
});

check("the true-angle band lies inside its aim band", () => {
  for (const m of MOBILES) {
    for (const s of SHOTS) {
      const a = m.aim[s], t = m.trueAngle[s];
      assert.ok(t.min >= a.min && t.max <= a.max,
        `${m.originalName} ${s}: true band ${t.min}-${t.max} escapes aim ${a.min}-${a.max}`);
    }
  }
});

check("shot costs strictly increase S1 < S2 < SS", () => {
  for (const m of MOBILES) {
    const { S1, S2, SS } = m.shotCost;
    assert.ok(S1 < S2, `${m.originalName}: S1 ${S1} is not < S2 ${S2}`);
    assert.ok(S2 < SS, `${m.originalName}: S2 ${S2} is not < SS ${SS}`);
  }
});

check("perSecond is 10 or 12", () => {
  for (const m of MOBILES) {
    assert.ok([10, 12].includes(m.perSecond),
      `${m.originalName}: perSecond ${m.perSecond} is not 10 or 12`);
  }
});

check("exactly one mobile has perSecond 12 (the slow one)", () => {
  const slow = MOBILES.filter((m) => m.perSecond === 12);
  assert.equal(slow.length, 1, `expected 1 mobile at 12/s, got ${slow.length}`);
});

check("gravity is in the original's range 90-98", () => {
  for (const m of MOBILES) {
    assert.ok(inRange(m.gravity, RANGES.gravity),
      `${m.originalName}: gravity ${m.gravity} outside ${RANGES.gravity}`);
  }
});

check("base delay is in the original's range 480-550", () => {
  for (const m of MOBILES) {
    assert.ok(inRange(m.baseDelay, RANGES.baseDelay),
      `${m.originalName}: baseDelay ${m.baseDelay} outside ${RANGES.baseDelay}`);
  }
});

check("force max is in the original's range 35-50", () => {
  for (const m of MOBILES) {
    assert.ok(inRange(m.forceMax, RANGES.forceMax),
      `${m.originalName}: forceMax ${m.forceMax} outside ${RANGES.forceMax}`);
  }
});

check("S1 shot cost is a flat 250 for every mobile", () => {
  for (const m of MOBILES) {
    assert.equal(m.shotCost.S1, 250,
      `${m.originalName}: S1 cost ${m.shotCost.S1} is not 250`);
  }
});

check("S2 and SS shot costs are in the original's ranges", () => {
  for (const m of MOBILES) {
    assert.ok(inRange(m.shotCost.S2, RANGES.s2Cost),
      `${m.originalName}: S2 cost ${m.shotCost.S2} outside ${RANGES.s2Cost}`);
    assert.ok(inRange(m.shotCost.SS, RANGES.ssCost),
      `${m.originalName}: SS cost ${m.shotCost.SS} outside ${RANGES.ssCost}`);
  }
});

check("presets equal base delay + shot cost", () => {
  for (const m of MOBILES) {
    for (const s of SHOTS) {
      assert.equal(m.presets[s], m.baseDelay + m.shotCost[s],
        `${m.originalName} ${s}: preset ${m.presets[s]} != ${m.baseDelay}+${m.shotCost[s]}`);
    }
  }
});

check("HP is in the original's range 700-1200", () => {
  for (const m of MOBILES) {
    assert.ok(inRange(m.hp, RANGES.hp),
      `${m.originalName}: hp ${m.hp} outside ${RANGES.hp}`);
  }
});

check("aim bands stay within 0-180 degrees", () => {
  for (const m of MOBILES) {
    for (const s of SHOTS) {
      const b = m.aim[s];
      assert.ok(b.min >= 0 && b.max <= 180,
        `${m.originalName} ${s}: aim ${b.min}-${b.max} outside 0-180`);
    }
  }
});

check("rear-facing mobiles are flagged and carry the 130-170 band", () => {
  const rear = MOBILES.filter((m) => m.rearFacing);
  assert.ok(rear.length >= 1, "no rear-facing mobile found");
  for (const m of rear) {
    for (const s of SHOTS) {
      assert.equal(m.aim[s].min, 130, `${m.originalName} ${s}: rear aim min is not 130`);
      assert.equal(m.aim[s].max, 170, `${m.originalName} ${s}: rear aim max is not 170`);
    }
  }
});

check("non-rear-facing mobiles do not carry the 130-170 band", () => {
  for (const m of MOBILES.filter((x) => !x.rearFacing)) {
    for (const s of SHOTS) {
      assert.ok(!(m.aim[s].min === 130 && m.aim[s].max === 170),
        `${m.originalName} ${s}: carries the rear-facing band but is not flagged`);
    }
  }
});

// ---------------------------------------------------------------- items
check("items have a non-negative delay and an icon id", () => {
  for (const it of ITEMS) {
    assert.ok(Number.isInteger(it.delay) && it.delay >= 0,
      `item ${it.originalName}: bad delay ${it.delay}`);
    assert.ok(Number.isInteger(it.iconId), `item ${it.originalName}: bad iconId ${it.iconId}`);
  }
});

check("Dual costs more delay than an S1 shot (the original's tactical texture)", () => {
  const dual = ITEMS.find((it) => /dual/i.test(it.originalName || ""));
  assert.ok(dual, "Dual not found in the item table");
  assert.ok(dual.delay > 250, `Dual delay ${dual.delay} is not above an S1 shot`);
});

check("every item carries an effect and a provenance note", () => {
  for (const it of ITEMS) {
    assert.ok(it.effect && it.effect.length > 3, `item ${it.originalName}: no effect`);
    assert.ok(it.provenance, `item ${it.originalName}: no provenance`);
  }
});

// ---------------------------------------------------------------- report
const failed = checks.filter((c) => !c.ok);
for (const c of checks) {
  console.log(`${c.ok ? "ok  " : "FAIL"}  ${c.name}`);
  if (!c.ok) console.log(`        ${c.err.message.split("\n")[0]}`);
}
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);

if (failed.length) {
  console.error(`\n${failed.length} table invariant(s) violated.`);
  process.exit(1);
}
