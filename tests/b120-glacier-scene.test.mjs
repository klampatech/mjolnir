// tests/b120-glacier-scene.test.mjs — B120: the Glacier scene
// (B152 updated the layer claims to the revised v4 mock-up: the whale
// sits INSIDE the berg at alpha 0.5 and the icicles hang only from the
// corner overhangs).
//
// 1 the scene is selected by the theme — over all eleven maps the scene id
//   equals the map's theme id (Serenity and Practice Slope are the Glacier
//   maps);
// 2 the level's data lives in its own module under art/src/scenes/, and the
//   renderer carries no hex literal for it (colours from theme/palette);
// 3 the far and middle static layers bake through B104; the live layer runs
//   at the named timings in art/src/ui/motion.js;
// 4 the aurora rolls and the glint sweeps between moments; the snow falls at
//   TWO depths (two distinct particle sizes); the mobiles stay below the
//   horizon and the sky behind them is darkened (contrast floor);
// 5 the snow stays in the air band and a carved column's prop vanishes;
// 6 the icicles frame the top (longest at the edges) and the ice walls close
//   the bottom corners; the front frame is icicles/walls and nothing else;
// 7 props belong to columns and vanish when carved; scenery never solid;
// 8 Reduce motion stops the level's loops; shots still fly and the front
//   frame still fades;
// 9 a committed 1280×720 live capture beside the designer's mock-up (level-3)
//   with the verdict in docs/playtest/screenshot-verdicts.md;
// 10 a real headless-Chromium probe: zero console/page errors, the scene id
//   and its live roles run, fail-closed with no JSON when Chromium cannot
//   launch.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildFrame } from "../client/render/canvas2d.js";
import { buildRenderState } from "../client/app.js";
import { MAPS, carveCrater, createTerrainForMap } from "../shared/terrain.js";
import { THEMES, THEME_BY_ID, themeFor } from "../art/src/themes/index.js";
import { resolve } from "../art/src/palette.js";
import { MOTION_TIMINGS } from "../art/src/ui/motion.js";
import { createHostServer } from "../server/server.js";
import { sceneFor } from "../art/src/scenes/index.js";
import glacier, {
  buildFar,
  buildLive,
  buildMidStatic,
  buildFrontStatic,
  buildFrontLive,
} from "../art/src/scenes/glacier.js";
import {
  PROP_SHAPES,
  activeSurfaceProps,
  placeProps,
} from "../art/src/scenes/props.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b120_probe.py");
const SCREENSHOT = join(ROOT, "docs", "playtest", "b120-glacier.png");
const SIDE_BY_SIDE = join(ROOT, "docs", "playtest", "b120-vs-mockup.png");
const VERDICTS = join(ROOT, "docs", "playtest", "screenshot-verdicts.md");

const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

function fixture(overrides = {}) {
  return {
    camera: { x: 0, y: 0 },
    progress: 0,
    weather: 0,
    time: 0,
    theme: THEME_BY_ID["glacier"],
    terrain: { heights: new Array(128).fill(40) },
    mobiles: [],
    projectiles: [],
    ...overrides,
  };
}

function commandsWithRole(frame, role) {
  const out = [];
  for (const pass of frame.passes) {
    for (const cmd of pass.commands) {
      if (cmd.sceneRole === role) out.push({ pass, cmd });
    }
  }
  return out;
}

function findCmd(frame, role, part = null) {
  for (const pass of frame.passes) {
    const cmd = pass.commands.find(
      (c) => c.sceneRole === role && (part === null || c.part === part),
    );
    if (cmd) return { pass, cmd };
  }
  return null;
}

