// tests/b139-camera-pan.test.mjs — B139: the camera pans with the mouse,
// as the mockup does.
//
// The pure camera math (the mockup's aim mapping, 0.05 lerp, ±90 px ×
// layer factor), the renderer's pointer/tick wiring (fake canvas + fake
// clock, deterministic in node), the "parallax geometry never derived from
// the simulation" rule, the idle drift and Reduce motion are pinned here;
// the pixel proof (pointer at the left and at the right of the canvas: the
// background layers are drawn at different offsets, matching ±90 px × the
// layer's factor) runs in real headless Chromium through
// tests/browser/b139_probe.py (fail-closed: no browser, no JSON, non-zero).

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CAMERA_EASE,
  CAMERA_IDLE_AMPLITUDE,
  CAMERA_IDLE_RATE,
  CAMERA_PAN_PX,
  SCROLL_FACTORS,
  PLAYFIELD_INDEX,
  cameraOffsetForCam,
  cameraTargetAim,
  pointerAimFor,
  stepCamera,
  buildLayerStack,
} from "../client/render/parallax.js";
import { buildFrame, init } from "../client/render/canvas2d.js";
import { buildRenderState } from "../client/app.js";
import { THEME_BY_ID } from "../art/src/themes/index.js";
import { MOTION_TIMINGS } from "../art/src/ui/motion.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b139_probe.py");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

function fixture(overrides = {}) {
  const heights = new Array(128).fill(40);
  heights[60] = 44;
  heights[61] = 46;
  heights[62] = 44;
  return {
    camera: { x: 0, y: 0 },
    progress: 0,
    weather: 0,
    time: 0,
    theme: THEME_BY_ID["sunset-dock"],
    terrain: { heights },
    mobiles: [
      { id: "m0", typeId: 8, x: 249, y: 388, facing: "right" },
      { id: "m1", typeId: 2, x: 898, y: 408, facing: "left" },
    ],
    projectiles: [],
    ...overrides,
  };
}

// ------------------------------------------------ 1. the pointer camera math

test("B139.1 the pointer maps to aim = x/640 - 1, eases with the 0.05 lerp, and pans ±90 px", () => {
  // The mockup: `c.onpointermove = e => aim = at(e)[0] / 640 - 1 || .01`.
  assert.ok(close(pointerAimFor(0, 1280), -1));
  assert.ok(close(pointerAimFor(320, 1280), -0.5));
  assert.ok(close(pointerAimFor(960, 1280), 0.5));
  assert.ok(close(pointerAimFor(1280, 1280), 1));
  assert.equal(pointerAimFor(640, 1280), 0.01, "the centre is nudged to 0.01, never the idle fallback");

  // The mockup: `cam += ((aim || drift) - cam) * .05`.
  assert.equal(CAMERA_EASE, 0.05);
  assert.ok(close(stepCamera(0, 1), 0.05));
  assert.ok(close(stepCamera(0.5, 0.5), 0.5));
  let cam = 0;
  for (let i = 0; i < 100; i += 1) cam = stepCamera(cam, 1);
  assert.ok(close(cam, 1 - Math.pow(0.95, 100), 1e-12), "the lerp converges at 0.95^n");

  // The mockup: `const p = f => -cam * 90 * f`.
  assert.equal(CAMERA_PAN_PX, 90);
  assert.deepEqual(cameraOffsetForCam(1), { x: -90, y: 0 });
  assert.deepEqual(cameraOffsetForCam(-1), { x: 90, y: 0 });
});

