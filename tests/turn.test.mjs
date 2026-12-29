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
import { spawn } from "node:child_process";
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
import {
  MAX_DELAY_CELL,
  deductDelay,
  isValidDelayCell,
  shotDelayCost,
} from "../shared/delay.js";
import { mobiles } from "../shared/data.js";
import { createHud } from "../client/ui/hud.js";
import { MAX_PLAYERS, Room, RoomError } from "../server/room.js";
import { GameServer, createHostServer } from "../server/server.js";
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

// ---------------------------------------------------------------- B44 — delay must not underflow
function startTwoPlayerMatch() {
  const game = new GameServer();
  game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
  game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 })); // baseDelay 520
  game.receive("c2", createMessage("room:tankSelect", { typeId: 5 })); // baseDelay 480
  game.receive("c1", createMessage("room:ready", { ready: true }));
  game.handleIntent("c2", createMessage("room:ready", { ready: true }));
  return game;
}

function fireShot(game, clientId, shot = "S1") {
  const player = game.room.player(clientId);
  return game.handleIntent(
    clientId,
    createMessage("turn:shot", {
      typeId: player.typeId,
      shot,
      angle: 45,
      power: 60,
      itemId: null,
    }),
  );
}

function assertValidDelayCell(value, label) {
  assert.equal(Number.isInteger(value), true, `${label}: integer (${value})`);
  assert.ok(value >= 0 && value < 2 ** 32, `${label}: in [0, 2^32) (${value})`);
}

test("B44: a shot whose cost exceeds the cell leaves the delay at 0, never 4294967295 or -1", () => {
  // Pure arithmetic: saturating subtraction, no 32-bit wrap.
  const over = [100];
  assert.equal(deductDelay(over, 0, 250), 0);
  assert.equal(over[0], 0);

  const base = [480];
  assert.equal(deductDelay(base, 0, shotDelayCost(5, "S1")), 230);
  assert.equal(deductDelay(base, 0, shotDelayCost(5, "SS")), 0);
  assert.equal(deductDelay([0], 0, 250), 0);

  const max = [MAX_DELAY_CELL];
  assert.equal(deductDelay(max, 0, 0), MAX_DELAY_CELL);
  assert.equal(deductDelay(max, 0, 1), MAX_DELAY_CELL - 1);

  // The shot cost stays the table's rule — not changed to make a test pass.
  for (const mobile of mobiles) {
    for (const shot of ["S1", "S2", "SS"]) {
      assert.equal(shotDelayCost(mobile.typeId, shot), mobile.shotCost[shot]);
    }
  }
  assert.equal(shotDelayCost(5, "S1"), 250);

  // The live path: slot 1 (Boomer, 480 cells) fires SS (cost 800) -> 0.
  const game = startTwoPlayerMatch();
  assert.equal(game.room.delays[1], 480);
  assert.equal(game.activeSlot(), 1);
  fireShot(game, "c2", "SS");
  assert.equal(game.room.delays[1], 0);
  assert.notEqual(game.room.delays[1], 0xffffffff);
  assert.notEqual(game.room.delays[1], -1);
  const state = game.stateMessage();
  assert.equal(state.players.find((p) => p.slot === 1).delay, 0);
  assert.ok(!state.players.some((p) => p.delay === 0xffffffff || p.delay < 0));
});

