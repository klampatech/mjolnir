// tests/b65-ready-room.test.mjs — B65: the ready room fits 1280 × 720.
//
// Runs the real booted client with two players in the live ready room in
// headless Chromium (tests/browser/b65_probe.py): checks the design's panel
// boxes, that the old room-engine ::before feature labels are gone, that
// every text rect sits inside its panel and the viewport with no scroll
// overflow, and that no two text rects overlap. Also checks the committed
// docs/playtest/room.png (1280×720) and its YES verdict.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { MAPS } from "../shared/terrain.js";
import { MOBILES } from "../art/src/mobiles/index.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const PROBE = join(REPO, "tests", "browser", "b65_probe.py");
const SHOT = join(REPO, "docs", "playtest", "room.png");
const VERDICTS = join(REPO, "docs", "playtest", "screenshot-verdicts.md");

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
    const child = spawn("python3", args, { cwd: REPO, stdio: ["ignore", "pipe", "pipe"] });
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
      reject(new Error(`b65 browser probe timed out\n${stdout}\n${stderr}`));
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

function pngSize(path) {
  const buf = readFileSync(path);
  assert.ok(buf.length > 24, "PNG has a header");
  assert.equal(buf.toString("ascii", 1, 4), "PNG", "file is a PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function near(actual, expected, label, tolerance = 2) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: expected ${expected} ±${tolerance}, got ${actual}`);
}

function boxNear(rect, x, y, w, h, label) {
  assert.ok(rect, `${label} exists`);
  near(rect.x, x, `${label}.x`);
  near(rect.y, y, `${label}.y`);
  near(rect.w, w, `${label}.w`);
  near(rect.h, h, `${label}.h`);
}

test("B65.1 real browser: the live two-player ready room at 1280×720 has no overlapping labels and no clipped text or controls", async () => {
  const server = await startGameServer();
  const dir = mkdtempSync(join(tmpdir(), "b65-room-"));
  const shot = join(dir, "room.png");
  try {
    const port = server.address().port;
    const url = `http://127.0.0.1:${port}/`;
    const probe = await runProbe([PROBE, url, shot], 60000);
    assert.equal(
      probe.status,
      0,
      `b65 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());

    assert.deepEqual(report.events.console_errors, [], "zero console errors");
    assert.deepEqual(report.events.page_errors, [], "zero page errors");
    assert.deepEqual(report.events.bad_responses, [], "no failed asset requests");

    const m = report.measure;
    assert.equal(m.missing, false, "ready room rendered");
    boxNear(m.root, 0, 0, 1280, 720, "ready room root");
    assert.deepEqual(m.viewport, { width: 1280, height: 720 });
    assert.deepEqual(m.scroll, { width: 1280, height: 720 }, "no scroll overflow at 1280×720");

    // The design's panel boxes.
    boxNear(m.panels["title-bar"], 24, 18, 1232, 64, "title bar");
    boxNear(m.panels["slots"], 24, 96, 836, 380, "slot grid");
    boxNear(m.panels.stage, 876, 96, 380, 200, "stage panel");
    boxNear(m.panels.mobile, 876, 308, 380, 200, "mobile panel");
    boxNear(m.panels.chat, 24, 494, 600, 206, "chat panel");
    boxNear(m.panels["turn-time"], 636, 494, 224, 206, "turn-time panel");
    boxNear(m.panels.items, 24, 586, 600, 114, "items strip");
    boxNear(m.ready, 876, 520, 380, 70, "Ready button");
    boxNear(m.leave, 876, 642, 380, 56, "Leave room");

    // The moved room-engine feature wrappers must not show their old
    // room-screen ::before labels over the new panel headings.
    assert.deepEqual(
      m.features.map((f) => f.name).sort(),
      ["itemLock", "mapPicker", "ready", "roster", "tankSelect", "teamChange", "teams"],
      "all seven B27 features survive",
    );
    for (const feature of m.features) {
      assert.equal(feature.before, "none", `${feature.name} has no stale ::before label`);
    }

    // Every text rect is visible, inside its panel and the viewport, not
    // clipped by its own box, and at a readable size.
    assert.ok(m.leaves.length >= 50, `expected the full text set, got ${m.leaves.length}`);
    for (const leaf of m.leaves) {
      assert.equal(leaf.visible, true, `"${leaf.text}" is visible`);
      assert.equal(leaf.inPanel, true, `"${leaf.text}" (${leaf.panel}) is fully inside its panel`);
      assert.equal(leaf.inViewport, true, `"${leaf.text}" is fully inside 1280×720`);
      assert.equal(leaf.overflows, false, `"${leaf.text}" is not clipped/overflowing`);
      assert.ok(leaf.fontSize >= 10, `"${leaf.text}" is readable (${leaf.fontSize}px)`);
      assert.ok(leaf.rect.w > 0 && leaf.rect.h > 0, `"${leaf.text}" has a real text rect`);
    }
    assert.deepEqual(m.overlaps, [], "no two text labels overlap");

    const texts = m.leaves.map((l) => l.text);
    for (const map of MAPS) {
      assert.ok(texts.includes(map.name), `map name "${map.name}" is fully rendered`);
    }
    for (const mobile of MOBILES) {
      assert.ok(texts.includes(mobile.name), `mobile name "${mobile.name}" is fully rendered`);
    }
    for (const required of [
      "Team Cinder vs Team Tide",
      "Stage: Hollow",
      "Your mobile",
      "Chat",
      "Turn time",
      "Items, 6 slots",
      "Item lock: unlocked",
      "Ready",
      "Leave room",
    ]) {
      assert.ok(texts.includes(required), `"${required}" is fully rendered`);
    }

    assert.ok(report.screenshot.bytes > 10000, "fresh 1280×720 ready-room screenshot rendered");
    assert.deepEqual(pngSize(shot), { width: 1280, height: 720 }, "screenshot is 1280×720");
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await stopGameServer(server);
  }
});

test("B65.2 the committed ready-room screenshot is the fixed 1280×720 frame and its verdict is YES", () => {
  assert.ok(existsSync(SHOT), "docs/playtest/room.png exists");
  assert.ok(statSync(SHOT).size > 10000, "docs/playtest/room.png is a real screenshot");
  assert.deepEqual(pngSize(SHOT), { width: 1280, height: 720 }, "committed screenshot is 1280×720");
  const verdicts = readFileSync(VERDICTS, "utf8");
  assert.match(verdicts, /^\s*-\s*room\.png:\s*YES\b/m, "the examined room verdict is YES");
});