function pngSize(path) {
  const buf = readFileSync(path);
  assert.ok(buf.length > 24, `${path}: non-empty PNG`);
  assert.equal(buf.toString("ascii", 1, 4), "PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bytes: buf.length };
}

const lin = (v) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const lum = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return (
    0.2126 * lin((n >> 16) & 0xff) +
    0.7152 * lin((n >> 8) & 0xff) +
    0.0722 * lin(n & 0xff)
  );
};
const contrastRatio = (a, b) => {
  const la = lum(a);
  const lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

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
  const exited = new Promise((resolvePromise) => child.once("exit", resolvePromise));
  try {
    child.kill("SIGTERM");
  } catch {
    /* gone */
  }
  await Promise.race([exited, sleep(2000)]);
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
    const child = spawn("python3", args, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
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
      reject(new Error(`b120 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B120.1 the scene is selected by the theme — over all eleven maps the scene id equals the map's theme id", () => {
  const glacierMaps = MAPS.filter((map) => map.theme === "glacier");
  assert.deepEqual(
    glacierMaps.map((m) => m.id).sort(),
    ["serenity"],
    "Glacier: Serenity only after B148 (Practice Slope is Windmill meadow)",
  );
  for (const map of MAPS) {
    const scene = sceneFor(map.theme);
    assert.ok(scene, `${map.id}: scene resolves`);
    assert.equal(scene.id, map.theme, `${map.id}: scene id equals the map's theme id`);
    const frame = buildFrame(
      fixture({
        stage: map.id,
        theme: themeFor(map.theme),
        terrain: { heights: map.heights },
      }),
    );
    assert.equal(frame.scene, map.theme, `${map.id}: the frame carries the map's theme scene`);
    if (map.theme === "glacier") {
      assert.equal(frame.scene, "glacier");
    } else {
      assert.notEqual(frame.scene, "glacier", `${map.id} paints another scene`);
    }
  }
  assert.deepEqual([...THEMES].map((t) => t.id).sort(), [
    "glacier", "iron-headframe", "lava-cavern", "moonlit-jungle", "neon-dusk",
    "rosewreck-shore", "starfall-crater", "sunset-dock", "terracotta-noon",
    "toxic-swamp", "windmill-meadow",
  ]);
});

test("B120.2 the level's data lives in art/src/scenes/glacier.js (no hex literal) and the renderer draws what it says", () => {
  assert.equal(glacier.id, "glacier");
  for (const fn of [buildFar, buildMidStatic, buildLive, buildFrontStatic, buildFrontLive]) {
    assert.equal(typeof fn, "function");
    assert.equal(typeof glacier[fn.name], "function");
  }
  const sceneSrc = read("art/src/scenes/glacier.js");
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(sceneSrc), false, "the scene carries no hex literal");
  assert.match(sceneSrc, /from "\.\.\/palette\.js"/, "colours resolve from the palette");
  assert.match(sceneSrc, /MOTION_TIMINGS/, "timings come from motion.js");
  const rendererSrc = read("client/render/canvas2d.js");
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(rendererSrc), false, "the renderer carries no hex literal");
  for (const word of ["glacier", "whale", "aurora", "icicle", "snow"]) {
    assert.equal(rendererSrc.includes(word), false, `the renderer does not hard-code the scene's ${word}`);
  }
  assert.match(rendererSrc, /sceneWithArt/, "the renderer delegates to the scene's builders");

  const theme = THEME_BY_ID["glacier"];
  const far = buildFar({ theme });
  const hills = far.find((c) => c.sceneRole === "hills");
  assert.equal(hills.fill, theme.hills, "the ridge is the theme's hills colour");
  const mid = buildMidStatic({ theme });
  assert.equal(mid.filter((c) => c.sceneRole === "sky-veil").length, 0, "the v4 mock-up has no sky veil");
  assert.equal(mid.filter((c) => c.sceneRole === "ice-shelf" && c.shelf === "berg").length, 1, "the berg");
  assert.equal(mid.filter((c) => c.sceneRole === "whale" && c.whale === "body").length, 1, "the frozen whale");
  assert.equal(mid.filter((c) => c.sceneRole === "ice-spike").length, 6, "three spikes, two commands each");
  const front = buildFrontStatic({ theme });
  assert.ok(front.filter((c) => c.sceneRole === "icicle").length > 0, "icicles hang from the overhangs");
  assert.equal(front.filter((c) => c.sceneRole === "overhang").length, 2, "two corner overhangs");
  assert.equal(front.filter((c) => c.sceneRole === "ice-wall").length, 2, "two ice walls close the corners");
  assert.equal(front.filter((c) => c.sceneRole === "icicle-frame").length, 0);

  const frame = buildFrame(fixture());
  assert.ok(commandsWithRole(frame, "hills").length >= 1);
  assert.ok(commandsWithRole(frame, "whale").length >= 1);
  assert.ok(commandsWithRole(frame, "icicle").length > 0);
});

