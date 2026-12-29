// tests/b71-you-can-move.test.mjs — B71: you can move.
//
// Criteria 1-7: a player can move left/right on their own turn; movement
// costs stamina, not delay; the adaptation constants are explicit; the
// server owns turn:move and answers with turn:state; the client shows the
// stamina budget and remaining stamina and renders the server's position;
// the mobile cannot leave the map or climb into solid ground; a real move
// through the server changes position, not delay, and charges stamina.

import { test } from "node:test";
import assert from "node:assert/strict";

import { GameServer } from "../server/server.js";
import {
  MOVEMENT_CONSTANTS,
  moveDelta,
  staminaBudgetFor,
  validateDirection,
} from "../shared/movement.js";
import { createMessage } from "../shared/protocol.js";
import { surfaceYAtColumn } from "../shared/terrain.js";
import {
  applyServerMessage,
  buildRenderState,
  createShell,
  createShellState,
  moveIntent,
} from "../client/app.js";
import { createHud } from "../client/ui/hud.js";

function startMatch() {
  const game = new GameServer();
  game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
  game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 }));
  game.receive("c2", createMessage("room:tankSelect", { typeId: 5 }));
  game.receive("c1", createMessage("room:ready", { ready: true }));
  const out = game.handleIntent("c2", createMessage("room:ready", { ready: true }));
  assert.ok(out.find((m) => m.type === "turn:state"), "match started");
  return game;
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

test("B71.3 movement constants are explicit adaptations with validated helpers", () => {
  assert.equal(MOVEMENT_CONSTANTS.provenance, "adaptation");
  assert.equal(MOVEMENT_CONSTANTS.stepPixels, 20);
  assert.equal(MOVEMENT_CONSTANTS.staminaCostPerMove, 10);
  assert.equal(MOVEMENT_CONSTANTS.staminaBudget, 100);
  assert.equal(validateDirection("left"), "left");
  assert.equal(validateDirection("right"), "right");
  assert.throws(() => validateDirection("up"), RangeError);
  assert.throws(() => moveDelta(1), RangeError);
  assert.equal(moveDelta("left"), -20);
  assert.equal(moveDelta("right"), 20);
  for (let typeId = 0; typeId < 16; typeId += 1) {
    assert.equal(staminaBudgetFor(typeId), 100);
  }
  assert.throws(() => staminaBudgetFor(99), RangeError);
});

test("B71.1/2/4/7 a real move through the server changes position, not delay, and charges stamina", () => {
  const game = startMatch();
  const slot = game.activeSlot();
  const clientId = slot === 0 ? "c1" : "c2";
  const player = game.room.player(clientId);
  const combatant = game.combatants.get(clientId);
  const cell = game.terrain.cellSize;

  // Flatten a short stretch so both left and right are legal ground.
  const centerCol = 40;
  const centreHeight = game.terrain.heights[centerCol];
  for (let c = centerCol - 4; c <= centerCol + 4; c += 1) {
    game.terrain.heights[c] = centreHeight;
  }
  combatant.x = centerCol * cell;
  combatant.y = surfaceYAtColumn(game.terrain.heights, centerCol);

  const delaysBefore = [...game.room.delays];
  const orderBefore = [...game.room.order];
  const turnBefore = game.room.turn;
  const hpBefore = combatant.hp;

  // Left.
  const leftOut = game.handleIntent(
    clientId,
    createMessage("turn:move", { direction: "left" }),
  );
  assert.equal(leftOut.length, 1);
  assert.equal(leftOut[0].type, "turn:state");
  const leftState = leftOut[0].players.find((p) => p.id === clientId);
  assert.equal(leftState.x, centerCol * cell - 20, "the mobile walked left 20 px");
  assert.equal(leftState.y, surfaceYAtColumn(game.terrain.heights, centerCol - 2));
  assert.equal(leftState.stamina, 90, "the move charged 10 stamina");
  assert.equal(leftState.maxStamina, 100, "the budget is shown");
  assert.equal(leftState.hp, hpBefore, "walking is not damage");
  assert.equal(game.room.turn, turnBefore, "walking did not end the turn");
  assert.equal(game.activeSlot(), slot, "the player still owns the turn");
  assert.deepEqual(game.room.delays, delaysBefore, "walking changed no delay cell");
  assert.deepEqual(game.room.order, orderBefore, "walking changed no turn order");

  // Right (back to the start) — same turn, another 10 stamina.
  const rightOut = game.handleIntent(
    clientId,
    createMessage("turn:move", { direction: "right" }),
  );
  assert.equal(rightOut.length, 1);
  const rightState = rightOut[0].players.find((p) => p.id === clientId);
  assert.equal(rightState.x, centerCol * cell, "the mobile walked right 20 px");
  assert.equal(rightState.stamina, 80, "the second move charged 10 more stamina");
  assert.equal(game.stamina.get(clientId), 80);
  assert.deepEqual(game.room.delays, delaysBefore, "delay still unchanged");
  assert.equal(game.activeSlot(), slot);
  assert.equal(player.id, clientId);
});

