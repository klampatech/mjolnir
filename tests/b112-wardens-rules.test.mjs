// tests/b112-wardens-rules.test.mjs — B112: the Warden's rules.
//
// 1  the four answers are the original's rule: spec.md §8.5 carries each
//    with its Prov and Verdict (period/adaptation, ours for hole size + beam
//    duration);
// 2  the per-hit damage uses the Authoritative Study ladder and the
//    disagreement with the second period source stays recorded;
// 3  the Warden is the `warden` weather effect — active with the weather
//    round, drawn from the match's weather, and its effect lasts the player
//    count at match start; the rule runs in _applyWeatherEffect;
// 4  the server decides target, first thing the beam meets, damage and
//    hole; the client receives the event and plays it back;
// 5  the trigger is a hit inside the map; an out-of-bounds miss fires
//    nothing;
// 6  the beam hits a team-mate and the shooter (friendly fire);
// 7  the hole is carved through carveCrater and the terrain stays a
//    heightmap (both ends apply the same carve);
// 8  the match carries the Warden's level, it rises from the laser's own
//    damage (not the shell's), the level sets the damage per hit, and the
//    level is shown next to the satellite in the sky;
// 9  the Warden's damage goes through shared/damage.js — a Warden kill is
//    the same dead state as a shell kill;
// 10 the strike is deterministic (no clock, no global random source);
// 11 the client's playback is the event (target, hitPoint, duration;
//    client computes nothing);
// 12 the conformance matrix reports zero violations with the new rule.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer } from "../server/server.js";
import { createMessage } from "../shared/protocol.js";
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { muzzlePoint } from "../art/src/mobiles/rig.js";
import {
  groundTiltRadians,
  worldThetaWithTilt,
  rotateOffset,
} from "../shared/tilt.js";
import {
  createProjectile,
  forceMaxFor,
  nativePower,
  stepProjectile,
} from "../shared/ballistics.js";
import { CELL_SIZE, carveCrater } from "../shared/terrain.js";
import {
  applyDamage,
  createCombatant,
  isAlive,
  shotDamage,
} from "../shared/damage.js";
import { getAimClamp } from "../shared/aim.js";
import {
  WARDEN_ALTERNATE_DAMAGE_LADDER,
  WARDEN_BEAM_DURATION_SECONDS,
  WARDEN_DAMAGE_LADDER,
  WARDEN_HOLE_RADIUS_PX,
  WARDEN_LEVELS,
  WARDEN_ORIGIN,
  WARDEN_RULES,
  createWardenState,
  distancePointToSegment,
  findWardenHitPoint,
  planWardenStrike,
  recordWardenDamage,
  wardenDamageForLevel,
  wardenEffectDurationTurns,
  wardenLevelFor,
  wardenTrigger,
} from "../shared/warden.js";
import {
  applyServerMessage,
  buildRenderState,
  createShellState,
} from "../client/app.js";
import { buildFrame } from "../client/render/canvas2d.js";
import {
  buildWarden,
  findWardenEvent,
  normaliseWardenEvent,
} from "../art/src/scenes/warden.js";
import { THEME_BY_ID } from "../art/src/themes/index.js";
import { parseSpec } from "../scripts/conformance-report.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

function startMatch({
  players = 2,
  weatherSeed = 2,
  windSeed = 9,
  mapId = "hollow",
  tanks = null,
} = {}) {
  const game = new GameServer({ weatherSeed, windSeed, mapId });
  const ids = [];
  for (let i = 0; i < players; i += 1) {
    const id = `c${i + 1}`;
    ids.push(id);
    game.receive(
      id,
      createMessage("room:join", { roomId: "r1", displayName: `P${i + 1}` }),
    );
  }
  const tankList =
    tanks ?? (players === 2 ? [5, 0] : Array.from({ length: players }, (_, i) => [5, 0, 5, 0][i % 4]));
  ids.forEach((id, i) =>
    game.receive(id, createMessage("room:tankSelect", { typeId: tankList[i] })),
  );
  ids.slice(0, -1).forEach((id) =>
    game.receive(id, createMessage("room:ready", { ready: true })),
  );
  const out = game.handleIntent(
    ids[ids.length - 1],
    createMessage("room:ready", { ready: true }),
  );
  const state = out.find((m) => m.type === "turn:state") ?? game.stateMessage();
  return { game, out, ids, state };
}

function activePlayer(game) {
  const player = game.room.players.find((p) => p.slot === game.activeSlot());
  const combatant = game.combatants.get(player.id);
  return {
    ...player,
    x: combatant?.x,
    y: combatant?.y,
  };
}

function fire(game, clientId, typeId, angle, power, shot = "S1") {
  return game.handleIntent(
    clientId,
    createMessage("turn:shot", { typeId, shot, angle, power, itemId: null }),
  );
}

function eventsOf(messages) {
  const battle = messages.find((m) => m.type === "battle:damage");
  return battle ? battle.events : [];
}

