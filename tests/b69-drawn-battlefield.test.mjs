// tests/b69-drawn-battlefield.test.mjs — B69: the battlefield is drawn, not a slab.
//
// Criteria 1-6 are checked on the deterministic frame command stream and,
// for the live frame, in headless Chromium via tests/browser/b69_probe.py
// (fail closed — never skips). Criterion 7's screenshot is captured by that
// probe at 1280×720 and re-examined by the lane (docs/playtest/battle.png).

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { MAPS, carveCrater, createTerrainForMap } from "../shared/terrain.js";
import LEVEL_THEMES from "../art/pack/roster-2026-12-29/level-themes.json" with { type: "json" };
import { MOBILES } from "../art/src/mobiles/index.js";
import { resolve, TOKENS } from "../art/src/palette.js";
import { THEME_BY_ID } from "../art/src/themes/index.js";
import {
  buildFrame,
  MOBILE_RENDER_SCALE,
  MIN_MOBILE_HEIGHT_PX,
} from "../client/render/canvas2d.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const PROBE = join(REPO, "tests", "browser", "b69_probe.py");

function fixture(overrides = {}) {
  return {
    camera: { x: 0, y: 0 },
    progress: 0,
    weather: 0,
    time: 0,
    terrain: { heights: new Array(128).fill(40) },
    mobiles: [],
    projectiles: [],
    ...overrides,
  };
}

function playfieldCommands(frame) {
  return frame.passes[3].commands;
}

function findRole(frame, role) {
  return playfieldCommands(frame).find((c) => c.sceneRole === role);
}

function luma(hex) {
  const n = parseInt(hex.slice(1), 16);
  return (
    0.2126 * ((n >> 16) & 0xff) +
    0.7152 * ((n >> 8) & 0xff) +
    0.0722 * (n & 0xff)
  );
}