test("B139.2 the pan is the camera's — every layer lands on p(f) = -cam * 90 * f, with the mockup's own factors", () => {
  assert.deepEqual([...SCROLL_FACTORS], [0.0, 0.15, 0.4, 1.0, 1.45]);
  assert.equal(SCROLL_FACTORS[2], 0.4, "the middle stack at 0.40");
  assert.equal(SCROLL_FACTORS[4], 1.45, "the front frame at 1.45");
  assert.equal(SCROLL_FACTORS[PLAYFIELD_INDEX], 1.0, "the terrain and the mobiles at 1.00");

  for (const cam of [-1, -0.5, 0.5, 1]) {
    const stack = buildLayerStack({
      camera: cameraOffsetForCam(cam),
      palette: {},
      theme: THEME_BY_ID["sunset-dock"],
    });
    stack.layers.forEach((layer, index) => {
      const p = -cam * 90 * SCROLL_FACTORS[index];
      assert.ok(
        close(layer.offset[0], p, 1e-9),
        `cam ${cam}, layer ${index}: offset ${layer.offset[0]} != p(${SCROLL_FACTORS[index]}) = ${p}`,
      );
    });
  }

  // Through buildFrame: the camera's offset reaches all five passes, and
  // the separations between layers are the mockup's factors times the pan.
  const left = buildFrame(fixture({ camera: cameraOffsetForCam(-1) }));
  const right = buildFrame(fixture({ camera: cameraOffsetForCam(1) }));
  assert.deepEqual(
    left.passes.map((pass) => pass.offset[0]),
    [0, 90 * 0.15, 90 * 0.4, 90, 90 * 1.45],
  );
  assert.deepEqual(
    right.passes.map((pass) => pass.offset[0]),
    [0, -90 * 0.15, -90 * 0.4, -90, -90 * 1.45],
  );
  assert.equal(left.passes[3].scroll, 1.0);
  assert.equal(left.passes[4].scroll, 1.45);
});

// ---------------------------- 2. parallax geometry never leaves the renderer