function predictLanding(game, clientId, typeId, angle, powerPercent) {
  const shooter = game.combatants.get(clientId);
  const facing = shooter.side === "left" ? "right" : "left";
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
    const col = Math.floor(px / cell);
    const row = Math.floor(py / cell);
    if (col < 0 || col >= terrain.cols || row >= terrain.rows) {
      return { x: px, y: py, col, row, outOfBounds: true };
    }
    if (row >= terrain.heights[col]) {
      return { x: px, y: py, col, row, outOfBounds: false };
    }
  }
  return {
    x: projectile.position.x / 256,
    y: projectile.position.y / 256,
    outOfBounds: true,
  };
}

function findShot(game, clientId, typeId, predicate) {
  const clamp = getAimClamp(typeId, "S1");
  for (let aim = clamp.min; aim <= clamp.max; aim += 5) {
    for (let power = 5; power <= 100; power += 5) {
      const landing = predictLanding(game, clientId, typeId, aim, power);
      if (!landing.outOfBounds && predicate(landing, aim, power)) {
        return { aim, power, landing };
      }
    }
  }
  return null;
}

function wardenEventOf(events) {
  return events.find((e) => e && e.type === "warden") ?? null;
}

function wardenCommandsOf(frame) {
  const out = [];
  for (const pass of frame.passes) {
    for (const cmd of pass.commands) {
      if (String(cmd.sceneRole).startsWith("warden")) out.push(cmd);
    }
  }
  return out;
}

// ── 1. the four answers, with provenance ────────────────────────────────────

test("B112.1 the four answers are the original's rule and spec.md §8.5 carries each with its Prov and Verdict", () => {
  const rows = parseSpec(read("docs/thors-hammer-1to1/spec.md")).filter(
    (r) => r.section === "8.5",
  );
  const row = (key) => {
    const matches = rows.filter((r) => r.rule.includes(key));
    assert.equal(matches.length, 1, `one §8.5 row matches ${JSON.stringify(key)}`);
    return matches[0];
  };
  const expected = [
    ["A projectile that hits the land or a player makes the satellite fire", "period", "adaptation"],
    ["laser's blast hits whatever is in the way", "period", "adaptation"],
    ["power level rises with the damage the laser itself has delivered", "period", "adaptation"],
    ["damage the laser deals per hit", "period", "adaptation"],
    ["Only the damage the laser itself delivered counts", "period", "adaptation"],
    ["The laser creates a hole in the land in the way of the beam", "period", "adaptation"],
    ["The hole's size", "ours", "ours"],
    ["The effect's duration", "period", "adaptation"],
    ["The beam's visible duration", "ours", "ours"],
    ["The satellite's current level is shown next to it in the sky", "period", "adaptation"],
  ];
  for (const [key, prov, verdict] of expected) {
    const r = row(key);
    assert.equal(r.prov, prov, `${key}: Prov`);
    assert.equal(r.verdict, verdict, `${key}: Verdict`);
  }
  // The implementation carries the designer's numbers where the original is
  // silent, and the player-count duration.
  assert.equal(WARDEN_HOLE_RADIUS_PX, 42);
  assert.equal(WARDEN_BEAM_DURATION_SECONDS, 0.45);
  assert.equal(wardenEffectDurationTurns(6), 6);
  assert.match(read("docs/thors-hammer-1to1/reference/warden-the-satellite.md"), /not resolved|disagree/i);
});

// ── 2. the ladder and the recorded disagreement ─────────────────────────────

test("B112.2 the per-hit ladder is the Authoritative Study's and the disagreement stays recorded", () => {
  assert.deepEqual([...WARDEN_DAMAGE_LADDER], [100, 160, 220, 300, 400, 550]);
  assert.deepEqual([...WARDEN_ALTERNATE_DAMAGE_LADDER], [150, 175, 200, 250, 275, 300]);
  const thresholds = WARDEN_LEVELS.map((r) => [r.minDamage, r.maxDamage]);
  assert.deepEqual(thresholds, [
    [0, 200],
    [201, 700],
    [701, 1800],
    [1801, 3900],
    [3901, 6800],
    [6801, null],
  ]);
  for (const r of WARDEN_LEVELS) {
    assert.equal(wardenLevelFor(r.minDamage), r.level);
    assert.equal(
      wardenLevelFor(r.maxDamage === null ? 999999 : r.maxDamage),
      r.level,
    );
    assert.equal(wardenDamageForLevel(r.level), r.damage);
  }
  assert.equal(wardenLevelFor(200), 1);
  assert.equal(wardenLevelFor(201), 2);
  assert.equal(wardenLevelFor(700), 2);
  assert.equal(wardenLevelFor(701), 3);
  assert.equal(wardenLevelFor(1800), 3);
  assert.equal(wardenLevelFor(1801), 4);
  assert.equal(wardenLevelFor(3900), 4);
  assert.equal(wardenLevelFor(3901), 5);
  assert.equal(wardenLevelFor(6800), 5);
  assert.equal(wardenLevelFor(6801), 6);
  // Both sources are recorded in the reference and the spec row; the
  // disagreement is not silently resolved.
  const ref = read("docs/thors-hammer-1to1/reference/warden-the-satellite.md");
  assert.match(ref, /100\+/);
  assert.match(ref, /150\+/);
  assert.match(ref, /disagree/i);
  const scaleRow = parseSpec(read("docs/thors-hammer-1to1/spec.md")).find(
    (r) => r.section === "8.5" && r.rule.includes("damage the laser deals per hit"),
  );
  assert.match(scaleRow.value, /100\+ \/ 160\+ \/ 220\+ \/ 300\+ \/ 400\+ \/ 550\+/);
  assert.match(scaleRow.value, /150\+ \/ 175\+ \/ 200\+ \/ 250\+ \/ 275\+ \/ 300\+/);
  assert.match(scaleRow.value, /disagree|not resolved/i);
});

