// tests/b101-shot-direction.test.mjs — B101: the shot leaves the way the
// barrel points.
//
// The aim a player sends is in the player's own frame (0 = straight ahead
// along the mobile's facing, 90 = up, 180 = back). The ballistics read the
// world frame (0 = +x/right, 90 = up, 180 = -x/left). The one shared
// mapping is worldAngleFor(aim, facingRight) in shared/aim.js.
//
// Criterion 1: one shared exported function decides the world angle; the
// aim clamp, true-angle band and 3° quantiser still apply to the aim.
// Criterion 2: the server launches with the world angle; the event still
// carries the aim.
// Criterion 3: all 16 mobiles x three aims (clamp min/mid/max) x both sides
// launch with the x sign matching the facing.
// Criterion 4: the rear-facing band 130..170 launches opposite the facing,
// for both facings and the rear-facing mobiles themselves.
// Criterion 5: the drawn barrel and the server's flight path agree — the
// first segment of the server's path points the same way as the barrel.
// Criterion 6: the assertions are properties of the flight (x sign, side of
// travel), not snapshots of current numbers.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer } from "../server/server.js";
import { createMessage } from "../shared/protocol.js";
import * as aimModule from "../shared/aim.js";

const {
  getAimClamp,
  getTrueAngleBand,
  isFalseAngle,
  isRearFacing,
  quantiseAngle,
  validateAim,
} = aimModule;
const worldAngleFor = aimModule.worldAngleFor;
import { groundTiltRadians, worldThetaWithTilt, rotateOffset } from "../shared/tilt.js";

/** The mapping as B101 states it, used to drive the runtime checks so this
 * probe fails on the shot's direction (criterion 6), not on an import. */
function worldAngle(aim, facingRight) {
  return facingRight ? aim : 180 - aim;
}
import {
  createProjectile,
  forceMaxFor,
  launchVelocity,
  nativePower,
  stepProjectile,
} from "../shared/ballistics.js";
import { MOBILES } from "../art/src/mobiles/index.js";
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

function fire(game, clientId, typeId, angle, power = 60, shot = "S1") {
  return game.handleIntent(
    clientId,
    createMessage("turn:shot", { typeId, shot, angle, power, itemId: null }),
  );
}

function shotOf(messages) {
  const battle = messages.find((m) => m.type === "battle:damage");
  const events = battle ? battle.events : [];
  return events.find((e) => e.type === "shot");
}

function threeAimsFor(typeId) {
  const clamp = getAimClamp(typeId, "S1");
  return [clamp.min, Math.round((clamp.min + clamp.max) / 2), clamp.max];
}

/** Fire once from each side of a same-type match (c1 is left, c2 right). */
function shotsBothSides(typeId, angle, power = 60) {
  const game = startMatch(typeId);
  const beforeLeft = { force: game.wind.force, angle: game.wind.angle };
  const c1 = game.combatants.get("c1");
  const leftAnchor = { x: c1.x, y: c1.y };
  const leftHeights = [...game.terrain.heights];
  const tiltLeft = groundTiltRadians(leftHeights, leftAnchor.x);
  const leftOut = fire(game, "c1", typeId, angle, power);
  const leftShot = shotOf(leftOut);
  assert.ok(leftShot, `typeId ${typeId} angle ${angle}: left-side shot resolved`);
  const beforeRight = { force: game.wind.force, angle: game.wind.angle };
  const c2 = game.combatants.get("c2");
  const rightAnchor = { x: c2.x, y: c2.y };
  const rightHeights = [...game.terrain.heights];
  const tiltRight = groundTiltRadians(rightHeights, rightAnchor.x);
  const rightOut = fire(game, "c2", typeId, angle, power);
  const rightShot = shotOf(rightOut);
  assert.ok(rightShot, `typeId ${typeId} angle ${angle}: right-side shot resolved`);
  return {
    game,
    left: {
      shot: leftShot,
      clientId: "c1",
      side: "left",
      facingRight: true,
      facing: "right",
      wind: beforeLeft,
      tilt: tiltLeft,
      anchor: leftAnchor,
      heights: leftHeights,
    },
    right: {
      shot: rightShot,
      clientId: "c2",
      side: "right",
      facingRight: false,
      facing: "left",
      wind: beforeRight,
      tilt: tiltRight,
      anchor: rightAnchor,
      heights: rightHeights,
    },
  };
}

