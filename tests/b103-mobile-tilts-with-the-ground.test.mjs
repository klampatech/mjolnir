// tests/b103-mobile-tilts-with-the-ground.test.mjs — B103: the mobile
// tilts with the ground.
//
// Criteria 1–6 from queue/b103-the-mobile-tilts-with-the-ground.md:
//  1. the whole rig (mobility, barrel, body) rotates about the pack's
//     ground anchor (105, 128) by the SHARED groundTiltRadians from the
//     same heightmap the server launches with — the original's rule
//     (AlignMobileToTerrain; State11_InBattle_Render.c:1655-1665);
//  2. the drop shadow's offset stays +2.5/−2.5 in SCREEN space (never
//     mirrored, never tilted), in the theme's shadow colour;
//  3. the drawn barrel's world angle EQUALS the server's reported launch
//     worldAngle — both facings, on a slope;
//  4. all sixteen mobiles tilt (not a sample);
//  5. the tilt is recomputed from the current heightmap and x: a walk and
//     a carved crater change the drawn rotation;
//  6. the pack's ground line still lands on the surface row on a slope —
//     the anchor is invariant under the rotation, so the feet do not
//     lift off the ground.
//
// Criterion 7 (B36/B45.5/B46.4/B58.4/B69.4/B89 placement green and
// untweaked) and criterion 8 (the gate) are verified by ./scripts/gate.sh.

import { test } from "node:test";
import assert from "node:assert/strict";

import { buildFrame, init } from "../client/render/canvas2d.js";
import { GameServer } from "../server/server.js";
import { createMessage } from "../shared/protocol.js";
import {
  groundTiltRadians,
  rotateOffset,
  worldThetaWithTilt,
} from "../shared/tilt.js";
import {
  CELL_SIZE,
  carveCrater,
  createTerrainForMap,
  surfaceYAtColumn,
} from "../shared/terrain.js";
import { getAimClamp, worldAngleFor } from "../shared/aim.js";
import { BY_TYPE_ID, MOBILES } from "../art/src/mobiles/index.js";
import { DEFAULT_THEME } from "../art/src/themes/index.js";

const GROUND_ANCHOR = [105, 128];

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

/** A linear 45° slope: surface y = 200 + x (heights rows 20 + col). */
function linearSlope() {
  return new Array(128).fill(0).map((_, col) => 20 + col);
}

function mobileAt(typeId, x, facing = "right", overrides = {}) {
  return {
    id: `m-${typeId}`,
    typeId,
    x,
    y: surfaceYAtColumn(linearSlope(), Math.floor(x / CELL_SIZE)),
    facing,
    seatColor: "#FF4D4D",
    ...overrides,
  };
}

// ── the drawCommand transform, replayed on a local point ─────────────────
//
// Mirrors client/render/canvas2d.js drawCommand's order:
//   translate(at) → worldTilt (translate origin, rotate, translate −origin)
//   → mirror (translate width, scale −1,1) → chain ops → translate/rotate.
// Canvas post-multiplies each op, so build the affine matrix in that order.

function matMul(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}
const IDENT = [1, 0, 0, 1, 0, 0];
const T = (x, y) => [1, 0, 0, 1, x, y];
const S = (x, y) => [x, 0, 0, y, 0, 0];
const R = (rad) => [Math.cos(rad), Math.sin(rad), -Math.sin(rad), Math.cos(rad), 0, 0];