test("B44: every delay cell is a non-negative integer below 2^32 at every point in the turn queue", () => {
  const game = startTwoPlayerMatch();
  const check = (label) => {
    for (const [slot, value] of game.room.delays.entries()) {
      assertValidDelayCell(value, `${label}: room slot ${slot}`);
    }
    const state = game.stateMessage();
    assert.equal(state.players.length, 2);
    for (const player of state.players) {
      assertValidDelayCell(player.delay, `${label}: state slot ${player.slot}`);
    }
    assert.deepEqual(
      [...game.room.order].sort((a, b) => a - b),
      [0, 1],
      `${label}: the order holds both slots`,
    );
  };

  check("match start");
  const shots = ["SS", "S1", "S2", "S1", "SS", "SS", "S2", "S1"];
  for (let i = 0; i < 14; i += 1) {
    const activeSlot = game.activeSlot();
    const clientId = activeSlot === 0 ? "c1" : "c2";
    fireShot(game, clientId, shots[i % shots.length]);
    check(`after shot ${i + 1}`);
  }

  // A huge negative pending-shot preview is clamped too and never mutates
  // the real cells into an invalid value.
  game.room.setPreviewGuards(true, true);
  game.room.setPendingShot("c1", -1e9);
  const delaysBeforePreview = [...game.room.delays];
  game.room.tick();
  check("after huge negative preview tick");
  assert.deepEqual(game.room.delays, delaysBeforePreview);
  game.room.setPendingShot(null);

  // Invalid cells are rejected at the boundaries rather than wrapping.
  assert.throws(() => deductDelay([-1], 0, 0), RangeError);
  assert.throws(() => deductDelay([2 ** 32], 0, 0), RangeError);
  assert.throws(() => deductDelay([10], 0, -1), RangeError);
  assert.equal(isValidDelayCell(-1), false);
  assert.equal(isValidDelayCell(2 ** 32), false);
  assert.equal(isValidDelayCell(0), true);
  const room = new Room();
  room.join({ id: "a" });
  assert.throws(() => room.setDelay("a", -1), RoomError);
  assert.throws(() => room.setDelay("a", 2 ** 32), RoomError);
});

test("B44: the lower delay fires first and a player at 0 cells does not starve", () => {
  const game = startTwoPlayerMatch();
  // Slot 0 joins first with 520; slot 1 is Boomer with 480. Differing cells.
  assert.deepEqual(game.room.delays, [520, 480]);
  assert.equal(game.activeSlot(), 1);

  const room = new Room();
  room.join({ id: "a" });
  room.join({ id: "b" });
  room.setDelay("a", 300);
  room.setDelay("b", 100);
  room.tick();
  assert.deepEqual(room.order, [1, 0], "the lower cell fires first");

  // Drive the live match: the first actor spends 250 from 480 and saturates
  // to 0; the other player still gets their turn, and the 0-cell player is
  // not marked consumed forever — it comes back first next round.
  const activeSequence = [];
  for (let i = 0; i < 8; i += 1) {
    const slot = game.activeSlot();
    activeSequence.push(slot);
    fireShot(game, slot === 0 ? "c1" : "c2", "S1");
    for (const value of game.room.delays) assertValidDelayCell(value, `turn ${i + 1}`);
  }
  assert.ok(activeSequence.includes(0), "slot 0 gets turns");
  assert.ok(activeSequence.includes(1), "slot 1 gets turns");
  assert.equal(game.room.delays[1], 0, "slot 1 saturated at 0");
  assert.ok(
    activeSequence.slice(2).includes(1),
    "a player at 0 cells still takes turns (does not starve)",
  );
  assert.notEqual(activeSequence[0], activeSequence[1], "the two players alternate");

  // A pure 0-cell tie: the 0 is first, never sorted behind as a sentinel.
  const zeroRoom = new Room();
  zeroRoom.join({ id: "a" });
  zeroRoom.join({ id: "b" });
  zeroRoom.setDelay("a", 50);
  zeroRoom.setDelay("b", 0);
  zeroRoom.tick();
  assert.deepEqual(zeroRoom.order, [1, 0]);
});

function fakeDoc() {
  return {
    createElement(tag) {
      return {
        tagName: String(tag).toUpperCase(),
        id: "",
        textContent: "",
        attributes: {},
        children: [],
        listeners: {},
        style: {},
        hidden: false,
        setAttribute(name, value) {
          this.attributes[name] = String(value);
          if (name === "id") this.id = String(value);
        },
        getAttribute(name) {
          return this.attributes[name];
        },
        addEventListener(type, fn) {
          if (!this.listeners[type]) this.listeners[type] = [];
          this.listeners[type].push(fn);
        },
        appendChild(child) {
          this.children.push(child);
          return child;
        },
        replaceChildren() {
          this.children.length = 0;
        },
      };
    },
  };
}