function firstStep(shot) {
  const a = shot.path[0];
  const b = shot.path[1];
  return { dx: b.x - a.x, dy: b.y - a.y };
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

function findRole(frame, role, mobileId = null) {
  for (const pass of frame.passes) {
    for (const cmd of pass.commands) {
      if (cmd.sceneRole !== role) continue;
      if (mobileId !== null && cmd.mobileId !== mobileId) continue;
      return cmd;
    }
  }
  return null;
}

/** The drawn barrel's world direction, read from the renderer's own command
 * chain (the mirror is outside the chain, then the chain's rotations). */
function drawnBarrelDirection(cmd) {
  let totalDeg = 0;
  for (const op of cmd.chain ?? []) {
    if (Array.isArray(op.r) && typeof op.r[0] === "number") totalDeg += op.r[0];
  }
  const rad = (totalDeg * Math.PI) / 180;
  let dx = Math.cos(rad);
  const dy = Math.sin(rad);
  if (cmd.mirror) dx = -dx;
  return { dx, dy };
}

// ── criterion 1: one shared mapping, applied to the aim ────────────────────

test("B101.1 shared/aim.js exports ONE worldAngleFor(aim, facingRight), and the aim clamp/band/quantiser still apply to the aim", () => {
  assert.equal(typeof worldAngleFor, "function", "worldAngleFor is exported from shared/aim.js");
  for (const aim of [0, 10, 33, 45, 90, 130, 150, 170, 180]) {
    assert.equal(worldAngleFor(aim, true), aim, `right-facing aim ${aim} is already a world angle`);
    assert.equal(worldAngleFor(aim, false), 180 - aim, `left-facing aim ${aim} mirrors to ${180 - aim}`);
  }

  // The world angle is exact — it is never itself clamped or quantised.
  for (const aim of [44, 45, 46, 47, 148, 149]) {
    assert.equal(worldAngleFor(aim, true), aim);
    assert.equal(worldAngleFor(aim, false), 180 - aim);
  }
  // The 3° quantiser still operates on the aim axis (unchanged).
  assert.equal(quantiseAngle(0), 0);
  assert.equal(quantiseAngle(2), 3);
  assert.equal(quantiseAngle(44), 45);
  assert.equal(quantiseAngle(46), 45);
  assert.equal(quantiseAngle(45), 45);

  // The aim clamp accepts the aim and rejects the mirrored world angle (for
  // a left-facing shooter, the clamp is still an aim clamp).
  for (const mobile of MOBILES) {
    const clamp = getAimClamp(mobile.typeId, "S1");
    assert.equal(validateAim(mobile.typeId, "S1", clamp.min), clamp.min);
    assert.equal(validateAim(mobile.typeId, "S1", clamp.max), clamp.max);
    const mirrored = worldAngleFor(clamp.min, false);
    if (mirrored < clamp.min || mirrored > clamp.max) {
      assert.throws(
        () => validateAim(mobile.typeId, "S1", mirrored),
        /outside the S1 clamp/,
        `typeId ${mobile.typeId}: the clamp is the AIM clamp, not the world-angle clamp`,
      );
    }
  }
  // The true-angle band still reads the aim: Antipode's band is narrower
  // than its clamp (130..170 vs 135..165), and the check is on the aim.
  const band = getTrueAngleBand(2, "S1");
  const clamp2 = getAimClamp(2, "S1");
  assert.ok(band.min > clamp2.min && band.max < clamp2.max, "Antipode S1 has a narrower true band");
  assert.equal(isFalseAngle(2, "S1", band.min), false);
  assert.equal(isFalseAngle(2, "S1", clamp2.min), true);

  // The server and the renderer import the SAME shared function. B102
  // composes the mapping with the ground tilt in shared/tilt.js, which
  // itself reads worldAngleFor — one mapping, one place.
  const serverSrc = readFileSync(join(ROOT, "server/server.js"), "utf8");
  const renderSrc = readFileSync(join(ROOT, "client/render/canvas2d.js"), "utf8");
  const tiltSrc = readFileSync(join(ROOT, "shared/tilt.js"), "utf8");
  assert.match(
    tiltSrc,
    /import\s*\{[^}]*\bworldAngleFor\b[^}]*\}\s*from\s*"\.\/aim\.js"/,
    "shared/tilt.js reads worldAngleFor from shared/aim.js",
  );
  assert.match(
    serverSrc,
    /import\s*\{[^}]*\btiltedLaunch\b[^}]*\}\s*from\s*"\.\.\/shared\/tilt\.js"/,
    "the server imports the shared tilted launch from shared/tilt.js",
  );
  assert.match(
    renderSrc,
    /import\s*\{[^}]*\btiltedLaunch\b[^}]*\}\s*from\s*"\.\.\/\.\.\/shared\/tilt\.js"/,
    "the renderer imports the shared tilted launch from the same shared module",
  );
});

