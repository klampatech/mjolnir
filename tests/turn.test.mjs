// tests/turn.test.mjs
//
// B20 — the room and the turn loop.
//
// Asserts 8 players and a refused ninth, the five room features, item lock as
// a room toggle (not weather), the 400-tick/20s turn window and warning at
// tick 400, the server-owned turn counter ignoring a client value, the
// 10-turn notice, and the per-tick re-sort preserving delays and ties.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  MATCH_TURN_LIMIT,
  TICK_HZ,
  TICKS_PER_SECOND,
  TURN_NOTICE_TURNS,
  TURN_WINDOW_SECONDS,
  TURN_WINDOW_TICKS,
  isTimeWarningTick,
  isTurnsRemainingNotice,
  sortTurnOrderWithPreview,
  turnWindowSeconds,
  turnsRemaining,
} from "../shared/turn.js";
import { MAX_PLAYERS, Room, RoomError } from "../server/room.js";
import { GameServer } from "../server/server.js";
import { PROTOCOL_VERSION, createMessage, encodeMessage } from "../shared/protocol.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

// ---------------------------------------------------------------- 1. 8 players
test("the room holds up to 8 players and refuses a ninth with a named error, unchanged", () => {
  assert.equal(MAX_PLAYERS, 8);
  const room = new Room();
  for (let i = 0; i < 8; i += 1) {
    const player = room.join({ id: `p${i}`, displayName: `Player ${i}` });
    assert.equal(player.slot, i);
  }
  assert.equal(room.players.length, 8);

  const before = room.snapshot();
  const beforeJson = JSON.stringify(before);
  assert.throws(
    () => room.join({ id: "p8", displayName: "Ninth" }),
    (err) => {
      assert.ok(err instanceof RoomError);
      assert.equal(err.name, "RoomError");
      assert.equal(err.code, "ROOM_FULL");
      return true;
    },
  );
  assert.deepEqual(room.snapshot(), before, "the rejected ninth must leave the room unchanged");
  assert.equal(JSON.stringify(room.snapshot()), beforeJson);
  assert.equal(room.players.length, 8);
});

// ---------------------------------------------------------------- 2. room features
test("teams, tank select, team change, ready and item lock are room operations with effects", () => {
  const room = new Room();
  const p1 = room.join({ id: "p1", team: "cinder" });
  const p2 = room.join({ id: "p2", team: "tide" });
  assert.equal(p1.team, "cinder");
  assert.equal(p2.team, "tide");
  assert.deepEqual(room.teams, { cinder: ["p1"], tide: ["p2"] });

  // Tank select.
  room.selectTank("p1", 2);
  assert.equal(room.player("p1").typeId, 2);
  room.setTank("p2", 15);
  assert.equal(room.player("p2").typeId, 15);
  assert.throws(() => room.selectTank("p1", 99), RoomError);

  // Team change moves the player between team lists.
  room.changeTeam("p1", "tide");
  assert.equal(room.player("p1").team, "tide");
  assert.deepEqual(room.teams.cinder, []);
  assert.deepEqual([...room.teams.tide].sort(), ["p1", "p2"]);
  room.setTeam("p1", "cinder");
  assert.deepEqual(room.teams, { cinder: ["p1"], tide: ["p2"] });

  // Ready is per-player and independently settable.
  assert.equal(room.player("p1").ready, false);
  assert.equal(room.player("p2").ready, false);
  room.setReady("p1", true);
  assert.equal(room.player("p1").ready, true);
  assert.equal(room.player("p2").ready, false);
  room.setReady("p2", true);
  room.setReady("p1", false);
  assert.equal(room.player("p1").ready, false);
  assert.equal(room.player("p2").ready, true);
  assert.equal(room.ready, false);

  // Item lock toggles the room flag.
  assert.equal(room.itemLocked, false);
  room.setItemLock(true);
  assert.equal(room.itemLocked, true);
  room.toggleItemLock();
  assert.equal(room.itemLocked, false);
  room.toggleItemLock();
  assert.equal(room.itemLocked, true);
});

// ---------------------------------------------------------------- 3. item lock not weather
test("item lock is a match-setup toggle and does not consult or change weather", () => {
  const room = new Room();
  room.join({ id: "p1" });
  room.activeWeather = "beacon";
  const weatherBefore = room.activeWeather;

  room.setItemLock(true);
  assert.equal(room.itemLocked, true);
  assert.equal(room.activeWeather, weatherBefore, "item lock must not change active weather");
  assert.equal(room.snapshot().itemLocked, true);
  assert.equal(room.snapshot().activeWeather, weatherBefore);

  room.toggleItemLock();
  assert.equal(room.itemLocked, false);
  assert.equal(room.activeWeather, weatherBefore);

  // The room never imports/consults the weather module.
  for (const file of ["server/room.js", "shared/turn.js"]) {
    const src = readFileSync(join(ROOT, file), "utf8");
    assert.ok(
      !/from\s+["'][^"']*weather\.js["']/.test(src),
      `${file} must not import the weather module`,
    );
    assert.ok(!/WEATHER_EFFECTS|enabledEffects|weatherEffect|unknowns\.md\s*U2/.test(src.replace(/\/\/.*$/gm, "")), `${file} must not consult weather effects`);
  }
});

