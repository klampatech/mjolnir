// tests/b75-shot-leaves-the-map.test.mjs — B75: a shot that leaves the map
// carves no crater.
//
// Criterion 1: a shot whose trajectory leaves the world's bounds records no
// crater and no damage.
// Criterion 2: a shot that lands inside the bounds carves its crater at the
// surface it actually hit.
// Criterion 3: the landing point of a shot that left the map is still
// recorded, but as OUT OF BOUNDS, not as a landing on terrain.
// Criterion 4: a test fires a shot guaranteed to leave the map and asserts
// there is no crater and no damage.

import { test } from "node:test";
import assert from "node:assert/strict";

import { GameServer } from "../server/server.js";
import { createMessage } from "../shared/protocol.js";
import { applyServerMessage, createShellState } from "../client/app.js";

function startMatch() {
  const game = new GameServer();
  game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
  game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 })); // Bastion
  game.receive("c2", createMessage("room:tankSelect", { typeId: 5 })); // Sweep
  game.receive("c1", createMessage("room:ready", { ready: true }));
  const out = game.handleIntent("c2", createMessage("room:ready", { ready: true }));
  assert.ok(out.find((m) => m.type === "turn:state"), "match started");
  return game;
}

function fire(game, clientId, typeId, angle, power) {
  return game.handleIntent(
    clientId,
    createMessage("turn:shot", { typeId, shot: "S1", angle, power, itemId: null }),
  );
}

function eventsOf(messages) {
  const battle = messages.find((m) => m.type === "battle:damage");
  return battle ? battle.events : [];
}

// ── 1 + 3 + 4: a guaranteed off-map shot ───────────────────────────────────

test("B75.1/3/4 a shot that leaves the map is recorded OUT OF BOUNDS and carves no crater and deals no damage", () => {
  const game = startMatch();
  // Slot 1 (Sweep) is active first. angle 50 / power 100 sends the shell
  // out past the LEFT edge of the 1280 px world: Sweep faces left, so the
  // world angle is 130 and the exit is x < 0 (B101: the shot leaves the way
  // the barrel points — a left-facing shooter's shell exits the left edge).
  assert.equal(game.activeSlot(), 1);
  const before = {
    heights: [...game.terrain.heights],
    players: game.room.players.map((p) => ({ ...p })),
  };
  // Put the opponent right at the exit point inside the world: a blast
  // there would damage it if the out-of-bounds shot were treated as a
  // landing. The exit is the LEFT edge, so the target sits at x = 10.
  const target = game.combatants.get("c1");
  target.x = 10;
  target.y = 131;
  target.shield = 0;
  target.hp = 1000;
  const targetBefore = { hp: target.hp, shield: target.shield, alive: target.alive };

  const messages = fire(game, "c2", 5, 50, 100);
  const events = eventsOf(messages);
  const types = events.map((e) => e.type);
  assert.deepEqual(types, ["shot"], "only the shot event: no crater, no damage, no result");

  const shot = events.find((e) => e.type === "shot");
  const { landing } = shot;
  // Criterion 3: the landing point is still recorded, as OUT OF BOUNDS.
  assert.equal(landing.outOfBounds, true, "the landing is marked out of bounds");
  assert.equal(shot.outOfBounds, true, "the shot event carries the out-of-bounds flag");
  assert.ok(landing.x < 0,
    `landing x ${landing.x} is past the left edge`);
  assert.ok(landing.col < 0,
    `landing col ${landing.col} is not clamped back onto the first terrain column`);
  assert.ok(Number.isFinite(landing.y) && Number.isFinite(landing.x), "the exit point x/y is recorded");
  assert.equal(shot.crater, null, "the shot carries no crater");
  assert.equal(game.lastShot.crater, null);
  assert.deepEqual(game.lastShot.landing, landing, "lastShot records the same out-of-bounds landing");

  // Criterion 1 + 4: no crater event, the terrain is untouched, no damage.
  assert.ok(!types.includes("crater"), "no crater event for a shot that left the map");
  assert.ok(!types.includes("damage"), "no damage event for a shot that left the map");
  assert.deepEqual(game.terrain.heights, before.heights, "the terrain was not mutated");
  assert.equal(game.combatants.get("c1").hp, targetBefore.hp, "the opponent took no damage");
  assert.equal(game.combatants.get("c1").shield, targetBefore.shield);
  assert.equal(game.combatants.get("c1").alive, true);
  assert.equal(game.matchEnded, false, "the match continues");

  // The client shell applies the shot with zero craters and the out-of-bounds landing.
  const shell = applyServerMessage(
    createShellState(),
    messages.find((m) => m.type === "battle:damage"),
  );
  assert.equal(shell.craters.length, 0, "the client receives no crater");
  assert.equal(shell.shotResults.length, 1);
  assert.equal(shell.shotResults[0].landing.outOfBounds, true);
  assert.deepEqual(shell.terrain, null, "no terrain carve event reached the client either");
});

// ── 2: an in-bounds shot still carves at the surface it hit ─────────────────

test("B75.2 a shot that lands inside the bounds carves its crater at the surface it actually hit", () => {
  const game = startMatch();
  const beforeHeights = [...game.terrain.heights];
  // Slot 1 (Sweep) angle 10 / power 100 lands inside the world around
  // column 120 on the generated terrain surface.
  const messages = fire(game, "c2", 5, 10, 100);
  const events = eventsOf(messages);
  const shot = events.find((e) => e.type === "shot");
  const crater = events.find((e) => e.type === "crater");

  assert.equal(shot.landing.outOfBounds, false, "the in-bounds landing is not marked out of bounds");
  assert.ok(
    shot.landing.col >= 0 && shot.landing.col < game.terrain.cols,
    `landing col ${shot.landing.col} is inside the world`,
  );
  assert.ok(crater, "the in-bounds shot carved a crater");
  assert.equal(crater.col, shot.landing.col, "the crater is at the hit column");
  assert.equal(crater.row, shot.landing.row, "the crater is at the hit row");
  assert.ok(
    crater.row >= beforeHeights[crater.col],
    `crater row ${crater.row} is at or below the surface row ${beforeHeights[crater.col]}`,
  );
  assert.equal(game.terrain.heights[crater.col] > beforeHeights[crater.col], true,
    "the terrain at the crater column was carved");
  assert.equal(game.lastShot.crater.col, crater.col);
  assert.equal(game.lastShot.crater.row, crater.row);

  // The client receives the matching crater event and applies the carve.
  const shell = applyServerMessage(
    createShellState(),
    messages.find((m) => m.type === "battle:damage"),
  );
  assert.equal(shell.craters.length, 1);
  assert.equal(shell.craters[0].col, crater.col);
  assert.equal(shell.craters[0].row, crater.row);
});