function allTestNodes(node, out = []) {
  out.push(node);
  for (const child of node.children || []) allTestNodes(child, out);
  return out;
}

function findTestNode(root, name, value) {
  return allTestNodes(root).find((n) => n.attributes?.[name] === value);
}

test("B44: the HUD renders the server's delay verbatim and computes none of its own", () => {
  const game = startTwoPlayerMatch();
  fireShot(game, "c2", "S1"); // slot 1: 480 - 250 = 230; slot 0 is now active
  const state = game.stateMessage();
  const active = state.players.find((p) => p.slot === state.activeSlot);
  assert.equal(state.activeSlot, 0);
  assert.equal(active.delay, 520);
  assert.equal(state.players.find((p) => p.slot === 1).delay, 230);

  const renderHudFromServerState = (serverState) => {
    const activePlayer = serverState.players.find(
      (p) => p.slot === serverState.activeSlot,
    );
    const hud = createHud({
      mobile: activePlayer.typeId,
      shot: "S1",
      angle: 45,
      tick: 0,
      turn: serverState.turn,
      delay: activePlayer.delay,
      players: serverState.players,
      activeSlot: serverState.activeSlot,
      source: "server",
    });
    return hud.render(fakeDoc());
  };

  const root = renderHudFromServerState(state);
  const readout = findTestNode(root, "data-element", "delayReadout");
  assert.equal(readout.textContent, String(active.delay));
  assert.equal(readout.attributes["data-delay"], String(active.delay));
  const rosterRows = allTestNodes(root).filter(
    (n) => n.attributes?.["data-role"] === "roster-player",
  );
  assert.equal(rosterRows.length, 2);
  for (const row of rosterRows) {
    const player = state.players.find(
      (p) => String(p.slot) === row.attributes["data-player-slot"],
    );
    assert.ok(player);
    assert.equal(row.attributes["data-delay"], String(player.delay));
  }

  // A second server state renders a different value verbatim — bound, not
  // computed. (slot 0 fires: 520 - 250 = 270; slot 1's 230 is now active)
  fireShot(game, "c1", "S1");
  const state2 = game.stateMessage();
  const active2 = state2.players.find((p) => p.slot === state2.activeSlot);
  assert.equal(active2.delay, 230);
  const root2 = renderHudFromServerState(state2);
  const readout2 = findTestNode(root2, "data-element", "delayReadout");
  assert.equal(readout2.textContent, "230");
  assert.equal(readout2.attributes["data-delay"], "230");

  // The client delay display does no arithmetic of its own.
  const hudSrc = readFileSync(join(ROOT, "client", "ui", "hud.js"), "utf8");
  const bootSrc = readFileSync(join(ROOT, "client", "boot.js"), "utf8");
  assert.ok(!hudSrc.includes("shared/delay.js"), "hud must not import the delay module");
  assert.ok(!hudSrc.includes("shotCost"), "hud must not read shot costs");
  assert.ok(!hudSrc.includes("deductDelay"), "hud must not deduct delays");
  assert.ok(!hudSrc.includes("0xffffffff"), "hud must not know the sentinel");
  assert.match(
    bootSrc,
    /delay:\s*active\?\.delay\s*\?\?\s*0/,
    "boot binds the active player's server delay verbatim",
  );
});

// ---------------------------------------------------------------- B44 browser
const B44_PROBE = join(ROOT, "tests", "browser", "b44_probe.py");
const SERVE = join(ROOT, "scripts", "serve.mjs");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVE, "--port", "0"], {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill("SIGTERM");
      } catch {
        /* already gone */
      }
      reject(new Error(`timed out starting serve.mjs\n${out}\n${err}`));
    }, 8000);
    child.stdout.on("data", (chunk) => {
      out += chunk.toString();
      const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
      if (m && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ child, port: Number(m[1]), base: `http://127.0.0.1:${m[1]}` });
      }
    });
    child.stderr.on("data", (chunk) => {
      err += chunk.toString();
    });
    child.on("error", (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(e);
    });
    child.on("exit", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`serve.mjs exited (${code ?? signal})\n${err}`));
    });
  });
}