test("B139.3 the parallax geometry is not derived from the simulation — the pan shifts where layers draw, never what they contain, and the shot's landing is unaffected", () => {
  const shot = {
    typeId: 8,
    shot: "slice",
    angle: 45,
    power: 60,
    launch: { x: 145.5, y: 260.0 },
    landing: { x: 812.25, y: 452.5 },
    ticks: 40,
    timeSeconds: 2,
    path: [
      { x: 145.5, y: 260.0 },
      { x: 500, y: 120 },
      { x: 812.25, y: 452.5 },
    ],
  };
  const state = fixture({
    time: 3,
    aim: { typeId: 8, angle: 45 },
    shotFx: { typeId: 8, since: 0.2 },
    trajectory: shot,
  });
  const base = buildFrame({ ...state, camera: { x: 0, y: 0 } });
  const left = buildFrame({ ...state, camera: cameraOffsetForCam(-1) });
  const right = buildFrame({ ...state, camera: cameraOffsetForCam(1) });

  for (const index of [0, 1, 2, 3, 4]) {
    assert.deepEqual(
      left.passes[index].commands,
      base.passes[index].commands,
      `layer ${index}: the command content does not change with the pan`,
    );
    assert.deepEqual(
      right.passes[index].commands,
      base.passes[index].commands,
      `layer ${index}: the command content does not change with the pan (right)`,
    );
    assert.deepEqual(left.passes[index].geometry, base.passes[index].geometry);
  }
  // Only the drawing offsets move.
  assert.notDeepEqual(
    left.passes.map((p) => p.offset[0]),
    right.passes.map((p) => p.offset[0]),
  );
  // The shot's landing is the server's landing, untouched by the pan.
  const landingOf = (frame) => {
    for (const pass of frame.passes) {
      for (const cmd of pass.commands) {
        if (cmd.sceneRole === "trajectory") return cmd.landing;
      }
    }
    return null;
  };
  assert.deepEqual(landingOf(left), shot.landing);
  assert.deepEqual(landingOf(right), shot.landing);
  assert.deepEqual(landingOf(base), shot.landing);

  // The shell and flash commands carry the same simulation coordinates in
  // every camera state — the offset is the pass's, applied at draw time.
  const pathsOf = (frame, role) =>
    frame.passes[3].commands.filter((c) => c.sceneRole === role).map((c) => c.path);
  for (const role of ["projectile", "projectile-glow", "trajectory", "mobile-body", "terrain"]) {
    assert.deepEqual(pathsOf(left, role), pathsOf(base, role), `${role}: same geometry under pan`);
    assert.deepEqual(pathsOf(right, role), pathsOf(base, role), `${role}: same geometry under pan (right)`);
  }

  // The parallax module imports no simulation state (style-bible §4 / B24).
  const parallaxSrc = read("client/render/parallax.js");
  assert.ok(
    !/from\s+["'][^"']*shared\//.test(parallaxSrc),
    "parallax.js imports nothing from shared/",
  );
  // The shell hands the renderer camera {0,0}: the pan is the renderer's,
  // never the simulation's.
  const rendered = buildRenderState({
    mapId: "hollow",
    players: [{ id: "p0", slot: 0, typeId: 8, x: 249, y: 388 }],
    shotResults: [shot],
  });
  assert.deepEqual(rendered.camera, { x: 0, y: 0 });
  assert.deepEqual(rendered.trajectory.landing, shot.landing);
});

// ------------------------------------------------ 3. idle drift and Reduce motion

test("B139.4 with the pointer absent/still the mockup's slow idle drift plays (cam never freezes dead); a pointer aim replaces it", () => {
  assert.equal(CAMERA_IDLE_AMPLITUDE, 0.6);
  assert.equal(CAMERA_IDLE_RATE, 0.25);
  for (const t of [1, 2, 4, 6.28]) {
    assert.ok(
      close(
        cameraTargetAim({ pointerAim: 0, time: t, reduceMotion: false }),
        Math.sin(t * 0.25) * 0.6,
        1e-12,
      ),
      `t=${t}: the idle drift is sin(t*0.25)*0.6`,
    );
  }
  // A pointer aim is the target; the drift does not fight it.
  assert.equal(cameraTargetAim({ pointerAim: -0.5, time: 6.28, reduceMotion: false }), -0.5);
  // The drift actually moves the camera: step two moments and compare.
  let cam = 0;
  const samples = [];
  for (let frame = 0; frame < 60; frame += 1) {
    const time = frame / 60;
    cam = stepCamera(cam, cameraTargetAim({ pointerAim: 0, time, reduceMotion: false }));
    if (frame === 30 || frame === 59) samples.push(cameraOffsetForCam(cam).x);
  }
  assert.notEqual(samples[0], samples[1], "the idle drift moves the camera");
});

test("B139.5 Reduce motion stops the camera drift, and the shot and strike animations still play", () => {
  for (const t of [0.5, 2, 6, 25]) {
    assert.equal(
      cameraTargetAim({ pointerAim: 0, time: t, reduceMotion: true }),
      0,
      `t=${t}: Reduce motion zeroes the camera drift`,
    );
  }
  const idle = buildFrame(fixture({ time: 5, reduceMotion: true, camera: { x: 0, y: 0 } }));
  assert.deepEqual(
    idle.passes.map((p) => p.offset[0]),
    [0, 0, 0, 0, 0],
    "Reduce motion: no camera offset",
  );

  // The shot's muzzle flash and shell still play under Reduce motion (they
  // are pure functions of their playback clock, not the ambient time).
  const shotState = fixture({
    reduceMotion: true,
    time: 5,
    mobiles: [{ id: "m", typeId: 8, x: 249, y: 388, facing: "right" }],
    shotFx: { typeId: 8, since: 0.2 },
  });
  const flashAt = (since) => {
    const frame = buildFrame({ ...shotState, shotFx: { typeId: 8, since } });
    const cmd = frame.passes[3].commands.find((c) => c.sceneRole === "mobile-flash");
    assert.ok(cmd, "the muzzle flash is drawn");
    return cmd.flashCenter;
  };
  assert.notDeepEqual(flashAt(0.2), flashAt(0), "the shot flash travels under Reduce motion");
  const ambientFree = buildFrame({
    ...shotState,
    time: 0,
    shotFx: { typeId: 8, since: 0.2 },
  }).passes[3].commands.find((c) => c.sceneRole === "mobile-flash");
  assert.deepEqual(
    flashAt(0.2),
    ambientFree.flashCenter,
    "the shot flash depends only on since, not ambient time",
  );

  const shellState = fixture({
    reduceMotion: true,
    time: 5,
    mobiles: [],
    projectiles: [{ id: "p", typeId: 8, x: 500, y: 200, seconds: 0.4 }],
  });
  const shellCmd = (frame) =>
    frame.passes[3].commands.find((c) => c.sceneRole === "projectile");
  assert.notDeepEqual(
    shellCmd(buildFrame(shellState)),
    shellCmd(buildFrame({ ...shellState, projectiles: [{ id: "p", typeId: 8, x: 500, y: 200, seconds: 0 }] })),
    "the shell animates under Reduce motion",
  );

  // The Warden strike (the server's event playback) still plays its turn
  // and beam under Reduce motion.
  const event = {
    type: "warden",
    target: { x: 900, y: 520 },
    hitPoint: { x: 848, y: 443 },
    duration: MOTION_TIMINGS.wardenBeam,
  };
  const wardenFrame = (elapsed) =>
    buildFrame(
      fixture({
        reduceMotion: true,
        time: 5,
        warden: { event, elapsed },
      }),
    );
  const beamOf = (frame) =>
    frame.passes[3].commands.filter((c) => String(c.sceneRole).startsWith("warden"));
  const early = beamOf(wardenFrame(0.3));
  const midStrike = beamOf(wardenFrame(1.1));
  assert.ok(early.length > 0 && midStrike.length > 0, "the Warden strike draws under Reduce motion");
  assert.notDeepEqual(early, midStrike, "the strike progresses under Reduce motion");
});

// --------------------- 4. the renderer's pointer listener and 0.05 tick wiring

test("B139.6 init() listens to the canvas pointer, eases the camera 0.05 per frame and snaps the drift off under Reduce motion", () => {
  const ctx = makeNoopContext();
  const listeners = {};
  const canvas = {
    width: 1280,
    height: 720,
    addEventListener(type, fn) {
      (listeners[type] ??= []).push(fn);
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 1280, height: 720 };
    },
  };
  const queue = [];
  const prevRaf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (cb) => {
    queue.push(cb);
    return queue.length;
  };
  try {
    const renderer = init(canvas, { context: ctx, animate: true });
    renderer.render(fixture({ time: 0 }));
    // First rAF starts the clock; then each queued tick advances one frame.
    assert.equal(queue.length, 1, "the frame loop is started");
    let ts = 0;
    const step = (ms) => {
      ts = ms;
      const cb = queue.shift();
      assert.ok(cb, "a frame was requested");
      cb(ts);
    };
    step(1000); // t0 = 1000, time 0
    for (let i = 1; i <= 10; i += 1) step(1000 + i * 16.6667);
    // No pointer: the idle drift starts pulling the camera; the playfield
    // offset (factor 1.0, no crawl) is -cam * 90.
    const idleFrame = renderer.getLastFrame();
    assert.notEqual(idleFrame.passes[3].offset[0], 0, "the idle drift moves the camera");
    assert.equal(idleFrame.time > 0, true);

    // A real pointer at the left edge: aim = 0/640 - 1 = -1.
    assert.ok(listeners.pointermove?.length > 0, "pointermove is wired on the canvas");
    listeners.pointermove[0]({ clientX: 0 });
    for (let i = 11; i <= 220; i += 1) step(1000 + i * 16.6667);
    const leftFrame = renderer.getLastFrame();
    assert.ok(
      close(leftFrame.passes[3].offset[0], 90, 0.1),
      `pointer at the left: playfield offset ${leftFrame.passes[3].offset[0]} ≈ +90`,
    );
    assert.ok(close(leftFrame.passes[4].offset[0] - 2.0 * leftFrame.time, 90 * 1.45, 0.5),
      "front frame ≈ +90 × 1.45 (plus its crawl)");
    assert.ok(close(leftFrame.passes[2].offset[0] - 1.0 * leftFrame.time, 90 * 0.4, 0.25),
      "middle stack ≈ +90 × 0.40 (plus its crawl)");

    // Pointer at the right edge: aim = +1.
    listeners.pointermove[0]({ clientX: 1280 });
    for (let i = 221; i <= 440; i += 1) step(1000 + i * 16.6667);
    const rightFrame = renderer.getLastFrame();
    assert.ok(
      close(rightFrame.passes[3].offset[0], -90, 0.1),
      `pointer at the right: playfield offset ${rightFrame.passes[3].offset[0]} ≈ -90`,
    );

    // Pointer leaves the canvas: aim 0 → the idle drift takes over again.
    assert.ok(listeners.pointerleave?.length > 0, "pointerleave is wired on the canvas");
    listeners.pointerleave[0]();
    const beforeLeave = renderer.getLastFrame().passes[3].offset[0];
    for (let i = 441; i <= 560; i += 1) step(1000 + i * 16.6667);
    assert.notEqual(
      renderer.getLastFrame().passes[3].offset[0],
      beforeLeave,
      "pointerleave returns the camera to the idle drift",
    );

    // Reduce motion: the camera settles to 0 at once and stays there.
    listeners.pointerleave[0]();
    queue.length = 0;
    const reducedRenderer = init(canvas, { context: ctx, animate: true });
    reducedRenderer.render(fixture({ time: 0, reduceMotion: true }));
    // Advance the new loop a few frames; the init() call scheduled its first
    // rAF in the queue.
    assert.ok(queue.length >= 1);
    for (let i = 0; i < 30; i += 1) {
      const cb = queue.shift();
      if (cb) cb(2000 + i * 16.6667);
    }
    assert.equal(reducedRenderer.getLastFrame().passes[3].offset[0], 0, "Reduce motion: no camera offset");
  } finally {
    if (prevRaf === undefined) delete globalThis.requestAnimationFrame;
    else globalThis.requestAnimationFrame = prevRaf;
  }
});