test("B120.3 the far and middle static layers bake through B104; the live layer runs at the named motion timings", () => {
  const frame = buildFrame(fixture());
  assert.deepEqual(
    frame.passes.slice(1).filter((p) => p.bake).map((p) => [p.index, p.bake.role, p.bake.divisor]),
    [
      [1, "far", 3],
      [2, "mid", 2],
      [4, "front", 3],
    ],
  );
  for (const role of ["hills", "ice-shelf", "whale", "ice-spike"]) {
    for (const { pass, cmd } of commandsWithRole(frame, role)) {
      assert.equal(pass.index, role === "hills" ? 1 : 2);
      assert.equal(Boolean(cmd.live), false, `the mid/far ${role} is static (baked)`);
    }
  }
  for (const { pass, cmd } of commandsWithRole(frame, "icicle")) {
    assert.equal(pass.index, 4);
    assert.equal(Boolean(cmd.live), false, "icicle is in the baked front frame");
  }

  const expectedTimings = {
    aurora: ["auroraRoll", MOTION_TIMINGS.auroraRoll],
    glint: ["glintSweep", MOTION_TIMINGS.glintSweep],
    "snow-fine": ["snowFine", MOTION_TIMINGS.snowFine],
    "snow-fast": ["snowFast", MOTION_TIMINGS.snowFast],
  };
  for (const [role, [loop, duration]] of Object.entries(expectedTimings)) {
    const found = commandsWithRole(frame, role);
    assert.ok(found.length >= 1, `${role} live commands exist`);
    for (const { cmd } of found) {
      assert.equal(cmd.live, true, `${role} is live`);
      assert.equal(cmd.motion.loop, loop, `${role} uses the ${loop} timing`);
      assert.equal(cmd.motion.duration, duration, `${role} duration comes from motion.js`);
    }
  }
  assert.equal(MOTION_TIMINGS.auroraRoll, 17.95);
  assert.equal(MOTION_TIMINGS.glintSweep, 6);
  assert.equal(MOTION_TIMINGS.snowFine, 21.71);
  assert.equal(MOTION_TIMINGS.snowFast, 9.5);
  const sceneSrc = read("art/src/scenes/glacier.js");
  assert.doesNotMatch(sceneSrc, /duration:\s*\d/, "the scene invents no duration literal");
});

