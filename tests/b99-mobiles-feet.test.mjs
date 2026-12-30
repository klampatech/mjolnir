// tests/b99-mobiles-feet.test.mjs — B99: the mobile's feet land on the surface.
//
// The pack's ground line is the bottom of the treads: the renderer places a
// mobile by subtracting the pack's ground anchor (105, 128) from its
// placement (x, y), at 1 pack unit = 1 px. B87.3 removed
// MOBILE_GROUND_OFFSET from shared/terrain.js so a placement's y IS the
// terrain's surface row (heights[col] * CELL_SIZE), and this test verifies
// the two ends meet:
//
//   1. node: every one of the 16 mobiles' ground anchor is (105, 128), the
//      offset export is gone, and for every map/mode/player count the draw
//      base + ground anchor equals the placement's y, which is the surface
//      row at the slot's lowest ground — measured with isSolid against the
//      terrain, never against the generator;
//   2. real browser: tests/browser/b99_probe.py boots two clients into a
//      live battle and measures the rendered pixels at the terrain surface
//      line (treads touching, no sky gap, drop shadow behind); it FAILS
//      (non-zero, no ok report) when Chromium cannot launch — it never
//      skips;
//   3. the committed evidence docs/playtest/b99-feet.png is the probe's 3x
//      zoomed crop of the live frame, with the verdict recorded in
//      docs/playtest/screenshot-verdicts.md.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as TerrainModule from "../shared/terrain.js";
import {
  CELL_SIZE,
  MAPS,
  SPAWN_MODES,
  assignSpawnPositions,
  createTerrainForMap,
  isSolid,
} from "../shared/terrain.js";
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { MOBILE_RENDER_SCALE, buildFrame } from "../client/render/canvas2d.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const PROBE = join(REPO, "tests", "browser", "b99_probe.py");
const SHOT = join(REPO, "docs", "playtest", "b99-feet.png");
const VERDICTS = join(REPO, "docs", "playtest", "screenshot-verdicts.md");

