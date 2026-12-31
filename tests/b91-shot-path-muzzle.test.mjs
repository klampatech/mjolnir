// tests/b91-shot-path-muzzle.test.mjs — B91: the shot is the server's.
//
// Criterion 1: the shot outcome carries the server's flight path (`path`,
// the positions the server actually stepped through); the client's drawn
// arc and animated projectile both come from it — the drawn arc matches the
// server's path endpoints and curvature.
// Criterion 2/3: the launch origin is the measured muzzle (the original
// launches from the muzzle), and the server resolves the shot from it.
// Criterion 4: the simulation is deterministic and server-authoritative —
// no clock and no randomness in shared/, the same inputs give the same
// flight, and the client's projectile is a playback of the server's path.
// Criterion 5/6: the renderer's muzzle point and the server's launch point
// are the same computation read from the same art data, for all sixteen
// mobiles at three aims.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer } from "../server/server.js";
import {
  ProtocolError,
  SHOT_PATH_FIELD,
  createMessage,
  isFlightPath,
  validateFlightPath,
} from "../shared/protocol.js";
import { applyServerMessage, buildRenderState, createShellState } from "../client/app.js";
import { buildFrame } from "../client/render/canvas2d.js";
import { MOBILES } from "../art/src/mobiles/index.js";
import { muzzlePoint } from "../art/src/mobiles/rig.js";
import { getAimClamp } from "../shared/aim.js";
import { groundTiltRadians, tiltedLaunch } from "../shared/tilt.js";
import {
  createProjectile,
  forceMaxFor,
  nativePower,
  stepProjectile,
} from "../shared/ballistics.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

function startMatch(typeId) {
  const game = new GameServer();
  game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
  game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
  game.receive("c1", createMessage("room:tankSelect", { typeId }));
  game.receive("c2", createMessage("room:tankSelect", { typeId }));
  game.receive("c1", createMessage("room:ready", { ready: true }));
  game.handleIntent("c2", createMessage("room:ready", { ready: true }));
  return game;
}

function activeId(game) {
  const slot = game.activeSlot();
  const player = game.room.players.find((p) => p.slot === slot);
  return player.id;
}

function fire(game, clientId, typeId, angle, power = 60, shot = "S1") {
  return game.handleIntent(
    clientId,
    createMessage("turn:shot", { typeId, shot, angle, power, itemId: null }),
  );
}

function eventsOf(messages) {
  const battle = messages.find((m) => m.type === "battle:damage");
  return battle ? battle.events : [];
}

function shotOf(messages) {
  return eventsOf(messages).find((e) => e.type === "shot");
}

function threeAimsFor(typeId) {
  const clamp = getAimClamp(typeId, "S1");
  const min = clamp.min;
  const max = clamp.max;
  const mid = Math.round((min + max) / 2);
  return [min, mid, max];
}

function fixture(overrides = {}) {
  return {
    camera: { x: 0, y: 0 },
    progress: 0,
    weather: 0,
    time: 0,
    reduceMotion: true,
    terrain: { heights: new Array(128).fill(40) },
    mobiles: [],
    projectiles: [],
    ...overrides,
  };
}

function findRole(frame, role) {
  for (const pass of frame.passes) {
    for (const cmd of pass.commands) {
      if (cmd.sceneRole === role) return cmd;
    }
  }
  return null;
}

function parsePolyline(path) {
  const pts = [];
  const re = /([ML])\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g;
  let match;
  let leftover = path;
  while ((match = re.exec(path)) !== null) {
    pts.push({ x: Number(match[2]), y: Number(match[3]) });
    leftover = leftover.replace(match[0], "");
  }
  return { pts, leftover: leftover.trim() };
}

// ── criterion 1: the server sends the flight path it stepped ───────────────

test("B91.1 the shot outcome carries the server's flight path: launch first, landing last, every tick's position between", () => {
  const game = startMatch(0); // Bastion
  const id = activeId(game);
  const beforeWind = { force: game.wind.force, angle: game.wind.angle };
  const shooter = game.combatants.get(id);
  const facingRight = shooter.side === "left";
  const tiltRad = groundTiltRadians(game.terrain.heights, shooter.x);
  const angle = threeAimsFor(0)[1];
  const power = 60;
  const out = fire(game, id, 0, angle, power);
  const shot = shotOf(out);
  assert.ok(shot, "the server broadcasts a shot event");
  assert.ok(Array.isArray(shot.path), "the shot event carries path");
  assert.ok(shot.path.length >= 2, "the path has at least launch and landing");
  assert.equal(shot.path.length, shot.ticks + 1, "one point per tick plus the launch");
  assert.deepEqual(shot.path[0], shot.launch, "path[0] is the launch point");
  assert.equal(shot.path.at(-1).x, shot.landing.x, "the last path point is the landing x");
  assert.equal(shot.path.at(-1).y, shot.landing.y, "the last path point is the landing y");

  // Recompute the same flight from the shared ballistics: every server
  // path point is the position the integrator reaches at that tick.
  const projectile = createProjectile({
    typeId: 0,
    theta: shot.worldAngle,
    power: nativePower(power, forceMaxFor(0)),
    position: shot.launch,
    wind: beforeWind,
  });
  for (let i = 1; i < shot.path.length; i += 1) {
    stepProjectile(projectile);
    assert.equal(shot.path[i].x, projectile.position.x / 256, `path[${i}].x is the stepped position`);
    assert.equal(shot.path[i].y, projectile.position.y / 256, `path[${i}].y is the stepped position`);
  }
  assert.equal(projectile.ticks, shot.ticks);
});

