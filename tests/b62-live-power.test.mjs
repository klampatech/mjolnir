// tests/b62-live-power.test.mjs — B62: the live shot's power is the UI
// percent, converted to native P with nativePower(percent, forceMaxFor).
//
// Criterion 1: server/server.js converts the UI percent to native P before
// createProjectile, so a player can aim a shot that lands in the opponent's
// blast radius. Proven at the runtime surface: the server resolves a real
// Bastion shot that hits the opponent (HP drops), and the server's landing
// matches the shared ballistics stepped with nativePower(percent, forceMax)
// (not with the raw percent as P).
// Criterion 2: a real-browser test (Playwright, headless Chromium,
// fail-closed — a browser that cannot launch makes this test FAIL, never
// skip) proves a shot that hits the opponent (HP drops) and a shot that
// misses (no damage) with the mounted controls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer, createHostServer } from "../server/server.js";
import { createMessage } from "../shared/protocol.js";
import {
  createProjectile,
  forceMaxFor,
  nativePower,
  stepProjectile,
} from "../shared/ballistics.js";
import {
  DEFAULT_MAP,
  assignSpawnPositions,
  carveCrater,
  createTerrain,
} from "../shared/terrain.js";
import { DAMAGE_CONSTANTS } from "../shared/damage.js";
import { groundTiltRadians, worldThetaWithTilt, rotateOffset } from "../shared/tilt.js";
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { muzzlePoint } from "../art/src/mobiles/rig.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b62_probe.py");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVE, "--port", "0"], {
      cwd: REPO,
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
        /* already gone */
      }
      reject(new Error(`timed out starting serve.mjs\n${out}\n${err}`));
    }, 8000);
    child.stdout.on("data", (chunk) => {
      out += chunk.toString();
      const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
      if (m && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ child, port: Number(m[1]), base: `http://127.0.0.1:${m[1]}` });
      }
    });
    child.stderr.on("data", (chunk) => {
      err += chunk.toString();
    });
    child.on("error", (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(e);
    });
    child.on("exit", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`serve.mjs exited (${code ?? signal})\n${err}`));
    });
  });
}

async function stopStaticServer(server) {
  const { child } = server;
  if (child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  try {
    child.kill("SIGTERM");
  } catch {
    /* already gone */
  }
  await Promise.race([exited, sleep(2000)]);
  if (child.exitCode === null) {
    try {
      child.kill("SIGKILL");
    } catch {
      /* already gone */
    }
  }
}

async function startGameServer() {
  const server = createHostServer({ host: "127.0.0.1", port: 0, turnClock: false });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return server;
}

async function stopGameServer(server) {
  await new Promise((resolve) => {
    server.closeAllConnections?.();
    server.close(() => resolve());
  });
}

function runProbe(args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", args, {
      cwd: REPO,
      stdio: ["ignore", "pipe", "pipe"],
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
        /* already gone */
      }
      reject(new Error(`b62 browser probe timed out\n${stdout}\n${stderr}`));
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
      resolve({ status, stdout, stderr });
    });
  });
}

function parseProbe(probe) {
  assert.equal(
    probe.status,
    0,
    `b62 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
  );
  const line = probe.stdout.trim().split("\n").filter(Boolean).pop();
  try {
    return JSON.parse(line);
  } catch {
    assert.fail(`b62 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
  }
}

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

function fire(game, clientId, typeId, angle, power) {
  return game.handleIntent(
    clientId,
    createMessage("turn:shot", { typeId, shot: "S1", angle, power, itemId: null }),
  );
}

function eventsOf(messages) {
  const battle = messages.find((m) => m.type === "battle:damage");
  return battle ? battle.events : [];
}

/**
 * Step a projectile on a fresh terrain copy with the given native P and
 * return the landing point, using the same launch/terrain logic as the
 * server (independent of the server's adapter call).
 */
