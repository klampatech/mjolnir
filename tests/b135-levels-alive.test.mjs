// tests/b135-levels-alive.test.mjs — B135: the levels carry the mock's
// animation, particles and lighting.
//
// The six level scenes each carry their own recipe (docs/design/mockups/
// 20-level-scenes-reference.js object L, rendered by art/src/scenes/
// <theme>.js since B118–B123). This bead proves the scenes are ALIVE in
// a real browser: the probe (tests/browser/b135_probe.py) runs all six
// scenes on their own maps and measures — from pixels and the command
// stream, not from a flag — that the animated background moves, the
// particles move, the lighting carries the mockup's own numbers, and
// Reduce motion freezes everything while the scene stays legible.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b135_probe.py");

const SCENE_IDS = [
  "sunset-dock",
  "moonlit-jungle",
  "glacier",
  "lava-cavern",
  "toxic-swamp",
  "neon-dusk",
];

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
      reject(new Error(`b135 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B135.1 real browser: all six levels animate, their particles move, their lighting is the mockup's, and reduce motion freezes", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}&anim=1`;
    const probe = await runProbe([PROBE, url], 300000);
    assert.equal(
      probe.status,
      0,
      `b135 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    let report;
    try {
      report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    } catch {
      assert.fail(`b135 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
    }
    assert.equal(report.ok, true);
    assert.deepEqual(report.errors.page_errors, []);
    assert.deepEqual(report.errors.console_errors, []);
    assert.equal(report.scenes.length, 6, "all six level scenes checked");
    assert.deepEqual(
      report.scenes.map((s) => s.scene),
      SCENE_IDS,
      "the six scene ids, in the pack's theme order",
    );
    for (const scene of report.scenes) {
      assert.ok(scene.liveRoles.length > 0, `${scene.scene}: live animation`);
      assert.ok(scene.particlesMoved.length > 0, `${scene.scene}: particles moved`);
      assert.ok(scene.pixelDiff >= 1, `${scene.scene}: background pixels moved`);
      assert.equal(scene.haze.maxAlpha, scene.scene === "glacier" ? 0.13 : 0.28,
        `${scene.scene}: haze falloff`);
      assert.equal(scene.haze.y0, 340);
      assert.equal(scene.haze.y1, 620);
      assert.equal(scene.rim.width, 2);
      assert.equal(scene.rim.alpha, 0.4);
    }
    assert.equal(report.reduceMotion.frozen, true);
    assert.equal(report.reduceMotion.pixelDiff, 0, "reduce motion freezes the pixels");
    assert.ok(report.reduceMotion.distinctColours >= 8, "the frozen scene stays legible");
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});