test("B91.2 shared/protocol.js names the flight-path field and validates it", () => {
  assert.equal(SHOT_PATH_FIELD, "path");
  const goods = [
    [{ x: 0, y: 0 }, { x: 1, y: 2 }],
    [{ x: 1.5, y: -2.5 }, { x: 3, y: 4 }, { x: 5, y: 6 }],
  ];
  for (const good of goods) {
    assert.equal(isFlightPath(good), true);
    assert.equal(validateFlightPath(good), good);
  }
  const bads = [
    undefined,
    null,
    [],
    [{ x: 0, y: 0 }],
    [{ x: 0, y: 0 }, { x: NaN, y: 1 }],
    [{ x: 0, y: 0 }, { x: "1", y: 1 }],
    [{ x: 0, y: 0 }, null],
  ];
  for (const bad of bads) {
    assert.equal(isFlightPath(bad), false, `rejects ${JSON.stringify(bad)}`);
    assert.throws(() => validateFlightPath(bad), (err) => err instanceof ProtocolError);
  }
  // A battle:damage message with a shot path round-trips the protocol.
  const message = createMessage("battle:damage", {
    events: [
      {
        type: "shot",
        typeId: 0,
        shot: "S1",
        angle: 45,
        power: 60,
        launch: { x: 0, y: 0 },
        landing: { x: 2, y: 2 },
        path: [{ x: 0, y: 0 }, { x: 2, y: 2 }],
      },
    ],
  });
  assert.equal(message.events[0].path.length, 2);
});

// ── criterion 1/4: the client draws and plays the server's path ────────────

test("B91.3 the drawn arc matches the server's flight path's endpoints and curvature (no invented curve)", () => {
  const game = startMatch(5); // Sweep
  const id = activeId(game);
  const out = fire(game, id, 5, threeAimsFor(5)[1], 70);
  const shot = shotOf(out);

  let state = createShellState();
  state = applyServerMessage(
    state,
    createMessage("battle:damage", { events: [shot] }),
  );
  const render = buildRenderState(state, {});
  assert.ok(render.trajectory, "the rendered state carries the server's trajectory");
  assert.deepEqual(render.trajectory.path, shot.path, "the trajectory path is the server's path");
  assert.deepEqual(render.trajectory.launch, shot.launch);
  assert.deepEqual(render.trajectory.landing, shot.landing);

  const frame = buildFrame(fixture({ trajectory: render.trajectory, time: 0 }));
  const arc = findRole(frame, "trajectory");
  assert.ok(arc, "the trajectory command is drawn");
  assert.equal(arc.kind, "stroke");
  assert.equal(arc.path.includes("Q"), false, "no invented Bézier control point");
  const { pts, leftover } = parsePolyline(arc.path);
  assert.equal(leftover, "", "the path is a pure polyline through the server's points");
  assert.deepEqual(pts, shot.path, "every drawn vertex is a server path vertex");
  assert.deepEqual(pts[0], shot.launch, "the drawn arc starts at the server's launch");
  assert.deepEqual(
    pts.at(-1),
    { x: shot.landing.x, y: shot.landing.y },
    "the drawn arc ends at the server's landing",
  );

  // Curvature: the path bends away from the straight launch→landing chord
  // (a real ballistic arc, not a line), and the arc's vertex count carries
  // the server's curvature exactly.
  assert.ok(shot.path.length > 3, "the server path has intermediate stepped points");
  const a = shot.launch;
  const b = shot.landing;
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  let maxDeviation = 0;
  for (const p of shot.path) {
    const cross = Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y));
    maxDeviation = Math.max(maxDeviation, cross / chord);
  }
  assert.ok(maxDeviation > 5, `the flight arcs away from the chord by ${maxDeviation.toFixed(1)} px`);
});