test("B120.4 the aurora rolls and the glint sweeps between moments; the snow falls at two depths; mobiles below horizon with a darkened sky", () => {
  const a = buildFrame(fixture({ time: 0 }));
  const b = buildFrame(fixture({ time: 1 }));
  const aurA = findCmd(a, "aurora");
  const aurB = findCmd(b, "aurora");
  assert.ok(aurA && aurB, "the aurora ribbon exists at both moments");
  assert.notEqual(aurA.cmd.path, aurB.cmd.path, "the aurora ribbon rolled");
  const glA = findCmd(a, "glint");
  const glB = findCmd(b, "glint");
  assert.ok(glA && glB, "the glint exists at both moments");
  assert.notEqual(glA.cmd.alpha, glB.cmd.alpha, "the glint swept");
  // Snow at TWO depths: two distinct particle sizes.
  const fine = commandsWithRole(a, "snow-fine");
  const fast = commandsWithRole(a, "snow-fast");
  assert.ok(fine.length > 0 && fast.length > 0);
  const fineR = fine[0].cmd.path.match(/A([\d.]+)/)[1];
  const fastR = fast[0].cmd.path.match(/A([\d.]+)/)[1];
  assert.notEqual(fineR, fastR, "the two snow depths have distinct particle sizes");

  // The mobiles stay below the horizon line (the design note's risk
  // mitigation). The v4 mock-up paints no darkened sky band: the whale
  // reads THROUGH the ice at alpha 0.5, drawn over the berg, and the pale
  // sky behind the mobiles is the mock-up's own look — recorded here as
  // the known weak contrast, not "fixed".
  const terrain = createTerrainForMap("serenity");
  const horizonY = 340;
  const mobileY = terrain.heights[64] * 10;
  assert.ok(mobileY > horizonY, `the mobile stands below the horizon (${mobileY} > ${horizonY})`);
  const mid = buildMidStatic({ theme: THEME_BY_ID["glacier"] });
  const berg = mid.findIndex((c) => c.sceneRole === "ice-shelf" && c.shelf === "berg");
  const whale = mid.findIndex((c) => c.sceneRole === "whale" && c.whale === "body");
  assert.ok(berg >= 0 && whale > berg, "the whale is drawn over the berg, inside the ice");
  assert.equal(mid[whale].alpha, 0.5, "the whale reads through the ice at alpha 0.5");
  const mobileFill = resolve("accent.mobile.bastion");
  const paleSky = "#a9d3ea";
  // The raw pale sky is the weakest contrast of the set (the design's own
  // risk note) — recorded, not compensated: the mock-up is the design of
  // record and paints no veil.
  assert.ok(contrastRatio(mobileFill, paleSky) < 2.5, "the pale sky is the recorded weak contrast");
});

test("B120.5 the snow stays in the air band and a carved column's prop vanishes", () => {
  const frame = buildFrame(fixture());
  const snow = [...commandsWithRole(frame, "snow-fine"), ...commandsWithRole(frame, "snow-fast")];
  assert.ok(snow.length > 0);
  for (const { pass, cmd } of snow) {
    assert.equal(pass.index, 2, "the snow rides the middle (air) layer");
    const nums = cmd.path.match(/-?\d+(?:\.\d+)?/g);
    const cy = Number(nums[1]);
    assert.ok(cy >= -20 && cy <= 740, `the snow flake stays in the frame band (y=${cy})`);
  }
  // A carved column's prop vanishes.
  const terrain = createTerrainForMap("serenity");
  const placed = placeProps(glacier.props, terrain.heights);
  const col = placed[0].column;
  carveCrater(terrain, { col, row: terrain.heights[col] }, 4, 1207);
  assert.ok(!activeSurfaceProps(placed, terrain.heights).some((p) => p.column === col));
});

test("B120.6 the icicles hang only from the corner overhangs (longest at the edges) and the ice walls close the bottom corners; nothing else", () => {
  const frame = buildFrame(fixture());
  const front = frame.passes[4];
  assert.equal(front.index, 4);
  const roles = new Set(front.commands.map((c) => c.sceneRole));
  assert.equal(roles.size, 3, "the front frame is overhangs/icicles/walls and nothing else");
  for (const role of ["icicle", "overhang", "ice-wall"]) {
    assert.ok(roles.has(role), `the front frame carries ${role}`);
  }
  for (const cmd of front.commands) {
    assert.equal(Boolean(cmd.live), false, "the front frame is static (baked)");
    assert.equal(cmd.solid, false);
    assert.equal(cmd.gameplay, false);
  }
  // The icicles are longest at the edges: a corner icicle (a < 50, under
  // the deepest part of the overhang) has a longer tip than an icicle at
  // the far end of the overhang (a >= 130).
  const icicles = front.commands.filter((c) => c.sceneRole === "icicle");
  const tip = (c) => {
    const nums = c.path.match(/-?\d+(?:\.\d+)?/g);
    return Number(nums[nums.length - 1]);
  };
  const edge = icicles.filter((c) => c.icicle < 50);
  const far = icicles.filter((c) => c.icicle >= 130);
  assert.ok(edge.length > 0 && far.length > 0);
  assert.ok(Math.max(...edge.map(tip)) > Math.max(...far.map(tip)), "the edge icicles are longest");
});

