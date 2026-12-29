// tests/b79-firing-charges-the-shooters-delay.test.mjs — B79.
//
// Firing ADDS the shot's delay to the shooter's accumulated delay so the
// shooter falls down the ascending turn order; the cell is the spec's
// 10 x (base + wholeSeconds * perSecond + shotCost + itemTerm) formula; the
// turn order re-sorts every tick and previews a pending shot.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { GameServer } from "../server/server.js";
import { Room } from "../server/room.js";
import { createMessage } from "../shared/protocol.js";
import {
  CONSUMED_DELAY,
  DELAY_SCALE,
  addDelay,
  consumeTurn,
  delay,
  delayIncrement,
  sortTurnOrder,
} from "../shared/delay.js";
import { sortTurnOrderWithPreview, TICK_HZ } from "../shared/turn.js";
import { mobiles } from "../shared/data.js";

function startMatch() {
  const game = new GameServer();
  game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
  game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 })); // Bastion 520
  game.receive("c2", createMessage("room:tankSelect", { typeId: 5 })); // Sweep 480
  game.receive("c1", createMessage("room:ready", { ready: true }));
  const out = game.handleIntent("c2", createMessage("room:ready", { ready: true }));
  assert.ok(out.find((m) => m.type === "turn:state"), "match started");
  return game;
}
function fire(game, clientId, typeId, shot = "S1") {
  return game.handleIntent(
    clientId,
    createMessage("turn:shot", { typeId, shot, angle: 45, power: 60, itemId: null }),
  );
}

test("B79.1/7 firing adds the shot's cost to the shooter's delay so the shooter falls down the ascending order", () => {
  const game = startMatch();
  assert.deepEqual(game.room.delays, [5200, 4800], "stored cells are 10x the base delay");
  assert.equal(game.activeSlot(), 1, "the lowest delay (Sweep) acts first");
  const before = game.room.delays[1];
  fire(game, "c2", 5, "S1");
  const after = game.room.delays[1];
  assert.ok(after > before, `firing must raise the shooter's delay (${before} -> ${after})`);
  assert.equal(after - before, DELAY_SCALE * 250, "the delta is 10 x the table's S1 cost");
  assert.equal(after - before, delayIncrement(5, "S1", 0, 0));
  assert.equal(game.activeSlot(), 0, "the other player is now next in the order");
  // The stored cell equals the spec formula after the first shot: 10 x (base + shotCost).
  assert.equal(after, delay(5, "S1", 0, 0));
  assert.equal(delay(5, "S1", 0, 0), 10 * (480 + 250));
  // And the other player's shot raises their cell too.
  fire(game, "c1", 0, "S1");
  assert.equal(game.room.delays[0], delay(0, "S1", 0, 0));
  assert.equal(game.activeSlot(), 1, "the turn alternates");
});

test("B79.2 the formula has the x10 scale and the whole-second timer term", () => {
  assert.equal(DELAY_SCALE, 10);
  for (const mobile of mobiles) {
    for (const shot of ["S1", "S2", "SS"]) {
      assert.equal(
        delay(mobile.typeId, shot, 0, 0),
        10 * (mobile.baseDelay + mobile.shotCost[shot]),
      );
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
  // The live path reads the turn clock: 2 whole seconds elapsed adds
  // 10 x (2 x perSecond) to the cost.
  const game = startMatch();
  game.room.windowTick = 2 * TICK_HZ + 5;
  const before = game.room.delays[1];
  fire(game, "c2", 5, "S1");
  const delta = game.room.delays[1] - before;
  assert.equal(delta, delayIncrement(5, "S1", 2, 0));
  assert.equal(delta, 10 * (2 * 10 + 250), "whole seconds only (trunc of 45/20 = 2)");
});

test("B79.3 the mobiles table baseDelay matches the spec's 480-550 range and the reconciliation is recorded", () => {
  for (const mobile of mobiles) {
    assert.ok(mobile.baseDelay >= 480 && mobile.baseDelay <= 550, `baseDelay ${mobile.baseDelay}`);
  }
  const spec = readFileSync(join(import.meta.dirname, "..", "docs", "thors-hammer-1to1", "spec.md"), "utf8");
  assert.match(spec, /Table base reconciliation \(B79\)/);
  assert.match(spec, /baseDelay.*480-550/);
  assert.match(spec, /stored delay cell is 10 x/i);
});

test("B79.4 a consumed turn writes the 0xffffffff sentinel and it sorts last", () => {
  const room = new Room();
  room.join({ id: "a" });
  room.join({ id: "b" });
  room.setDelay("a", 7300);
  room.setDelay("b", 7700);
  room.tick();
  assert.deepEqual(room.order, [0, 1]);
  const written = room.consumePlayerTurn("a");
  assert.equal(written, CONSUMED_DELAY);
  assert.equal(room.delays[0], 0xffffffff, "the consumed cell holds the sentinel");
  assert.equal(room.delays[1], 7700, "the other cell is untouched");
  room.consumePlayerTurn("b"); // both taken -> new round clears the per-round flag
  const delays = [5000, 0xffffffff];
  const order = [1, 0];
  sortTurnOrder(order, delays);
  assert.deepEqual(order, [0, 1], "the sentinel sorts behind every finite delay");
  // A player who fired once is consumed for the round: they cannot act twice.
  const game = startMatch();
  const first = game.activeSlot();
  fire(game, first === 0 ? "c1" : "c2", first === 0 ? 0 : 5, "S1");
  assert.notEqual(game.activeSlot(), first, "a consumed player does not act twice");
});

test("B79.5/6 the order is re-sorted every tick and the pending shot is previewed then removed", () => {
  const order = [0, 1];
  const delays = [5000, 6000];
  assert.deepEqual(sortTurnOrder(order, delays), [0, 1]);
  delays[1] = 4000;
  sortTurnOrder(order, delays); // next tick picks the change up
  assert.deepEqual(order, [1, 0], "re-sorted every tick, not once per turn");

  // Preview: pending delay is added to the local cell before the sort and
  // removed after (only when roomExists + both guards are set).
  const previewOrder = [0, 1];
  const previewDelays = [5000, 6000];
  sortTurnOrderWithPreview(previewOrder, previewDelays, {
    roomExists: true,
    guardA: true,
    guardB: true,
    localSlot: 0,
    pendingDelay: 2500,
  });
  assert.deepEqual(previewOrder, [1, 0], "the pending shot previews the shooter falling behind");
  assert.deepEqual(previewDelays, [5000, 6000], "the pending delay is removed after the sort");
});
