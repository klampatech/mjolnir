// tests/b70-turn-expiry.test.mjs — B70: the turn window expires and the turn passes.
//
// Criteria 1-6: the server passes the turn when the 20 s window expires and
// tells both clients; the client shows the new active player and that
// player's controls are live; the timeout cost is spec U6's consumed sentinel
// (no additive delay penalty); no shot is fired on the expired player's
// behalf; the match continues to the next player.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer, createHostServer } from "../server/server.js";
import { Room } from "../server/room.js";
import { createMessage } from "../shared/protocol.js";
import { TURN_WINDOW_TICKS } from "../shared/turn.js";
import { applyServerMessage, createShellState } from "../client/app.js";
import { createHud } from "../client/ui/hud.js";
import { NetClient } from "../client/net.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

function startMatch() {
  const game = new GameServer();
  game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
  game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 })); // Bastion, delay 520
  game.receive("c2", createMessage("room:tankSelect", { typeId: 5 })); // Sweep, delay 480
  game.receive("c1", createMessage("room:ready", { ready: true }));
  const out = game.handleIntent("c2", createMessage("room:ready", { ready: true }));
  assert.ok(out.find((m) => m.type === "turn:state"), "match started");
  return game;
}

function driveToExpiry(game) {
  let result = null;
  let calls = 0;
  for (let i = 0; i < TURN_WINDOW_TICKS + 5; i += 1) {
    calls += 1;
    result = game.tick();
    if (result && result.passed) break;
  }
  return { result, calls };
}

