// tests/b130-in-game-menu.test.mjs — B130: the in-game menu covers the game
// screen — no HUD behind the settings.
//
// The Settings screen opened from the battle's pause/option menu (and the
// pause overlay itself) must be opaque over the live game screen, and the
// battle HUD must be HIDDEN — not merely covered — while an in-game menu is
// open. The three settings panels and Back / Save changes must sit inside
// the menu's own bounds without overlapping each other or the HUD.
//
// Proved in a real browser by tests/browser/b130_probe.py (headless
// Chromium, 1280×720, fail-closed — a launch failure exits non-zero and
// prints no JSON).

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b130_probe.py");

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
      reject(new Error(`b130 browser probe timed out\n${stdout}\n${stderr}`));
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

const coversStage = (box) =>
  !!box &&
  box.x <= 1 &&
  box.y <= 1 &&
  box.right >= 1279 &&
  box.bottom >= 719 &&
  box.width >= 1278 &&
  box.height >= 718;

test("B130.1 real browser: the pause overlay and in-game Settings screen cover the game screen, hide every HUD element, and keep the settings panels inside the menu without overlap", async () => {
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
      `b130 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());

    assert.deepEqual(report.errors.console_errors, [], "zero console errors");
    assert.deepEqual(report.errors.page_errors, [], "zero page errors");
    assert.deepEqual(report.errors.unhandled_rejections, [], "zero unhandled rejections");
    assert.deepEqual(report.errors.bad_responses, [], "no failed responses");
    assert.deepEqual(report.errors.failed_requests, [], "no failed requests");

    // The HUD is visible before any menu opens — otherwise "hidden" is vacuous.
    assert.equal(report.initial.hudRootVisible, true, "the battle HUD is visible in the live battle");
    assert.notEqual(report.initial.battleOverlayDisplay, "none");

    for (const [name, snap] of [
      ["pause", report.pause],
      ["settings", report.settings],
    ]) {
      assert.ok(snap.rootBox, `${name}: menu root has a box`);
      assert.equal(snap.rootBackgroundAlpha, 1, `${name}: the menu background is opaque (not transparent)`);
      assert.equal(
        snap.battleOverlayDisplay,
        "none",
        `${name}: the battle HUD is removed from layout (hidden, not merely covered)`,
      );
      assert.equal(snap.battleOverlayDataHudHidden, "true", `${name}: the HUD carries data-hud-hidden`);
      assert.equal(snap.hudRootVisible, false, `${name}: the HUD root has no rendered box`);
      assert.deepEqual(
        snap.visibleHud,
        [],
        `${name}: no HUD element is visible behind the menu`,
      );
      assert.deepEqual(
        snap.uncoveredHud,
        [],
        `${name}: no HUD element is left uncovered on top of the menu`,
      );
      assert.ok(
        coversStage(snap.rootBox),
        `${name}: the menu covers the 1280x720 game screen (got ${JSON.stringify(snap.rootBox)})`,
      );
    }

    // 3+4. the settings menu's own panels and buttons: inside the menu,
    // no pairwise overlap.
    assert.equal(report.settings.allPanelsWithinRoot, true, "all five settings panels/buttons sit within the menu bounds");
    assert.equal(report.settings.panels?.length, 5, "Sound, Display, Controls, Back and Save changes were measured");
    assert.deepEqual(report.settings.panelOverlaps, [], "no two settings panels/buttons overlap");
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});