function commandMatrix(cmd) {
  let m = IDENT;
  if (Array.isArray(cmd.at) && cmd.at.length === 2) {
    m = matMul(m, T(cmd.at[0], cmd.at[1]));
  }
  if (cmd.worldTilt && typeof cmd.worldTilt.angle === "number") {
    const [ox, oy] = cmd.worldTilt.origin ?? [0, 0];
    m = matMul(m, T(ox, oy));
    m = matMul(m, R(cmd.worldTilt.angle));
    m = matMul(m, T(-ox, -oy));
  }
  if (cmd.mirror && typeof cmd.mirrorWidth === "number") {
    m = matMul(m, T(cmd.mirrorWidth, 0));
    m = matMul(m, S(-1, 1));
  }
  for (const op of cmd.chain ?? []) {
    if (Array.isArray(op.t)) m = matMul(m, T(op.t[0], op.t[1]));
    else if (Array.isArray(op.r)) {
      const rad = (op.r[0] * Math.PI) / 180;
      if (Array.isArray(op.r[1])) {
        m = matMul(m, T(op.r[1][0], op.r[1][1]));
        m = matMul(m, R(rad));
        m = matMul(m, T(-op.r[1][0], -op.r[1][1]));
      } else {
        m = matMul(m, R(rad));
      }
    } else if (Array.isArray(op.s)) {
      m = matMul(m, S(op.s[0], op.s[1]));
    }
  }
  if (Array.isArray(cmd.translate)) m = matMul(m, T(cmd.translate[0], cmd.translate[1]));
  if (cmd.rotate && typeof cmd.rotate.angle === "number") {
    if (Array.isArray(cmd.rotate.origin)) {
      const [ox, oy] = cmd.rotate.origin;
      m = matMul(m, T(ox, oy));
      m = matMul(m, R(cmd.rotate.angle));
      m = matMul(m, T(-ox, -oy));
    } else {
      m = matMul(m, R(cmd.rotate.angle));
    }
  }
  return m;
}

function transformPoint(cmd, [x, y]) {
  const m = commandMatrix(cmd);
  return {
    x: m[0] * x + m[2] * y + m[4],
    y: m[1] * x + m[3] * y + m[5],
  };
}

function mobileCommands(frame, id) {
  return frame.passes[3].commands.filter((c) => c.mobileId === id);
}

function rigCommands(frame, id) {
  return mobileCommands(frame, id).filter(
    (c) => c.sceneRole !== "mobile-flash" && c.sceneRole !== "mobile-flash-core",
  );
}

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const norm360 = (deg) => ((deg % 360) + 360) % 360;
const angleDiff = (a, b) => {
  const d = norm360(a - b);
  return Math.min(d, 360 - d);
};

// ── server helpers (the server's reported launch angle) ───────────────────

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

function shotOf(messages) {
  const battle = messages.find((m) => m.type === "battle:damage");
  const events = battle ? battle.events : [];
  return events.find((e) => e.type === "shot");
}

function activePlayer(game) {
  return game.room.players.find((p) => p.slot === game.activeSlot());
}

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

function setSlope(game, facingRight, g) {
  const cols = game.terrain.cols;
  const heights = [];
  for (let col = 0; col < cols; col += 1) {
    heights.push(g === 0 ? 40 : facingRight ? 40 - g * col : 40 + g * col);
  }
  game.terrain.heights = heights;
  reseat(game);
  return heights;
}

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
  const out = fire(game, clientId, typeId, aim, power);
  const shot = shotOf(out);
  assert.ok(shot, `typeId ${typeId}: shot resolved`);
  return { shot, anchor, heights, facing: facingRight ? "right" : "left" };
}

// ── 1. the rig rotates by the shared tilt about the ground anchor ─────────