test("B91.4 the projectile is a playback of the server's path, not a client simulation", () => {
  const game = startMatch(0);
  const id = activeId(game);
  const out = fire(game, id, 0, threeAimsFor(0)[1], 65);
  const shot = shotOf(out);
  let state = createShellState();
  state = applyServerMessage(state, createMessage("battle:damage", { events: [shot] }));

  // No flight override -> no projectile is invented.
  assert.deepEqual(buildRenderState(state, {}).projectiles, []);

  for (const tick of [0, 1, Math.floor(shot.ticks / 2), shot.ticks]) {
    const seconds = tick / 20;
    const render = buildRenderState(state, { flight: { seconds } });
    assert.equal(render.projectiles.length, 1, `tick ${tick}: one shell in flight`);
    const shell = render.projectiles[0];
    assert.equal(shell.x, shot.path[tick].x, `tick ${tick}: shell x is the server's x`);
    assert.equal(shell.y, shot.path[tick].y, `tick ${tick}: shell y is the server's y`);
  }
  // A changed local aim changes neither the projectile nor the trajectory:
  // the client cannot influence the outcome.
  const mid = buildRenderState(state, { flight: { seconds: 0.5 } });
  const withAim = buildRenderState(state, {
    flight: { seconds: 0.5 },
    aim: { typeId: 0, angle: 10, power: 10 },
  });
  assert.deepEqual(withAim.projectiles, mid.projectiles);
  assert.deepEqual(withAim.trajectory, mid.trajectory);

  // Playing the server path inside the renderer draws the shell there.
  const tick = Math.min(20, shot.ticks);
  const shellAt = buildRenderState(state, { flight: { seconds: tick / 20 } }).projectiles[0];
  const frame = buildFrame(fixture({ projectiles: [shellAt] }));
  const dot = findRole(frame, "projectile");
  assert.ok(dot, "the projectile command is drawn while a shell is in flight");
  // B92: the shell is its own design, drawn centred at the server path's
  // point via `at: [x, y]` — the drawn shell IS at the server path's x/y.
  assert.deepEqual(dot.at, [shellAt.x, shellAt.y], "the drawn shell sits at the server path's point");
});

// ── criterion 4: deterministic and server-authoritative ────────────────────

test("B91.5 the same inputs give the same flight (no clock, no randomness in shared/ or the shot)", () => {
  for (const file of [
    "shared/protocol.js",
    "shared/ballistics.js",
    "shared/aim.js",
    "shared/tilt.js",
    "shared/data.js",
    "shared/terrain.js",
    "shared/damage.js",
    "shared/turn.js",
    "shared/wind.js",
    "shared/weather.js",
    "shared/items.js",
    "shared/delay.js",
    "shared/movement.js",
    "shared/stage.js",
  ]) {
    let text;
    try {
      text = readFileSync(join(ROOT, file), "utf8");
    } catch {
      continue;
    }
    assert.equal(/Date\.now|Math\.random|performance\.now/.test(text), false, `${file} has no clock or random source`);
  }

  const shoot = () => {
    const game = startMatch(0);
    const id = activeId(game);
    return shotOf(fire(game, id, 0, threeAimsFor(0)[1], 60));
  };
  const first = shoot();
  const second = shoot();
  assert.deepEqual(first.path, second.path, "two identical matches give the same flight path");
  assert.deepEqual(first.launch, second.launch);
  assert.deepEqual(first.landing, second.landing);
});

// ── criterion 2/3/6: the muzzle is measured and shared by art and physics ──