function fakeDocument() {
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

function allNodes(node, out = []) {
  out.push(node);
  for (const child of node.children || []) allNodes(child, out);
  return out;
}

test("B70.1/5 the server's own tick drives the window to expiry, passes the turn, and tells both clients", () => {
  const game = startMatch();
  assert.equal(game.activeSlot(), 1, "Sweep (480) is first");
  const before = {
    turn: game.room.turn,
    order: [...game.room.order],
    delays: [...game.room.delays],
    windowTick: game.room.windowTick,
  };

  const { result, calls } = driveToExpiry(game);
  assert.ok(calls < TURN_WINDOW_TICKS, "driven by the server's own tick, not sleeping");
  assert.ok(result && result.passed === true, "the expiry produced a turn pass");
  assert.equal(result.turnExpired, true, "the window expired");
  assert.equal(result.windowTick, TURN_WINDOW_TICKS, "expiry lands on tick 400");
  assert.equal(result.expiredSlot, 1, "slot 1 was the sitting player");
  assert.equal(result.nextSlot, 0, "the turn passed to slot 0");
  assert.equal(game.activeSlot(), 0, "the server's active slot is now slot 0");
  assert.deepEqual(game.room.order, [0, 1], "the queue now leads with slot 0");
  assert.equal(game.room.turn, before.turn + 1, "the turn counter advanced");
  assert.equal(before.windowTick, 1, "match start ticks the window once");

  // The pass tells both clients: turn:order + turn:state with the new active slot.
  assert.ok(Array.isArray(result.messages), "the tick returns messages for the host");
  const types = result.messages.map((m) => m.type);
  assert.deepEqual(types, ["turn:order", "turn:state"], "both clients get the turn pass");
  const orderMsg = result.messages.find((m) => m.type === "turn:order");
  const stateMsg = result.messages.find((m) => m.type === "turn:state");
  assert.equal(orderMsg.activeSlot, 0);
  assert.deepEqual(orderMsg.order, [0, 1]);
  assert.equal(stateMsg.activeSlot, 0);
  assert.deepEqual(stateMsg.order, [0, 1]);
  assert.equal(stateMsg.turn, before.turn + 1);

  // Criterion 2: two client shells applying the broadcast both show the new
  // active player, and the HUD marks slot 0 acting / slot 1 not acting.
  for (const client of ["page1", "page2"]) {
    let shell = createShellState();
    for (const message of result.messages) shell = applyServerMessage(shell, message);
    assert.equal(shell.activeSlot, 0, `${client}: activeSlot updated`);
    assert.deepEqual(shell.turnOrder, [0, 1], `${client}: turn order updated`);
    assert.equal(shell.turn, before.turn + 1, `${client}: turn counter updated`);
    const active = shell.players.find((p) => p.slot === shell.activeSlot);
    assert.equal(active.id, "c1", `${client}: the next player is active`);
    const hud = createHud({
      mobile: active.typeId,
      shot: "S1",
      angle: 45,
      tick: 0,
      turn: shell.turn,
      delay: active.delay,
      players: shell.players,
      activeSlot: shell.activeSlot,
      turnOrder: shell.turnOrder,
      source: "server",
    });
    const root = hud.render(fakeDocument());
    assert.equal(root.attributes["data-active-slot"], "0", `${client}: HUD shows slot 0 active`);
    const rows = allNodes(root).filter(
      (n) => n.attributes?.["data-role"] === "roster-player",
    );
    const bySlot = Object.fromEntries(
      rows.map((row) => [row.attributes["data-player-slot"], row.attributes["data-active"]]),
    );
    assert.equal(bySlot["0"], "true", `${client}: slot 0 is the acting row`);
    assert.equal(bySlot["1"], "false", `${client}: slot 1 is no longer acting`);
  }

  // Criterion 2 (controls live): the newly active player's shot is legal and
  // resolves; the expired player's intent is refused.
  const expiredShot = game.handleIntent(
    "c2",
    createMessage("turn:shot", { typeId: 5, shot: "S1", angle: 45, power: 60, itemId: null }),
  );
  assert.deepEqual(expiredShot, [], "the expired player's shot is refused and broadcasts nothing");
  const liveShot = game.handleIntent(
    "c1",
    createMessage("turn:shot", { typeId: 0, shot: "S1", angle: 25, power: 60, itemId: null }),
  );
  assert.ok(
    liveShot.find((m) => m.type === "battle:damage")?.events.some((e) => e.type === "shot"),
    "the newly active player's controls are live",
  );
});

test("B70.3 the timeout cost is spec U6's consumed sentinel, with no additive delay penalty", () => {
  const game = startMatch();
  const delaysBefore = [...game.room.delays];
  const { result } = driveToExpiry(game);
  assert.equal(result.passed, true);

  // U6 (asm/fact): the queue head is popped and its delay cell is written
  // with the consumed sentinel 0xffffffff, which sorts last; no additive
  // delay penalty is added.
  assert.equal(game.room.consumed[result.expiredSlot], true, "the expired player's turn is consumed");
  assert.equal(
    game.room.consumed[result.nextSlot],
    false,
    "the next player's turn is not consumed",
  );
  assert.deepEqual(game.room.delays, delaysBefore, "no additive delay penalty was charged");
  assert.notEqual(game.room.delays[result.expiredSlot], 0xffffffff, "B44 numeric cell invariant stays intact");
  const state = result.messages.find((m) => m.type === "turn:state");
  assert.equal(
    state.players.find((p) => p.slot === result.expiredSlot).delay,
    Math.floor(delaysBefore[result.expiredSlot] / 10),
    "the HUD-visible numeric delay is unchanged (displayed /10)",
  );

  // The spec's own U6 row is the provenance of this cost.
  const spec = readFileSync(join(ROOT, "docs", "thors-hammer-1to1", "spec.md"), "utf8");
  const u6Row = spec
    .split("\n")
    .find((line) => /^.*queue head is popped.*0xffffffff/.test(line));
  assert.ok(u6Row, "spec.md carries the U6 timeout-pass row (head popped, delay cell 0xffffffff)");
  assert.match(u6Row, /no additive delay penalty/i);
});

test("B70.4/6 no shot is fired on the expired player's behalf and the match continues to the next player", () => {
  const game = startMatch();
  const expiredId = game.room.players.find((p) => p.slot === 1).id;
  const expiredCombatant = game.combatants.get(expiredId);
  const before = {
    hp: expiredCombatant.hp,
    shield: expiredCombatant.shield,
    terrain: [...game.terrain.heights],
    items: game._inventoryItems(expiredId).map((item) => item.id),
    lastShot: game.lastShot,
  };

  const { result } = driveToExpiry(game);
  assert.equal(result.passed, true);

  // No shot occurred on the expired player's behalf.
  assert.equal(game.lastShot, null, "no shot was recorded");
  assert.equal(game.matchEnded, false, "the expired turn does not end the match");
  assert.equal(game.result, null, "no winner was declared");
  assert.deepEqual(game.terrain.heights, before.terrain, "no crater was carved");
  assert.equal(expiredCombatant.hp, before.hp, "the expired player took no damage");
  assert.equal(expiredCombatant.shield, before.shield, "the expired player's shield is unchanged");
  assert.deepEqual(
    game._inventoryItems(expiredId).map((item) => item.id),
    before.items,
    "no item was consumed",
  );
  assert.equal(
    result.messages.some((m) => m.type === "battle:damage"),
    false,
    "the timeout pass tells clients via turn messages only — no shot/crater frame",
  );

  // Criterion 6: the match continues with the next player, who can fire a
  // real shot and keep the match running.
  assert.equal(game.matchEnded, false);
  assert.equal(game.activeSlot(), 0);
  const nextShot = game.handleIntent(
    "c1",
    createMessage("turn:shot", { typeId: 0, shot: "S1", angle: 25, power: 60, itemId: null }),
  );
  const battle = nextShot.find((m) => m.type === "battle:damage");
  assert.ok(battle, "the next player's shot resolves");
  assert.ok(battle.events.some((e) => e.type === "shot"), "the next player's shot was taken");
  assert.equal(game.matchEnded, false, "the match continues");
  assert.equal(game.room.turn, 2, "the turn counter advanced for the pass and the shot");
});

test("B70.6 expiry pops the head even when the retiring turn is the round's last", () => {
  // A 0-cell tie: slot 0 already took its turn this round (consumed), slot 1
  // is now the head and lets the window expire. The consumed/expired slots
  // both carry the sentinel; the retiring head must still move behind slot 0
  // and the round reset must leave both eligible in the new round.
  const room = new Room();
  room.join({ id: "a" });
  room.join({ id: "b" });
  room.setDelay("a", 0);
  room.setDelay("b", 0);
  room.tick();
  assert.deepEqual(room.order, [0, 1]);
  room.consumed[0] = true;
  room.tick();
  assert.deepEqual(room.order, [1, 0], "consumed slot 0 sorts last");
  const expired = room.expireTurn();
  assert.equal(expired, 1, "slot 1 was the queue head");
  assert.deepEqual(room.order, [0, 1], "the expired head moved behind the next player");
  assert.deepEqual(room.consumed, [false, false], "the new round leaves both eligible");
  assert.deepEqual(room.delays, [0, 0], "no additive delay penalty was charged");
});

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(predicate, label, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await sleep(10);
  }
  assert.fail(`timed out waiting for ${label}`);
}

