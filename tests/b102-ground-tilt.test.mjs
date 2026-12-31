// tests/b102-ground-tilt.test.mjs — B102: the ground tilts the shot.
//
// The ORIGINAL's rule (reference §2.3 [BINARY], spec.md §5 Prov: asm):
// θ = aim + slope, or 180 − (aim + slope) facing the other way, folded
// into the native launch angle every tick. The measurement (25-unit
// sample, ±0.8 rad cap) is the designer's pick (adaptation).
//
// 1: one shared deterministic tilt function (heights + x in, rad out;
//    interpolated; capped; no clock/random/renderer).
// 2: worldTheta = (facingRight ? aim : 180 − aim) − degrees(tilt); may
//    leave 0..180; ballistics accept any degree; rounding consistent both
//    ends (client's computed angle === server's launched angle).
// 3: the server launches from the TILTED muzzle (offset rotated by the
//    tilt before the anchor is added).
// 4: the client computes the same tilt from the same heightmap; its
//    launch point and angle EQUAL the server's reported launch — both
//    facings, slope and flat.
// 5: flat ground: tilt 0, launch angle == aim (B101 preserved exactly).
// 6: uphill raises / downhill lowers, both facings (runtime shots).
// 7: the tilt follows the ground — a crater edge changes, a walk changes.
// 8: rear-facing mobiles (aim 130..170) use the same formula.
// 9: the slope is STRATEGY — reach changes. The criterion's claimed
//    "uphill > flat > downhill" ordering is inverted by the rule itself;
//    recorded FAIL-with-reason and the test pins the measured order.
// 10: the ground changes the world angle and the reach, never the legal
//    aim — the clamp and true-angle band read the aim alone; the band's
//    axis is labelled `ours` in spec.md.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer } from "../server/server.js";
import { createMessage } from "../shared/protocol.js";
import {
  TILT_SAMPLE_UNITS,
  TILT_CAP_RAD,
  groundTiltRadians,
  worldThetaWithTilt,
  tiltedLaunch,
} from "../shared/tilt.js";
import {
  SINE_LUT,
  sinDeg,
  createProjectile,
  forceMaxFor,
  launchVelocity,
  nativePower,
  stepProjectile,
} from "../shared/ballistics.js";
import {
  worldAngleFor,
  validateAim,
  isFalseAngle,
  getTrueAngleBand,
  getAimClamp,
  isRearFacing,
} from "../shared/aim.js";
import { carveCrater, surfaceYAtColumn } from "../shared/terrain.js";
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { muzzlePoint } from "../art/src/mobiles/rig.js";
import { buildFrame } from "../client/render/canvas2d.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

function startMatch(typeId) {
  const game = new GameServer();
  game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
  game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
  game.receive("c1", createMessage("room:tankSelect", { typeId }));
  game.receive("c2", createMessage("room:tankSelect", { typeId }));
  game.receive("c1", createMessage("room:ready", { ready: true }));
  const out = game.handleIntent("c2", createMessage("room:ready", { ready: true }));
  assert.ok(out.find((m) => m.type === "turn:state"), "match started");
  return game;
}

function fire(game, clientId, typeId, angle, power = 60) {
  return game.handleIntent(
    clientId,
    createMessage("turn:shot", { typeId, shot: "S1", angle, power, itemId: null }),
  );
}

function eventsOf(messages) {
  const battle = messages.find((m) => m.type === "battle:damage");
  return battle ? battle.events : [];
}

function shotOf(messages) {
  return eventsOf(messages).find((e) => e.type === "shot");
}

function activePlayer(game) {
  return game.room.players.find((p) => p.slot === game.activeSlot());
}

/** Seat both combatants on the current heightmap (a synthetic terrain
 * replaces the spawn surface under them). */
function reseat(game) {
  const cell = game.terrain.cellSize;
  for (const combatant of game.combatants.values()) {
    const col = Math.max(
      0,
      Math.min(game.terrain.cols - 1, Math.floor(combatant.x / cell)),
    );
    combatant.y = surfaceYAtColumn(game.terrain.heights, col);
  }
}

