// tests/b132-mobile-walk-animation.test.mjs — B132: the mobile animates while
// it moves — legs, treads and wheels.
//
// Unit claims: `moving` comes from actual displacement between frames (never
// a hand-set flag), the walk/tread/wheel phase advances with distance
// travelled (a short move is a short stride; still when not moving), all 16
// silhouettes carry a mobility animation, and Reduce motion freezes it.
// Browser claim: a real ArrowRight move in live Chromium renders two DIFFERENT
// leg/tread/wheel pixel crops while the mobile is in motion and two IDENTICAL
// crops once it has stopped (tests/browser/b132_probe.py, fail-closed).

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import {
  applyServerMessage,
  buildRenderState,
  createShellState,
} from "../client/app.js";
import { buildFrame } from "../client/render/canvas2d.js";
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b132_probe.py");

function fixture(mobiles, extra = {}) {
  return {
    camera: { x: 0, y: 0 },
    terrain: { heights: [] },
    mobiles,
    stage: "hollow",
    ...extra,
  };
}

function mobilitySignature(typeId, mobile, extra = {}) {
  const frame = buildFrame(fixture([{ id: "m", typeId, x: 120, y: 100, facing: "right", ...mobile }], extra));
  const commands = frame.passes
    .flatMap((pass) => pass.commands)
    .filter((c) => c.sceneRole === "mobile-part" && c.mobileId === "m");
  return JSON.stringify(
    commands.map((c) => ({
      kind: c.kind,
      dashOffset: c.dashOffset ?? null,
      chain: c.chain ?? null,
    })),
  );
}

function stateMessage(x, y = 460) {
  return {
    type: "turn:state",
    turn: 0,
    turnCounter: 0,
    activeSlot: 0,
    order: [0],
    weatherMask: 0,
    wind: { force: 0, angle: 0 },
    players: [
      {
        id: "c1",
        slot: 0,
        typeId: 0,
        team: "cinder",
        x,
        y,
        facing: "right",
        hp: 100,
        maxHp: 100,
        alive: true,
      },
    ],
  };
}

test("B132.1 the mobile's moving flag is derived from actual displacement between frames — not a hand-set override", () => {
  let state = createShellState();
  state = applyServerMessage(state, stateMessage(200));
  let mobile = buildRenderState(state).mobiles[0];
  assert.equal(mobile.moving, false, "a spawn/unchanged position is still");
  assert.equal(mobile.walkDistance, 0);

  // The server moves the mobile 20 px: the new state's displacement is 20.
  state = applyServerMessage(state, stateMessage(220));
  mobile = buildRenderState(state).mobiles[0];
  assert.equal(mobile.x, 220);
  assert.equal(mobile.moving, true, "the x change makes it moving");
  assert.equal(mobile.walkDistance, 20, "the walk distance is the actual displacement");

  // The same x in the next state: no displacement -> still.
  state = applyServerMessage(state, stateMessage(220));
  mobile = buildRenderState(state).mobiles[0];
  assert.equal(mobile.moving, false, "no x change -> still");

  // A move playback frame: current x 210, previous frame x 205 -> moving, and
  // the walk phase uses the cumulative distance (10), not the per-frame delta.
  const mid = buildRenderState(state, {
    mobiles: { c1: { x: 210, previousX: 205, walkDistance: 10 } },
  }).mobiles[0];
  assert.equal(mid.x, 210);
  assert.equal(mid.moving, true);
  assert.equal(mid.walkDistance, 10);

  // Settled playback frame: x == previousX -> still.
  const settled = buildRenderState(state, {
    mobiles: { c1: { x: 220, previousX: 220, walkDistance: 0 } },
  }).mobiles[0];
  assert.equal(settled.moving, false);
  assert.equal(settled.walkDistance, 0);
});