function expectedLanding({ typeId, angle, nativeP, anchor, facing, wind = { force: 0, angle: 90 } }) {
  const terrain = createTerrain();
  const cell = terrain.cellSize;
  // B91/B102: the shot launches from the TILTED muzzle — the offset is
  // rotated by the ground tilt before the anchor is added; the world angle
  // carries the tilt.
  const tilt = groundTiltRadians(terrain.heights, anchor.x);
  const muzzle = muzzlePoint(BY_TYPE_ID[typeId], {
    x: anchor.x,
    y: anchor.y,
    facing,
    angle,
  });
  const off = rotateOffset(muzzle.x - anchor.x, muzzle.y - anchor.y, tilt);
  const launch = { x: anchor.x + off.x, y: anchor.y + off.y };
  const projectile = createProjectile({
    typeId,
    theta: worldThetaWithTilt(angle, facing === "right", tilt),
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
    if (c < 0 || c >= terrain.cols) {
      return { x: px, y: py, col: Math.max(0, Math.min(terrain.cols - 1, c)), row: Math.max(0, Math.min(terrain.rows - 1, r)), ticks: projectile.ticks };
    }
    if (r >= terrain.rows) return { x: px, y: py, col: c, row: terrain.rows - 1, ticks: projectile.ticks };
    if (r >= terrain.heights[c]) return { x: px, y: py, col: c, row: r, ticks: projectile.ticks };
  }
  const px = projectile.position.x / 256;
  const py = projectile.position.y / 256;
  return {
    x: px, y: py,
    col: Math.max(0, Math.min(terrain.cols - 1, Math.floor(px / cell))),
    row: Math.max(0, Math.min(terrain.rows - 1, Math.floor(py / cell))),
    ticks: projectile.ticks,
  };
}

test("B62.1 the server converts the UI percent to native P before createProjectile — a shot reaches the opponent and drops its HP", () => {
  const game = startMatch();
  // Slot 1 (Sweep) is active first; fire a harmless off-map shot to hand
  // the turn to slot 0 (Bastion, left side, aiming right toward slot 1).
  assert.equal(game.activeSlot(), 1);
  const pass = fire(game, "c2", 5, 45, 60);
  assert.ok(
    !eventsOf(pass).some((e) => e.type === "damage"),
    "the pass shot does not damage anyone",
  );
  assert.equal(game.activeSlot(), 0, "slot 0 is now active");

  // Slot 0 aims at (10°, 50%) — a miss between the spawns. Its landing must
  // be the shared ballistics stepped with native P = nativePower(50, 46) =
  // 230, not with the raw percent 50 (which would land ~120 px away).
  const missPower = 50;
  const typeId = 0;
  const nativeP = nativePower(missPower, forceMaxFor(typeId));
  assert.equal(nativeP, 230, "50% on Bastion (forceMax 46) is native P 230");
  // B63: the live server now uses its seeded per-turn wind; pin the wind the
  // shot was fired in so the landing comparison stays exact.
  const shotWind = { force: game.wind.force, angle: game.wind.angle };
  const miss = fire(game, "c1", typeId, 10, missPower);
  const missShot = eventsOf(miss).find((e) => e.type === "shot");
  const placements = assignSpawnPositions(DEFAULT_MAP.id, 2, "ordered", 0).placements;
  const expected = expectedLanding({
    typeId,
    angle: 10,
    nativeP,
    anchor: placements[0],
    facing: "right",
    wind: shotWind,
  });
  assert.ok(
    Math.abs(missShot.landing.x - expected.x) < 0.01 &&
      Math.abs(missShot.landing.y - expected.y) < 0.01,
    `server landing ${missShot.landing.x.toFixed(2)},${missShot.landing.y.toFixed(2)} ` +
      `matches nativePower trajectory ${expected.x.toFixed(2)},${expected.y.toFixed(2)}`,
  );
  const rawExpected = expectedLanding({
    typeId,
    angle: 10,
    nativeP: missPower,
    anchor: placements[0],
    facing: "right",
    wind: shotWind,
  });
  assert.ok(
    Math.hypot(missShot.landing.x - rawExpected.x, missShot.landing.y - rawExpected.y) > 50,
    "the server did not pass the UI percent straight in as native P",
  );
  assert.ok(
    !eventsOf(miss).some((e) => e.type === "damage"),
    "the miss deals no damage",
  );

  // Slot 1 passes again; slot 0 then aims at (35°, 50%) — with B91's
  // muzzle launch and B102's ground tilt the shot lands in slot 1's blast
  // radius (measured: 4.9 px from c2; radius 25) and drops the opponent's
  // HP through shared/damage.
  fire(game, "c2", 5, 45, 60);
  assert.equal(game.activeSlot(), 0);
  const opponent = game.combatants.get("c2");
  const hpBefore = opponent.hp;
  const opponentBefore = { x: opponent.x, y: opponent.y };
  const hit = fire(game, "c1", typeId, 35, 50);
  const hitShot = eventsOf(hit).find((e) => e.type === "shot");
  const damage = eventsOf(hit).find((e) => e.type === "damage");
  assert.ok(damage, "the hit shot reports blast damage");
  const hitOpponent = damage.hits.find((h) => h.id === "c2");
  assert.ok(hitOpponent, "the blast hits the opponent");
  assert.equal(hitOpponent.slot, 1);
  assert.ok(hitOpponent.damage > 0, "the hit deals damage");
  assert.ok(opponent.hp < hpBefore, `the opponent's HP dropped ${hpBefore} -> ${opponent.hp}`);
  assert.equal(opponent.hp, hitOpponent.hpAfter, "the server owns the HP after the hit");
  // B84 drops the mobile into the crater after the blast, so the blast
  // distance is measured at the pre-fall position.
  const distance = Math.hypot(
    hitShot.landing.x - opponentBefore.x,
    hitShot.landing.y - opponentBefore.y,
  );
  assert.ok(
    distance <= DAMAGE_CONSTANTS.blast.radius,
    `the landing is ${distance.toFixed(1)} px from the opponent, inside the ` +
      `${DAMAGE_CONSTANTS.blast.radius} px blast radius`,
  );
  const gap = Math.hypot(
    placements[0].x - placements[1].x,
    placements[0].y - placements[1].y,
  );
  assert.ok(
    distance < gap / 2,
    "the shot crossed the spawn gap; the old raw-percent power could not",
  );
});

test("B62.2 a real-browser test proves a hit on the opponent (HP drops) and a miss (no damage) with the mounted controls", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 120000);
    const report = parseProbe(probe);

    assert.deepEqual(report.errors.console_errors, [], "console errors");
    assert.deepEqual(report.errors.page_errors, [], "page errors");
    assert.deepEqual(report.errors.unhandled_rejections, [], "unhandled rejections");
    assert.deepEqual(report.errors.bad_responses, [], "4xx/5xx responses");
    assert.deepEqual(report.errors.failed_requests, [], "failed requests");

    assert.equal(report.steps.length, 4, "four real shots were played");
    const miss = report.steps.find((s) => s.kind === "miss");
    const hit = report.steps.find((s) => s.kind === "hit");
    assert.ok(miss && hit, "both the miss and the hit were played");

    // Both shots were dialled in with the real pointer on the mounted tracks.
    for (const step of [miss, hit]) {
      assert.equal(step.read.angle, step.angle, `shot ${step.shot}: pointer angle`);
      assert.equal(step.read.power, step.power, `shot ${step.shot}: pointer power`);
    }

    // The miss: no damage event and no HP change on either client.
    assert.ok(
      !miss.event_types.includes("damage"),
      `the miss reported a damage event: ${JSON.stringify(miss.event_types)}`,
    );
    assert.equal(miss.hits.length, 0, "the miss hit nobody");
    for (const key of ["hp_page1", "hp_page2"]) {
      const opponent = miss[key].find((p) => p.slot === 1);
      assert.equal(opponent.hp, 1000, `${key}: the opponent's HP was unchanged by the miss`);
    }

    // The hit: the opponent's HP drops in the server's event and on both
    // clients, and the landing is inside the shared blast radius.
    const hitOpponent = hit.hits.find((h) => h.slot === 1);
    assert.ok(hitOpponent, `the hit damaged no opponent: ${JSON.stringify(hit.hits)}`);
    assert.ok(hitOpponent.damage > 0, "the hit deals damage");
    assert.ok(hitOpponent.hpAfter < hitOpponent.hpBefore, "the opponent's HP dropped");
    assert.equal(hitOpponent.hpBefore, 1000, "the opponent started the hit at full HP");
    for (const key of ["hp_page1", "hp_page2"]) {
      const opponent = hit[key].find((p) => p.slot === 1);
      assert.equal(opponent.hp, hitOpponent.hpAfter, `${key}: the client shows the dropped HP`);
    }
    // B102: the blast resolves at the opponent's PRE-FALL position — the
    // damage loop runs before the fall loop, so the opponent's y here is
    // its settled position from the pass shot (the step right before the
    // hit), not the post-fall one. The landing must be inside the shared
    // blast radius of that position.
    const before = report.steps.filter((s) => s.kind === "pass").at(-1);
    const c2Before = before.hp_page1.find((p) => p.slot === 1);
    const distance = Math.hypot(hit.landing.x - c2Before.x, hit.landing.y - c2Before.y);
    assert.ok(
      distance <= DAMAGE_CONSTANTS.blast.radius,
      `the hit landed ${distance.toFixed(1)} px from the opponent ` +
        `(blast radius ${DAMAGE_CONSTANTS.blast.radius} px)`,
    );
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});