test("B70.1 the live host's turn clock broadcasts the timeout pass to both clients", async () => {
  const server = createHostServer({ host: "127.0.0.1", port: 0 });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const url = `ws://127.0.0.1:${server.address().port}/ws`;
  const makeClient = (displayName) => {
    const messages = [];
    const net = new NetClient({
      url,
      WebSocketImpl: globalThis.WebSocket,
      roomId: "r1",
      displayName,
      onState: (message) => messages.push(message),
    });
    return { net, messages };
  };
  const one = makeClient("One"); // joins first -> slot 0 (Bastion, 520)
  const two = makeClient("Two"); // joins second -> slot 1 (Sweep, 480)
  try {
    await one.net.connect();
    await two.net.connect();
    one.net.sendIntent(createMessage("room:tankSelect", { typeId: 0 }));
    two.net.sendIntent(createMessage("room:tankSelect", { typeId: 5 }));
    one.net.sendIntent(createMessage("room:ready", { ready: true }));
    two.net.sendIntent(createMessage("room:ready", { ready: true }));
    await waitFor(
      () =>
        one.messages.some((m) => m.type === "turn:order") &&
        two.messages.some((m) => m.type === "turn:order"),
      "the match to start on both clients",
    );
    const game = server.game;
    assert.equal(game.matchStarted, true);
    const expiredSlot = game.activeSlot();
    assert.equal(expiredSlot, 1, "Sweep (480) is first");

    // The host owns a real 20 Hz clock: it ticks the live match on its own.
    const before = game.room.windowTick;
    await waitFor(
      () => game.room.windowTick > before,
      "the host's automatic turn clock to tick the live match",
    );

    // Drive the rest of the window through the same server.tick() the timer
    // calls — the server's own tick, no sleeping 20 s.
    one.messages.length = 0;
    two.messages.length = 0;
    let result = null;
    let calls = 0;
    while (!result?.passed && calls < TURN_WINDOW_TICKS) {
      result = server.tick();
      calls += 1;
    }
    assert.equal(result.passed, true, "the server passed the turn on expiry");
    assert.equal(result.expiredSlot, 1);
    assert.equal(result.nextSlot, 0);
    assert.equal(result.windowTick, TURN_WINDOW_TICKS);

    await waitFor(
      () =>
        one.messages.some((m) => m.type === "turn:state" && m.activeSlot === 0) &&
        two.messages.some((m) => m.type === "turn:state" && m.activeSlot === 0),
      "both clients to receive the turn pass",
    );
    for (const [label, client] of [
      ["One", one],
      ["Two", two],
    ]) {
      const order = client.messages.find((m) => m.type === "turn:order");
      const state = client.messages.find((m) => m.type === "turn:state");
      assert.ok(order, `${label}: turn:order broadcast`);
      assert.ok(state, `${label}: turn:state broadcast`);
      assert.equal(order.activeSlot, 0, `${label}: order names the next player`);
      assert.deepEqual(order.order, [0, 1], `${label}: the expired player is last`);
      assert.equal(state.activeSlot, 0, `${label}: state names the next player`);
      let shell = createShellState();
      for (const message of client.messages) shell = applyServerMessage(shell, message);
      assert.equal(shell.activeSlot, 0, `${label}: the client shell shows the pass`);
      assert.equal(shell.players.find((p) => p.slot === 0).id, "c1");
    }
  } finally {
    try {
      one.net.close();
    } catch {
      /* already closed */
    }
    try {
      two.net.close();
    } catch {
      /* already closed */
    }
    await new Promise((resolve) => {
      server.closeAllConnections?.();
      server.close(() => resolve());
    });
  }
});
