// tests/b63-wind.test.mjs — B63: the live wind is seeded per turn.
//
// Criterion 1: the live server owns a seeded per-turn wind (shared/wind.js)
// and transmits it in the authoritative turn:state so the HUD shows it.
// Criterion 2: the wind changes between turns and the projectile uses it.
// (The live HUD rendering itself is proven in a real browser by B43.2 and
// B45.5, which compare the mounted wind gauge/dial to the server's
// turn:state wind verbatim.)
import { test } from "node:test";
import assert from "node:assert/strict";

import { GameServer } from "../server/server.js";
import { createMessage } from "../shared/protocol.js";
import {
  WIND_CONSTANTS,
  advanceWind,
  initialWind,
} from "../shared/wind.js";
import { createSeededRng } from "../shared/weather.js";
import {
  createProjectile,
  forceMaxFor,
  nativePower,
  stepProjectile,
} from "../shared/ballistics.js";
import { applyServerMessage, createShellState } from "../client/app.js";
import { groundTiltRadians, tiltedLaunch } from "../shared/tilt.js";
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { muzzlePoint } from "../art/src/mobiles/rig.js";

function startMatch(options = {}) {
  const game = new GameServer(options);
  game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
  game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 })); // Bastion
  game.receive("c2", createMessage("room:tankSelect", { typeId: 5 })); // Sweep
  game.receive("c1", createMessage("room:ready", { ready: true }));
  const out = game.handleIntent("c2", createMessage("room:ready", { ready: true }));
  const state = out.find((m) => m.type === "turn:state");
  assert.ok(state, "the match start emits turn:state");
  return { game, state };
}

function windOfState(state) {
  return { force: state.wind.force, angle: state.wind.angle };
}

function fire(game, clientId, typeId, angle, power) {
  return game.handleIntent(
    clientId,
    createMessage("turn:shot", { typeId, shot: "S1", angle, power, itemId: null }),
  );
}

function stateOf(messages) {
  return messages.find((m) => m.type === "turn:state");
}

/** Step a projectile on the shot-time terrain with the given native P and wind. */
function expectedLanding({ typeId, angle, nativeP, anchor, facing, wind, terrain }) {
  const cell = terrain.cellSize;
  // B91/B102: the shot launches from the TILTED muzzle — the offset is
  // rotated by the ground tilt and the world angle carries the tilt.
  const tiltRad = groundTiltRadians(terrain.heights, anchor.x);
  const upright = muzzlePoint(BY_TYPE_ID[typeId], {
    x: anchor.x,
    y: anchor.y,
    facing,
    angle,
  });
  const { launch, worldTheta } = tiltedLaunch({
    anchor,
    muzzle: upright,
    aim: angle,
    facingRight: facing === "right",
    tiltRad,
  });
  const projectile = createProjectile({
    typeId,
    theta: worldTheta,
    power: nativeP,
    position: launch,
    wind: { force: wind.force, angle: wind.angle },
  });
  for (let i = 0; i < 4000; i += 1) {
    stepProjectile(projectile);
    const px = projectile.position.x / 256;
    const py = projectile.position.y / 256;
    const c = Math.floor(px / cell);
    const r = Math.floor(py / cell);
    if (c < 0 || c >= terrain.cols) return { x: px, y: py };
    if (r >= terrain.rows) return { x: px, y: py };
    if (r >= terrain.heights[c]) return { x: px, y: py };
  }
  return { x: projectile.position.x / 256, y: projectile.position.y / 256 };
}

test("B63.1 the live server owns a seeded per-turn wind and transmits it in turn:state (the client shell carries it for the HUD)", () => {
  const { game, state } = startMatch();
  assert.ok(state.wind && typeof state.wind === "object", "turn:state carries wind");
  assert.ok(Number.isInteger(state.wind.force), "wind.force is an integer");
  assert.ok(Number.isInteger(state.wind.angle), "wind.angle is an integer");
  const { initialForce, initialAngleDegrees } = WIND_CONSTANTS;
  assert.ok(
    state.wind.force >= initialForce.min && state.wind.force <= initialForce.max,
    `initial wind force ${state.wind.force} is in ${initialForce.min}..${initialForce.max}`,
  );
  assert.ok(
    state.wind.angle >= initialAngleDegrees.min &&
      state.wind.angle <= initialAngleDegrees.max,
    `initial wind angle ${state.wind.angle} is in 0..359`,
  );
  assert.deepEqual(windOfState(state), { force: game.wind.force, angle: game.wind.angle });

  // Seeded: the same seed and same actions produce the same wind; another
  // seed produces a different sequence (the server owns it, not the client).
  const same = startMatch();
  assert.deepEqual(same.state.wind, state.wind, "the same seed rolls the same wind");
  const other = startMatch({ windSeed: 123456 });
  assert.notDeepEqual(other.state.wind, state.wind, "a different seed rolls a different wind");

  // The client shell receives the authoritative wind verbatim (the HUD reads
  // this state; it never rolls its own).
  const shellState = applyServerMessage(createShellState(), state);
  assert.deepEqual(shellState.wind, state.wind, "the shell holds the server's wind");
});

