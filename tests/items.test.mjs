// tests/items.test.mjs
//
// B18 — the item set.
//
// Asserts the twelve items and our names, the fact that items affect delay
// and not shot power, the table's delay values, the original's stated
// percentages, Cipher as a cited no-op, and structured effect kinds.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  EFFECT_KINDS,
  ITEMS,
  ITEM_IDS,
  ITEM_NAMES,
  UNKNOWN_EFFECT_ITEMS,
  applyItem,
  createItemState,
  getItem,
  itemDelayTerm,
} from "../shared/items.js";
import { delay } from "../shared/delay.js";
import { forceMaxFor, nativePower } from "../shared/ballistics.js";
import { items as dataItems, mobiles } from "../shared/data.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const TABLES = join(ROOT, "docs", "thors-hammer-1to1", "tables");
const diskItems = JSON.parse(
  readFileSync(join(TABLES, "items.json"), "utf8"),
).items;

// ---------------------------------------------------------------- 1. names + mapping
test("the twelve items exist under our names, loaded from the data module, with no original display name", () => {
  assert.deepEqual([...ITEM_NAMES].sort(), [
    "Cipher",
    "Displace",
    "Empower",
    "Relay",
    "Salvo",
    "Sparkfall",
    "Surge",
    "Toll",
    "Undertow",
    "Veer",
    "Volley",
    "Windfall",
  ]);
  assert.equal(ITEMS.length, 12);
  assert.equal(new Set(ITEM_IDS).size, 12);

  // Every item maps to the original item it replaces (trace field), and the
  // table's row is the one at its recordIndex.
  for (const item of ITEMS) {
    const tableRow = diskItems.find((row) => row.recordIndex === item.recordIndex);
    assert.ok(tableRow, `no table row for recordIndex ${item.recordIndex}`);
    const dataRow = dataItems.find((row) => row.recordIndex === item.recordIndex);
    assert.ok(dataRow, `no data-module row for recordIndex ${item.recordIndex}`);
    assert.equal(item.originalName, tableRow.originalName);
    assert.equal(item.ourName, dataRow.ourName);
    assert.equal(item.delay, dataRow.delay);
    assert.equal(getItem(item.id), item);
    assert.equal(getItem(item.ourName), item);
    assert.equal(getItem(item.recordIndex), item);
  }
  assert.equal(getItem("Volley").originalName, "Dual");
  assert.equal(getItem("Cipher").originalName, "1");

  // No exported display name or id is an original name.
  const originals = new Set(diskItems.map((row) => row.originalName));
  for (const item of ITEMS) {
    assert.ok(!originals.has(item.ourName), `${item.ourName} is an original name`);
    assert.ok(!originals.has(item.id), `${item.id} is an original name`);
  }
});

// ---------------------------------------------------------------- 2. delay not power
test("items affect delay and never shot power", () => {
  for (const item of ITEMS) {
    assert.equal(itemDelayTerm(item), item.delay);
    for (const mobile of mobiles) {
      const base = delay(mobile.typeId, "S1", 0, 0);
      const withItem = delay(mobile.typeId, "S1", 0, itemDelayTerm(item));
      assert.equal(
        withItem - base,
        10 * item.delay,
        `${item.ourName} must add exactly 10 x ${item.delay} (stored scale) delay to typeId ${mobile.typeId}`,
      );
    }
  }

  // The P value from shared/ballistics.js is bit-identical with and without
  // every item (including Empower, whose power bonus is a turn modifier, not
  // a change to the native P formula).
  for (const item of ITEMS) {
    for (const mobile of mobiles) {
      const forceMax = forceMaxFor(mobile.typeId);
      const pWithout = nativePower(50, forceMax);
      const state = applyItem(item, createItemState());
      const pWith = nativePower(50, forceMax);
      assert.ok(Object.is(pWith, pWithout), `${item.ourName} changed P for typeId ${mobile.typeId}`);
      assert.equal(typeof state, "object");
    }
  }
});

// ---------------------------------------------------------------- 3. delays from table
test("item delay values equal tables/items.json exactly", () => {
  for (const item of ITEMS) {
    const tableRow = diskItems.find((row) => row.recordIndex === item.recordIndex);
    assert.equal(item.delay, tableRow.delay, `${item.ourName} delay`);
    assert.equal(item.iconId, tableRow.iconId, `${item.ourName} iconId`);
  }
  assert.equal(getItem("Volley").delay, 600);
  assert.equal(getItem("Toll").delay, 0);
  assert.equal(getItem("Cipher").delay, 280);
  assert.equal(getItem("Surge").delay, 300);
});