async function stopStaticServer(server) {
  const { child } = server;
  if (child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  try {
    child.kill("SIGTERM");
  } catch {
    /* already gone */
  }
  await Promise.race([exited, sleep(2000)]);
  if (child.exitCode === null) {
    try {
      child.kill("SIGKILL");
    } catch {
      /* already gone */
    }
  }
}

async function startGameServer() {
  const server = createHostServer({ host: "127.0.0.1", port: 0, turnClock: false });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return server;
}

async function stopGameServer(server) {
  await new Promise((resolve) => {
    server.closeAllConnections?.();
    server.close(() => resolve());
  });
}

function runProbe(args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", args, {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill("SIGKILL");
      } catch {
        /* already gone */
      }
      reject(new Error(`b44 browser probe timed out\n${stdout}\n${stderr}`));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on("exit", (status) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

test("B44: a real browser plays shots and the HUD's delay is sane after every turn, zero console errors", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([B44_PROBE, url], 45000);
    assert.equal(
      probe.status,
      0,
      `b44 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const line = probe.stdout.trim().split("\n").filter(Boolean).pop();
    let report;
    try {
      report = JSON.parse(line);
    } catch {
      assert.fail(`b44 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
    }
    assert.equal(report.steps.length, 3, "the probe played three real shots");

    for (const step of report.steps) {
      const state = step.state_after;
      assert.ok(state, `shot ${step.shot}: server state after the turn`);
      assert.ok(state.turn >= step.shot);
      const active = state.players.find((p) => p.slot === state.activeSlot);
      assert.ok(active, `shot ${step.shot}: active player on the wire`);

      for (const player of state.players) {
        assertValidDelayCell(player.delay, `shot ${step.shot}: wire slot ${player.slot}`);
        assert.notEqual(
          player.delay,
          0xffffffff,
          `shot ${step.shot}: no wrapped cell on the wire`,
        );
      }
      assert.ok(
        active.delay >= 0 && active.delay < 100000,
        `shot ${step.shot}: HUD delay is a sane server value (${active.delay})`,
      );

      for (const [label, hud] of [
        ["page1", step.hud_after_page1],
        ["page2", step.hud_after_page2],
      ]) {
        assert.equal(hud.screen, "battle", `shot ${step.shot} ${label}: battle screen`);
        assert.equal(hud.turnAttr, String(state.turn), `shot ${step.shot} ${label}: turn`);
        assert.equal(
          hud.delayAttr,
          String(active.delay),
          `shot ${step.shot} ${label}: HUD data-delay is the server's value verbatim`,
        );
        assert.equal(
          hud.delay,
          String(active.delay),
          `shot ${step.shot} ${label}: HUD delay text is the server's value verbatim`,
        );
        assert.notEqual(hud.delay, "4294967295", "the HUD never shows the wrapped cell");
        assert.equal(hud.roster.length, state.players.length);
        for (const row of hud.roster) {
          const player = state.players.find((p) => String(p.slot) === row.slot);
          assert.ok(player, `shot ${step.shot} ${label}: roster row has a server player`);
          assert.equal(
            row.delay,
            String(player.delay),
            `shot ${step.shot} ${label}: roster delay is the server's value verbatim`,
          );
        }
      }

      if (step.shot === 3) {
        const shooter = state.players.find((p) => p.slot === step.fired_from_slot);
        assert.equal(
          shooter.delay,
          0,
          "the third shot's cost (250) exceeded the 230-cell and saturated at 0",
        );
      }
    }

    // The live server's cells agree with the wire and never wrapped.
    for (const value of gameServer.game.room.delays) {
      assertValidDelayCell(value, "live server cell after the probe");
    }

    assert.deepEqual(report.errors.console_errors, []);
    assert.deepEqual(report.errors.page_errors, []);
    assert.deepEqual(report.errors.unhandled_rejections, []);
    assert.deepEqual(report.errors.bad_responses, []);
    assert.deepEqual(report.errors.failed_requests, []);
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});