test("B71.1/4 out-of-turn, invalid direction, spent stamina, edge and solid ground are refused unchanged", () => {
  const game = startMatch();
  const activeSlot = game.activeSlot();
  const activeId = activeSlot === 0 ? "c1" : "c2";
  const otherId = activeSlot === 0 ? "c2" : "c1";
  const combatant = game.combatants.get(activeId);
  const cell = game.terrain.cellSize;

  // Out of turn: refused with no mutation and no broadcast.
  const before = JSON.stringify(game.room.snapshot());
  const outOfTurn = game.handleIntent(
    otherId,
    createMessage("turn:move", { direction: "left" }),
  );
  assert.deepEqual(outOfTurn, []);
  assert.equal(JSON.stringify(game.room.snapshot()), before);
  assert.equal(game.combatants.get(activeId).x, combatant.x);

  // Invalid direction: refused.
  const badDirection = game.handleIntent(
    activeId,
    createMessage("turn:move", { direction: "up" }),
  );
  assert.deepEqual(badDirection, []);
  assert.equal(game.stamina.get(activeId), 100);

  // Off the left edge.
  combatant.x = 10;
  combatant.y = surfaceYAtColumn(game.terrain.heights, 1);
  const edgeX = combatant.x;
  const edgeOut = game.handleIntent(
    activeId,
    createMessage("turn:move", { direction: "left" }),
  );
  assert.deepEqual(edgeOut, [], "cannot walk off the left edge");
  assert.equal(combatant.x, edgeX);
  assert.equal(game.stamina.get(activeId), 100);

  // Off the right edge.
  combatant.x = game.terrain.cols * cell - 10;
  combatant.y = surfaceYAtColumn(game.terrain.heights, game.terrain.cols - 1);
  const rightEdgeX = combatant.x;
  const rightEdgeOut = game.handleIntent(
    activeId,
    createMessage("turn:move", { direction: "right" }),
  );
  assert.deepEqual(rightEdgeOut, [], "cannot walk off the right edge");
  assert.equal(combatant.x, rightEdgeX);
  assert.equal(game.stamina.get(activeId), 100);

  // Solid ground: a wall more than one cell above the current surface.
  const col = 40;
  game.terrain.heights[col] = 40;
  game.terrain.heights[col + 2] = 38; // 20 px higher -> solid wall
  combatant.x = col * cell;
  combatant.y = surfaceYAtColumn(game.terrain.heights, col);
  const wallOut = game.handleIntent(
    activeId,
    createMessage("turn:move", { direction: "right" }),
  );
  assert.deepEqual(wallOut, [], "cannot walk into solid ground");
  assert.equal(combatant.x, col * cell);
  assert.equal(game.stamina.get(activeId), 100);

  // Spent stamina: a legal-looking step is refused at 0.
  game.terrain.heights[col + 2] = 40;
  game.stamina.set(activeId, 0);
  const spentOut = game.handleIntent(
    activeId,
    createMessage("turn:move", { direction: "right" }),
  );
  assert.deepEqual(spentOut, [], "no stamina, no movement");
  assert.equal(combatant.x, col * cell);
  assert.equal(game.stamina.get(activeId), 0);
});

test("B71.5/7 the client shows stamina and renders the server's moved position from turn:state", () => {
  const game = startMatch();
  const slot = game.activeSlot();
  const clientId = slot === 0 ? "c1" : "c2";
  const combatant = game.combatants.get(clientId);
  const cell = game.terrain.cellSize;
  const col = 40;
  game.terrain.heights[col] = 40;
  game.terrain.heights[col - 2] = 40;
  combatant.x = col * cell;
  combatant.y = surfaceYAtColumn(game.terrain.heights, col);

  const out = game.handleIntent(
    clientId,
    createMessage("turn:move", { direction: "left" }),
  );
  assert.equal(out.length, 1);
  const shellState = applyServerMessage(createShellState(), out[0]);
  const active = shellState.players.find((p) => p.slot === shellState.activeSlot);
  assert.equal(active.id, clientId);
  assert.equal(active.x, col * cell - 20);
  assert.equal(active.stamina, 90);
  assert.equal(active.maxStamina, 100);

  // The renderer frame carries the server's position, not the spawn slot.
  const rendered = buildRenderState(shellState);
  const mobile = rendered.mobiles.find((m) => m.id === clientId);
  assert.equal(mobile.x, active.x, "the client renders the server's x");
  assert.equal(mobile.y, active.y, "the client renders the server's y");

  // The HUD shows the budget and the remaining stamina, from server state.
  const hud = createHud({
    mobile: active.typeId,
    shot: "S1",
    angle: 45,
    tick: 0,
    turn: shellState.turn,
    delay: active.delay,
    players: shellState.players,
    activeSlot: shellState.activeSlot,
    turnOrder: shellState.turnOrder,
    source: "server",
  });
  const root = hud.render(fakeDocument());
  const stamina = allNodes(root).find((n) => n.attributes?.["data-role"] === "stamina");
  assert.ok(stamina, "the HUD renders a stamina readout");
  assert.equal(stamina.attributes["data-stamina"], "90");
  assert.equal(stamina.attributes["data-stamina-max"], "100");
  assert.match(stamina.textContent, /90/);
  assert.match(stamina.textContent, /100/);

  // The client asks with the server-owned intent only.
  const intent = moveIntent("right");
  assert.equal(intent.type, "turn:move");
  assert.equal(intent.direction, "right");
  assert.deepEqual(createShell().move("left"), moveIntent("left"));
});