/** A linear slope, `g > 0` uphill toward the mobile's facing, `g < 0`
 * downhill, `g === 0` flat (heights are ROW indices; 0.1 row/col is
 * tan ≈ 0.1, ≈ 5.7°). Seats both combatants on the new surface. */
function setSlope(game, facingRight, g) {
  const cols = game.terrain.cols;
  const heights = [];
  for (let col = 0; col < cols; col += 1) {
    heights.push(
      g === 0 ? 40 : facingRight ? 40 - g * col : 40 + g * col,
    );
  }
  game.terrain.heights = heights;
  reseat(game);
  return heights;
}

/** Advance the turn to `clientId` (the other player passes with a
 * vertical / off-behind shot) then return the shot-time state and fire. */
function shootOnSlope(typeId, facingRight, g, aim, power = 60) {
  const game = startMatch(typeId);
  setSlope(game, facingRight, g);
  const clientId = facingRight ? "c1" : "c2";
  if (activePlayer(game).id !== clientId) {
    const passer = activePlayer(game);
    const clamp = getAimClamp(passer.typeId, "S1");
    const passAim = clamp.min <= 90 && 90 <= clamp.max ? 90 : clamp.min;
    fire(game, passer.id, passer.typeId, passAim, power);
  }
  assert.equal(activePlayer(game).id, clientId, `${clientId} is the active shooter`);
  const shooter = game.combatants.get(clientId);
  const anchor = { x: shooter.x, y: shooter.y };
  const heights = [...game.terrain.heights];
  const wind = { force: game.wind.force, angle: game.wind.angle };
  const out = fire(game, clientId, typeId, aim, power);
  const shot = shotOf(out);
  assert.ok(shot, `typeId ${typeId} facing ${facingRight ? "right" : "left"} aim ${aim}: shot resolved`);
  return { game, shot, anchor, heights, wind, clientId };
}