test("B132.2 legs, treads and wheels advance their phase with distance travelled and are still when not moving", () => {
  const base = { moving: false, walkDistance: 0 };
  const still = mobilitySignature(0, base);
  const short = mobilitySignature(0, { moving: true, walkDistance: 4 });
  const long = mobilitySignature(0, { moving: true, walkDistance: 20 });

  assert.notEqual(short, still, "a 4 px move animates the mobility");
  assert.notEqual(long, still, "a 20 px move animates the mobility");
  assert.notEqual(short, long, "a short move shows a shorter stride than a long move");
  assert.equal(
    mobilitySignature(0, { moving: true, walkDistance: 20 }, { time: 0.37 }),
    mobilitySignature(0, { moving: true, walkDistance: 20 }, { time: 5 }),
    "the walk phase is driven by distance, not by the wall clock",
  );
  assert.equal(
    mobilitySignature(0, { moving: false, walkDistance: 20 }),
    still,
    "not moving stays still even if a stale distance is present",
  );
});

test("B132.4 every mobile class on the 16-silhouette roster animates its legs, treads or wheels while moving", () => {
  assert.equal(Object.keys(BY_TYPE_ID).length, 16, "the roster is 16 silhouettes");
  for (let typeId = 0; typeId < 16; typeId += 1) {
    const art = BY_TYPE_ID[typeId];
    assert.ok(art, `mobile ${typeId} exists`);
    assert.ok(Array.isArray(art.mobility) && art.mobility.length > 0, `${art.id} has a mobility rig`);
    const still = mobilitySignature(typeId, { moving: false, walkDistance: 0 });
    const short = mobilitySignature(typeId, { moving: true, walkDistance: 4 });
    const long = mobilitySignature(typeId, { moving: true, walkDistance: 20 });
    assert.notEqual(short, still, `mobile ${typeId} (${art.id}): moving animates its mobility`);
    assert.notEqual(long, short, `mobile ${typeId} (${art.id}): phase advances with distance`);
  }
});

test("B132.5 Reduce motion freezes the walk/tread/wheel cycle", () => {
  const still = mobilitySignature(0, { moving: false, walkDistance: 0 });
  const reduced = mobilitySignature(
    0,
    { moving: true, walkDistance: 20 },
    { reduceMotion: true, time: 5 },
  );
  assert.equal(reduced, still, "Reduce motion keeps the legs/treads/wheels frozen");
  assert.notEqual(
    mobilitySignature(0, { moving: true, walkDistance: 20 }, { reduceMotion: false, time: 5 }),
    still,
    "without Reduce motion the same moving state animates",
  );
});

// ── the real browser ───────────────────────────────────────────────────────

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
        resolvePromise({ child, port: Number(m[1]), base: `http://127.0.0.1:${m[1]}` });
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
      reject(new Error(`b132 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B132.3 real browser: a real move renders different leg/tread/wheel pixels at two moments while the mobile is in motion, and identical pixels once it has stopped", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 120000);
    assert.equal(
      probe.status,
      0,
      `b132 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());

    assert.deepEqual(report.errors.console_errors, [], "zero console errors");
    assert.deepEqual(report.errors.page_errors, [], "zero page errors");
    assert.deepEqual(report.errors.bad_responses, [], "no failed responses");
    assert.deepEqual(report.errors.failed_requests, [], "no failed requests");
    assert.deepEqual(report.unhandled_rejections, [], "zero unhandled rejections");

    assert.ok(report.before?.mobile, "the battle rendered a mobile before the move");
    assert.equal(report.before.mobile.moving, false, "the mobile starts still");

    assert.equal(report.moving.bothMoving, true, "both crops were taken while the mobile was in motion");
    assert.equal(report.moving.walkDistanceGrew, true, "the walk distance grew between the two moments");
    assert.ok(
      report.moving.a.mobile.x < report.moving.b.mobile.x,
      `the mobile moved between samples (${report.moving.a.mobile.x} -> ${report.moving.b.mobile.x})`,
    );
    assert.ok(
      report.moving.diff.diff_pixels > 5,
      `the leg/tread/wheel pixels differ while moving (${JSON.stringify(report.moving.diff)})`,
    );

    assert.equal(report.still.bothStill, true, "both still crops were taken after the move settled");
    assert.equal(
      report.still.diff.diff_pixels,
      0,
      `the mobility pixels are identical when the mobile is not moving (${JSON.stringify(report.still.diff)})`,
    );
    assert.ok(
      Math.abs(report.still.a.mobile.x - report.before.mobile.x) >= 20,
      `the mobile actually moved (${report.before.mobile.x} -> ${report.still.a.mobile.x})`,
    );
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});