test("B103.1 the whole rig rotates about the pack's ground anchor (105,128) by the SHARED groundTiltRadians from the same heightmap", () => {
  const heights = linearSlope();
  const mobile = mobileAt(0, 300, "right");
  const expectedTilt = groundTiltRadians(heights, mobile.x);
  assert.ok(Math.abs(expectedTilt) > 0.05, `the slope has a real tilt (${expectedTilt})`);

  const frame = buildFrame(
    fixture({
      terrain: { heights },
      mobiles: [mobile],
      aim: { typeId: 0, angle: 45 },
    }),
  );
  const cmds = rigCommands(frame, mobile.id);
  assert.ok(cmds.length > 10, "the rig's parts are drawn");
  for (const cmd of cmds) {
    assert.ok(cmd.worldTilt, `${cmd.sceneRole}: carries worldTilt`);
    assert.equal(cmd.worldTilt.angle, expectedTilt, `${cmd.sceneRole}: shared tilt`);
    assert.deepEqual([...cmd.worldTilt.origin], GROUND_ANCHOR, `${cmd.sceneRole}: anchor origin`);
  }

  // The rendered transform rotates about the pack's ground anchor: the
  // anchor maps to (mobile.x, mobile.y) and an offset local point rotates
  // by the shared tilt around it.
  const body = cmds.find((c) => c.sceneRole === "mobile-body");
  const anchorWorld = transformPoint(body, GROUND_ANCHOR);
  assert.ok(near(anchorWorld.x, mobile.x), "anchor x invariant under rotation");
  assert.ok(near(anchorWorld.y, mobile.y), "anchor y invariant under rotation");
  const localAbove = [105, 100]; // 28 px above the ground anchor
  const rotated = transformPoint(body, localAbove);
  const expectedOffset = rotateOffset(localAbove[0] - 105, localAbove[1] - 128, expectedTilt);
  assert.ok(near(rotated.x, mobile.x + expectedOffset.x), "the rig point is rotated about the anchor (x)");
  assert.ok(near(rotated.y, mobile.y + expectedOffset.y), "the rig point is rotated about the anchor (y)");
  // The tilt is not a local constant: it is the shared function's answer.
  assert.equal(body.worldTilt.angle, groundTiltRadians(heights, mobile.x));
});

test("B103.1r the renderer's draw path rotates the rig about the anchor before the facing mirror", () => {
  const heights = linearSlope();
  const tilt = groundTiltRadians(heights, 300);
  const recordCtx = (events) => {
    const ctx = {
      events,
      fillStyle: null,
      strokeStyle: null,
      lineWidth: 0,
      globalAlpha: 1,
      lineDashOffset: 0,
      imageSmoothingEnabled: true,
      save() { events.push({ op: "save" }); },
      restore() { events.push({ op: "restore" }); },
      translate(x, y) { events.push({ op: "translate", x, y }); },
      rotate(angle) { events.push({ op: "rotate", angle }); },
      scale(x, y) { events.push({ op: "scale", x, y }); },
      setTransform() {},
      clearRect() {},
      beginPath() {},
      rect() {},
      clip() {},
      setLineDash() {},
      createLinearGradient() { return { addColorStop() {} }; },
      fill() { events.push({ op: "fill" }); },
      stroke() { events.push({ op: "stroke" }); },
    };
    return ctx;
  };

  for (const facing of ["right", "left"]) {
    const events = [];
    const frame = init(null, { context: recordCtx(events) }).render({
      ...fixture({
        terrain: { heights },
        mobiles: [mobileAt(0, 300, facing)],
        aim: { typeId: 0, angle: 45 },
      }),
      time: 1, // animated path: drawCommand runs directly (no composite cache)
    });
    assert.ok(frame.passes[3].commands.some((c) => c.sceneRole === "mobile-body"));

    // The worldTilt op: translate(105,128) → rotate(tilt) → translate(-105,-128).
    const idx = events.findIndex(
      (e, i) =>
        e.op === "translate" &&
        e.x === GROUND_ANCHOR[0] &&
        e.y === GROUND_ANCHOR[1] &&
        events[i + 1]?.op === "rotate" &&
        near(events[i + 1].angle, tilt, 1e-12) &&
        events[i + 2]?.op === "translate" &&
        events[i + 2].x === -GROUND_ANCHOR[0] &&
        events[i + 2].y === -GROUND_ANCHOR[1],
    );
    assert.ok(idx >= 0, `${facing}: drawCommand rotated about the pack anchor by the shared tilt`);
    if (facing === "left") {
      // The mirror comes AFTER the world tilt (the tilt is never mirrored).
      const after = events.slice(idx + 3, idx + 8);
      const position = after.findIndex((e) => e.op === "scale" && e.x === -1 && e.y === 1);
      assert.ok(position >= 0, "left: the facing mirror follows the world tilt");
    }
  }
});

// ── 2. the drop shadow offset stays screen-space +2.5/−2.5 ────────────────