// ── criterion 2: the server launches with the world angle, wire keeps aim ──

test("B101.2 the server launches with the world angle and the shot event still carries the aim", () => {
  for (const mobile of MOBILES) {
    const aims = threeAimsFor(mobile.typeId);
    const angle = aims[1];
    const { left, right } = shotsBothSides(mobile.typeId, angle);
    for (const entry of [left, right]) {
      const { shot, facingRight, wind } = entry;
      assert.equal(shot.angle, angle, `typeId ${mobile.typeId} ${entry.side}: the wire event carries the aim`);

      // B102: the ground tilts the shot — the world angle carries the tilt.
      const expectedTheta = worldThetaWithTilt(angle, facingRight, entry.tilt);
      const projectile = createProjectile({
        typeId: mobile.typeId,
        theta: expectedTheta,
        power: nativePower(60, forceMaxFor(mobile.typeId)),
        position: shot.launch,
        wind: wind,
      });
      for (let i = 1; i < shot.path.length; i += 1) {
        stepProjectile(projectile);
        assert.equal(
          shot.path[i].x,
          projectile.position.x / 256,
          `typeId ${mobile.typeId} ${entry.side}: path[${i}].x is the world-angle flight`,
        );
        assert.equal(
          shot.path[i].y,
          projectile.position.y / 256,
          `typeId ${mobile.typeId} ${entry.side}: path[${i}].y is the world-angle flight`,
        );
      }
      assert.equal(projectile.ticks, shot.ticks);
      assert.equal(shot.worldAngle, expectedTheta, "the event reports the world angle it launched with — the aim plus the B102 tilt, one number");
    }
  }
});

// ── criterion 3: every mobile, three aims, both sides ───────────────────────

test("B101.3 for all 16 mobiles x three aims (min/mid/max) x both sides, the launch follows the world angle (B101 mapping + B102 tilt)", () => {
  let checked = 0;
  for (const mobile of MOBILES) {
    for (const angle of threeAimsFor(mobile.typeId)) {
      const { left, right } = shotsBothSides(mobile.typeId, angle);
      for (const entry of [left, right]) {
        const { shot, facingRight } = entry;
        // B101 mapped the aim to the world; B102 folds in the ground tilt.
        const theta = worldThetaWithTilt(angle, facingRight, entry.tilt);
        const expected = createProjectile({
          typeId: mobile.typeId,
          theta,
          power: nativePower(60, forceMaxFor(mobile.typeId)),
          position: shot.launch,
          wind: entry.wind,
        });
        stepProjectile(expected);
        assert.equal(
          shot.path[1].x,
          expected.position.x / 256,
          `typeId ${mobile.typeId} ${entry.side} at ${angle}°: first step follows the mapped world angle`,
        );
        assert.equal(
          shot.path[1].y,
          expected.position.y / 256,
          `typeId ${mobile.typeId} ${entry.side} at ${angle}°: first step follows the mapped world angle`,
        );
        const { dx, dy } = firstStep(shot);
        if (angle === 90) {
          // On tilted ground the barrel at aim 90° leans with the ground,
          // so the launch follows the TILTED world angle, not "vertical".
          assert.ok(dy < 0, `typeId ${mobile.typeId} ${entry.side} at 90°: launch rises`);
        } else {
          // Horizontal direction is the mapped world angle's direction:
          // the facing way for forward aims, opposite for the rear band,
          // and a strongly tilted ground may lean an aim just past vertical
          // (B102) — compare against the mapped angle's own x component.
          const cos = Math.cos((theta * Math.PI) / 180);
          if (Math.abs(cos) > 0.15) {
            const sign = Math.sign(cos);
            assert.ok(
              dx * sign > 0,
              `typeId ${mobile.typeId} ${entry.side} at ${angle}°: launch dx=${dx} follows the world angle ${theta.toFixed(1)}°`,
            );
            assert.ok(
              (shot.landing.x - shot.launch.x) * sign > 0,
              `typeId ${mobile.typeId} ${entry.side} at ${angle}°: the landing is on the world angle's side`,
            );
          }
        }
        checked += 1;
      }
    }
  }
  assert.equal(checked, 96, "16 mobiles x 3 aims x 2 sides");
});