test("B91.6 the renderer's muzzle point and the server's launch point are the same computation for all 16 mobiles at three aims", () => {
  let checked = 0;
  for (const mobile of MOBILES) {
    for (const angle of threeAimsFor(mobile.typeId)) {
      const game = startMatch(mobile.typeId);
      const id = activeId(game);
      const combatant = game.combatants.get(id);
      const anchor = { x: combatant.x, y: combatant.y };
      const heights = [...game.terrain.heights];
      const expectedFacing = combatant.side === "left" ? "right" : "left";
      // B91/B102: the launch is the TILTED muzzle — the upright muzzle
      // offset rotated by the ground tilt, and the world angle carries it.
      const tiltRad = groundTiltRadians(heights, anchor.x);
      const upright = muzzlePoint(mobile, {
        x: anchor.x,
        y: anchor.y,
        facing: expectedFacing,
        angle,
      });
      const expected = tiltedLaunch({
        anchor,
        muzzle: upright,
        aim: angle,
        facingRight: expectedFacing === "right",
        tiltRad,
      });
      const out = fire(game, id, mobile.typeId, angle, 60);
      const shot = shotOf(out);
      assert.ok(shot, `typeId ${mobile.typeId} at ${angle}°: the server resolved a shot`);
      assert.deepEqual(shot.launch, expected.launch, `typeId ${mobile.typeId} at ${angle}°: server launches from the tilted muzzle`);
      assert.equal(shot.worldAngle, expected.worldTheta, `typeId ${mobile.typeId} at ${angle}°: server world angle carries the tilt`);
      assert.notDeepEqual(
        shot.launch,
        anchor,
        `typeId ${mobile.typeId} at ${angle}°: launch is not the ground anchor`,
      );

      // The renderer's flash anchors at the same tilted muzzle point from
      // the same heightmap and art data (since 0 / time 0: no kick, bob or
      // travel offset yet).
      const frame = buildFrame(
        fixture({
          terrain: { heights },
          mobiles: [
            {
              id: `m-${mobile.typeId}`,
              typeId: mobile.typeId,
              x: anchor.x,
              y: anchor.y,
              facing: expectedFacing,
              seatColor: "#FF4D4D",
            },
          ],
          aim: { typeId: mobile.typeId, angle },
          shotFx: { typeId: mobile.typeId, since: 0 },
        }),
      );
      const flash = findRole(frame, "mobile-flash");
      assert.ok(flash, `typeId ${mobile.typeId} at ${angle}°: the muzzle flash is drawn`);
      assert.deepEqual(flash.muzzle, expected.launch, `typeId ${mobile.typeId} at ${angle}°: the renderer's tilted muzzle`);
      assert.equal(flash.worldAngle, expected.worldTheta, `typeId ${mobile.typeId} at ${angle}°: the renderer's tilt matches the server's`);
      assert.deepEqual(flash.flashCenter, expected.launch, `typeId ${mobile.typeId} at ${angle}°: the shell leaves where the flash is`);
      assert.deepEqual(flash.muzzle, shot.launch, `typeId ${mobile.typeId} at ${angle}°: art and physics agree`);
      checked += 1;
    }
  }
  assert.equal(checked, 48, "16 mobiles × 3 aims");
});

test("B91.7 the muzzle differs from the ground anchor for both facings and the rear-facing pair keeps its rest angle", () => {
  for (const mobile of MOBILES) {
    const anchor = { x: 300, y: 400 };
    for (const facing of ["right", "left"]) {
      for (const angle of [30, 45, 60, 135, 150]) {
        const muzzle = muzzlePoint(mobile, { ...anchor, facing, angle });
        assert.ok(Number.isFinite(muzzle.x) && Number.isFinite(muzzle.y));
        assert.ok(
          Math.hypot(muzzle.x - anchor.x, muzzle.y - anchor.y) > 1,
          `${mobile.name} ${facing} ${angle}°: muzzle is a real offset from the anchor`,
        );
      }
    }
  }
  // The rear-facing pair's resting bore points backwards (180°).
  for (const mobile of MOBILES.filter((m) => m.rearFacing)) {
    const anchor = { x: 300, y: 400 };
    const left = muzzlePoint(mobile, { ...anchor, facing: "left", angle: null });
    const right = muzzlePoint(mobile, { ...anchor, facing: "right", angle: null });
    assert.notDeepEqual(left, right, `${mobile.name}: facing mirrors the muzzle`);
  }
  // The computation reads the art data: anchor, viewBox width, barrel pivot,
  // rest angle and muzzleDistance — no hard-coded muzzle geometry.
  for (const mobile of MOBILES) {
    const x = 100;
    const y = 200;
    const rad = (mobile.barrel.restAngle * Math.PI) / 180;
    const expectedRight = {
      x:
        x -
        mobile.groundAnchor[0] +
        mobile.barrel.pivot[0] +
        Math.cos(rad) * mobile.barrel.muzzleDistance,
      y:
        y -
        mobile.groundAnchor[1] +
        mobile.barrel.pivot[1] +
        Math.sin(rad) * mobile.barrel.muzzleDistance,
    };
    const expectedLeft = {
      x:
        x -
        mobile.groundAnchor[0] +
        mobile.viewBox[2] -
        (mobile.barrel.pivot[0] + Math.cos(rad) * mobile.barrel.muzzleDistance),
      y:
        y -
        mobile.groundAnchor[1] +
        mobile.barrel.pivot[1] +
        Math.sin(rad) * mobile.barrel.muzzleDistance,
    };
    assert.deepEqual(
      muzzlePoint(mobile, { x, y, facing: "right", angle: null }),
      expectedRight,
      `${mobile.name}: right-facing rest muzzle from the art data`,
    );
    assert.deepEqual(
      muzzlePoint(mobile, { x, y, facing: "left", angle: null }),
      expectedLeft,
      `${mobile.name}: left-facing rest muzzle from the art data`,
    );
  }
});