test("B103.2 the drop shadow's offset stays up and right on screen (+2.5,−2.5), never mirrored or tilted, in the theme's shadow colour", () => {
  const heights = linearSlope();
  const shadowColor = DEFAULT_THEME.shadow;
  for (const facing of ["right", "left"]) {
    const mobile = mobileAt(0, 300, facing);
    const frame = buildFrame(fixture({ terrain: { heights }, mobiles: [mobile] }));
    const shadows = mobileCommands(frame, mobile.id).filter(
      (c) => c.sceneRole === "mobile-shadow",
    );
    assert.ok(shadows.length > 0, `${facing}: the shadow copy is drawn`);
    for (const cmd of shadows) {
      assert.equal(cmd.fill ?? cmd.stroke, shadowColor, `${facing}: theme shadow colour`);
      assert.deepEqual(cmd.at, [
        mobile.x - GROUND_ANCHOR[0] + 2.5,
        mobile.y - GROUND_ANCHOR[1] - 2.5,
      ], `${facing}: offset stays screen-space +2.5/−2.5`);
      // The shadow silhouette itself still tilts with the ground.
      assert.equal(cmd.worldTilt.angle, groundTiltRadians(heights, mobile.x), `${facing}: shadow tilts with the rig`);
    }
    // Transformed, the shadow body's anchor is the mobile's anchor +2.5/−2.5
    // — independent of the tilt and of the facing mirror.
    const bodyShadow = shadows.find((c) => c.path === BY_TYPE_ID[0].body.shapes[0].d);
    assert.ok(bodyShadow, `${facing}: the hull shadow copy is drawn`);
    const anchor = transformPoint(bodyShadow, GROUND_ANCHOR);
    assert.ok(near(anchor.x, mobile.x + 2.5), `${facing}: shadow anchor stays right (${anchor.x})`);
    assert.ok(near(anchor.y, mobile.y - 2.5), `${facing}: shadow anchor stays up (${anchor.y})`);
  }
});

// ── 3. the drawn barrel's world angle === the server's launch angle ───────

test("B103.3 the drawn barrel's world angle EQUALS the server's reported launch worldAngle, both facings, on a slope", () => {
  const TYPE = 5; // Sweep
  const AIM = 33;
  let checked = 0;
  for (const facingRight of [true, false]) {
    const { shot, anchor, heights, facing } = shootOnSlope(TYPE, facingRight, 0.1, AIM);
    const tilt = groundTiltRadians(heights, anchor.x);
    assert.ok(Math.abs(tilt) > 0.05, `facing ${facing}: the slope is real (${tilt})`);
    assert.ok(
      Math.abs(shot.worldAngle - worldAngleFor(AIM, facingRight)) > 1,
      `facing ${facing}: the slope moved the launch angle`,
    );

    const frame = buildFrame(
      fixture({
        terrain: { heights },
        mobiles: [
          {
            id: `m-${TYPE}`,
            typeId: TYPE,
            x: anchor.x,
            y: anchor.y,
            facing,
            seatColor: "#FF4D4D",
          },
        ],
        aim: { typeId: TYPE, angle: AIM },
      }),
    );
    const barrel = rigCommands(frame, `m-${TYPE}`).find(
      (c) => c.sceneRole === "mobile-barrel",
    );
    assert.ok(barrel, `facing ${facing}: the barrel is drawn`);
    assert.equal(barrel.worldTilt.angle, tilt, "the barrel carries the shared tilt");

    // The drawn barrel direction comes from the actual command transform:
    // two local points along the barrel's +x axis through the pack.
    const art = BY_TYPE_ID[TYPE];
    const p0 = art.barrel.pivot;
    const p1 = [art.barrel.pivot[0] + 10, art.barrel.pivot[1]];
    const w0 = transformPoint(barrel, p0);
    const w1 = transformPoint(barrel, p1);
    const dx = w1.x - w0.x;
    const dy = w1.y - w0.y;
    // Screen direction (y down) → world angle (y up, 0 = +x, 90 = up).
    const drawnWorldAngle = norm360((Math.atan2(-dy, dx) * 180) / Math.PI);
    assert.ok(
      angleDiff(drawnWorldAngle, shot.worldAngle) < 1e-9,
      `facing ${facing}: drawn barrel ${drawnWorldAngle}° === server launch ${shot.worldAngle}°`,
    );
    // And by the shared formula, the same tilt gives the exact number.
    assert.equal(
      worldThetaWithTilt(AIM, facingRight, barrel.worldTilt.angle),
      shot.worldAngle,
      `facing ${facing}: worldThetaWithTilt(aim, facing, tilt) === shot.worldAngle`,
    );
    checked += 1;
  }
  assert.equal(checked, 2, "both facings on a slope");
});

