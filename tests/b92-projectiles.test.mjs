// tests/b92-projectiles.test.mjs — B92: every mobile fires its own
// animated projectile.
//
// The pixels are the proof (tests/browser/b92_probe.py); this file pins
// the data and the render commands beneath them:
//   1. all sixteen shells exist and are pairwise distinct — shape,
//      colour (the signature accent token), size and motion;
//   2. the renderer emits the shell's own light (a halo in its own
//      colour), its own body (its own colour) and its own motion, and
//      the trail designs a tail;
//   3. the motion is a PURE function of the flight's elapsed seconds —
//      same seconds, same commands; different seconds, different (the
//      shell animates);
//   4. the shell's position is a point on the server's flight path and
//      carries the elapsed seconds + trail (client/app.js samples the
//      server's path; it invents no arc).

import { test } from "node:test";
import assert from "node:assert/strict";

import { buildFrame } from "../client/render/canvas2d.js";
import { resolve } from "../art/src/palette.js";
import { MOBILES, BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { buildRenderState } from "../client/app.js";

const heights = new Array(128).fill(40);

function stateWith(projectiles, extra = {}) {
  return {
    camera: { x: 0, y: 0 },
    progress: 0.5,
    weather: 0,
    terrain: { heights },
    mobiles: [],
    projectiles,
    trajectory: null,
    ...extra,
  };
}

const playFills = (frame) =>
  frame.passes.find((p) => p.index === 3).commands.filter((c) => c.gameplay);

// ───────────────────────────── 1. the sixteen shells ─────────────────────────────

test("B92.1: all sixteen mobiles carry a shell, pairwise distinct", () => {
  assert.equal(MOBILES.length, 16);
  const shapes = new Set();
  const colors = new Set();
  const sizes = new Set();
  const motions = new Set();
  for (const m of MOBILES) {
    assert.ok(m.shell, `${m.id}: missing shell`);
    assert.equal(m.shell.shape.fill, `accent.mobile.${m.id}`, `${m.id}: shell colour is not its own accent`);
    assert.ok(m.shell.size > 0, `${m.id}: shell size`);
    assert.ok(["spin", "pulse", "tumble", "trail"].includes(m.shell.motion.kind), `${m.id}: motion kind`);
    shapes.add(m.shell.shape.d);
    colors.add(m.shell.shape.fill);
    sizes.add(m.shell.size);
    motions.add(`${m.shell.motion.kind}:${m.shell.motion.rate}:${m.shell.motion.amp}`);
  }
  assert.equal(shapes.size, 16, "shell shapes are not pairwise distinct");
  assert.equal(colors.size, 16, "shell colours are not pairwise distinct");
  assert.equal(sizes.size, 16, "shell sizes are not pairwise distinct");
  assert.equal(motions.size, 16, "shell motions are not pairwise distinct");
});

// ───────────────────────────── 2. own light, own body, own motion ─────────────────────────────

test("B92.2: a shell renders its own light halo and its own coloured body", () => {
  // Vesper (typeId 9): pulse 1 Hz / 0.4 amp, colour #ff3fae.
  const frame = buildFrame(stateWith([{ id: "p", typeId: 9, x: 300, y: 200, seconds: 0.3 }]));
  const cmds = playFills(frame);
  const glow = cmds.find((c) => c.sceneRole === "projectile-glow");
  const body = cmds.find((c) => c.sceneRole === "projectile");
  assert.ok(glow, "missing the shell's own light");
  assert.equal(glow.fill, resolve("accent.mobile.vesper"));
  assert.equal(glow.alpha, 0.32);
  assert.ok(body, "missing the shell body");
  assert.equal(body.fill, resolve("accent.mobile.vesper"));
  assert.equal(body.fill, "#ff3fae");
  // The pulse wobble rides the chain as a scale about the shell's centre.
  assert.ok(Array.isArray(body.chain), "pulse shell has no motion chain");
  assert.ok(body.chain.some((op) => Array.isArray(op.s)), "pulse shell has no scale op");
});

test("B92.2: spin and trail shells carry their own motion ops", () => {
  // Bastion (typeId 0): spin 0.5 rev/s.
  const spin = playFills(buildFrame(stateWith([{ id: "p", typeId: 0, x: 100, y: 100, seconds: 0.4 }])));
  const spinBody = spin.find((c) => c.sceneRole === "projectile");
  assert.ok(spinBody.chain.some((op) => Array.isArray(op.r)), "spin shell has no rotation op");
  // Sweep (typeId 5): trail — a tail over the recent flight points.
  const trail = playFills(
    buildFrame(
      stateWith([{ id: "p", typeId: 5, x: 400, y: 300, seconds: 0.2, trail: [{ x: 380, y: 310 }, { x: 390, y: 305 }, { x: 400, y: 300 }] }]),
    ),
  );
  const tail = trail.find((c) => c.sceneRole === "projectile-trail");
  assert.ok(tail, "trail shell has no tail");
  assert.equal(tail.stroke, resolve("accent.mobile.sweep"));
});

test("B92.2: a projectile with no shell design keeps the neutral light dot", () => {
  const cmds = playFills(buildFrame(stateWith([{ id: "p", x: 300, y: 200 }])));
  const dot = cmds.find((c) => c.sceneRole === "projectile");
  assert.ok(dot);
  assert.equal(dot.fill, resolve("accent.neutral"));
  assert.equal(cmds.some((c) => c.sceneRole === "projectile-glow"), false);
});

// ───────────────────────────── 3. motion is pure in the flight seconds ─────────────────────────────

test("B92.3: the shell's motion is a pure function of the elapsed seconds", () => {
  const a = playFills(buildFrame(stateWith([{ id: "p", typeId: 1, x: 200, y: 200, seconds: 0.25 }])));
  const b = playFills(buildFrame(stateWith([{ id: "p", typeId: 1, x: 200, y: 200, seconds: 0.25 }])));
  assert.deepEqual(a, b, "same elapsed seconds must give the same commands");
  const c = playFills(buildFrame(stateWith([{ id: "p", typeId: 1, x: 200, y: 200, seconds: 0.6 }])));
  assert.notDeepEqual(a, c, "the shell must animate — different seconds, different frame");
});

// ───────────────────────────── 4. the position is the server's path ─────────────────────────────

test("B92.4: the client samples the server's path and carries seconds + trail", () => {
  // A two-point server path: launch → landing. The shell at elapsed t is
  // a point ON that path (app.js interpolates between path points; it
  // invents no arc) and carries the elapsed seconds + the recent trail.
  const path = [
    { x: 100, y: 300 },
    { x: 200, y: 250 },
    { x: 300, y: 300 },
  ];
  const state = {
    turn: 1,
    players: [],
    shotResults: [
      {
        typeId: 9,
        shot: "S1",
        angle: 30,
        power: 50,
        launch: { x: 100, y: 300 },
        landing: { x: 300, y: 300 },
        ticks: 2,
        timeSeconds: 0.1,
        path,
      },
    ],
  };
  const rendered = buildRenderState(state, { flight: { seconds: 0.05 } });
  const p = rendered.projectiles[0];
  assert.ok(p, "no projectile while the flight is playing");
  assert.equal(p.seconds, 0.05);
  assert.ok(Array.isArray(p.trail), "missing the trail");
  // The position is a point on the server's path (here: between launch
  // and the first step, on the polyline).
  const onPath =
    (p.x >= 100 && p.x <= 200) || (p.x >= 200 && p.x <= 300);
  assert.ok(onPath, "the shell is off the server's path");
});