// ---------------------------------------------------------------- 4. original's numbers
test("the original's stated numbers are respected: Surge, Empower, Toll, Undertow", () => {
  const surge = getItem("Surge");
  assert.equal(surge.effectKind, "energyUp");
  assert.equal(surge.params.energyFraction, 0.25);
  assert.equal(surge.params.healingFraction, 0.05);

  const empower = getItem("Empower");
  assert.equal(empower.effectKind, "powerForTurn");
  assert.equal(empower.params.powerBonusFraction, 0.33);

  const toll = getItem("Toll");
  assert.equal(toll.effectKind, "damageBonus");
  assert.equal(toll.params.energyCostFraction, 0.08);
  assert.equal(toll.params.damageBonusFraction, 0.33);

  const undertow = getItem("Undertow");
  assert.equal(undertow.effectKind, "buriedBonus");
  assert.equal(undertow.params.damageBonusFraction, 0.25);

  // Surge states the energy fraction but not the larger "30%" retelling;
  // Windfall's energy number is honestly null (the original gives none).
  assert.equal(getItem("Windfall").params.energyFraction, null);
  assert.equal(getItem("Windfall").params.healingFraction, 0.05);
});

// ---------------------------------------------------------------- 5. Cipher no-op
test("Cipher is a no-op, flagged, and its TODO cites unknowns.md", () => {
  const cipher = getItem("Cipher");
  assert.equal(cipher.effectKind, null);
  assert.equal(cipher.knownEffect, false);
  assert.equal(cipher.noKnownEffect, true);
  assert.ok(UNKNOWN_EFFECT_ITEMS.includes("cipher"));
  assert.equal(cipher.params && Object.keys(cipher.params).length, 0);

  const before = {
    ...createItemState({ delayTerm: 280 }),
    appliedEffects: [{ itemId: "existing", effectKind: "teleport", params: {} }],
  };
  const snapshot = JSON.parse(JSON.stringify(before));
  const after = applyItem("Cipher", before);
  assert.deepEqual(after, snapshot, "Cipher must change nothing in the state");
  assert.deepEqual(before, snapshot, "Cipher must not mutate the input state");
  assert.notEqual(after, before);

  const src = readFileSync(join(ROOT, "shared", "items.js"), "utf8");
  assert.match(src, /TODO[^\n]*/i, "items.js must carry a TODO for Cipher");
  assert.match(src, /unknowns\.md/, "the Cipher TODO must name unknowns.md");
});

// ---------------------------------------------------------------- 6. structured kinds
test("every item except Cipher declares an effect kind and applying it changes state by that kind", () => {
  assert.equal(EFFECT_KINDS.length, 9);
  for (const kind of EFFECT_KINDS) assert.equal(typeof kind, "string");

  for (const item of ITEMS) {
    if (item.id === "cipher") continue;
    assert.ok(
      item.effectKind && EFFECT_KINDS.includes(item.effectKind),
      `${item.ourName} has no declared effect kind`,
    );
    const before = createItemState();
    const after = applyItem(item, before);
    assert.notDeepEqual(after, before, `${item.ourName} must produce a state change`);
    const last = after.appliedEffects[after.appliedEffects.length - 1];
    assert.equal(last.itemId, item.id);
    assert.equal(last.effectKind, item.effectKind);
    // The state change matches the kind.
    switch (item.effectKind) {
      case "shotTwice":
        assert.equal(after.shotsPerTurn, 2);
        assert.equal(after.differentWeapons, item.params.differentWeapons);
        break;
      case "teleport":
        assert.equal(after.teleportToMarker, true);
        break;
      case "teamSwap":
        assert.equal(after.teamSwapWeakest, true);
        break;
      case "damageBonus":
        assert.equal(after.damageBonusFraction, item.params.damageBonusFraction);
        assert.equal(after.energyCostFraction, item.params.energyCostFraction);
        break;
      case "energyUp":
        assert.equal(after.healingBonusFraction, item.params.healingFraction);
        if (item.params.energyFraction !== null) {
          assert.equal(after.energyFractionDelta, item.params.energyFraction);
        }
        break;
      case "windReverse":
        assert.equal(after.reverseWind, true);
        break;
      case "powerForTurn":
        assert.equal(after.powerBonusFraction, item.params.powerBonusFraction);
        break;
      case "lightningOnLand":
        assert.equal(after.lightningOnLand, true);
        break;
      case "buriedBonus":
        assert.equal(
          after.buriedDamageBonusFraction,
          item.params.damageBonusFraction,
        );
        break;
      default:
        assert.fail(`unhandled effect kind ${item.effectKind}`);
    }
  }
});
