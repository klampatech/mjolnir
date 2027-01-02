// tests/b118-sunset-dock-scene.test.mjs — B118: the Sunset dock scene.
//
// 1 the scene is selected by the theme — over all eleven maps the scene id
//   equals the map's theme id (Harbour Town is Sunset dock after B148);
// 2 the level's data lives in its own module under art/src/scenes/, and the
//   renderer carries no hex literal for it (colours from theme/palette);
// 3 the far and middle static layers bake through B104; the live layer runs
//   at the named timings in art/src/ui/motion.js;
// 4 the crate swings and the gulls cross (live, not still);
// 5 the sun's rays turn and the reflection shimmers, from those timings;
// 6 the dock is the BASELINE: committed screenshot + measured
//   silhouette-against-sky contrast;
// 7 props belong to columns and vanish when carved; scenery is never solid;
// 8 Reduce motion stops the level's loops; shots still fly and the front
//   frame still fades;
// 9 a committed 1280×720 live capture beside the designer's mock-up, with the
//   verdict in docs/playtest/screenshot-verdicts.md;
// 10 the gate is green and B90's theme tests stay green and untweaked.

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
import sunsetDock, {
  buildFar,
  buildLive,
  buildMidStatic,
  buildFrontStatic,
  buildFrontLive,
} from "../art/src/scenes/sunset-dock.js";
import {
  PROP_SHAPES,
  activeSurfaceProps,
  placeProps,
} from "../art/src/scenes/props.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b118_probe.py");
const SCREENSHOT = join(ROOT, "docs", "playtest", "b118-sunset-dock.png");
const SIDE_BY_SIDE = join(ROOT, "docs", "playtest", "b118-vs-mockup.png");
const VERDICTS = join(ROOT, "docs", "playtest", "screenshot-verdicts.md");

const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