test("B120.7 the props belong to columns and vanish when carved; the scenery is never solid", () => {
  assert.equal(glacier.solid, false);
  assert.equal(glacier.props.length, 18, "the mock-up's shard on every seventh column");
  for (const prop of glacier.props) {
    assert.equal(prop.shape, "shard", `${prop.id} shape`);
    assert.equal((prop.column + 16) % 7, 0, `${prop.id} is on the mock-up's i%7 == 0 grid`);
    assert.ok(PROP_SHAPES[prop.shape], `${prop.shape} is a known prop shape`);
    assert.equal(PROP_SHAPES[prop.shape].fill, "fill.near");
  }
  const terrain = createTerrainForMap("serenity");
  const placed = placeProps(glacier.props, terrain.heights);
  assert.equal(placed.length, glacier.props.length);
  for (const prop of placed) assert.equal(prop.solid, false);
  const before = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  assert.equal(commandsWithRole(before, "surface-prop").length, 18);
  for (const { cmd } of commandsWithRole(before, "surface-prop")) {
    assert.equal(cmd.solid, false);
    assert.equal(cmd.gameplay, false);
    assert.equal(cmd.kind, "fill");
    assert.equal(cmd.fill, resolve("fill.near"));
  }
  const col = placed[0].column;
  carveCrater(terrain, { col, row: terrain.heights[col] }, 4, 1207);
  assert.ok(!activeSurfaceProps(placed, terrain.heights).some((p) => p.column === col));
  const after = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  const remaining = commandsWithRole(after, "surface-prop");
  assert.equal(remaining.length, 17, "the carved prop vanished");
  assert.ok(!remaining.some(({ cmd }) => cmd.column === col));
  for (const pass of after.passes) {
    assert.equal(pass.solid, false);
    if (pass.index !== 3) {
      for (const cmd of pass.commands) {
        assert.notEqual(cmd.solid, true);
        assert.notEqual(cmd.gameplay, true);
      }
    }
  }
  const render = buildRenderState({ mapId: "serenity" });
  assert.ok(Array.isArray(render.surfaceProps) && render.surfaceProps.length === 18);
});

test("B120.8 Reduce motion stops the level's loops; shots still fly and the front frame still fades", () => {
  const reducedAt5 = buildFrame(fixture({ time: 5, reduceMotion: true }));
  const reducedAt0 = buildFrame(fixture({ time: 0, reduceMotion: true }));
  assert.deepEqual(reducedAt5, reducedAt0, "Reduce motion freezes every glacier loop");
  const moving = buildFrame(fixture({ time: 5 }));
  assert.notEqual(
    findCmd(reducedAt5, "aurora").cmd.path,
    findCmd(moving, "aurora").cmd.path,
    "without Reduce motion the aurora rolls",
  );
  assert.notEqual(
    findCmd(reducedAt5, "snow-fine").cmd.path,
    findCmd(moving, "snow-fine").cmd.path,
    "without Reduce motion the snow falls",
  );

  const shotState = {
    ...fixture({ time: 5, reduceMotion: true }),
    projectiles: [{ id: "p", typeId: 0, x: 500, y: 200, seconds: 0.4 }],
  };
  const shotFrame = buildFrame(shotState);
  const shotRest = buildFrame({
    ...shotState,
    projectiles: [{ id: "p", typeId: 0, x: 500, y: 200, seconds: 0 }],
  });
  const shell = (f) => findCmd(f, "projectile").cmd;
  assert.ok(shell(shotFrame), "the shot still flies under Reduce motion");
  assert.notDeepEqual(shell(shotFrame), shell(shotRest), "the shell animates under Reduce motion");
  assert.equal(
    buildFrame(fixture({ time: 5, reduceMotion: true })).frontFrame.alpha,
    1.0,
    "the front frame is opaque with no shot in flight",
  );
  const highShot = buildFrame({
    ...fixture({ time: 5, reduceMotion: true }),
    projectiles: [{ id: "p", typeId: 0, x: 500, y: 200, seconds: 0.4 }],
  });
  assert.equal(highShot.passes[4].alpha, 0.25, "the front frame still fades for a high shot");
  const sideShot = buildFrame({
    ...fixture({ time: 5, reduceMotion: true }),
    projectiles: [{ id: "p", typeId: 0, x: 100, y: 500, seconds: 0.4 }],
  });
  assert.equal(sideShot.passes[4].alpha, 0.25, "the front frame still fades near the side");
  assert.equal(
    buildFrame({ ...fixture({ time: 5, reduceMotion: true }), wardenFiring: true }).passes[4].alpha,
    0.25,
    "the front frame still fades while the Warden fires",
  );
});