// ---------------------------------------------------------------- 4. turn window
test("the turn window is 400 ticks = 20 s and the warning fires exactly at tick 400", () => {
  assert.equal(TICK_HZ, 20);
  assert.equal(TICKS_PER_SECOND, 20);
  assert.equal(TURN_WINDOW_TICKS, 400);
  assert.equal(TURN_WINDOW_SECONDS, 20);
  assert.equal(turnWindowSeconds(TURN_WINDOW_TICKS), 20);
  assert.equal(turnWindowSeconds(TURN_WINDOW_TICKS / TICK_HZ), 1);

  assert.equal(isTimeWarningTick(399), false);
  assert.equal(isTimeWarningTick(400), true);
  assert.equal(isTimeWarningTick(401), false);

  const room = new Room();
  room.join({ id: "p1" });
  for (let i = 0; i < 399; i += 1) {
    const result = room.tick();
    assert.equal(result.warning, false);
  }
  assert.equal(room.turnWarning, false);
  assert.equal(room.events.filter((e) => e.type === "turn-warning").length, 0);

  const warningTick = room.tick(); // tick 400
  assert.equal(warningTick.warning, true);
  assert.equal(room.turnWarning, true);
  assert.deepEqual(room.events, [{ type: "turn-warning", tick: 400 }]);
  const after = room.tick(); // tick 401
  assert.equal(after.warning, false);
  // Explicit expiry path; no timeout penalty is invented (unknowns.md U6).
  assert.equal(room.turnExpired, true);
});

// ---------------------------------------------------------------- 5. server turn counter
test("the turn counter comes from the server; a client-supplied counter in an inbound message is ignored", () => {
  const server = new GameServer();
  assert.equal(server.room.turn, 0);

  // A valid join with a smuggled turn/hp/delay/order field: those extras are
  // not part of the protocol message and are stripped/ignored.
  const rawJoin = JSON.stringify({
    version: PROTOCOL_VERSION,
    type: "room:join",
    roomId: "r1",
    displayName: "Client One",
    turn: 999,
    hp: 1,
    delay: 1,
    order: [9, 9, 9],
  });
  const joined = server.receive("c1", rawJoin);
  assert.equal(joined.type, "room:join");
  assert.equal(server.room.turn, 0, "join with client turn 999 must not change the turn");

  server.receive(
    "c2",
    encodeMessage(createMessage("room:join", { roomId: "r1", displayName: "Client Two" })),
  );

  const rawShot = JSON.stringify({
    version: PROTOCOL_VERSION,
    type: "turn:shot",
    typeId: 0,
    shot: "S1",
    angle: 30,
    power: 100,
    itemId: null,
    turn: 999,
  });
  const shotResult = server.receive("c1", rawShot);
  assert.equal(shotResult.accepted, true);
  assert.equal(server.room.turn, 0, "a client turn counter must be ignored");
  assert.equal(server.room.lastShotIntent.turn, undefined);

  // Only the server's own state advances the counter.
  assert.equal(server.advanceTurn(), 1);
  assert.equal(server.room.turn, 1);
  assert.equal(server.advanceTurn(), 2);
  assert.equal(server.room.turn, 2);

  // Another inbound message with a different counter changes nothing.
  server.receive("c2", rawShot);
  assert.equal(server.room.turn, 2);
  assert.equal(server.room.lastShotIntent.turn, undefined);
});

// ---------------------------------------------------------------- 6. notice 10 turns before
test("the turns-remaining notice is raised at limit minus 10, not at limit minus 9", () => {
  assert.equal(TURN_NOTICE_TURNS, 10);
  const limit = MATCH_TURN_LIMIT;
  assert.equal(limit, 28);
  const room = new Room({ turnLimit: limit });

  assert.equal(turnsRemaining(limit - 10, limit), 10);
  assert.equal(isTurnsRemainingNotice(limit - 10, limit), true);
  assert.equal(isTurnsRemainingNotice(limit - 9, limit), false);
  assert.equal(isTurnsRemainingNotice(limit - 11, limit), false);

  room.join({ id: "p1" });
  assert.equal(room.turnsRemainingNotice(limit - 10), true);
  assert.equal(room.turnsRemainingNotice(limit - 9), false);

  for (let i = 0; i < limit - 10; i += 1) room.advanceTurn();
  assert.equal(room.turn, limit - 10);
  assert.equal(room.turnsRemaining(), 10);
  assert.equal(room.turnsRemainingNotice(), true);

  room.advanceTurn();
  assert.equal(room.turn, limit - 9);
  assert.equal(room.turnsRemaining(), 9);
  assert.equal(room.turnsRemainingNotice(), false);
});

