// tests/b51-match-winner.test.mjs — B51: the match declares a winner.
//
// Criterion 1: when a combatant's HP reaches 0 and no living opponent
// remains, the server declares the winner and emits a `result` frame (the
// payload the results screen reads: winner, score, gold).
// Criterion 2: the turn queue stops; the results screen is reached from the
// server's `result` event (the client side is already wired — B47 #5).
// Criterion 3: the victory rule cites its provenance (`shared/damage.js`
// `winnerOf`, last-standing); no invented rule.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer } from "../server/server.js";
import { createMessage, MESSAGE_LIST } from "../shared/protocol.js";
import { DAMAGE_CONSTANTS, shotDamage, winnerOf } from "../shared/damage.js";
import { GOLD_AWARD } from "../server/meta.js";
import { groundTiltRadians, worldThetaWithTilt, rotateOffset } from "../shared/tilt.js";
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { muzzlePoint } from "../art/src/mobiles/rig.js";
import {
  createProjectile,
  forceMaxFor,
  nativePower,
  stepProjectile,
} from "../shared/ballistics.js";
import {
  applyServerMessage,
  createScreenFlow,
  createShellState,
} from "../client/app.js";
import { createResultsScreen, readServerResult } from "../client/ui/results.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

function startMatch() {
  const game = new GameServer();
  game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
  game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 })); // Bastion
  game.receive("c2", createMessage("room:tankSelect", { typeId: 5 })); // Sweep
  game.receive("c1", createMessage("room:ready", { ready: true }));
  game.handleIntent("c2", createMessage("room:ready", { ready: true }));
  return game;
}

function fire(game, clientId, typeId, angle = 45, power = 60) {
  return game.handleIntent(
    clientId,
    createMessage("turn:shot", { typeId, shot: "S1", angle, power, itemId: null }),
  );
}

function eventsOf(messages) {
  const battle = messages.find((m) => m.type === "battle:damage");
  return battle ? battle.events : [];
}

/** B91: the landing point of an intent, from the muzzle and shared physics. */
function predictLanding(game, clientId, typeId, angle, powerPercent) {
  const shooter = game.combatants.get(clientId);
  const facing = shooter.side === "left" ? "right" : "left";
  // B102: the ground tilts the shot — the world angle carries the tilt and
  // the launch is the TILTED muzzle (offset rotated by the tilt).
  const tilt = groundTiltRadians(game.terrain.heights, shooter.x);
  const muzzle = muzzlePoint(BY_TYPE_ID[typeId], {
    x: shooter.x,
    y: shooter.y,
    facing,
    angle,
  });
  const off = rotateOffset(muzzle.x - shooter.x, muzzle.y - shooter.y, tilt);
  const launch = { x: shooter.x + off.x, y: shooter.y + off.y };
  const projectile = createProjectile({
    typeId,
    theta: worldThetaWithTilt(angle, facing === "right", tilt),
    power: nativePower(powerPercent, forceMaxFor(typeId)),
    position: launch,
    wind: { force: game.wind.force, angle: game.wind.angle },
  });
  const terrain = game.terrain;
  const cell = terrain.cellSize;
  for (let i = 0; i < 4000; i += 1) {
    stepProjectile(projectile);
    const px = projectile.position.x / 256;
    const py = projectile.position.y / 256;
    const c = Math.floor(px / cell);
    const r = Math.floor(py / cell);
    if (c < 0 || c >= terrain.cols || r >= terrain.rows || r >= terrain.heights[c]) {
      return { x: px, y: py };
    }
  }
  return { x: projectile.position.x / 256, y: projectile.position.y / 256 };
}

// ── criterion 1: HP reaches 0, last standing -> result frame ───────────────