function fixture(overrides = {}) {
  return {
    camera: { x: 0, y: 0 },
    progress: 0,
    weather: 0,
    time: 0,
    theme: THEME_BY_ID["sunset-dock"],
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

function contrastRatio(a, b) {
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
  const la = lum(a);
  const lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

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
      reject(new Error(`b118 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B118.1 the scene is selected by the theme — over all eleven maps the scene id equals the map's theme id", () => {
  const sunsetMaps = MAPS.filter((map) => map.theme === "sunset-dock");
  assert.deepEqual(
    sunsetMaps.map((m) => m.id).sort(),
    ["harbour-town"],
    "Sunset dock: Harbour Town (B148 swap)",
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
    if (map.theme === "sunset-dock") {
      assert.equal(frame.scene, "sunset-dock");
    } else {
      assert.notEqual(frame.scene, "sunset-dock", `${map.id} paints another scene`);
    }
  }
  assert.deepEqual([...THEMES].map((t) => t.id).sort(), [
    "glacier", "iron-headframe", "lava-cavern", "moonlit-jungle", "neon-dusk",
    "rosewreck-shore", "starfall-crater", "sunset-dock", "terracotta-noon",
    "toxic-swamp", "windmill-meadow",
  ]);
});

test("B118.2 the level's data lives in art/src/scenes/sunset-dock.js (no hex literal) and the renderer draws what it says", () => {
  assert.equal(sunsetDock.id, "sunset-dock");
  for (const fn of [buildFar, buildMidStatic, buildLive, buildFrontStatic, buildFrontLive]) {
    assert.equal(typeof fn, "function");
    assert.equal(typeof sunsetDock[fn.name], "function");
  }
  const sceneSrc = read("art/src/scenes/sunset-dock.js");
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(sceneSrc), false, "the scene carries no hex literal");
  assert.match(sceneSrc, /from "\.\.\/palette\.js"/, "colours resolve from the palette");
  assert.match(sceneSrc, /MOTION_TIMINGS/, "timings come from motion.js");
  const rendererSrc = read("client/render/canvas2d.js");
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(rendererSrc), false, "the renderer carries no hex literal");
  for (const role of ["dock-quay", "dock-boat", "lighthouse", "piling-frame", "dock-crate", "dock-gull"]) {
    assert.equal(
      rendererSrc.includes(role),
      false,
      `the renderer does not hard-code the scene's ${role} shape`,
    );
  }
  assert.match(rendererSrc, /sceneWithArt/, "the renderer delegates to the scene's builders");

  const theme = THEME_BY_ID["sunset-dock"];
  const far = buildFar({ theme });
  const hills = far.find((c) => c.sceneRole === "hills");
  assert.equal(hills.fill, theme.hills, "the hills colour is the theme's hills colour");
  assert.equal(far.some((c) => c.sceneRole === "far-crane"), true, "three far cranes exist");
  assert.equal(far.filter((c) => c.sceneRole === "far-crane" && c.crane === "mast").length, 3);
  const mid = buildMidStatic({ theme });
  assert.equal(mid.filter((c) => c.sceneRole === "dock-boat" && c.boat === "hull").length, 3, "three varied boats");
  assert.equal(mid.filter((c) => c.sceneRole === "lighthouse").length, 4, "lighthouse tower, lamp room, roof and lit lamp");
  assert.equal(mid.filter((c) => c.sceneRole === "sun-halo").length, 10, "the sun halo is painted concentric discs");
  assert.equal(mid.filter((c) => c.sceneRole === "piling-frame").length > 10, true, "the real crane jib frame");
  const front = buildFrontStatic({ theme });
  assert.equal(front.some((c) => c.sceneRole === "front-cable"), true);
  assert.equal(front.some((c) => c.sceneRole === "front-net"), false, "the revised mock has ropes and a piling, no netting");
  assert.equal(front.filter((c) => c.sceneRole === "front-mast" && c.part === "mast").length, 1);
  const frame = buildFrame(fixture());
  assert.ok(commandsWithRole(frame, "hills").length >= 1);
  assert.ok(commandsWithRole(frame, "far-crane").length >= 12);
  assert.ok(commandsWithRole(frame, "dock-boat").length >= 12);
  assert.ok(commandsWithRole(frame, "front-cable").length >= 2);
});

test("B118.3 the far and middle static layers bake through B104; the live layer runs at the named motion timings", () => {
  const frame = buildFrame(fixture());
  assert.deepEqual(
    frame.passes.slice(1).filter((p) => p.bake).map((p) => [p.index, p.bake.role, p.bake.divisor]),
    [
      [1, "far", 3],
      [2, "mid", 2],
      [4, "front", 3],
    ],
  );
  for (const { pass, cmd } of commandsWithRole(frame, "hills")) {
    assert.equal(pass.index, 1);
    assert.equal(Boolean(cmd.live), false, "the far layer is static (baked)");
  }
  for (const role of ["dock-quay", "dock-boat", "lighthouse", "piling-frame"]) {
    for (const { pass, cmd } of commandsWithRole(frame, role)) {
      assert.equal(pass.index, 2);
      assert.equal(Boolean(cmd.live), false, `${role} is in the baked middle static part`);
    }
  }
  for (const role of ["front-cable", "front-mast"]) {
    for (const { pass, cmd } of commandsWithRole(frame, role)) {
      assert.equal(pass.index, 4);
      assert.equal(Boolean(cmd.live), false, `${role} is in the baked front frame`);
    }
  }

  const expectedTimings = {
    "water-glint": ["dockReflection", MOTION_TIMINGS.dockReflection],
    "dock-crate": ["crateSwing", MOTION_TIMINGS.crateSwing],
    "dock-gull": ["gullsCross", MOTION_TIMINGS.gullsCross],
    "air-mote": ["dockMotes", MOTION_TIMINGS.dockMotes],
    lantern: ["lanternSway", MOTION_TIMINGS.lanternSway],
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
  assert.equal(MOTION_TIMINGS.dockReflection, 3.14);
  assert.equal(MOTION_TIMINGS.crateSwing, 6.98);
  assert.equal(MOTION_TIMINGS.gullsCross, 42.86);
  assert.equal(MOTION_TIMINGS.gullFlap, 1.26);
  assert.equal(MOTION_TIMINGS.lanternSway, 4.83);
  const sceneSrc = read("art/src/scenes/sunset-dock.js");
  assert.doesNotMatch(sceneSrc, /duration:\s*\d/, "the scene invents no duration literal");
});

test("B118.4 the crate swings and the gulls cross — the live layer moves between moments", () => {
  const a = buildFrame(fixture({ time: 0 }));
  const b = buildFrame(fixture({ time: 3 }));
  for (const [role, part] of [
    ["dock-crate", "crate"],
    ["dock-crate", "cable"],
    ["dock-gull", null],
    ["air-mote", null],
  ]) {
    const ca = findCmd(a, role, part);
    const cb = findCmd(b, role, part);
    assert.ok(ca && cb, `${role} exists at both moments`);
    assert.notEqual(ca.cmd.path, cb.cmd.path, `${role}${part ? ` ${part}` : ""} moved`);
  }
  // All five gulls exist and cross.
  assert.equal(commandsWithRole(a, "dock-gull").length, 5);
  const ra = buildLive({ motionTime: 0, theme: THEME_BY_ID["sunset-dock"], sun: { x: 680, y: 340 } });
  const rb = buildLive({ motionTime: 4, theme: THEME_BY_ID["sunset-dock"], sun: { x: 680, y: 340 } });
  assert.notDeepEqual(
    ra.filter((c) => c.sceneRole === "dock-gull").map((c) => c.path),
    rb.filter((c) => c.sceneRole === "dock-gull").map((c) => c.path),
    "the gulls moved across the frame",
  );
});

test("B118.5 the reflection shimmers — 30 gold dashes at the mock's live timing (the V2 override has no sun rays)", () => {
  const a = buildFrame(fixture({ time: 0 }));
  const b = buildFrame(fixture({ time: 4 }));
  assert.equal(commandsWithRole(a, "sun-ray").length, 0, "the revised mock's live layer has no sun rays");
  const glintsA = commandsWithRole(a, "water-glint");
  const glintsB = commandsWithRole(b, "water-glint");
  assert.equal(glintsA.length, 30, "the reflection is the mock's 30-dash band");
  assert.equal(glintsB.length, 30);
  assert.notDeepEqual(
    glintsA.map(({ cmd }) => cmd.translate),
    glintsB.map(({ cmd }) => cmd.translate),
    "the reflection shimmered",
  );
  for (const { cmd } of glintsA) {
    assert.equal(cmd.fill, THEME_BY_ID["sunset-dock"].sun, "the reflection is the sun colour");
    assert.equal(cmd.motion.loop, "dockReflection");
    assert.equal(cmd.motion.duration, MOTION_TIMINGS.dockReflection);
  }
});

test("B118.6 the dock is the BASELINE: silhouette-against-sky contrast is measured, and the evidence files are committed", () => {
  const theme = THEME_BY_ID["sunset-dock"];
  const craneColor = resolve("design.plum");
  const skyColor = theme.sun; // warm horizon sky (the lightest sky stop in this scene)
  // The crane silhouette against the bright sky is well above the 2.5:1 read.
  assert.ok(
    contrastRatio(skyColor, craneColor) >= 2.5,
    `crane silhouette contrast ${contrastRatio(skyColor, craneColor).toFixed(2)} >= 2.5`,
  );
  assert.ok(
    contrastRatio(skyColor, theme.hills) >= 3.0,
    `hills silhouette contrast ${contrastRatio(skyColor, theme.hills).toFixed(2)} >= 3.0`,
  );
  // The committed evidence: a 1280×720 live capture and a 2560×720
  // side-by-side with the designer's mock-up.
  assert.ok(existsSync(SCREENSHOT), "docs/playtest/b118-sunset-dock.png is committed");
  const shot = pngSize(SCREENSHOT);
  assert.equal(shot.width, 1280);
  assert.equal(shot.height, 720);
  assert.ok(shot.bytes > 10000, "the capture has content");
  assert.ok(existsSync(SIDE_BY_SIDE), "docs/playtest/b118-vs-mockup.png is committed");
  const side = pngSize(SIDE_BY_SIDE);
  assert.equal(side.width, 2560);
  assert.equal(side.height, 720);
  assert.ok(side.bytes > 20000, "the side-by-side has content");
  const verdicts = readFileSync(VERDICTS, "utf8");
  assert.match(verdicts, /B118/);
  assert.match(verdicts, /Sunset dock/);
});

test("B118.7 the props belong to columns and vanish when carved; the scenery is never solid", () => {
  assert.equal(sunsetDock.solid, false);
  assert.equal(sunsetDock.props.length, 70, "the mock's piling-lamps and short mooring posts");
  for (const prop of sunsetDock.props) {
    assert.ok(["piling-lamp", "mooring-post"].includes(prop.shape), `${prop.id} shape`);
    assert.ok(PROP_SHAPES[prop.shape], `${prop.shape} is a known prop shape`);
    assert.equal(PROP_SHAPES[prop.shape].fill, "fill.near");
  }
  const terrain = createTerrainForMap("harbour-town");
  const placed = placeProps(sunsetDock.props, terrain.heights);
  assert.equal(placed.length, sunsetDock.props.length);
  for (const prop of placed) assert.equal(prop.solid, false);
  const before = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  assert.equal(commandsWithRole(before, "surface-prop").length, 70);
  for (const { cmd } of commandsWithRole(before, "surface-prop")) {
    assert.equal(cmd.solid, false);
    assert.equal(cmd.gameplay, false);
    assert.equal(cmd.kind, "fill");
    assert.equal(cmd.fill, resolve("fill.near"));
  }
  const col = placed[0].column;
  carveCrater(terrain, { col, row: terrain.heights[col] }, 0, 991);
  assert.ok(!activeSurfaceProps(placed, terrain.heights).some((p) => p.column === col));
  const after = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  const remaining = commandsWithRole(after, "surface-prop");
  assert.equal(remaining.length, 69, "the carved prop vanished");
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
  const render = buildRenderState({ mapId: "harbour-town" });
  assert.ok(Array.isArray(render.surfaceProps) && render.surfaceProps.length === 70);
});

test("B118.8 Reduce motion stops the level's loops; shots still fly and the front frame still fades", () => {
  const reducedAt5 = buildFrame(fixture({ time: 5, reduceMotion: true }));
  const reducedAt0 = buildFrame(fixture({ time: 0, reduceMotion: true }));
  assert.deepEqual(reducedAt5, reducedAt0, "Reduce motion freezes every dock loop");
  const moving = buildFrame(fixture({ time: 5 }));
  assert.notEqual(
    findCmd(reducedAt5, "dock-crate", "crate").cmd.path,
    findCmd(moving, "dock-crate", "crate").cmd.path,
    "without Reduce motion the crate swings",
  );
  assert.notDeepEqual(
    findCmd(reducedAt5, "water-glint").cmd.translate,
    findCmd(moving, "water-glint").cmd.translate,
    "without Reduce motion the reflection shimmers",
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

test("B118.9 real browser: the live Sunset dock scene runs its timings, measures baseline contrast, and writes the 1280×720 capture beside the mock-up", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  const tmp = mkdtempSync(join(tmpdir(), "b118-"));
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}&anim=1`;
    const shotPath = join(tmp, "sunset.png");
    const sidePath = join(tmp, "side.png");
    const probe = await runProbe([PROBE, url, shotPath, sidePath], 120000);
    assert.equal(
      probe.status,
      0,
      `b118 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    assert.deepEqual(report.errors.console_errors, [], "zero console errors");
    assert.deepEqual(report.errors.page_errors, [], "zero page errors");
    assert.equal(report.frameA.scene, "sunset-dock");
    assert.equal(report.frameA.theme, "sunset-dock");
    for (const role of ["water-glint", "dock-crate", "dock-gull", "air-mote", "lantern"]) {
      assert.ok(report.frameA.liveRoles.includes(role), `live layer has ${role}`);
    }
    assert.equal(report.moved.reflection, true, "the reflection shimmered in the live frame");
    assert.equal(report.moved.crate, true, "the crate swung in the live frame");
    assert.equal(report.moved.gulls, true, "the gulls crossed in the live frame");
    assert.equal(report.moved.lanterns, true, "the lanterns swayed in the live frame");
    assert.equal(report.timings.reflection, MOTION_TIMINGS.dockReflection);
    assert.equal(report.timings.crate, MOTION_TIMINGS.crateSwing);
    assert.equal(report.timings.gulls, MOTION_TIMINGS.gullsCross);
    assert.equal(report.timings.lanterns, MOTION_TIMINGS.lanternSway);

    // The measured silhouette-against-sky contrast in the live canvas.
    assert.ok(report.contrast, "the live canvas contrast was measured");
    assert.notDeepEqual(report.contrast.sky, report.contrast.silhouette);
    assert.ok(
      report.contrast.ratio >= 2.5,
      `live silhouette-against-sky contrast ${report.contrast.ratio.toFixed(2)} >= 2.5`,
    );
    const shot = pngSize(shotPath);
    assert.equal(shot.width, 1280);
    assert.equal(shot.height, 720);
    assert.ok(shot.bytes > 10000);
    const side = pngSize(sidePath);
    assert.equal(side.width, 2560);
    assert.equal(side.height, 720);
    assert.ok(side.bytes > 20000);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});