function fixture({ heights, mobile, aim, shotFx }) {
  return {
    camera: { x: 0, y: 0 },
    progress: 0,
    weather: 0,
    time: 0,
    reduceMotion: true,
    terrain: { heights },
    mobiles: [mobile],
    aim,
    shotFx,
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

const LAUNCH_AIM = 33;
const LAUNCH_POWER = 60;
const LAUNCH_TYPE = 5;

function expectedLaunch(heights, anchor, facingRight, aim) {
  const facing = facingRight ? "right" : "left";
  const tiltRad = groundTiltRadians(heights, anchor.x);
  const upright = muzzlePoint(BY_TYPE_ID[LAUNCH_TYPE], {
    x: anchor.x,
    y: anchor.y,
    facing,
    angle: aim,
  });
  return {
    tiltRad,
    upright,
    ...tiltedLaunch({
      anchor,
      muzzle: upright,
      aim,
      facingRight,
      tiltRad,
    }),
  };
}

// ── 1: one shared, deterministic tilt function ─────────────────────────────

test("B102.1 one shared deterministic tilt: 25-unit interpolated sample, ±0.8 rad cap, no clock/random/renderer", () => {
  const src = readFileSync(join(ROOT, "shared/tilt.js"), "utf8");
  assert.doesNotMatch(src, /Date\.now|Math\.random|performance\.now/, "no clock or random source");
  const imports = [...src.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
  assert.ok(imports.includes("./terrain.js"), "tilt.js reads the shared terrain cell size");
  assert.ok(imports.includes("./aim.js"), "tilt.js composes the shared aim-to-world mapping");
  for (const specifier of imports) {
    assert.ok(specifier.startsWith("./"), `tilt.js imports only shared siblings (got ${specifier})`);
    assert.doesNotMatch(specifier, /render|client|^\.\.\//, "no renderer or client import");
  }
  assert.equal(groundTiltRadians.length, 2, "groundTiltRadians takes the heightmap and x — nothing else");

  // Flat ground: tilt 0.
  const flat = new Array(128).fill(40);
  assert.equal(groundTiltRadians(flat, 640), 0);

  // Linear slope: the tilt is signed — a slope rising toward +x
  // (40 - g*col) gives atan2(-50g, 50) = -atan(g).
  const g = 0.1;
  const slope = [];
  for (let col = 0; col < 128; col += 1) slope.push(40 - g * col);
  const expected = -Math.atan(g);
  assert.ok(Math.abs(groundTiltRadians(slope, 640) - expected) < 1e-9, "linear slope tilt = -atan(g)");

  // INTERPOLATED: a step between column 63 and 64, sampled so x+25 falls
  // half-way between them — the surface is read at the interpolated row
  // (39.5), not the floored cell (40 would give tilt 0).
  const step = [];
  for (let col = 0; col < 128; col += 1) step.push(col < 64 ? 40 : 39);
  const atInterp = groundTiltRadians(step, 610); // x+25 = 635 px = col 63.5
  const want = Math.atan2((39.5 - 40) * 10, 50);
  assert.ok(
    Math.abs(atInterp - want) < 1e-9,
    `interpolated sample at col 63.5: ${atInterp} vs ${want}`,
  );

  // The cap: a steep step saturates at ±0.8 rad rather than growing.
  const high = new Array(128).fill(40);
  const low = new Array(128).fill(10);
  const cliffDown = [...high.slice(0, 64), ...low.slice(64)];
  assert.equal(groundTiltRadians(cliffDown, 640), -TILT_CAP_RAD);
  const cliffUp = [...low.slice(0, 64), ...high.slice(64)];
  assert.equal(groundTiltRadians(cliffUp, 640), TILT_CAP_RAD);
  assert.equal(TILT_SAMPLE_UNITS, 25);
  assert.equal(TILT_CAP_RAD, 0.8);
});

// ── 2: the world angle carries the tilt ────────────────────────────────────

test("B102.2 worldTheta = base − degrees(tilt); may leave 0..180; ballistics accept any degree; rounding consistent both ends", () => {
  const tilt = 0.3; // rad
  const deg = (tilt * 180) / Math.PI;
  assert.ok(Math.abs(worldThetaWithTilt(33, true, tilt) - (33 - deg)) < 1e-12);
  assert.ok(Math.abs(worldThetaWithTilt(33, false, tilt) - (147 - deg)) < 1e-12);

  // May leave 0..180 in either direction.
  const neg = worldThetaWithTilt(10, true, TILT_CAP_RAD);
  assert.ok(neg < 0, `worldTheta ${neg} may go below 0`);
  const over = worldThetaWithTilt(5, false, -TILT_CAP_RAD);
  assert.ok(over > 180, `worldTheta ${over} may exceed 180`);
  for (const theta of [neg, over]) {
    const v = launchVelocity(theta, 1000);
    assert.ok(Number.isFinite(v.x) && Number.isFinite(v.y), `launchVelocity accepts ${theta}`);
  }

  // sinDeg accepts ANY degree — integer angles are unchanged, fractional
  // ones floor to their LUT cell deterministically (one rounding rule).
  assert.equal(sinDeg(45), SINE_LUT[45]);
  assert.equal(sinDeg(359), SINE_LUT[359]);
  assert.equal(sinDeg(33.9), SINE_LUT[33]);
  assert.equal(sinDeg(-35.8), SINE_LUT[324]); // floor(-35.8) = -36 -> 324
  assert.ok(Number.isFinite(sinDeg(200.4)));

  // The client's computed angle and the server's launched angle are the
  // SAME number, not two roundings — asserted on a slope below in B102.3/4
  // (flash.worldAngle === shot.worldAngle, and the server flight follows the
  // client's number).
  for (const facingRight of [true, false]) {
    const res = shootOnSlope(LAUNCH_TYPE, facingRight, 0.1, LAUNCH_AIM, LAUNCH_POWER);
    const frame = buildFrame(
      fixture({
        heights: res.heights,
        mobile: {
          id: "m",
          typeId: LAUNCH_TYPE,
          x: res.anchor.x,
          y: res.anchor.y,
          facing: facingRight ? "right" : "left",
          seatColor: "#FF4D4D",
        },
        aim: { typeId: LAUNCH_TYPE, angle: LAUNCH_AIM },
        shotFx: { typeId: LAUNCH_TYPE, since: 0 },
      }),
    );
    const flash = findRole(frame, "mobile-flash");
    assert.equal(flash.worldAngle, res.shot.worldAngle, "client's computed world angle === server's launched angle");
    const projectile = createProjectile({
      typeId: LAUNCH_TYPE,
      theta: flash.worldAngle,
      power: nativePower(LAUNCH_POWER, forceMaxFor(LAUNCH_TYPE)),
      position: res.shot.launch,
      wind: res.wind,
    });
    stepProjectile(projectile);
    assert.equal(
      res.shot.path[1].x,
      projectile.position.x / 256,
      "the server's first tick is the flight of the client's computed angle",
    );
    assert.equal(
      res.shot.path[1].y,
      projectile.position.y / 256,
      "the server's first tick is the flight of the client's computed angle",
    );
  }
});

// ── 3 + 4: the server launches from the tilted muzzle; client == server ─────

test("B102.3/B102.4 the server launches from the tilted muzzle and the client's launch point and angle equal it, both facings, slope and flat", () => {
  let checked = 0;
  for (const facingRight of [true, false]) {
    for (const g of [0, 0.1]) {
      const res = shootOnSlope(LAUNCH_TYPE, facingRight, g, LAUNCH_AIM, LAUNCH_POWER);
      const { shot, anchor, heights } = res;
      const facing = facingRight ? "right" : "left";
      const expected = expectedLaunch(heights, anchor, facingRight, LAUNCH_AIM);
      if (g === 0) {
        assert.equal(expected.tiltRad, 0, "flat ground: tilt 0");
      } else {
        assert.ok(Math.abs(expected.tiltRad) > 0.05, `slope tilt is real (${expected.tiltRad})`);
        assert.ok(
          Math.abs(shot.worldAngle - worldAngleFor(LAUNCH_AIM, facingRight)) > 1,
          "the slope changes the world angle",
        );
      }
      // The server launches from the TILTED muzzle and with the tilted angle.
      assert.deepEqual(
        shot.launch,
        expected.launch,
        `facing ${facing} g=${g}: server launches from the tilted muzzle`,
      );
      assert.equal(
        shot.worldAngle,
        expected.worldTheta,
        `facing ${facing} g=${g}: server world angle carries the tilt`,
      );
      assert.equal(shot.angle, LAUNCH_AIM, "the wire still carries the aim");
      if (g > 0) {
        assert.notDeepEqual(
          shot.launch,
          expected.upright,
          "the tilted muzzle is not the upright muzzle on a slope",
        );
      }

      // The client computes the same tilt from the SAME heightmap and
      // mobile anchor; its launch point and angle equal the server's.
      const frame = buildFrame(
        fixture({
          heights,
          mobile: {
            id: `m-${LAUNCH_TYPE}`,
            typeId: LAUNCH_TYPE,
            x: anchor.x,
            y: anchor.y,
            facing,
            seatColor: "#FF4D4D",
          },
          aim: { typeId: LAUNCH_TYPE, angle: LAUNCH_AIM },
          shotFx: { typeId: LAUNCH_TYPE, since: 0 },
        }),
      );
      const flash = findRole(frame, "mobile-flash");
      assert.ok(flash, `facing ${facing} g=${g}: the muzzle flash is drawn`);
      assert.equal(flash.tiltRad, expected.tiltRad, "client tilt === server tilt");
      assert.equal(flash.worldAngle, shot.worldAngle, "client angle === server angle (one number)");
      assert.deepEqual(flash.muzzle, shot.launch, "client launch point === server launch point");
      assert.deepEqual(flash.flashCenter, shot.launch, "the shell leaves where the flash is");
      checked += 1;
    }
  }
  assert.equal(checked, 4, "both facings x (slope, flat)");
});

// ── 5: flat ground changes nothing ─────────────────────────────────────────

test("B102.5 flat ground: tilt 0 and the launch angle equals the aim (B101 preserved exactly)", () => {
  for (const facingRight of [true, false]) {
    const res = shootOnSlope(LAUNCH_TYPE, facingRight, 0, LAUNCH_AIM, LAUNCH_POWER);
    const { shot, anchor, heights, wind } = res;
    const facing = facingRight ? "right" : "left";
    assert.equal(groundTiltRadians(heights, anchor.x), 0, "flat ground: tilt 0");
    assert.equal(shot.worldAngle, worldAngleFor(LAUNCH_AIM, facingRight), "launch angle equals the aim mapping exactly");
    const upright = muzzlePoint(BY_TYPE_ID[LAUNCH_TYPE], {
      x: anchor.x,
      y: anchor.y,
      facing,
      angle: LAUNCH_AIM,
    });
    assert.deepEqual(shot.launch, upright, "flat ground: the launch is the B91 upright muzzle, unchanged");
    assert.equal(shot.angle, LAUNCH_AIM);
    // The B101 flight is preserved exactly on flat ground.
    const projectile = createProjectile({
      typeId: LAUNCH_TYPE,
      theta: worldAngleFor(LAUNCH_AIM, facingRight),
      power: nativePower(LAUNCH_POWER, forceMaxFor(LAUNCH_TYPE)),
      position: upright,
      wind,
    });
    for (let i = 1; i < shot.path.length; i += 1) {
      stepProjectile(projectile);
      assert.equal(shot.path[i].x, projectile.position.x / 256, `flat path[${i}].x is the B101 flight`);
      assert.equal(shot.path[i].y, projectile.position.y / 256, `flat path[${i}].y is the B101 flight`);
    }
    assert.equal(projectile.ticks, shot.ticks);
  }
});

// ── 6: uphill raises, downhill lowers, both facings ────────────────────────

test("B102.6 uphill raises and downhill lowers the shot, for both facings", () => {
  for (const facingRight of [true, false]) {
    const base = worldAngleFor(LAUNCH_AIM, facingRight);
    const up = shootOnSlope(LAUNCH_TYPE, facingRight, 0.1, LAUNCH_AIM, LAUNCH_POWER);
    const down = shootOnSlope(LAUNCH_TYPE, facingRight, -0.1, LAUNCH_AIM, LAUNCH_POWER);
    const facing = facingRight ? "right" : "left";
    // "Raises" = more upward in the world frame (closer to 90°).
    const upDistance = Math.abs(up.shot.worldAngle - 90);
    const downDistance = Math.abs(down.shot.worldAngle - 90);
    assert.ok(
      upDistance < Math.abs(base - 90),
      `facing ${facing}: uphill raises the shot (${up.shot.worldAngle} vs base ${base})`,
    );
    assert.ok(
      downDistance > Math.abs(base - 90),
      `facing ${facing}: downhill lowers the shot (${down.shot.worldAngle} vs base ${base})`,
    );
    assert.equal(
      up.shot.worldAngle,
      worldThetaWithTilt(LAUNCH_AIM, facingRight, groundTiltRadians(up.heights, up.anchor.x)),
    );
    assert.equal(
      down.shot.worldAngle,
      worldThetaWithTilt(LAUNCH_AIM, facingRight, groundTiltRadians(down.heights, down.anchor.x)),
    );
  }
});

// ── 7: the tilt follows the ground as it changes ───────────────────────────

test("B102.7 the tilt follows the ground: a crater edge changes, and a walk on curved ground changes it", () => {
  // Crater edge: flat ground has no tilt; carving lowers the edge columns
  // and the tilt at the crater's edge changes.
  const flat = new Array(128).fill(40);
  const edgeX = 56 * 10; // the crater's edge column
  assert.equal(groundTiltRadians(flat, edgeX), 0, "flat ground: no tilt");
  carveCrater({ heights: flat, cols: 128, rows: 72 }, { col: 60, row: 40 }, 4, 0);
  const after = groundTiltRadians(flat, edgeX);
  assert.ok(Math.abs(after) > 0, `the tilt at the crater's edge changed: ${after}`);
  assert.equal(groundTiltRadians(flat, 10 * 10), 0, "the change is local to the crater");

  // A walk: the tilt is a pure function of the current heightmap and x, so
  // moving x on curved ground updates it with no extra bookkeeping.
  const game = startMatch(LAUNCH_TYPE);
  const curved = [];
  for (let col = 0; col < 128; col += 1) curved.push(40 + 0.005 * (col - 64) * (col - 64));
  game.terrain.heights = curved;
  reseat(game);
  const active = activePlayer(game);
  const mover = game.combatants.get(active.id);
  const oldX = mover.x;
  const tiltBefore = groundTiltRadians(curved, oldX);
  const moveOut = game.handleIntent(active.id, createMessage("turn:move", { direction: "right" }));
  assert.ok(moveOut.some((m) => m.type === "turn:state"), "the walk resolved");
  assert.equal(mover.x, oldX + 20, "the mobile walked 20 px");
  const tiltAfter = groundTiltRadians(curved, mover.x);
  assert.notEqual(tiltAfter, tiltBefore, "walking on curved ground changes the tilt");
  assert.equal(
    tiltAfter,
    groundTiltRadians(game.terrain.heights, mover.x),
    "the tilt after the walk is recomputed from the current heightmap and x",
  );
  // A fall changes y only; the tilt does not take y as an input (arity 2),
  // so the same pure function stays correct after a fall and after a walk.
  assert.equal(groundTiltRadians.length, 2, "the tilt reads heights and x only — never y");
});

// ── 8: rear-facing mobiles use the same formula ────────────────────────────

test("B102.8 a rear-facing mobile (aim 130..170) tilts by the same formula", () => {
  for (const typeId of [2, 15]) {
    assert.equal(isRearFacing(typeId), true, `typeId ${typeId} is rear-facing`);
    const clamp = getAimClamp(typeId, "S1");
    assert.ok(clamp.min >= 130 && clamp.max <= 170, `typeId ${typeId} S1 clamp is inside 130..170`);
    for (const facingRight of [true, false]) {
      for (const aim of [clamp.min, 150, clamp.max]) {
        const res = shootOnSlope(typeId, facingRight, 0.1, aim, 60);
        const tilt = groundTiltRadians(res.heights, res.anchor.x);
        assert.ok(Math.abs(tilt) > 0.05, "slope tilt is real");
        const base = worldAngleFor(aim, facingRight);
        assert.equal(
          res.shot.worldAngle,
          worldThetaWithTilt(aim, facingRight, tilt),
          `typeId ${typeId} facing ${facingRight ? "right" : "left"} aim ${aim}: same formula`,
        );
        assert.ok(
          Math.abs(res.shot.worldAngle - base + (tilt * 180) / Math.PI) < 1e-12,
          `typeId ${typeId} aim ${aim}: tilt subtracted exactly as for any aim`,
        );
        // The rear band still launches opposite the facing, now tilted.
        const facingSign = facingRight ? 1 : -1;
        const dx = res.shot.path[1].x - res.shot.path[0].x;
        assert.ok(
          dx * facingSign < 0,
          `typeId ${typeId} facing ${facingRight ? "right" : "left"} aim ${aim}: launches opposite the facing`,
        );
        assert.ok(
          (res.shot.landing.x - res.shot.launch.x) * facingSign < 0,
          `typeId ${typeId} facing ${facingRight ? "right" : "left"} aim ${aim}: lands behind the mobile`,
        );
      }
    }
  }
});

// ── 9: the slope is STRATEGY — reach changes with the ground ───────────────

// The criterion's claimed ordering ("uphill > flat > downhill") is
// physically INVERTED by the rule itself and is recorded FAIL-with-reason.
// The barrel and the ground tilt TOGETHER (θ = aim + slope), so relative to
// the ground the launch angle is unchanged; on an uphill the ground rises
// toward the flight and gravity pulls back along the slope, so the shell
// lands SHORTER; downhill the ground falls away and gravity pulls with the
// flight, so it lands LONGER. The strategy is still real — the slope changes
// which column is reached for the same aim and power — and this test pins
// the measured order: uphill < flat < downhill, for both facings.
test("B102.9 the slope changes the reach (strategy is real); the claimed 'uphill > flat > downhill' ordering is inverted — FAIL-with-reason", () => {
  const aim = LAUNCH_AIM;
  const power = LAUNCH_POWER;
  for (const facingRight of [true, false]) {
    const reach = {};
    for (const [kind, g] of [["uphill", 0.1], ["flat", 0], ["downhill", -0.1]]) {
      const res = shootOnSlope(LAUNCH_TYPE, facingRight, g, aim, power);
      reach[kind] = Math.abs(res.shot.landing.x - res.shot.launch.x);
    }
    const facing = facingRight ? "right" : "left";
    assert.ok(
      reach.uphill < reach.flat && reach.flat < reach.downhill,
      `facing ${facing}: measured uphill ${reach.uphill.toFixed(1)}, flat ${reach.flat.toFixed(1)}, ` +
        `downhill ${reach.downhill.toFixed(1)} — uphill < flat < downhill; the criterion's ` +
        `claimed uphill > flat > downhill ordering is inverted (FAIL-with-reason)`,
    );
    assert.ok(
      reach.flat - reach.uphill > 5 && reach.downhill - reach.flat > 5,
      `facing ${facing}: the slope visibly changes the reach`,
    );
  }
});

// ── 10: the ground changes the world angle, never the legal aim ─────────────

test("B102.10 the clamp and the true-angle band never see the ground; the band axis is labelled ours in spec.md", () => {
  const typeId = 5;
  const clamp = getAimClamp(typeId, "S1");
  // The clamp signature is the aim alone (no terrain term).
  assert.equal(validateAim.length, 3, "validateAim(typeId, shot, aim) — no ground input");
  assert.equal(isFalseAngle.length, 3, "isFalseAngle(typeId, shot, aim) — no ground input");
  for (const aim of [clamp.min, 33, clamp.max]) {
    assert.equal(validateAim(typeId, "S1", aim), aim, `aim ${aim} is legal on any ground`);
  }
  assert.throws(() => validateAim(typeId, "S1", clamp.min - 1), /outside the S1 clamp/);
  assert.throws(() => validateAim(typeId, "S1", clamp.max + 1), /outside the S1 clamp/);

  // The server rejects the SAME out-of-clamp aim on a slope as on flat ground
  // (a forged intent returns no broadcast), and accepts the same legal aim.
  for (const g of [0, 0.1]) {
    const game = startMatch(typeId);
    setSlope(game, true, g);
    assert.deepEqual(
      fire(game, "c1", typeId, clamp.min - 1, 60),
      [],
      `g=${g}: out-of-clamp aim rejected on the ground`,
    );
    assert.deepEqual(
      fire(game, "c1", typeId, clamp.max + 1, 60),
      [],
      `g=${g}: out-of-clamp aim rejected on the ground`,
    );
    const out = fire(game, "c1", typeId, 33, 60);
    const shot = shotOf(out);
    assert.ok(shot, `g=${g}: the same in-clamp aim fires`);
    assert.equal(shot.angle, 33, "the shot still reports the aim");
  }

  // The true-angle band reads the aim too — its verdict is identical on
  // flat ground and on a slope for the same aim.
  const band = getTrueAngleBand(2, "S1");
  for (const aim of [band.min, band.max, band.min - 1, band.max + 1]) {
    assert.equal(isFalseAngle(2, "S1", aim), aim < band.min || aim > band.max, "band is the aim's band");
  }

  // The band's WORLD-vs-own-frame axis is ours, and spec.md labels it ours.
  const spec = readFileSync(join(ROOT, "docs/thors-hammer-1to1/spec.md"), "utf8");
  const bandRow = spec
    .split("\n")
    .find((line) => /true-angle band/i.test(line) && /axis/i.test(line));
  assert.ok(bandRow, "spec.md carries the true-angle band axis row");
  assert.match(bandRow, /\|\s*ours\s*\|\s*adaptation\s*\|/, "the band axis row is labelled Prov ours / adaptation");
});