// ── 4. all sixteen mobiles tilt ───────────────────────────────────────────

test("B103.4 all sixteen mobiles tilt by the shared ground tilt", () => {
  const heights = linearSlope();
  const seen = new Set();
  let tilted = 0;
  for (const art of MOBILES) {
    assert.deepEqual(art.groundAnchor, GROUND_ANCHOR, `${art.id}: pack ground anchor`);
    for (const facing of ["right", "left"]) {
      const mobile = mobileAt(art.typeId, 300, facing);
      const expected = groundTiltRadians(heights, mobile.x);
      const frame = buildFrame(fixture({ terrain: { heights }, mobiles: [mobile] }));
      const cmds = rigCommands(frame, mobile.id);
      assert.ok(cmds.length > 0, `${art.id} ${facing}: rig drawn`);
      for (const cmd of cmds) {
        assert.ok(
          near(cmd.worldTilt.angle, expected),
          `${art.id} ${facing} ${cmd.sceneRole}: tilt ${cmd.worldTilt.angle} === ${expected}`,
        );
        assert.deepEqual([...cmd.worldTilt.origin], GROUND_ANCHOR);
      }
      // The actual transformed geometry is rotated, not just the field.
      const body = cmds.find((c) => c.sceneRole === "mobile-body");
      const above = transformPoint(body, [105, 100]);
      const upright = { x: mobile.x, y: mobile.y - 28 };
      assert.ok(Math.hypot(above.x - upright.x, above.y - upright.y) > 1, `${art.id} ${facing}: the rig moved off upright`);
      seen.add(art.typeId);
      tilted += 1;
    }
  }
  assert.equal(seen.size, 16, "every typeId in the roster (16) tilted");
  assert.equal(tilted, 32, "16 mobiles × both facings");
});

// ── 5. the tilt is recomputed after a walk and after a crater ─────────────