function makeNoopContext() {
  const grad = { addColorStop() {} };
  return {
    save() {},
    restore() {},
    scale() {},
    translate() {},
    rotate() {},
    setTransform() {},
    clearRect() {},
    beginPath() {},
    rect() {},
    clip() {},
    setLineDash() {},
    createLinearGradient() {
      return grad;
    },
    fill() {},
    stroke() {},
    drawImage() {},
    getImageData() {
      return { data: new Uint8ClampedArray(4) };
    },
  };
}

// ── the real-browser pixel proof ─────────────────────────────────────────

function startStaticServer() {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [SERVE, "--port", "0"], {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill("SIGTERM");
      } catch {
        /* gone */
      }
      reject(new Error(`timed out starting serve.mjs\n${out}\n${err}`));
    }, 8000);
    child.stdout.on("data", (chunk) => {
      out += chunk.toString();
      const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
      if (m && !settled) {
        settled = true;
        clearTimeout(timer);
        resolvePromise({ child, base: `http://127.0.0.1:${m[1]}` });
      }
    });
    child.stderr.on("data", (chunk) => {
      err += chunk.toString();
    });
    child.on("error", (e) => {
      if (settled) return;
      settled = true;
      reject(e);
    });
    child.on("exit", (code, signal) => {
      if (settled) return;
      settled = true;
      reject(new Error(`serve.mjs exited (${code ?? signal})\n${err}`));
    });
  });
}

