// tests/delay.test.mjs
//
// B11 — the delay economy.
//
// Asserts the formula against the authoritative mobiles table for all
// 16 x 3 rows, the perSecond exception (Carapace = 12), the shot-cost sets,
// the strict-less-than selection/exchange sort over order entries only,
// the every-tick re-sort, and the 0xffffffff consumed-turn sentinel.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CONSUMED_DELAY,
  consumeTurn,
  delay,
  sortTurnOrder,
  sortTurnOrderByDelay,
} from "../shared/delay.js";
import { mobiles } from "../shared/data.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const TABLES = join(ROOT, "docs", "thors-hammer-1to1", "tables");
const diskMobiles = JSON.parse(
  readFileSync(join(TABLES, "mobiles.json"), "utf8"),
).mobiles;
const SHOTS = ["S1", "S2", "SS"];

// ---------------------------------------------------------------- 1. formula
test("delay equals baseDelay + seconds * perSecond + shotCost + itemTerm for all 48 rows", () => {
  assert.equal(diskMobiles.length, 16);
  for (const mobile of diskMobiles) {
    for (const shot of SHOTS) {
      const zero = delay(mobile.typeId, shot);
      // B79: the stored delay is 10 x the table's displayed preset.
      assert.equal(
        zero,
        10 * mobile.presets[shot],
        `typeId ${mobile.typeId} ${shot}: delay() ${zero} != 10 x preset ${10 * mobile.presets[shot]}`,
      );
      // Reproducible by hand from baseDelay and shotCost.
      assert.equal(
        zero,
        10 * (mobile.baseDelay + mobile.shotCost[shot]),
        `typeId ${mobile.typeId} ${shot}: preset != 10 x (baseDelay + shotCost)`,
      );
      // The seconds and itemTerm terms are additive and explicit, at x10.
      assert.equal(
        delay(mobile.typeId, shot, 3, 0),
        10 * (mobile.baseDelay + 3 * mobile.perSecond + mobile.shotCost[shot]),
      );
      assert.equal(
        delay(mobile.typeId, shot, 3, 600),
        10 * (mobile.baseDelay + 3 * mobile.perSecond + mobile.shotCost[shot] + 600),
      );
    }
  }
});

// ---------------------------------------------------------------- 2. perSecond
test("one second of wait adds 10 for all mobiles and 12 for Carapace (typeId 11)", () => {
  for (const mobile of diskMobiles) {
    const wait = delay(mobile.typeId, "S1", 1, 0) - delay(mobile.typeId, "S1", 0, 0);
    if (mobile.typeId === 11) {
      assert.equal(
        mobiles.find((m) => m.typeId === 11).ourName,
        "Carapace",
      );
      assert.equal(wait, 120, "Carapace typeId 11 must add 12 (x10) per second");
    } else {
      assert.equal(wait, 100, `typeId ${mobile.typeId} must add 10 (x10) per second`);
    }
  }
  // Every non-Carapace mobile's table perSecond is 10.
  for (const mobile of diskMobiles) {
    if (mobile.typeId === 11) continue;
    assert.equal(mobile.perSecond, 10, `typeId ${mobile.typeId} perSecond`);
  }
  assert.equal(diskMobiles.find((m) => m.typeId === 11).perSecond, 12);
});

// ---------------------------------------------------------------- 3. shot costs
test("shot costs are the table's: S1 flat 250, S2 in 300/340/400/440, SS 800 or 840 on 13 and 14", () => {
  const s2Allowed = new Set([300, 340, 400, 440]);
  const ss840 = [];
  for (const mobile of diskMobiles) {
    assert.equal(mobile.shotCost.S1, 250, `typeId ${mobile.typeId} S1 is not 250`);
    assert.ok(
      s2Allowed.has(mobile.shotCost.S2),
      `typeId ${mobile.typeId} S2 ${mobile.shotCost.S2} is not one of 300/340/400/440`,
    );
    assert.ok(
      mobile.shotCost.SS === 800 || mobile.shotCost.SS === 840,
      `typeId ${mobile.typeId} SS ${mobile.shotCost.SS} is not 800 or 840`,
    );
    if (mobile.shotCost.SS === 840) ss840.push(mobile.typeId);

    // The formula's shotCost term is exactly the table's shotCost.
    for (const shot of SHOTS) {
      assert.equal(
        delay(mobile.typeId, shot) - 10 * mobile.baseDelay,
        10 * mobile.shotCost[shot],
      );
    }
  }
  assert.deepEqual(ss840.sort((a, b) => a - b), [13, 14]);
});