test("B51.1 a combatant's HP reaches 0 and the last standing winner is emitted in a result frame", () => {
  const game = startMatch();
  // Both combatants start from the table's HP/shield, and a non-lethal blast
  // updates the server's HP through shared/damage.js (no death, no result).
  assert.equal(game.combatants.size, 2);
  for (const player of game.room.players) {
    const combatant = game.combatants.get(player.id);
    assert.equal(combatant.hp, 1000);
    assert.equal(combatant.alive, true);
  }
  // Slot 1 (Sweep, 480 cells) is first.
  assert.equal(game.activeSlot(), 1);
  // B62/B91/B101: the server converts the UI percent to native P, launches
  // from the muzzle and with the world angle. Stand the opponent at the
  // shot's landing point so the non-lethal blast hits it.
  const c2 = game.combatants.get("c2");
  const c1 = game.combatants.get("c1");
  const firstLanding = predictLanding(game, "c2", 5, 33, 13);
  c1.x = firstLanding.x;
  c1.y = firstLanding.y;
  const c1Before = { x: c1.x, y: c1.y };
  const first = fire(game, "c2", 5, 33, 13);
  const firstEvents = eventsOf(first);
  assert.ok(!firstEvents.some((e) => e.type === "result"), "no result while both live");
  assert.equal(game.matchEnded, false, "a non-lethal blast does not end the match");
  const firstShot = firstEvents.find((e) => e.type === "shot");
  assert.ok(
    Math.hypot(firstShot.landing.x - c1Before.x, firstShot.landing.y - c1Before.y) <
      DAMAGE_CONSTANTS.blast.radius,
    "the first blast lands inside the target's blast radius",
  );
  // The blast resolves at the pre-fall position (B84 drops the mobile after
  // the blast), so measure the hit distance against the position at fire time.
  const c1Distance = Math.hypot(
    c1Before.x - firstShot.landing.x,
    c1Before.y - firstShot.landing.y,
  );
  const expectedDamage = shotDamage(5, "S1", 33, c1Distance);
  assert.ok(expectedDamage > 0, "the short in-band shot deals non-lethal damage");
  const damageEvent = firstEvents.find((e) => e.type === "damage");
  assert.ok(damageEvent, "the blast reports its damage");
  const c1Hit = damageEvent.hits.find((h) => h.id === "c1");
  assert.ok(c1Hit, "the blast hits a combatant in its radius");
  assert.equal(c1Hit.damage, expectedDamage, "the blast uses shared/damage.js shotDamage");
  assert.equal(c1.hp, 1000 - expectedDamage, "the server owns the combatant's HP");
  assert.equal(c1.alive, true, "the non-lethal blast leaves the target alive");
  // turn:state carries the authoritative HP to the client.
  const firstState = first.find((m) => m.type === "turn:state");
  const c1State = firstState.players.find((p) => p.id === "c1");
  assert.equal(c1State.hp, c1.hp);
  assert.equal(c1State.maxHp, 1000);
  assert.equal(c1State.alive, true);

  // Now make the next active shooter's blast lethal to the only opponent:
  // put the opponent inside the blast radius with 10 HP left. Slot 0
  // (Bastion) is active after slot 1's turn was consumed.
  assert.equal(game.activeSlot(), 0);
  const shooter = game.combatants.get("c1");
  const opponent = game.combatants.get("c2");
  // B91: the shot leaves the muzzle; stand the opponent where the shot lands
  // so it is inside the blast radius.
  const lethalLanding = predictLanding(game, "c1", 0, 45, 1);
  opponent.x = lethalLanding.x;
  opponent.y = lethalLanding.y;
  opponent.hp = 10;
  opponent.shield = 0;

  const lethal = fire(game, "c1", 0, 45, 1);
  const events = eventsOf(lethal);
  const types = events.map((e) => e.type);
  assert.ok(types.includes("damage"), "the lethal blast reports damage");
  assert.ok(types.includes("result"), "the server emits a result frame");
  const damage = events.find((e) => e.type === "damage");
  const hit = damage.hits.find((h) => h.id === "c2");
  assert.ok(hit, "the opponent was in the blast");
  assert.equal(hit.dead, true, "the hit marks the combatant dead");
  assert.equal(opponent.hp, 0, "HP reached 0");
  assert.equal(opponent.alive, false, "the dead combatant is out of the match");

  const result = events.find((e) => e.type === "result");
  // The result rides inside battle:damage's open events array; B71 later
  // added the movement intent (turn:move) and B86 the stage choice (room:stage).
  assert.equal(MESSAGE_LIST.length, 12, "only B71's turn:move and B86's room:stage were added");
  assert.equal(result.winner, "One", "the last-standing winner is declared");
  assert.equal(result.winnerId, "c1");
  assert.ok(Array.isArray(result.scores) && result.scores.length === 2, "scores for every player");
  assert.deepEqual(
    result.scores.map((row) => row.name),
    ["One", "Two"],
  );
  for (const row of result.scores) {
    assert.equal(Number.isInteger(row.score), true, "the score is an integer");
    assert.ok(row.score >= 0);
  }
  assert.equal(result.scores[0].score, 10, "the winner's score is the damage it dealt");
  assert.equal(result.goldEarned, GOLD_AWARD.win, "gold is the existing win award");
  assert.equal(result.rule, "last-standing");
  assert.equal(result.rule, DAMAGE_CONSTANTS.victoryRule);
  assert.equal(winnerOf([...game.combatants.values()]).id, "c1");

  // The final turn:state reports the dead combatant's HP 0 / alive false.
  const finalState = lethal.find((m) => m.type === "turn:state");
  const deadState = finalState.players.find((p) => p.id === "c2");
  assert.equal(deadState.hp, 0);
  assert.equal(deadState.alive, false);
});

// ── criterion 2: the queue stops; the results screen is reached ────────────