// ── criterion 4: the rear-facing band still means "behind" ──────────────────

test("B101.4 an aim inside 130..170 launches opposite the facing, for both facings and the rear-facing mobiles", () => {
  // Shared mapping: for every aim in the rear-facing band, the world launch
  // x sign is opposite the facing.
  for (let aim = 130; aim <= 170; aim += 1) {
    const rightV = launchVelocity(worldAngle(aim, true), 1000);
    const leftV = launchVelocity(worldAngle(aim, false), 1000);
    assert.ok(rightV.x < 0, `aim ${aim} facing right launches left (x=${rightV.x})`);
    assert.ok(leftV.x > 0, `aim ${aim} facing left launches right (x=${leftV.x})`);
  }

  const rearMobiles = MOBILES.filter((m) => isRearFacing(m.typeId));
  assert.equal(rearMobiles.length, 2, "the two rear-facing mobiles (Antipode, Backdraft)");
  for (const mobile of rearMobiles) {
    for (const angle of threeAimsFor(mobile.typeId)) {
      const { left, right } = shotsBothSides(mobile.typeId, angle);
      for (const entry of [left, right]) {
        const { shot, facingRight } = entry;
        const { dx } = firstStep(shot);
        const facingSign = facingRight ? 1 : -1;
        assert.ok(
          dx * facingSign < 0,
          `rear-facing typeId ${mobile.typeId} ${entry.side} at ${angle}°: launch dx=${dx} is OPPOSITE the facing`,
        );
        assert.ok(
          (shot.landing.x - shot.launch.x) * facingSign < 0,
          `rear-facing typeId ${mobile.typeId} ${entry.side} at ${angle}°: the landing is behind the mobile`,
        );
      }
    }
  }
});

// ── criterion 5: the drawn barrel and the server's flight agree ─────────────

test("B101.5 the first segment of the server's path points the same way as the drawn barrel, for both facings", () => {
  for (const mobile of MOBILES) {
    const angle = threeAimsFor(mobile.typeId)[1];
    const { left, right } = shotsBothSides(mobile.typeId, angle);
    for (const entry of [left, right]) {
      const { shot, facing, facingRight, anchor, heights, tilt } = entry;
      // The drawn barrel comes from the renderer's own frame at the same
      // aim and facing (the player's own frame, mirrored by facing), on the
      // shot-time heightmap. B102: the flight is that barrel rotated by the
      // ground tilt (B103 draws the rotated model; the launch already obeys
      // the tilt).
      const frame = buildFrame(
        fixture({
          terrain: { heights },
          mobiles: [
            {
              id: `m-${mobile.typeId}`,
              typeId: mobile.typeId,
              x: anchor.x,
              y: anchor.y,
              facing,
              seatColor: "#FF4D4D",
            },
          ],
          aim: { typeId: mobile.typeId, angle },
          shotFx: { typeId: mobile.typeId, since: 0 },
        }),
      );
      const barrel = findRole(frame, "mobile-barrel", `m-${mobile.typeId}`);
      assert.ok(barrel, `typeId ${mobile.typeId} ${entry.side}: the barrel is drawn`);
      const drawn = drawnBarrelDirection(barrel);
      const tilted = rotateOffset(drawn.dx, drawn.dy, tilt);
      const flown = firstStep(shot);
      const dLen = Math.hypot(tilted.x, tilted.y);
      const fLen = Math.hypot(flown.dx, flown.dy);
      assert.ok(fLen > 0, `typeId ${mobile.typeId} ${entry.side}: the shell moved on its first tick`);
      const dot = (tilted.x * flown.dx + tilted.y * flown.dy) / (dLen * fLen);
      assert.ok(
        dot > 0.99,
        `typeId ${mobile.typeId} ${entry.side} facing ${facingRight ? "right" : "left"} at ${angle}°: tilted barrel (${tilted.x.toFixed(3)}, ${tilted.y.toFixed(3)}) vs flight (${flown.dx.toFixed(3)}, ${flown.dy.toFixed(3)}) dot=${dot.toFixed(4)}`,
      );
    }
  }
});