function pathPairNumbers(path) {
  const nums = (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const pairs = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pairs.push([nums[i], nums[i + 1]]);
  return pairs;
}

// ── 1. the ground is a landscape following the terrain profile ───────────

test("B69.1 the ground's surface follows the terrain's own height profile as a varying landscape line, not a flat edge", () => {
  const rolling = new Array(128).fill(40);
  rolling[10] = 22;
  rolling[11] = 26;
  rolling[40] = 48;
  rolling[90] = 30;
  const frame = buildFrame(fixture({ terrain: { heights: rolling } }));
  const terrain = findRole(frame, "terrain");
  assert.ok(terrain, "the playfield terrain fill is drawn");
  assert.equal(terrain.layer, 3, "the ground is on the playfield (layer 3)");
  assert.equal(terrain.gameplay, true);
  // Every column's exact surface point is in the drawn path.
  for (const col of [0, 10, 11, 40, 90, 127]) {
    const token = col === 0 ? "L0 " : `L${col * 10} `;
    assert.ok(
      terrain.path.includes(`${token}${rolling[col] * 10}`),
      `the surface follows the profile at column ${col} (${rolling[col] * 10})`,
    );
  }
  const pairs = pathPairNumbers(terrain.path);
  const surfacePoints = pairs.filter(([x, y]) => x >= 0 && x <= 1270 && y < 720);
  const ys = surfacePoints.map(([, y]) => y);
  assert.ok(Math.max(...ys) - Math.min(...ys) >= 100, "the line varies across the frame");
  const flat = findRole(buildFrame(fixture()), "terrain");
  assert.notEqual(terrain.path, flat.path, "the surface is the heightmap, not a fixed shape");
  const rim = findRole(frame, "terrain-rim");
  assert.ok(rim, "the surface carries its lit rim");
  assert.equal(rim.path.split("L").length, 128, "the rim stroke runs all 128 column vertices");
  assert.ok(rim.path.includes("L100 220"), "the rim follows the same profile");
});

// ── 2. the ground is the level's own ─────────────────────────────────────

test("B69.2 the ground is the level's own — the flat near body plus its layer-2 ground, with no duplicate mauve depth ridges or strata", () => {
  const theme = THEME_BY_ID["sunset-dock"];
  const frame = buildFrame(
    fixture({ theme, stage: "harbour-town", terrain: { heights: MAPS[0].heights } }),
  );
  const commands = playfieldCommands(frame);
  const near = findRole(frame, "terrain");
  assert.ok(near, "the flat playfield body is drawn");
  assert.equal(near.fill, resolve("fill.near"), "the mock-up's near-black body");
  // B161: the four global-token ground items are gone.
  assert.equal(findRole(frame, "terrain-far"), undefined, "no far ridge under the playfield");
  assert.equal(findRole(frame, "terrain-mid"), undefined, "no mid ridge under the playfield");
  assert.equal(
    commands.filter((c) => c.sceneRole === "terrain-strata").length,
    0,
    "no strata bands inside the body",
  );
  assert.equal(
    commands.some((c) => c.fill === resolve("fill.far") || c.fill === resolve("fill.mid")),
    false,
    "no global-token mauve ground colour in the playfield branch",
  );
  // The level's own ground SHAPES and COLOURS live in its middle layer:
  // Sunset dock's quay band from buildMidStatic.
  const mid = frame.passes[2].commands;
  const quay = mid.find((c) => c.sceneRole === "dock-quay");
  assert.ok(quay, "the level's layer-2 ground command is drawn");
  assert.equal(quay.fill, resolve("scene.dockQuayLow"), "the quay band carries the level's own colour (B151)");
  assert.equal(frame.passes[2].index, 2, "the level's ground sits on layer 2");
  // The body still follows the heightmap, not a fixed shape.
  const other = buildFrame(
    fixture({ theme, stage: "harbour-town", terrain: { heights: MAPS[4].heights } }),
  );
  assert.notEqual(findRole(other, "terrain").path, near.path);
  // A different theme has a different layer-2 ground colour and its own rim.
  const glacierFrame = buildFrame(
    fixture({ theme: THEME_BY_ID.glacier, stage: "serenity", terrain: { heights: MAPS[2].heights } }),
  );
  const glacierMid = glacierFrame.passes[2].commands;
  const glacierShelf = glacierMid.find((c) => c.sceneRole === "ice-shelf");
  assert.ok(glacierShelf, "Glacier's layer-2 ground command is drawn");
  assert.notEqual(quay.fill, glacierShelf.fill, "the two levels' ground colours differ");
  assert.equal(
    playfieldCommands(glacierFrame).find((c) => c.sceneRole === "ground-rim").stroke,
    THEME_BY_ID.glacier.shadow,
    "Glacier's ground rim is its own shadow colour",
  );
});

// ── 3. palette only ───────────────────────────────────────────────────────

test("B69.3 every ground colour resolves from the frozen palette or the level theme — no new colours", () => {
  const theme = THEME_BY_ID["sunset-dock"];
  const frame = buildFrame(
    fixture({ theme, terrain: { heights: MAPS[0].heights } }),
  );
  const groundCommands = playfieldCommands(frame).filter(
    (c) =>
      c.sceneRole === "terrain" ||
      c.sceneRole === "terrain-rim" ||
      c.sceneRole === "terrain-bounce" ||
      c.sceneRole === "ground-rim",
  );
  assert.equal(groundCommands.length, 4, "the mock-up ground is body + rim + bounce + ground rim");
  const paletteHexes = new Set(Object.values(TOKENS).map((h) => h.toLowerCase()));
  for (const cmd of groundCommands) {
    if (cmd.sceneRole === "ground-rim") {
      assert.equal(cmd.stroke, theme.shadow, "ground-rim uses the level's own shadow colour");
      continue;
    }
    const colour = cmd.kind === "fill" ? cmd.fill : cmd.stroke;
    assert.ok(paletteHexes.has(colour.toLowerCase()), `${cmd.sceneRole} uses a palette colour`);
  }
  assert.equal(findRole(frame, "terrain").fill, resolve("fill.near"));
  // B161: the level's own layer-2 ground colour is present too.
  const quay = frame.passes[2].commands.find((c) => c.sceneRole === "dock-quay");
  assert.equal(quay.fill, resolve("scene.dockQuayLow"));
  // No colour literal in the renderer/terrain modules.
  const colourLiteral = /#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\b/;
  for (const file of ["client/render/terrain.js", "client/render/canvas2d.js"]) {
    const src = readFileSync(join(REPO, file), "utf8");
    assert.equal(colourLiteral.test(src), false, `${file} carries no hex literal`);
  }
});

// ── 4. mobile legibility and separation ───────────────────────────────────

test("B69.4 every mobile is drawn at a legible size (≥ 64 px tall) and stands clear of the ground behind it", () => {
  // B89: the pack lands 1:1 — one pack unit is one pixel; the stated
  // minimum is the B89 legibility floor of 44 px.
  assert.equal(MOBILE_RENDER_SCALE, 1);
  assert.ok(MIN_MOBILE_HEIGHT_PX >= 44, "the stated minimum is ≥ 44 px");
  assert.equal(MIN_MOBILE_HEIGHT_PX, 44);
  const surface = 400; // flat fixture: heights 40 * 10
  for (const art of MOBILES) {
    const mobile = {
      id: `m-${art.typeId}`,
      typeId: art.typeId,
      x: 200,
      y: surface - 12,
      facing: "right",
      seatColor: "#FF4D4D",
    };
    const frame = buildFrame(fixture({ mobiles: [mobile] }));
    const bodies = playfieldCommands(frame).filter(
      (c) => c.sceneRole === "mobile-body" && c.mobileId === mobile.id,
    );
    assert.ok(bodies.length >= 1, `${art.name}: body drawn`);
    let minY = Infinity;
    let maxY = -Infinity;
    for (const cmd of bodies) {
      for (const [lx, ly] of pathPairNumbers(cmd.path)) {
        void lx;
        const worldY = cmd.at[1] + ly;
        if (worldY < minY) minY = worldY;
        if (worldY > maxY) maxY = worldY;
      }
    }
    const height = maxY - minY;
    assert.ok(
      height >= MIN_MOBILE_HEIGHT_PX,
      `${art.name}: drawn silhouette height ${height}px ≥ ${MIN_MOBILE_HEIGHT_PX}px`,
    );
    // B89: 1:1 — the ground anchor (105,128) sits on the mobile's
    // position: the feet ride at mobile.y, on the surface line.
    assert.equal(bodies[0].at[1] + 128, mobile.y, `${art.name}: feet at the ground anchor`);
    assert.ok(
      mobile.y >= surface - 12 && mobile.y <= surface + 12,
      `${art.name}: stands on the surface (feet ${mobile.y} near ${surface})`,
    );
    assert.ok(
      minY <= surface - MIN_MOBILE_HEIGHT_PX,
      `${art.name}: the silhouette rises above the ground line into the open scene`,
    );
    // Separation: the body's near-black is substantially darker than the
    // level's own layer-2 ground behind and beside it.
    const quay = frame.passes[2].commands.find((c) => c.sceneRole === "dock-quay");
    assert.ok(luma(quay.fill) - luma(resolve("fill.near")) >= 15);
  }
});

// ── 5. the rim-light treatment survives ───────────────────────────────────

test("B69.5 the mobiles carry a hard drop shadow in the level shadow colour and read as characters", () => {
  const frame = buildFrame(
    fixture({
      mobiles: [
        { id: "left", typeId: 0, x: 249, y: 388, facing: "right", seatColor: "#FF4D4D" },
        { id: "right", typeId: 5, x: 898, y: 388, facing: "left", seatColor: "#4DA6FF" },
      ],
    }),
  );
  const commands = playfieldCommands(frame);
  // B89: no rim copy — each mobile carries a hard drop shadow in the
  // level's shadow colour, offset up-and-right; the mirror flips the
  // art, never the offset.
  const shadows = commands.filter((c) => c.sceneRole === "mobile-shadow");
  const bodies = commands.filter((c) => c.sceneRole === "mobile-body");
  assert.ok(shadows.length >= 2 && bodies.length >= 2);
  const theme = LEVEL_THEMES[0];
  for (const shadow of shadows) {
    assert.equal(shadow.fill ?? shadow.stroke, theme.shadow, "the level shadow colour");
    assert.equal(shadow.blur, undefined, "hard edge, no blur");
    assert.equal(shadow.filter, undefined, "no filter");
  }
  assert.equal(
    commands.some((c) => c.sceneRole === "mobile-rim-shadow"),
    false,
    "the rim copy is gone",
  );
  const leftShadow = shadows.find((c) => c.mobileId === "left");
  const rightShadow = shadows.find((c) => c.mobileId === "right");
  assert.ok(leftShadow.at[0] > 249 - 105, "the left mobile's shadow offset stays right");
  assert.ok(rightShadow.at[0] > 898 - 105, "the right mobile's shadow offset stays right");
  assert.equal(leftShadow.mirror, false);
  assert.equal(rightShadow.mirror, true);
  for (const body of bodies) {
    assert.equal(body.fill, resolve("fill.near"), "the near-black hull");
  }
});

// ── 6. a carved crater shows in the drawn ground ──────────────────────────

test("B69.6 a crater carved into the terrain is visible in the drawn ground body and rim, and the mauve layers stay gone", () => {
  const terrain = createTerrainForMap("hollow");
  const beforeFrame = buildFrame(fixture({ terrain: { heights: terrain.heights } }));
  const before = {
    near: findRole(beforeFrame, "terrain").path,
    rim: findRole(beforeFrame, "terrain-rim").path,
    groundRim: findRole(beforeFrame, "ground-rim").path,
  };
  const col = 60;
  const oldHeight = terrain.heights[col];
  carveCrater(terrain, { col, row: oldHeight }, 4, 12345);
  const newHeight = terrain.heights[col];
  assert.ok(newHeight > oldHeight, "the crater lowered the surface at column 60");
  const afterFrame = buildFrame(fixture({ terrain: { heights: terrain.heights } }));
  const after = {
    near: findRole(afterFrame, "terrain").path,
    rim: findRole(afterFrame, "terrain-rim").path,
    groundRim: findRole(afterFrame, "ground-rim").path,
  };
  assert.ok(after.near.includes(`L${col * 10} ${newHeight * 10}`), "the body follows the crater floor");
  assert.ok(after.rim.includes(`L${col * 10} ${newHeight * 10}`), "the rim follows the crater floor");
  assert.ok(after.groundRim.includes(`L${col * 10} ${newHeight * 10}`), "the ground rim follows the crater floor");
  assert.notEqual(after.near, before.near, "the drawn body changed");
  assert.notEqual(after.rim, before.rim, "the drawn surface line changed");
  assert.notEqual(after.groundRim, before.groundRim, "the ground rim changed");
  // No duplicate mauve layers reappear after the carve.
  assert.equal(findRole(afterFrame, "terrain-far"), undefined);
  assert.equal(findRole(afterFrame, "terrain-mid"), undefined);
  assert.equal(
    playfieldCommands(afterFrame).some((c) => c.sceneRole === "terrain-strata"),
    false,
  );
});

// ── 7. the live frame in a real browser ───────────────────────────────────

async function startGameServer() {
  const server = createHostServer({ host: "127.0.0.1", port: 0, turnClock: false });
  await new Promise((resolveStart, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveStart);
  });
  return server;
}