test("B63.2 the wind changes between turns and the projectile uses it", () => {
  const { game, state: startState } = startMatch();
  const wind0 = windOfState(startState);

  // Shot 1: slot 1 (Sweep) fires a harmless pass; the server advances the
  // turn and the wind.
  assert.equal(game.activeSlot(), 1);
  const pass = fire(game, "c2", 5, 45, 60);
  const afterPass = stateOf(pass);
  const wind1 = windOfState(afterPass);
  assert.notDeepEqual(wind1, wind0, "the wind changed between turn 0 and turn 1");

  // The pass left no crater on slot 0's side of the map, so slot 0's next
  // shot is compared against the shared ballistics on fresh terrain.
  assert.equal(game.activeSlot(), 0);
  const typeId = 0;
  const angle = 10;
  const powerPercent = 50;
  const nativeP = nativePower(powerPercent, forceMaxFor(typeId));
  // B102: predict on the shot-time heightmap and the shooter's live anchor.
  const shooter = game.combatants.get("c1");
  const shotTerrain = { ...game.terrain, heights: [...game.terrain.heights] };
  const anchor = { x: shooter.x, y: shooter.y };
  const expectedWithWind = expectedLanding({
    typeId,
    angle,
    nativeP,
    anchor,
    facing: "right",
    wind: wind1,
    terrain: shotTerrain,
  });
  const expectedNoWind = expectedLanding({
    typeId,
    angle,
    nativeP,
    anchor,
    facing: "right",
    wind: { force: 0, angle: 90 },
    terrain: shotTerrain,
  });
  const expectedOldWind = expectedLanding({
    typeId,
    angle,
    nativeP,
    anchor,
    facing: "right",
    wind: wind0,
    terrain: shotTerrain,
  });

  const shot = fire(game, "c1", typeId, angle, powerPercent);
  const shotEvent = shot
    .find((m) => m.type === "battle:damage")
    .events.find((e) => e.type === "shot");
  assert.ok(
    Math.abs(shotEvent.landing.x - expectedWithWind.x) < 0.01 &&
      Math.abs(shotEvent.landing.y - expectedWithWind.y) < 0.01,
    `server landing ${shotEvent.landing.x.toFixed(2)},${shotEvent.landing.y.toFixed(2)} ` +
      `matches the trajectory with turn-1 wind ${wind1.force}/${wind1.angle}: ` +
      `${expectedWithWind.x.toFixed(2)},${expectedWithWind.y.toFixed(2)}`,
  );
  assert.ok(
    Math.hypot(shotEvent.landing.x - expectedNoWind.x, shotEvent.landing.y - expectedNoWind.y) > 1,
    "the live wind changed the projectile's landing from the still-air trajectory",
  );
  assert.ok(
    Math.hypot(shotEvent.landing.x - expectedOldWind.x, shotEvent.landing.y - expectedOldWind.y) > 0.01,
    "the projectile used the new turn's wind, not the previous turn's",
  );

  // The next turn's state carries the next wind, and it differs again.
  const wind2 = windOfState(stateOf(shot));
  assert.notDeepEqual(wind2, wind1, "the wind changed between turn 1 and turn 2");

  // A third turn confirms the sequence keeps advancing from shared/wind.js.
  const pass2 = fire(game, "c2", 5, 45, 60);
  const wind3 = windOfState(stateOf(pass2));
  assert.notDeepEqual(wind3, wind2, "the wind changed between turn 2 and turn 3");

  // The transmitted sequence is exactly shared/wind.js's seeded sequence —
  // the server calls the module rather than reinventing the roll.
  const rng = createSeededRng(9);
  let expected = initialWind(
    Math.floor(rng() * (WIND_CONSTANTS.initialForce.max - WIND_CONSTANTS.initialForce.min + 1)) +
      WIND_CONSTANTS.initialForce.min,
    Math.floor(rng() * 360),
  );
  const expectedSeq = [{ force: expected.force, angle: expected.angle }];
  for (let step = 0; step < 3; step += 1) {
    const next = advanceWind(expected, { turnIndex: step, rng });
    expected = { force: next.force, angle: next.angle };
    expectedSeq.push({ force: expected.force, angle: expected.angle });
  }
  assert.deepEqual([wind0, wind1, wind2, wind3], expectedSeq, "the wind is shared/wind.js's sequence");
});