function runProbe(args, timeoutMs, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", args, {
      cwd: REPO,
      stdio: ["ignore", "pipe", "pipe"],
      env,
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
      reject(new Error(`b99 browser probe timed out\n${stdout}\n${stderr}`));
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

function lastJson(stdout) {
  const lines = stdout.trim().split("\n").filter(Boolean);
  assert.ok(lines.length > 0, `probe printed a JSON report:\n${stdout}`);
  return JSON.parse(lines[lines.length - 1]);
}

function pngSize(path) {
  const buf = readFileSync(path);
  assert.ok(buf.length > 24, "PNG has a header");
  assert.equal(buf.toString("ascii", 1, 4), "PNG", "file is a PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

// ── 1. the pack's ground anchor lands on the surface row (node) ────────────

test("B99.1 every mobile's ground anchor sits on the surface row across all maps and modes", () => {
  assert.equal(
    "MOBILE_GROUND_OFFSET" in TerrainModule,
    false,
    "MOBILE_GROUND_OFFSET is removed from shared/terrain.js",
  );
  assert.equal(MOBILE_RENDER_SCALE, 1, "1 pack unit = 1 px");

  // Every one of the sixteen mobiles uses the pack's ground anchor.
  for (let typeId = 0; typeId < 16; typeId += 1) {
    const art = BY_TYPE_ID[typeId];
    assert.ok(art, `mobile ${typeId} exists`);
    assert.deepEqual(art.groundAnchor, [105, 128], `${art.id} uses the pack ground anchor (105, 128)`);
  }

  for (const map of MAPS) {
    const terrain = createTerrainForMap(map.id);
    for (const mode of SPAWN_MODES) {
      const { placements } = assignSpawnPositions(map.id, 2, mode, 1234);
      for (const placement of placements) {
        const slot = map.spawn.slots.find(
          (candidate) =>
            candidate.side === placement.side &&
            candidate.slotIndex === placement.slotIndex,
        );
        assert.ok(slot, `${map.id} ${mode}: the placement names its slot`);
        assert.equal(placement.y, slot.y, `${map.id} ${mode}: the placement carries its slot's y`);
        // The slot's y is a row boundary on the surface — measured against
        // the terrain with isSolid, not against surfaceYAtColumn.
        const footRow = Math.floor(placement.y / CELL_SIZE);
        assert.equal(placement.y, footRow * CELL_SIZE, `${map.id} ${mode}: y is a row boundary`);
        const firstCol = Math.floor(slot.x_min / CELL_SIZE);
        const lastCol = Math.floor(slot.x_max / CELL_SIZE);
        let lowest = firstCol;
        for (let col = firstCol + 1; col <= lastCol; col += 1) {
          if (terrain.heights[col] > terrain.heights[lowest]) lowest = col;
        }
        assert.equal(
          placement.y,
          terrain.heights[lowest] * CELL_SIZE,
          `${map.id} ${mode}: placement.y is the surface row at the slot's lowest ground`,
        );
        assert.equal(isSolid(terrain, lowest, footRow), true, "the feet cell is solid terrain");
        assert.equal(isSolid(terrain, lowest, footRow - 1), false, "the cell above is air");

        // The renderer draws the mobile at placement − groundAnchor, so the
        // pack's ground line (bottom of the treads) lands on the surface row.
        for (const typeId of [0, 5, 9, 15]) {
          const art = BY_TYPE_ID[typeId];
          const mobile = {
            id: `m${typeId}`,
            typeId,
            x: placement.x,
            y: placement.y,
            facing: "right",
            seatColor: "#FF4D4D",
          };
          const frame = buildFrame({
            camera: { x: 0, y: 0 },
            terrain: { heights: [...terrain.heights] },
            mobiles: [mobile],
            stage: map.id,
          });
          const commands = frame.passes
            .flatMap((pass) => pass.commands)
            .filter((command) => command.mobileId === mobile.id && Array.isArray(command.at));
          const expected = [placement.x - art.groundAnchor[0], placement.y - art.groundAnchor[1]];
          assert.ok(commands.length > 0, `${map.id}: the renderer emits mobile commands`);
          assert.ok(
            commands.some((command) => command.at[0] === expected[0] && command.at[1] === expected[1]),
            `${map.id} ${mode} ${art.id}: the mobile is drawn at placement − groundAnchor`,
          );
          assert.equal(
            expected[1] + art.groundAnchor[1],
            footRow * CELL_SIZE,
            `${map.id} ${mode} ${art.id}: the pack ground line lands on the surface row`,
          );
        }
      }
    }
  }
});

// ── 2. the live pixels: treads touch the surface, shadow behind ────────────

test("B99.2 real browser: the live battle pixels show the treads on the terrain surface with the drop shadow behind", async () => {
  const dir = mkdtempSync(join(tmpdir(), "b99-feet-"));
  try {
    const probe = await runProbe([PROBE, dir], 90000);
    assert.equal(
      probe.status,
      0,
      `b99 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = lastJson(probe.stdout);
    assert.equal(report.ok, true, `no failures: ${JSON.stringify(report.failures)}`);
    assert.deepEqual(report.failures, [], "the probe reports zero failures");
    assert.equal(report.engine, "chromium");
    assert.deepEqual(report.events, { console_errors: [], page_errors: [] });
    assert.equal(report.mobiles.length, 2, "two live mobiles measured");
    for (const m of report.mobiles) {
      assert.equal(m.gap, 0, `${m.id}: the feet are on the surface row (not above it)`);
      assert.equal(m.footY, m.y, `${m.id}: draw base + ground anchor is the placement y`);
      assert.equal(m.surfaceY, m.y, `${m.id}: the placement y is the terrain surface row`);
      assert.ok(m.touching1 >= 8 && m.touching2 >= 8, `${m.id}: treads touch the surface line in pixels`);
      assert.ok(m.stack >= 1, `${m.id}: the mobile body rises from the surface line`);
      assert.ok(m.solidBelow >= 20, `${m.id}: the terrain under the surface is solid near-black`);
      assert.ok(m.shadowPixels >= 30, `${m.id}: the level's drop shadow is behind the mobile`);
    }
    const shot = join(dir, "b99-feet.png");
    assert.ok(existsSync(shot), "the probe writes the zoomed crop");
    assert.ok(statSync(shot).size > 10000, "the zoomed crop is a real screenshot");
    assert.deepEqual(
      pngSize(shot),
      { width: 810, height: 555 },
      "the crop is the 270×185 live cell at 3x",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("B99.3 the browser probe fails closed when Chromium cannot launch", async () => {
  const dir = mkdtempSync(join(tmpdir(), "b99-nobrowser-"));
  try {
    const probe = await runProbe([PROBE, dir], 30000, {
      ...process.env,
      PLAYWRIGHT_BROWSERS_PATH: "/nonexistent-browser-path",
    });
    assert.notEqual(probe.status, 0, "the probe exits non-zero without a browser");
    const report = lastJson(probe.stdout);
    assert.match(String(report.error), /chromium could not launch/i);
    assert.ok(!("ok" in report), "no successful report is printed");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("B99.4 the committed zoomed screenshot and its verdict exist", () => {
  assert.ok(existsSync(SHOT), "docs/playtest/b99-feet.png exists");
  assert.ok(statSync(SHOT).size > 10000, "docs/playtest/b99-feet.png is a real screenshot");
  assert.deepEqual(pngSize(SHOT), { width: 810, height: 555 }, "the committed crop is 270×185 at 3x");
  const verdicts = readFileSync(VERDICTS, "utf8");
  assert.match(verdicts, /b99-feet\.png: YES/, "the verdict is recorded in screenshot-verdicts.md");
});