// ── 3. the Warden is the `warden` weather effect ────────────────────────────

test("B112.3 the Warden is active with the weather round and its effect lasts the player count at start", () => {
  const { game, state } = startMatch({ players: 2, weatherSeed: 2 });
  assert.equal(game.weather.active, "warden");
  assert.equal(game.weatherMask(), 1 << 17);
  assert.equal(game.warden.active, true);
  assert.equal(state.players[0].warden.active, true);
  assert.equal(state.players[0].warden.level, 1);
  assert.equal(state.players[0].warden.damageDelivered, 0);
  assert.equal(state.players[0].warden.playersAtStart, 2);
  assert.equal(state.players[0].warden.turnsRemaining, 2);
  // The match's weather round decides the effect (per-map weights).
  assert.equal(game.weather.forecast[0], "warden");
  // After the round ends the weather moves on and the Warden is no longer
  // present (not a permanent fixture).
  game.advanceTurn();
  assert.equal(game.warden.active, true, "turn 1 of the 2-turn effect");
  game.advanceTurn();
  assert.equal(game.weather.active, "cyclone");
  assert.equal(game.warden.active, false);
  assert.equal(game._wardenState().active, false);
  assert.equal(game._wardenState().turnsRemaining, 0);

  // A 3v3 start: the warden effect lasts the 6 players at match start, not
  // the 2-turn default round.
  const six = startMatch({
    players: 6,
    weatherSeed: 2,
    tanks: [0, 0, 0, 0, 0, 0],
  });
  assert.equal(six.game.weather.active, "warden");
  assert.equal(six.game.warden.playersAtStart, 6);
  assert.equal(six.game.weather.roundLengthTurns, 6);
  assert.equal(six.game._wardenState().turnsRemaining, 6);
  for (let i = 0; i < 5; i += 1) six.game.advanceTurn();
  assert.equal(six.game.weather.round, 1, "still the same weather round");
  assert.equal(six.game.weather.active, "warden");
  assert.equal(six.game.warden.active, true);
  six.game.advanceTurn();
  assert.equal(six.game.weather.round, 2);
  assert.equal(six.game.weather.active, "cyclone");
  assert.equal(six.game.warden.active, false);
});

// ── 4. the server decides and the client plays the event back ──────────────