// ---------------------------------------------------------------- 7. per-tick re-sort
test("the turn order is re-sorted every tick; delays untouched and equal delays keep order", () => {
  const room = new Room();
  room.join({ id: "a" }); // slot 0
  room.join({ id: "b" }); // slot 1
  room.join({ id: "c" }); // slot 2
  room.setDelay("a", 500);
  room.setDelay("b", 100);
  room.setDelay("c", 300);
  const delaysBefore = [...room.delays];

  room.tick();
  assert.deepEqual(room.order, [1, 2, 0], "order sorted ascending by delay");
  assert.deepEqual(room.delays, delaysBefore, "the sort must not change delay values");

  // Change one player's delay mid-turn: the NEXT tick permutes the order.
  const orderBefore = [...room.order];
  room.setDelay("a", 50);
  const delaysMid = [...room.delays];
  room.tick();
  assert.notDeepEqual(room.order, orderBefore, "next tick must re-sort");
  assert.deepEqual(room.order, [0, 1, 2]);
  assert.deepEqual(room.delays, delaysMid, "delay values untouched by the sort");

  // Equal delays keep their existing relative order.
  const tieRoom = new Room();
  tieRoom.join({ id: "x" }); // slot 0
  tieRoom.join({ id: "y" }); // slot 1
  tieRoom.join({ id: "z" }); // slot 2
  tieRoom.setDelay("x", 300);
  tieRoom.setDelay("y", 100);
  tieRoom.setDelay("z", 100);
  tieRoom.tick();
  assert.deepEqual(tieRoom.order, [1, 2, 0]);
  assert.ok(tieRoom.order.indexOf(1) < tieRoom.order.indexOf(2));
});

// ---------------------------------------------------------------- preview (U8)
test("the pending-shot preview only applies when the room exists and both guarded flags are set", () => {
  const make = () => ({ order: [0, 1, 2], delays: [500, 300, 200] });

  const noRoom = make();
  sortTurnOrderWithPreview(noRoom.order, noRoom.delays, {
    roomExists: false,
    guardA: true,
    guardB: true,
    localSlot: 0,
    pendingDelay: -400,
  });
  assert.deepEqual(noRoom.order, [2, 1, 0], "no room => no preview");

  const oneFlag = make();
  sortTurnOrderWithPreview(oneFlag.order, oneFlag.delays, {
    roomExists: true,
    guardA: true,
    guardB: false,
    localSlot: 0,
    pendingDelay: -400,
  });
  assert.deepEqual(oneFlag.order, [2, 1, 0], "both flags are required");

  const preview = make();
  const originalDelays = [...preview.delays];
  sortTurnOrderWithPreview(preview.order, preview.delays, {
    roomExists: true,
    guardA: true,
    guardB: true,
    localSlot: 0,
    pendingDelay: -400,
  });
  assert.deepEqual(preview.order, [0, 2, 1], "preview places slot 0 by its pending shot");
  assert.deepEqual(preview.delays, originalDelays, "preview removes the pending delay after sorting");

  // Room wires the same flags.
  const room = new Room();
  room.join({ id: "a" });
  room.join({ id: "b" });
  room.setDelay("a", 500);
  room.setDelay("b", 300);
  room.setPendingShot("a", -400);
  room.setPreviewGuards(false, false);
  room.tick();
  assert.deepEqual(room.order, [1, 0], "guards off => no preview");
  room.setPreviewGuards(true, true);
  room.tick();
  assert.deepEqual(room.order, [0, 1], "guards on => preview places pending shot first");
  assert.deepEqual(room.delays, [500, 300], "delay values restored after preview tick");
});

test("a player who leaves is released, and the room can be ready again", () => {
  // A disconnected player used to stay in the room forever: the socket was
  // dropped but the player record stayed, so the room could never be
  // "everyone ready" and no match could ever start.
  const room = new Room();
  room.join({ id: "p1" });
  room.join({ id: "p2" });
  room.join({ id: "p3" });
  room.setReady("p1", true);
  assert.equal(room.ready, false, "not everyone is ready yet");

  const gone = room.leave("p2");
  assert.equal(gone.id, "p2");
  assert.equal(room.players.length, 2, "the departed player is out of the roster");
  assert.deepEqual(room.teams.cinder, ["p1", "p3"], "the departed player is out of the team");
  assert.deepEqual(room.order, [0, 1], "the turn order is re-indexed");
  assert.deepEqual(
    room.players.map((p) => p.slot),
    [0, 1],
    "the slots above the gap move down one",
  );

  room.setReady("p1", true);
  room.setReady("p3", true);
  assert.equal(room.ready, true, "the room can be ready again after a departure");

  assert.equal(room.leave("nobody"), null, "leaving is a no-op for a stranger");
});