test("B103.5 the tilt is recomputed from the current heightmap and x: a walk and a crater change the drawn rotation", () => {
  // A curved heightmap: the tilt changes with x.
  const curved = new Array(128).fill(0).map((_, col) => 30 + Math.round((col * col) / 60));
  const x1 = 260;
  const x2 = 360;
  const yFor = (heights, x) =>
    surfaceYAtColumn(heights, Math.floor(x / CELL_SIZE));
  const tiltAt = (x) => groundTiltRadians(curved, x);
  assert.notEqual(tiltAt(x1), tiltAt(x2), "the curved ground has different tilts at the two positions");

  const frameAt = (x, heights = curved) => {
    const mobile = { id: "m", typeId: 0, x, y: yFor(heights, x), facing: "right" };
    return buildFrame(fixture({ terrain: { heights }, mobiles: [mobile] }));
  };

  // A walk: the drawn rotation changes with the new x.
  const before = frameAt(x1);
  const afterWalk = frameAt(x2);
  const bodyBefore = rigCommands(before, "m").find((c) => c.sceneRole === "mobile-body");
  const bodyAfter = rigCommands(afterWalk, "m").find((c) => c.sceneRole === "mobile-body");
  assert.equal(bodyBefore.worldTilt.angle, groundTiltRadians(curved, x1));
  assert.equal(bodyAfter.worldTilt.angle, groundTiltRadians(curved, x2));
  assert.notEqual(bodyBefore.worldTilt.angle, bodyAfter.worldTilt.angle, "walking changed the drawn tilt");
  const p = [105, 100];
  const worldBefore = transformPoint(bodyBefore, p);
  const worldAfter = transformPoint(bodyAfter, p);
  const expectedAfterOffset = rotateOffset(0, -28, bodyAfter.worldTilt.angle);
  assert.ok(near(worldAfter.x, x2 + expectedAfterOffset.x), "the transformed rig follows the new tilt (x)");
  assert.ok(near(worldAfter.y, yFor(curved, x2) + expectedAfterOffset.y), "the transformed rig follows the new tilt (y)");
  assert.notDeepEqual(worldBefore, worldAfter);

  // A crater beside the mobile: the shared tilt at the same x changes
  // when the ground under one of its samples is carved.
  const terrain = createTerrainForMap("hollow");
  const heights = [...terrain.heights];
  const x = 420;
  const col = Math.floor(x / CELL_SIZE);
  const baseTilt = groundTiltRadians(heights, x);
  carveCrater(terrain, { col: col + 2, row: heights[col + 2] }, 4, 4242);
  const carvedHeights = [...terrain.heights];
  const carvedTilt = groundTiltRadians(carvedHeights, x);
  assert.notEqual(carvedTilt, baseTilt, "the crater changed the tilt beside the mobile");
  const beforeCrater = rigCommands(frameAt(x, heights), "m").find(
    (c) => c.sceneRole === "mobile-body",
  );
  const afterCrater = rigCommands(frameAt(x, carvedHeights), "m").find(
    (c) => c.sceneRole === "mobile-body",
  );
  assert.equal(beforeCrater.worldTilt.angle, baseTilt);
  assert.equal(afterCrater.worldTilt.angle, carvedTilt, "the drawn rotation changed after the crater");
  assert.notEqual(beforeCrater.worldTilt.angle, afterCrater.worldTilt.angle);

  // A fall changes only y; the tilt reads heights and x, so it stays
  // correct after the fall too.
  const fallen = buildFrame(
    fixture({
      terrain: { heights: carvedHeights },
      mobiles: [{ id: "m", typeId: 0, x, y: yFor(carvedHeights, x) + 30, facing: "right" }],
    }),
  );
  const fallenBody = rigCommands(fallen, "m").find((c) => c.sceneRole === "mobile-body");
  assert.equal(fallenBody.worldTilt.angle, carvedTilt, "after a fall the tilt is the same shared answer");
});

// ── 6. the feet stay on the surface on a slope ────────────────────────────

test("B103.6 on a slope the rotation is about the anchor: the pack's ground line still lands on the surface row", () => {
  const heights = linearSlope();
  // Surface line of the linear slope: y = 200 + x.
  const surfaceLineY = (x) => 200 + x;
  for (const art of MOBILES) {
    const mobile = mobileAt(art.typeId, 300, "right");
    const tilt = groundTiltRadians(heights, mobile.x);
    assert.ok(near(tilt, Math.PI / 4, 1e-9), `${art.id}: linear slope tilt is atan2(50,50)`);
    const frame = buildFrame(fixture({ terrain: { heights }, mobiles: [mobile] }));
    const body = rigCommands(frame, mobile.id).find((c) => c.sceneRole === "mobile-body");
    assert.ok(body, `${art.id}: body drawn`);

    // The ground anchor (the bottom of the treads, local y = 128) maps to
    // the mobile's position, which is the surface row: the feet do not lift.
    const anchor = transformPoint(body, GROUND_ANCHOR);
    assert.ok(near(anchor.x, mobile.x), `${art.id}: anchor x stays on the mobile`);
    assert.ok(near(anchor.y, mobile.y), `${art.id}: anchor y stays on the mobile`);
    assert.equal(
      mobile.y,
      surfaceYAtColumn(heights, Math.floor(mobile.x / CELL_SIZE)),
      `${art.id}: the anchor is the surface row`,
    );
    assert.ok(near(anchor.y, surfaceLineY(anchor.x)), `${art.id}: the anchor sits on the sloped surface line`);

    // The ground line (local y = 128) follows the slope: points either
    // side of the anchor land on the same sloped surface line, not lifted.
    for (const dx of [-20, -10, 10, 20]) {
      const world = transformPoint(body, [GROUND_ANCHOR[0] + dx, GROUND_ANCHOR[1]]);
      assert.ok(
        near(world.y, surfaceLineY(world.x), 1e-6),
        `${art.id}: feet point dx=${dx} sits on the slope (${world.x}, ${world.y})`,
      );
    }
  }
});