async function stopStaticServer(server) {
  const { child } = server;
  if (child.exitCode !== null) return;
  const exited = new Promise((resolvePromise) => child.once("exit", resolvePromise));
  try {
    child.kill("SIGTERM");
  } catch {
    /* gone */
  }
  await Promise.race([exited, new Promise((r) => setTimeout(r, 2000))]);
  if (child.exitCode === null) {
    try {
      child.kill("SIGKILL");
    } catch {
      /* gone */
    }
  }
}

async function startGameServer() {
  const { createHostServer } = await import("../server/server.js");
  const server = createHostServer({ host: "127.0.0.1", port: 0, turnClock: false });
  await new Promise((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolvePromise);
  });
  return server;
}

async function stopGameServer(server) {
  await new Promise((resolvePromise) => {
    server.closeAllConnections?.();
    server.close(() => resolvePromise());
  });
}

function runProbe(args, timeoutMs) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("python3", args, {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill("SIGKILL");
      } catch {
        /* gone */
      }
      reject(new Error(`b139 browser probe timed out\n${stdout}\n${stderr}`));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on("exit", (status) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise({ status, stdout, stderr });
    });
  });
}

test("B139.7 real browser: the pointer pans the camera, pixels move by ±90 px × each layer's factor, idle drift plays, Reduce motion stops it", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}&anim=1`;
    const probe = await runProbe([PROBE, url], 180000);
    assert.equal(
      probe.status,
      0,
      `b139 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    let report;
    try {
      report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    } catch {
      assert.fail(`b139 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
    }
    assert.equal(report.ok, true);
    assert.deepEqual(report.errors.page_errors, [], "page errors");
    assert.deepEqual(report.errors.console_errors, [], "console errors");

    // Left and right pointer captures: every layer's offset is ±90 × its
    // factor (p(f) = -cam * 90 * f) after removing the time crawl.
    for (const side of ["left", "right"]) {
      const capture = report.pan[side];
      assert.ok(capture.cam <= -0.99 || capture.cam >= 0.99,
        `${side}: the camera eased to the pointer (cam ${capture.cam})`);
      const expectedSign = side === "left" ? 1 : -1;
      for (const layer of capture.layers) {
        const expected = expectedSign * 90 * layer.factor;
        assert.ok(
          Math.abs(layer.offset - expected) <= 2,
          `${side} layer ${layer.index}: offset ${layer.offset} ≈ ${expected}`,
        );
      }
    }
    // The pixels: the far crane and the mid piling mast are found at the
    // shifted positions, and the front mast enters the right edge.
    assert.ok(Math.abs(report.pixels.left.farCraneError) <= 2.5,
      `left far crane pixel offset error ${report.pixels.left.farCraneError}`);
    assert.ok(Math.abs(report.pixels.right.farCraneError) <= 2.5,
      `right far crane pixel offset error ${report.pixels.right.farCraneError}`);
    assert.ok(Math.abs(report.pixels.left.midMastError) <= 2.5,
      `left mid mast pixel offset error ${report.pixels.left.midMastError}`);
    assert.ok(Math.abs(report.pixels.right.midMastError) <= 2.5,
      `right mid mast pixel offset error ${report.pixels.right.midMastError}`);
    assert.ok(report.pixels.left.frontLanternError !== null &&
      Math.abs(report.pixels.left.frontLanternError) <= 2.5,
      `left front lantern pixel offset error ${report.pixels.left.frontLanternError}`);
    assert.ok(report.pixels.right.frontLanternError !== null &&
      Math.abs(report.pixels.right.frontLanternError) <= 2.5,
      `right front lantern pixel offset error ${report.pixels.right.frontLanternError}`);
    assert.ok(report.pixels.panPixelDiff > 1000,
      `the canvas pixels differ between the two pointer sides (${report.pixels.panPixelDiff})`);

    // Idle drift with no pointer: the camera moved between two moments.
    assert.ok(report.idle.driftPixelsMoved >= 2,
      `idle drift moves the camera (${report.idle.driftPixelsMoved} px)`);
    assert.notEqual(report.idle.offsetA, report.idle.offsetB);

    // Reduce motion: the camera drift is stopped (offset constant, pixels
    // identical) and the reduced frame is still legible.
    assert.equal(report.reduceMotion.frozen, true, "Reduce motion freezes the camera drift");
    assert.equal(report.reduceMotion.pixelDiff, 0, "Reduce motion leaves the pixels identical");
    assert.ok(report.reduceMotion.distinctColours >= 8, "the frozen scene stays legible");
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});