test("B51.2 the turn queue stops and the results screen is reached from the result event", () => {
  const game = startMatch();
  const activeId = game.activeSlot() === 0 ? "c1" : "c2";
  const activeType = game.room.player(activeId).typeId;
  const otherId = activeId === "c1" ? "c2" : "c1";
  const activeCombatant = game.combatants.get(activeId);
  const other = game.combatants.get(otherId);
  // B91: put the only opponent at the shot's landing point (inside the
  // blast radius) at 1 HP.
  const lethalLanding = predictLanding(game, activeId, activeType, 45, 1);
  other.x = lethalLanding.x;
  other.y = lethalLanding.y;
  other.hp = 1;
  other.shield = 0;
  const lethal = fire(game, activeId, activeType, 45, 1);
  const events = eventsOf(lethal);
  const result = events.find((e) => e.type === "result");
  assert.ok(result, "the match ended with a result event");
  assert.equal(game.matchEnded, true);
  const turnAtResult = game.room.turn;
  assert.deepEqual(game.room.order, [], "the turn queue stops (empty)");
  assert.equal(game.result.winner, result.winner);

  // No further shot is legal; nothing advances or broadcasts.
  const before = JSON.stringify(game.room.snapshot());
  const extra = fire(game, activeId, activeType, 45, 60);
  assert.deepEqual(extra, [], "a shot after the match is refused and broadcasts nothing");
  assert.equal(game.room.turn, turnAtResult, "the turn counter does not advance");
  assert.equal(JSON.stringify(game.room.snapshot()), before, "the room is frozen");
  assert.equal(game.advanceTurn(), turnAtResult, "advanceTurn is a no-op after the result");
  const ticked = game.tick();
  assert.equal(ticked.stopped, true, "the turn loop stops ticking");
  assert.deepEqual(game.room.order, [], "the queue stays stopped");

  // The client's live path: the battle:damage result event lands in
  // serverResult, the flow enters results from the battle screen, and the
  // results screen renders the emitted payload (winner, score, gold).
  const battleMessage = lethal.find((m) => m.type === "battle:damage");
  const shellState = applyServerMessage(createShellState(), battleMessage);
  assert.deepEqual(shellState.serverResult, {
    winner: result.winner,
    winnerId: result.winnerId,
    scores: result.scores,
    goldEarned: result.goldEarned,
    rule: result.rule,
  });
  const flow = createScreenFlow();
  for (const step of ["loading", "roomList", "readyRoom", "battle"]) flow.go(step);
  assert.equal(flow.screen, "battle");
  assert.equal(flow.enterResults(shellState.serverResult), true);
  assert.equal(flow.screen, "results", "the results screen is reached from the server event");

  const screen = createResultsScreen({
    language: "en",
    payload: flow.getState().result,
  });
  const root = screen.render(fakeDocument());
  assert.equal(root.attributes["data-source"], "server");
  assert.equal(root.attributes["data-has-payload"], "true");
  assert.equal(root.attributes["data-winner"], result.winner);
  assert.equal(root.attributes["data-gold-earned"], String(result.goldEarned));
  const scoreNodes = allNodes(root).filter((n) => n.attributes?.["data-score"] !== undefined);
  assert.deepEqual(
    scoreNodes.map((n) => [n.attributes["data-player"], n.attributes["data-score"]]),
    result.scores.map((row) => [row.name, String(row.score)]),
  );
  assert.deepEqual(readServerResult(flow.getState().result).scores, result.scores);
  assert.ok(allText(root).includes(`Winner: ${result.winner}`));
});

// ── criterion 3: the victory rule cites its provenance ─────────────────────

test("B51.3 the victory rule cites shared/damage.js winnerOf (last-standing) — no invented rule", () => {
  const source = readFileSync(join(ROOT, "server", "server.js"), "utf8");
  assert.match(
    source,
    /import\s*\{[^}]*\bwinnerOf\b[^}]*\}\s*from\s*"\.\.\/shared\/damage\.js"/s,
    "server/server.js imports winnerOf from shared/damage.js",
  );
  assert.match(
    source,
    /winnerOf\(\[\.\.\.this\.combatants\.values\(\)\]\)/,
    "the winner is decided by calling the shared winnerOf predicate",
  );
  assert.match(
    source,
    /DAMAGE_CONSTANTS\.victoryRule/,
    "the result cites the shared victory rule constant",
  );
  assert.equal(DAMAGE_CONSTANTS.victoryRule, "last-standing");
  // The spec's §10 victory row names the last-standing rule as ours.
  const spec = readFileSync(
    join(ROOT, "docs", "thors-hammer-1to1", "spec.md"),
    "utf8",
  );
  const section = spec.split(/^## 10\. /m)[1].split(/^## 11\. /m)[0];
  const victoryRow = section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) => line.split("|").slice(1, -1).map((c) => c.trim()))
    .find((cells) => /victory condition/i.test(cells[0]));
  assert.ok(victoryRow, "spec.md §10 has a victory condition row");
  assert.match(victoryRow[1], /last mobile standing wins/i);
  assert.equal(victoryRow[3], "ours");
});

// ── minimal fake document for the results screen ───────────────────────────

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

function allText(root) {
  return allNodes(root)
    .map((n) => n.textContent || "")
    .filter(Boolean)
    .join(" ");
}