test("B112.4 the server decides target, first thing the beam meets, damage and hole; the client receives the event", () => {
  const { game } = startMatch({ players: 2, weatherSeed: 2 });
  game.wind = { force: 0, angle: 90 };
  const c1 = activePlayer(game);
  const c2 = game.combatants.get("c2");
  const shot = findShot(game, c1.id, c1.typeId, (landing) => {
    const d = distancePointToSegment(c2.x, c2.y, WARDEN_ORIGIN.x, WARDEN_ORIGIN.y, landing.x, landing.y);
    return d > 40;
  });
  assert.ok(shot, "a landing away from the mobiles");
  c2.x = 1100;
  c2.y = 500;
  const messages = fire(game, c1.id, c1.typeId, shot.aim, shot.power);
  const events = eventsOf(messages);
  const shotEvent = events.find((e) => e.type === "shot");
  const warden = wardenEventOf(events);
  assert.ok(warden, "the server emitted a Warden event");
  assert.deepEqual(warden.target, {
    x: shotEvent.landing.x,
    y: shotEvent.landing.y,
  });
  assert.equal(warden.duration, 0.45);
  assert.equal(warden.stoppedBy, "ground");
  assert.equal(warden.damage, 100);
  // The hit point is the server's first ground hit on the beam line.
  const expectedHit = findWardenHitPoint({
    origin: WARDEN_ORIGIN,
    target: warden.target,
    terrain: game.terrain,
    combatants: [],
  });
  assert.ok(
    Math.hypot(warden.hitPoint.x - expectedHit.hitPoint.x, warden.hitPoint.y - expectedHit.hitPoint.y) <
      1e-6,
    "hitPoint is the first ground hit",
  );
  // The hole is carved into the server's heightmap.
  const wardenCrater = events
    .filter((e) => e.type === "crater")
    .find((e) => e.source === "warden");
  assert.ok(wardenCrater, "the Warden's crater event reached the wire");
  assert.equal(wardenCrater.radius, WARDEN_HOLE_RADIUS_PX / CELL_SIZE);
  assert.equal(wardenCrater.col, Math.floor(warden.hitPoint.x / CELL_SIZE));
  assert.equal(wardenCrater.row, Math.floor(warden.hitPoint.y / CELL_SIZE));

  // The client receives the event and plays it back: beam ends at hitPoint,
  // sight line at target, duration from the event.
  const shell = applyServerMessage(
    createShellState(),
    messages.find((m) => m.type === "battle:damage"),
  );
  assert.deepEqual(shell.wardenEvent.target, warden.target);
  assert.deepEqual(shell.wardenEvent.hitPoint, warden.hitPoint);
  assert.equal(shell.wardenEvent.duration, warden.duration);
  const render = buildRenderState(shell, {
    warden: { event: shell.wardenEvent, elapsed: 1.0 },
  });
  const frame = buildFrame({ ...render, terrain: { heights: render.terrain.heights } });
  const outer = wardenCommandsOf(frame).find(
    (c) => c.sceneRole === "warden-beam" && c.part === "outer",
  );
  assert.ok(outer, "the client drew the beam");
  const nums = (outer.path.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  const end = { x: nums[nums.length - 2], y: nums[nums.length - 1] };
  assert.ok(
    Math.hypot(end.x - warden.hitPoint.x, end.y - warden.hitPoint.y) < 0.01,
    "the beam ends at the server's hitPoint",
  );
  const turnRender = buildRenderState(shell, {
    warden: { event: shell.wardenEvent, elapsed: 0.45 },
  });
  const turnFrame = buildFrame(turnRender);
  const sight = wardenCommandsOf(turnFrame).find(
    (c) => c.sceneRole === "warden-sight-line",
  );
  assert.ok(sight, "the turn drew the sight line");
  const sightNums = (sight.path.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  assert.ok(
    Math.hypot(
      sightNums[sightNums.length - 2] - warden.target.x,
      sightNums[sightNums.length - 1] - warden.target.y,
    ) < 0.01,
    "the sight line ends at the server's target",
  );
});

// ── 5. the trigger is a hit; a miss fires nothing ───────────────────────────

test("B112.5 the trigger is a hit inside the map — an out-of-bounds shot fires no beam", () => {
  // Hit: an in-bounds landing on terrain fires at the impact point.
  const hitMatch = startMatch({ players: 2, weatherSeed: 2 });
  hitMatch.game.wind = { force: 0, angle: 90 };
  const shooter = activePlayer(hitMatch.game);
  const hitMessages = fire(hitMatch.game, shooter.id, shooter.typeId, 10, 5);
  const hitEvents = eventsOf(hitMessages);
  const hitShot = hitEvents.find((e) => e.type === "shot");
  assert.equal(hitShot.landing.outOfBounds, false);
  const hitWarden = wardenEventOf(hitEvents);
  assert.ok(hitWarden, "the in-map hit fires the beam");
  assert.deepEqual(hitWarden.target, {
    x: hitShot.landing.x,
    y: hitShot.landing.y,
  });

  // Hit on a player inside the map: the player at the landing point is hit
  // by the beam (and the trigger is that hit).
  const playerMatch = startMatch({ players: 2, weatherSeed: 2 });
  playerMatch.game.wind = { force: 0, angle: 90 };
  const pShooter = activePlayer(playerMatch.game);
  const pTarget = playerMatch.game.combatants.get("c2");
  const shot = findShot(
    playerMatch.game,
    pShooter.id,
    pShooter.typeId,
    (landing) =>
      distancePointToSegment(
        pShooter.x,
        pShooter.y,
        WARDEN_ORIGIN.x,
        WARDEN_ORIGIN.y,
        landing.x,
        landing.y,
      ) > 40,
  );
  assert.ok(shot);
  pTarget.x = shot.landing.x;
  pTarget.y = shot.landing.y;
  const pEvents = eventsOf(
    fire(playerMatch.game, pShooter.id, pShooter.typeId, shot.aim, shot.power),
  );
  const pWarden = wardenEventOf(pEvents);
  assert.ok(pWarden, "a hit on a player inside the map fires the beam");
  assert.ok(
    pWarden.hits.some((h) => h.id === "c2"),
    "the player at the impact point is in the beam",
  );

  // Miss: a shot that leaves the map hits nothing and fires no beam.
  const missMatch = startMatch({ players: 2, weatherSeed: 2, tanks: [0, 5] });
  assert.equal(missMatch.game.weather.active, "warden");
  assert.equal(missMatch.game.activeSlot(), 1);
  const beforeHeights = [...missMatch.game.terrain.heights];
  const missMessages = fire(missMatch.game, "c2", 5, 50, 100);
  const missEvents = eventsOf(missMessages);
  assert.deepEqual(
    missEvents.map((e) => e.type),
    ["shot"],
    "an out-of-bounds shot carries only the shot event — no beam, no crater",
  );
  const missShot = missEvents[0];
  assert.equal(missShot.landing.outOfBounds, true);
  assert.equal(missWarden(missEvents), null);
  assert.equal(missMatch.game.warden.damageDelivered, 0);
  assert.deepEqual(missMatch.game.terrain.heights, beforeHeights, "no hole was carved");
});

function missWarden(events) {
  return events.find((e) => e.type === "warden") ?? null;
}

// ── 6. friendly fire: team-mate and shooter ─────────────────────────────────

test("B112.6 the beam hits a team-mate and the shooter (friendly fire is the original's rule)", () => {
  // (a) a team-mate under the beam is hit.
  const a = startMatch({ players: 2, weatherSeed: 2, tanks: [5, 0] });
  a.game.wind = { force: 0, angle: 90 };
  const shooterA = activePlayer(a.game);
  const mate = a.game.combatants.get("c2");
  assert.equal(a.game.room.player("c1").team, a.game.room.player("c2").team);
  const shotA = findShot(
    a.game,
    shooterA.id,
    shooterA.typeId,
    (landing) =>
      distancePointToSegment(
        shooterA.x,
        shooterA.y,
        WARDEN_ORIGIN.x,
        WARDEN_ORIGIN.y,
        landing.x,
        landing.y,
      ) > 40,
  );
  assert.ok(shotA, "a shot that lands away from the shooter");
  mate.x = shotA.landing.x;
  mate.y = shotA.landing.y;
  const eventsA = eventsOf(
    fire(a.game, shooterA.id, shooterA.typeId, shotA.aim, shotA.power),
  );
  const wardenA = wardenEventOf(eventsA);
  assert.ok(wardenA);
  const mateHit = wardenA.hits.find((h) => h.id === "c2");
  assert.ok(mateHit, "the team-mate under the beam was hit by the Warden");
  assert.equal(mateHit.damage, 100, "level 1 deals the ladder's 100");
  assert.equal(a.game.combatants.get("c2").shield + a.game.combatants.get("c2").hp, mateHit.hpAfter + mateHit.shieldAfter);

  // (b) the shooter under its own beam is hit.
  const b = startMatch({ players: 2, weatherSeed: 2, tanks: [5, 0] });
  b.game.wind = { force: 0, angle: 90 };
  const shooterB = activePlayer(b.game);
  const teamMateB = b.game.combatants.get("c2");
  const shotB = findShot(
    b.game,
    shooterB.id,
    shooterB.typeId,
    (landing) =>
      distancePointToSegment(
        shooterB.x,
        shooterB.y,
        WARDEN_ORIGIN.x,
        WARDEN_ORIGIN.y,
        landing.x,
        landing.y,
      ) <= 20,
  );
  assert.ok(shotB, "a shot whose beam passes over the shooter");
  teamMateB.x = 1100;
  teamMateB.y = 500;
  const eventsB = eventsOf(
    fire(b.game, shooterB.id, shooterB.typeId, shotB.aim, shotB.power),
  );
  const wardenB = wardenEventOf(eventsB);
  assert.ok(wardenB);
  const shooterHit = wardenB.hits.find((h) => h.id === shooterB.id);
  assert.ok(shooterHit, "the shooter under the beam was hit by the Warden");
  assert.equal(shooterHit.damage, 100);
});

// ── 7. the hole is carved through carveCrater ───────────────────────────────

test("B112.7 the hole is carved through carveCrater and the terrain stays a heightmap", () => {
  const { game } = startMatch({ players: 2, weatherSeed: 2 });
  game.wind = { force: 0, angle: 90 };
  const shooter = activePlayer(game);
  const c2 = game.combatants.get("c2");
  const shot = findShot(
    game,
    shooter.id,
    shooter.typeId,
    (landing) =>
      distancePointToSegment(
        shooter.x,
        shooter.y,
        WARDEN_ORIGIN.x,
        WARDEN_ORIGIN.y,
        landing.x,
        landing.y,
      ) > 40,
  );
  assert.ok(shot);
  c2.x = 1100;
  c2.y = 500;
  const before = [...game.terrain.heights];
  const messages = fire(game, shooter.id, shooter.typeId, shot.aim, shot.power);
  const events = eventsOf(messages);
  const warden = wardenEventOf(events);
  assert.ok(warden);
  assert.equal(warden.stoppedBy, "ground");
  const wardenCrater = events
    .filter((e) => e.type === "crater")
    .find((e) => e.source === "warden");
  assert.ok(wardenCrater, "the Warden's hole was reported as a crater");
  assert.equal(wardenCrater.radius, WARDEN_HOLE_RADIUS_PX / CELL_SIZE);
  // The heightmap carve is exactly the shared carveCrater applied to the
  // pre-strike terrain at the hit point (after the shell's own crater).
  const expected = [...before];
  const shotCrater = events
    .filter((e) => e.type === "crater")
    .find((e) => e.source !== "warden");
  carveCrater(
    { cols: game.terrain.cols, rows: game.terrain.rows, heights: expected },
    { col: shotCrater.col, row: shotCrater.row },
    shotCrater.radius,
    shotCrater.seed,
  );
  carveCrater(
    { cols: game.terrain.cols, rows: game.terrain.rows, heights: expected },
    { col: wardenCrater.col, row: wardenCrater.row },
    wardenCrater.radius,
    wardenCrater.seed,
  );
  assert.deepEqual(game.terrain.heights, expected, "the hole is the game's own carve");
  assert.equal(Array.isArray(game.terrain.heights), true);
  assert.equal(game.terrain.heights.length, game.terrain.cols);
  assert.ok(
    game.terrain.heights.some((h, i) => h !== before[i]),
    "the beam lowered the land",
  );
  assert.ok(
    game.terrain.heights[wardenCrater.col] > before[wardenCrater.col],
    "the hit point's column was dug down",
  );
  // Both ends stay a heightmap: the client applies the same crater events
  // and ends with the server's heights.
  let shell = applyServerMessage(createShellState(), game.terrainMessage());
  for (const msg of messages) shell = applyServerMessage(shell, msg);
  assert.deepEqual(shell.terrain.heights, game.terrain.heights);
});

// ── 8. the level is state, the ladder is the laser's damage, shown in sky ───

test("B112.8 the match carries the Warden's level; the laser's damage raises it, the shell's does not; level sets damage and is shown in the sky", () => {
  // Pure ladder: only the laser's damage is recorded.
  const state = createWardenState({ playersAtStart: 2 });
  assert.equal(state.level, 1);
  recordWardenDamage(state, 100);
  assert.equal(state.level, 1);
  assert.equal(state.damageDelivered, 100);
  recordWardenDamage(state, 100);
  assert.equal(state.level, 1);
  assert.equal(state.damageDelivered, 200);
  recordWardenDamage(state, 100);
  assert.equal(state.level, 2);
  assert.equal(state.damageDelivered, 300);
  recordWardenDamage(state, 6501);
  assert.equal(state.level, 6);

  // Server: the shell's blast hurts the target AND the Warden hits it; only
  // the Warden's own damage counts on the ladder.
  const { game } = startMatch({ players: 2, weatherSeed: 2 });
  game.wind = { force: 0, angle: 90 };
  const shooter = activePlayer(game);
  const target = game.combatants.get("c2");
  const shot = findShot(
    game,
    shooter.id,
    shooter.typeId,
    (landing) =>
      distancePointToSegment(
        shooter.x,
        shooter.y,
        WARDEN_ORIGIN.x,
        WARDEN_ORIGIN.y,
        landing.x,
        landing.y,
      ) > 40,
  );
  assert.ok(shot);
  target.x = shot.landing.x;
  target.y = shot.landing.y;
  game.warden.damageDelivered = 200;
  game.warden.level = wardenLevelFor(200);
  assert.equal(game.warden.level, 1);
  const targetBefore = { hp: target.hp, shield: target.shield };
  const messages = fire(game, shooter.id, shooter.typeId, shot.aim, shot.power);
  const events = eventsOf(messages);
  const shellHit = events
    .find((e) => e.type === "damage")
    .hits.find((h) => h.id === "c2");
  const warden = wardenEventOf(events);
  const wardenHit = warden.hits.find((h) => h.id === "c2");
  assert.ok(shellHit && shellHit.damage > 0, "the shell's blast also hit the target");
  assert.ok(wardenHit, "the Warden hit the target");
  assert.equal(warden.level, 1);
  assert.equal(warden.damage, 100);
  assert.equal(warden.nextLevel, 2);
  assert.equal(warden.damageDelivered, 300);
  assert.equal(game.warden.level, 2);
  assert.equal(game.warden.damageDelivered, 300);
  assert.ok(
    game.warden.damageDelivered < 300 + shellHit.damage,
    "the shell's damage was not recorded on the Warden's ladder",
  );
  const totalLost =
    targetBefore.hp - target.hp + (targetBefore.shield - target.shield);
  assert.equal(totalLost, shellHit.damage + wardenHit.damage);

  // The level rides in turn:state and is drawn next to the satellite.
  const nextState = messages.find((m) => m.type === "turn:state");
  assert.equal(nextState.players[0].warden.level, 2);
  const shell = applyServerMessage(createShellState(), nextState);
  assert.equal(shell.wardenState.level, 2);
  const render = buildRenderState(shell);
  assert.equal(render.wardenActive, true);
  assert.equal(render.wardenLevel, 2);
  const frame = buildFrame(render);
  const levelCmd = wardenCommandsOf(frame).find(
    (c) => c.sceneRole === "warden-level",
  );
  assert.ok(levelCmd, "the level is drawn next to the satellite");
  assert.equal(levelCmd.text, "2");
  assert.equal(levelCmd.kind, "text");
  const poseX = 640;
  assert.ok(
    levelCmd.x > poseX && levelCmd.x < poseX + 220,
    "the level sits beside the satellite in the sky",
  );
  assert.ok(levelCmd.y > 60 && levelCmd.y < 200, "next to the satellite's sky height");
  assert.ok(
    buildWarden({ theme: THEME_BY_ID["sunset-dock"], level: 4 }).some(
      (c) => c.sceneRole === "warden-level" && c.text === "4",
    ),
  );

  // Level 2 sets the next hit's damage (160).
  const second = startMatch({ players: 2, weatherSeed: 2 });
  second.game.wind = { force: 0, angle: 90 };
  const s2 = activePlayer(second.game);
  const t2 = second.game.combatants.get("c2");
  const shot2 = findShot(
    second.game,
    s2.id,
    s2.typeId,
    (landing) =>
      distancePointToSegment(
        s2.x,
        s2.y,
        WARDEN_ORIGIN.x,
        WARDEN_ORIGIN.y,
        landing.x,
        landing.y,
      ) > 40,
  );
  t2.x = shot2.landing.x;
  t2.y = shot2.landing.y;
  recordWardenDamage(second.game.warden, 300);
  assert.equal(second.game.warden.level, 2);
  const ev2 = eventsOf(
    fire(second.game, s2.id, s2.typeId, shot2.aim, shot2.power),
  );
  const w2 = wardenEventOf(ev2);
  assert.equal(w2.level, 2);
  assert.equal(w2.damage, 160);
  assert.ok(w2.hits.some((h) => h.id === "c2" && h.damage === 160));
});

// ── 9. the damage path is shared/damage.js ──────────────────────────────────

test("B112.9 a mobile killed by the Warden dies by the same rules as one killed by a shell", () => {
  const { game } = startMatch({ players: 2, weatherSeed: 2 });
  game.wind = { force: 0, angle: 90 };
  const shooter = activePlayer(game);
  const target = game.combatants.get("c2");
  const shot = findShot(
    game,
    shooter.id,
    shooter.typeId,
    (landing) =>
      distancePointToSegment(
        shooter.x,
        shooter.y,
        WARDEN_ORIGIN.x,
        WARDEN_ORIGIN.y,
        landing.x,
        landing.y,
      ) > 40,
  );
  assert.ok(shot);
  target.x = shot.landing.x;
  target.y = shot.landing.y;
  target.shield = 0;
  const shellAmount = shotDamage(shooter.typeId, "S1", shot.aim, 0);
  // Survives the shell's blast by 50, then the Warden's 100 kills it.
  target.hp = shellAmount + 50;
  const messages = fire(game, shooter.id, shooter.typeId, shot.aim, shot.power);
  const events = eventsOf(messages);
  const shellHit = events
    .find((e) => e.type === "damage")
    .hits.find((h) => h.id === "c2");
  assert.equal(shellHit.dead, false, "the shell's blast alone left it alive");
  const warden = wardenEventOf(events);
  const wardenHit = warden.hits.find((h) => h.id === "c2");
  assert.ok(wardenHit);
  assert.equal(wardenHit.dead, true, "the Warden's hit killed it");
  assert.equal(target.hp, 0);
  assert.equal(target.alive, false);
  assert.equal(isAlive(target), false);
  // Same terminal state as shared/damage.js applyDamage gives a shell kill.
  const sample = createCombatant(0);
  sample.shield = 0;
  sample.hp = shellAmount + 50;
  applyDamage(sample, shellAmount);
  applyDamage(sample, wardenHit.damage);
  assert.equal(sample.hp, target.hp);
  assert.equal(sample.alive, target.alive);
  assert.equal(isAlive(sample), isAlive(target));
  const result = events.find((e) => e.type === "result");
  assert.ok(result, "the last-standing result was emitted");
  assert.equal(result.winnerId, "c1");
  assert.equal(game.matchEnded, true);
});

// ── 10. determinism ─────────────────────────────────────────────────────────

test("B112.10 the strike is deterministic — same shot and state, same target, hit point, damage and hole", () => {
  const run = () => {
    const { game } = startMatch({ players: 2, weatherSeed: 2, windSeed: 9 });
    game.wind = { force: 4, angle: 120 };
    const shooter = activePlayer(game);
    const messages = fire(game, shooter.id, shooter.typeId, 20, 45);
    const events = eventsOf(messages);
    return {
      warden: wardenEventOf(events),
      craters: events.filter((e) => e.type === "crater"),
      heights: [...game.terrain.heights],
      wardenState: { ...game.warden },
      combatants: [...game.combatants.values()].map((c) => ({
        id: c.id,
        hp: c.hp,
        shield: c.shield,
        alive: c.alive,
        x: c.x,
        y: c.y,
      })),
    };
  };
  const a = run();
  const b = run();
  assert.ok(a.warden, "the shot triggered a Warden strike");
  assert.equal(a.warden.stoppedBy, "ground");
  assert.deepEqual(a, b, "the same shot in the same match state is identical");
  const src = read("shared/warden.js");
  assert.equal(/\bDate\.now\b|\bMath\.random\b|\bnew Date\b/.test(src), false, "no clock or global random in shared/warden.js");
  assert.equal(/Math\.random/.test(read("shared/weather.js")), false);
});

// ── 11. the client's playback is the event ──────────────────────────────────

test("B112.11 the event carries target, hitPoint and duration; the client plays exactly that and computes nothing", () => {
  const { game } = startMatch({ players: 2, weatherSeed: 2 });
  game.wind = { force: 0, angle: 90 };
  const shooter = activePlayer(game);
  const world = game.combatants.get("c2");
  const shot = findShot(
    game,
    shooter.id,
    shooter.typeId,
    (landing) =>
      distancePointToSegment(
        shooter.x,
        shooter.y,
        WARDEN_ORIGIN.x,
        WARDEN_ORIGIN.y,
        landing.x,
        landing.y,
      ) > 40,
  );
  world.x = 1100;
  world.y = 500;
  const messages = fire(game, shooter.id, shooter.typeId, shot.aim, shot.power);
  const event = wardenEventOf(eventsOf(messages));
  assert.ok(event);
  assert.deepEqual(Object.keys(normaliseWardenEvent(event)).sort(), [
    "duration",
    "hitPoint",
    "target",
  ]);
  assert.deepEqual(findWardenEvent([event]), normaliseWardenEvent(event));

  const shell = applyServerMessage(
    createShellState(),
    messages.find((m) => m.type === "battle:damage"),
  );
  const eventOnShell = shell.wardenEvent;
  assert.deepEqual(normaliseWardenEvent(eventOnShell), normaliseWardenEvent(event));
  const render = buildRenderState(shell, {
    warden: { event: eventOnShell, elapsed: 1.0 },
  });
  assert.ok(render.warden);
  const frameA = buildFrame({
    ...render,
    terrain: { heights: new Array(128).fill(38) },
  });
  const frameB = buildFrame({
    ...render,
    terrain: { heights: new Array(128).fill(82) },
  });
  assert.deepEqual(
    wardenCommandsOf(frameA).map((c) => c.path),
    wardenCommandsOf(frameB).map((c) => c.path),
    "the client computes nothing from the terrain",
  );
  // A different duration changes only the event's own timeline — the client
  // never invents a duration.
  const shorter = { ...eventOnShell, duration: 0.3 };
  const shortened = buildRenderState(shell, {
    warden: { event: shorter, elapsed: 1.15 },
  });
  assert.ok(
    wardenCommandsOf(buildFrame(shortened)).some(
      (c) => c.sceneRole === "warden-beam",
    ),
    "still beaming at 0.9 + 0.25 s of a 0.3 s event",
  );
  const ended = buildRenderState(shell, {
    warden: { event: shorter, elapsed: 1.2 },
  });
  assert.equal(
    wardenCommandsOf(buildFrame(ended)).some((c) => c.sceneRole === "warden-beam"),
    false,
    "the beam ends at 0.9 s turn + the event's 0.3 s",
  );
  // The Warden scene module (code only) does not compute damage or carves.
  const code = read("art/src/scenes/warden.js")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /\bapplyDamage\b|\bshotDamage\b|\bcarveCrater\b|\bterrain\b|\bheights\b/);
  // boot wires the server's event into the render override.
  const bootSrc = read("client/boot.js");
  assert.match(bootSrc, /event\?\.type === "warden"/);
  assert.match(bootSrc, /warden:\s*wardenPlayback/);
});

// ── 12. conformance matrix and the gate ─────────────────────────────────────

test("B112.12 the conformance matrix reports zero violations with the Warden rule in it", () => {
  const json = JSON.parse(read("docs/playtest/conformance.json"));
  assert.equal(json.violations, 0, "zero violations in the conformance matrix");
  assert.deepEqual(json.violationRows, []);
  const md = read("docs/playtest/conformance-matrix.md");
  const start = md.indexOf("## Warden — the satellite's rule");
  assert.ok(start >= 0, "the matrix carries the Warden family");
  const end = md.indexOf("\n## ", start + 1);
  const section = md.slice(start, end < 0 ? undefined : end);
  assert.match(section, /PASS/, "the Warden rows are PASS");
  assert.doesNotMatch(section, /\| VIOLATION \|/, "no VIOLATION cell in the Warden family");
  for (const subject of [
    "Warden level 1 threshold",
    "Warden level 6 damage per hit",
    "the Warden fires only on an in-map hit",
    "the beam hits every mobile in its path, including friendlies",
    "the beam's hole is carved by the game's own carve",
    "the Warden's effect lasts the player count at match start",
    "the Warden's level is shown next to the satellite",
  ]) {
    assert.ok(md.includes(`| ${subject} |`), `matrix carries ${subject}`);
  }
});