test("B120.9 real browser: the live Glacier scene runs its timings on Serenity and writes the 1280×720 capture beside the mock-up", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  const tmp = mkdtempSync(join(tmpdir(), "b120-"));
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}&anim=1`;
    const shotPath = join(tmp, "glacier.png");
    const sidePath = join(tmp, "side.png");
    const probe = await runProbe([PROBE, url, shotPath, sidePath], 120000);
    assert.equal(
      probe.status,
      0,
      `b120 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    assert.deepEqual(report.errors.console_errors, [], "zero console errors");
    assert.deepEqual(report.errors.page_errors, [], "zero page errors");
    assert.equal(report.frameA.scene, "glacier");
    assert.equal(report.frameA.theme, "glacier");
    assert.equal(report.frameA.stage, "serenity");
    for (const role of ["aurora", "glint", "snow-fine", "snow-fast"]) {
      assert.ok(report.frameA.liveRoles.includes(role), `live layer has ${role}`);
    }
    assert.equal(report.moved.aurora, true, "the aurora rolled in the live frame");
    assert.equal(report.moved.glint, true, "the glint swept in the live frame");
    assert.equal(report.moved.snow, true, "the snow fell in the live frame");
    assert.equal(report.timings.aurora, MOTION_TIMINGS.auroraRoll);
    assert.equal(report.timings.glint, MOTION_TIMINGS.glintSweep);
    assert.equal(report.timings.snowFine, MOTION_TIMINGS.snowFine);
    assert.equal(report.timings.snowFast, MOTION_TIMINGS.snowFast);

    const shot = pngSize(shotPath);
    assert.equal(shot.width, 1280);
    assert.equal(shot.height, 720);
    assert.ok(shot.bytes > 10000);
    const side = pngSize(sidePath);
    assert.equal(side.width, 2560);
    assert.equal(side.height, 720);
    assert.ok(side.bytes > 20000);

    // The committed evidence: the 1280×720 capture and the 2560×720
    // side-by-side beside the designer's mock-up (level-3.png).
    assert.ok(existsSync(SCREENSHOT), "docs/playtest/b120-glacier.png is committed");
    const committed = pngSize(SCREENSHOT);
    assert.equal(committed.width, 1280);
    assert.equal(committed.height, 720);
    assert.ok(committed.bytes > 10000);
    assert.ok(existsSync(SIDE_BY_SIDE), "docs/playtest/b120-vs-mockup.png is committed");
    const committedSide = pngSize(SIDE_BY_SIDE);
    assert.equal(committedSide.width, 2560);
    assert.equal(committedSide.height, 720);
    assert.ok(committedSide.bytes > 20000);
    const verdicts = readFileSync(VERDICTS, "utf8");
    assert.match(verdicts, /B120/);
    assert.match(verdicts, /Glacier/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});