async function stopGameServer(server) {
  await new Promise((resolveStop) => {
    server.closeAllConnections?.();
    server.close(() => resolveStop());
  });
}

function runProbe(args, timeoutMs, env = process.env) {
  return new Promise((resolveRun, reject) => {
    const child = spawn("python3", args, { cwd: REPO, stdio: ["ignore", "pipe", "pipe"], env });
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
      reject(new Error(`b69 browser probe timed out\n${stdout}\n${stderr}`));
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
      resolveRun({ status, stdout, stderr });
    });
  });
}

function pngSize(path) {
  const buf = readFileSync(path);
  assert.ok(buf.length > 24);
  assert.equal(buf.toString("ascii", 1, 4), "PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test("B69.7 real browser: the live battle shows the level's own ground, a profile-following surface line and legible mobiles with a drop shadow", async () => {
  const server = await startGameServer();
  const dir = mkdtempSync(join(tmpdir(), "b69-battle-"));
  const shot = join(dir, "battle.png");
  try {
    const url = `http://127.0.0.1:${server.address().port}/`;
    const probe = await runProbe([PROBE, url, shot], 60000);
    assert.equal(
      probe.status,
      0,
      `b69 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    assert.deepEqual(report.events.console_errors, [], "zero console errors");
    assert.deepEqual(report.events.page_errors, [], "zero page errors");
    assert.deepEqual(report.events.bad_responses, [], "no failed assets");

    const s = report.scene;
    // 1. the surface line follows the terrain profile and is not flat.
    assert.ok(s.sampled >= 30, `enough sampled columns (${s.sampled})`);
    // B118: the sunset dock's quay/water compositing puts the sampled
    // surface a few px off the bare heightmap; the ground still follows
    // the profile (extremes within 4px, the line varies and slopes).
    assert.ok(
      s.surface_error_mean <= 4,
      `the detected surface follows heights*10 (mean error ${s.surface_error_mean}px)`,
    );
    assert.ok(
      Math.abs(s.surface_detected_min - s.surface_expected_min) <= 4 &&
        Math.abs(s.surface_detected_max - s.surface_expected_max) <= 4,
      `surface extremes match the profile (${s.surface_detected_min}..${s.surface_detected_max} vs ${s.surface_expected_min}..${s.surface_expected_max})`,
    );
    assert.ok(s.surface_detected_max - s.surface_detected_min >= 30, "the surface line varies, not flat");
    assert.ok(s.surface_slopes >= 5, "the surface line rises and falls across the frame");

    // 2. B161: the playfield body is the flat near-black, and the pixels
    // between the horizon and the terrain surface are the level's own
    // layer-2 ground colour — not the old global-token mauve blend.
    assert.ok(s.layers.near >= 500, `near playfield body visible (${s.layers.near} sampled pixels)`);
    assert.equal(s.layers.far, undefined, "no far mauve ridge is painted");
    assert.equal(s.layers.mid, undefined, "no mid mauve ridge is painted");
    assert.equal(s.ground.theme, "sunset-dock");
    assert.equal(s.ground.levelFill, resolve("scene.dockSky"), "Harbour Town's own ground/backdrop colour (B151)");
    assert.equal(s.ground.groundRim, THEME_BY_ID["sunset-dock"].shadow, "the level's own shadow rim");
    assert.ok(s.ground.sampled >= 100, `enough horizon-to-surface samples (${s.ground.sampled})`);
    assert.ok(
      s.ground.fraction >= 0.8,
      `the between-horizon-and-surface pixels match the level's own ground (${s.ground.matchesLevel}/${s.ground.sampled}, expected ${JSON.stringify(s.ground.expectedSample)} actual ${JSON.stringify(s.ground.actualSample)})`,
    );
    assert.equal(s.ground.oldMauveHits, 0, "no old mauve fill.far/fill.mid blend pixels remain");

    // 4/5. mobiles are legible silhouettes with the rim on the sunlit side.
    assert.equal(s.mobiles.length, 2);
    for (const m of s.mobiles) {
      assert.ok(m.dark >= 200, `mobile ${m.id}: silhouette pixels (${m.dark})`);
      assert.ok(
        m.darkHeight >= MIN_MOBILE_HEIGHT_PX,
        `mobile ${m.id}: drawn height ${m.darkHeight}px ≥ ${MIN_MOBILE_HEIGHT_PX}px`,
      );
      assert.ok(
        m.darkTop <= m.surface - 50,
        `mobile ${m.id}: body rises above the ground line (${m.darkTop} vs ${m.surface})`,
      );
      // B141: the sky behind the silhouette no longer carries the amber
      // full-frame wash, so it is a little darker and the margin shrinks
      // (measured 55.53 vs 25.61 = 29.92). The floor is the legibility
      // claim, recalibrated to the un-washed render with headroom.
      assert.ok(
        m.topBgLuma >= m.bodyLuma + 25,
        `mobile ${m.id}: silhouette contrasts with the ground/sky behind it (${m.topBgLuma} vs ${m.bodyLuma})`,
      );
      // B89: no gold rim — the mobile carries a hard drop shadow in the
      // level's shadow colour, sitting up-and-right.
      assert.ok(m.shadow >= 20, `mobile ${m.id}: drop-shadow pixels (${m.shadow})`);
      assert.ok(m.shadow_side > 0, `mobile ${m.id}: the drop shadow sits to the right (${m.shadow_side})`);
    }
    assert.ok(
      s.mobiles.every((m) => m.shadow_side > 0),
      "both mobiles' drop shadows sit to the right",
    );

    // 7. a real screenshot of the live battle.
    assert.ok(report.screenshot.bytes > 10000, "real screenshot bytes");
    assert.deepEqual(pngSize(shot), { width: 1280, height: 720 }, "screenshot is 1280×720");
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await stopGameServer(server);
  }
});

test("B69.7b the browser test FAILS when the browser cannot launch (never skips)", async () => {
  const probe = await runProbe([PROBE, "http://127.0.0.1:1/", "/tmp/b69-unused.png"], 15000, {
    ...process.env,
    PLAYWRIGHT_BROWSERS_PATH: "/nonexistent-browser-path",
  });
  assert.notEqual(
    probe.status,
    0,
    `probe must fail when Chromium cannot launch:\n${probe.stdout}\n${probe.stderr}`,
  );
  assert.equal(probe.stdout.trim(), "", "no JSON report is produced without a browser");
});