// ---------------------------------------------------------------- 4. sort swaps order only
test("the sort swaps order entries and never delays", () => {
  // Player slots 0,1,2,3; delays indexed by slot.
  const delaysInput = [500, 100, 300, 200];
  const order = [0, 1, 2, 3];
  const orderInput = [...order];
  const delaysSnapshot = [...delaysInput];

  // Freeze the delay array so any write to a delay cell would throw under
  // strict mode; the sort only reads it.
  const frozenDelays = Object.freeze(delaysInput);
  const returned = sortTurnOrder(order, frozenDelays);

  assert.equal(returned, order, "sort should permute and return the order array");
  assert.deepEqual(frozenDelays, delaysSnapshot, "delay array must be untouched");
  assert.notDeepEqual(order, orderInput, "order array must be permuted");
  assert.deepEqual(order, [1, 3, 2, 0], "order must be ascending by delay");
  assert.deepEqual(
    [...order].sort((a, b) => a - b),
    orderInput,
    "the order array must hold the same player slots",
  );

  // A Proxy that throws on any write proves no delay cell is written.
  let delayWrites = 0;
  const watchedDelays = new Proxy(delaysInput, {
    set() {
      delayWrites += 1;
      throw new Error("sort wrote to the delay array");
    },
  });
  sortTurnOrder(order, watchedDelays);
  assert.equal(delayWrites, 0, "no delay cell may be written by the sort");
  assert.equal(sortTurnOrderByDelay, sortTurnOrder);
});

// ---------------------------------------------------------------- 5. equal delays never swap
test("the comparison is strictly less-than: equal delays keep their relative order", () => {
  // Two equal delays already in order do not swap.
  const orderA = [0, 1, 2];
  sortTurnOrder(orderA, [100, 100, 200]);
  assert.deepEqual(orderA, [0, 1, 2]);

  // A later equal entry must not move ahead of an earlier one.
  const orderB = [0, 1, 2];
  sortTurnOrder(orderB, [200, 100, 100]);
  assert.deepEqual(orderB, [1, 2, 0]);
  assert.ok(
    orderB.indexOf(1) < orderB.indexOf(2),
    "the later equal delay (slot 2) must stay behind slot 1",
  );

  // A fixture where the only difference is equality: strict < never swaps.
  const orderC = [0, 1];
  sortTurnOrder(orderC, [400, 400]);
  assert.deepEqual(orderC, [0, 1]);

  // And an explicit less-than still swaps.
  const orderD = [0, 1];
  sortTurnOrder(orderD, [400, 399]);
  assert.deepEqual(orderD, [1, 0]);
});

// ---------------------------------------------------------------- 6. every tick
test("the order is re-sorted every tick, not once per turn", () => {
  const order = [0, 1, 2];
  const delays = [1000, 900, 800];
  const snapshots = [];

  // Drive the tick loop: the sort runs every tick with no turn boundary.
  const tick = () => {
    sortTurnOrder(order, delays);
    snapshots.push([...order]);
  };

  tick();
  assert.deepEqual(snapshots[0], [2, 1, 0]);
  tick();
  assert.deepEqual(snapshots[1], [2, 1, 0]);

  // Mid-turn: player 0's accumulated delay changes (e.g. a cheap shot).
  // The very next tick must re-sort — no turn boundary is awaited.
  delays[0] = 100;
  tick();
  assert.deepEqual(snapshots[2], [0, 2, 1]);
  assert.notDeepEqual(snapshots[2], snapshots[1]);

  // Another mid-turn change is picked up on the next tick too.
  delays[1] = 50;
  tick();
  assert.deepEqual(snapshots[3], [1, 0, 2]);
});

// ---------------------------------------------------------------- 7. consumed sentinel
test("a consumed turn writes 0xffffffff and the sort treats it as last", () => {
  assert.equal(CONSUMED_DELAY, 0xffffffff);
  const delays = [700, 500, 300];
  const order = [0, 1, 2];

  sortTurnOrder(order, delays);
  assert.deepEqual(order, [2, 1, 0]);

  // Consume player slot 2's turn: the cell becomes 0xffffffff.
  const written = consumeTurn(delays, 2);
  assert.equal(written, 0xffffffff);
  assert.equal(delays[2], 0xffffffff, "consumeTurn must write 0xffffffff");

  sortTurnOrder(order, delays);
  assert.equal(order[order.length - 1], 2, "consumed player must sort last");
  assert.deepEqual(order, [1, 0, 2]);

  // Even behind a very large finite delay, the sentinel is treated as last.
  const huge = [0xfffffffe, 0xffffffff, 1];
  const orderHuge = [1, 0, 2];
  sortTurnOrder(orderHuge, huge);
  assert.deepEqual(orderHuge, [2, 0, 1]);
});
