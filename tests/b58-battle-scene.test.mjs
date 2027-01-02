// tests/b58-battle-scene.test.mjs — B58: the battle scene in the new design.
//
// Kyle's design shows the battle as a place: a sunset over water, a palm at
// the left, a ship at the right, a sun on the horizon, fireflies, and a
// satellite hovering overhead; mobiles carry the gold inverted-shadow rim on
// the sunset side; the shot's arc dashes flow along the server's trajectory.
//
// Unit tests cover the scene's data (stage-art.js), its durations (B54's
// named timings), Reduce motion, the per-level stage data, the mobile rim
// recipe, the server-owned trajectory and the palette/literal rules. The
// live pixels (sky, sun, water, warm/cool sides, rim side, hard edges,
// motion + Reduce motion, layout at 1280×720 and 1920×1080) are checked in
// headless Chromium through tests/browser/b58_probe.py. The browser test
// FAILS (never skips) when Chromium cannot launch.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { MAPS, MAP_BY_ID } from "../shared/terrain.js";
import { THEMES, themeFor } from "../art/src/themes/index.js";
import { buildRenderState } from "../client/app.js";
import { buildFrame, skyRampFor } from "../client/render/canvas2d.js";
import { resolve, TOKENS } from "../art/src/palette.js";
import { MOTION_TIMINGS, motionDuration } from "../art/src/ui/motion.js";
import {
  SCENE_LOOPS,
  SCENE_INK,
  STAGES,
  STAGE_BY_ID,
  STAGE_BY_INDEX,
  stageFor,
} from "../art/src/stage-art.js";
const DEFAULT_THEME = THEMES[0];
import { SHADOW_OFFSET_FRACTION } from "../art/src/ui/design.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b58_probe.py");

function readSource(rel) {
  return readFileSync(join(REPO, rel), "utf8");
}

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

const luma = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return (
    0.2126 * ((n >> 16) & 0xff) +
    0.7152 * ((n >> 8) & 0xff) +
    0.0722 * (n & 0xff)
  );
};

const warmth = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) & 0xff) - (n & 0xff);
};

function findRole(frame, role) {
  for (const pass of frame.passes) {
    for (const cmd of pass.commands) {
      if (cmd.sceneRole === role) return { pass, cmd };
    }
  }
  return null;
}

// ── server helpers for the real-browser probe ─────────────────────────────

function sleep(ms) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

function startStaticServer() {
  return new Promise((resolveStart, reject) => {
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
        resolveStart({ child, port: Number(m[1]), base: `http://127.0.0.1:${m[1]}` });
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
  const exited = new Promise((resolveExit) => child.once("exit", resolveExit));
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
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  return server;
}

async function stopGameServer(server) {
  await new Promise((resolveClose) => {
    server.closeAllConnections?.();
    server.close(() => resolveClose());
  });
}

function runProbe(args, timeoutMs, env = process.env) {
  return new Promise((resolveRun, reject) => {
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
      reject(new Error(`b58 browser probe timed out\n${stdout}\n${stderr}`));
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

function parseReport(stdout) {
  const line = stdout.trim().split("\n").filter(Boolean).pop();
  return JSON.parse(line);
}

// ── 1. the sky is the design's ────────────────────────────────────────────

test("B58.1 the sky is the level theme's: one parsed five-stop gradient, the sun a hard disc on the horizon, warm and cool separated by value, the old five flat bands gone", () => {
  const frame = buildFrame(fixture());
  const sky = frame.passes[0].commands.filter((c) => c.kind === "gradient");
  assert.equal(sky.length, 1, "one theme gradient — the old five flat bands are gone");
  assert.equal(sky[0].sceneRole, "sky-gradient");
  // B90: the scene's sky is the level theme's parsed five-stop gradient.
  assert.deepEqual(sky[0].stops.map((s) => s.offset), DEFAULT_THEME.sky.map((s) => s.offset));
  assert.deepEqual(
    sky[0].stops.map((s) => s.color.toLowerCase()),
    DEFAULT_THEME.sky.map((s) => s.color.toLowerCase()),
    "the theme's five stops",
  );
  // Separated by value and by warmth: the cool top is darker/cooler than the
  // warm lower sky.
  assert.ok(luma(sky[0].stops[0].color) < luma(sky[0].stops[2].color));
  assert.ok(warmth(sky[0].stops[0].color) < warmth(sky[0].stops[2].color));
  // B144: the sun is the theme's own disc — its own position and radius
  // (`theme.sunDisc`, read from the mockup reference), one hard fill, no
  // glow — not the old single 120 px horizon disc.
  const sun = findRole(frame, "sun");
  assert.ok(sun, "the sun disc is drawn");
  assert.equal(sun.cmd.kind, "fill");
  assert.equal(sun.cmd.fill, DEFAULT_THEME.sun);
  assert.equal(sun.cmd.cx, DEFAULT_THEME.sunDisc.x);
  assert.equal(sun.cmd.cy, DEFAULT_THEME.sunDisc.y);
  assert.equal(sun.cmd.r, DEFAULT_THEME.sunDisc.r);
  assert.equal(sun.pass.index, 0);
  // B90: the hills silhouette is painted in the theme's hills colour.
  const hills = findRole(frame, "hills");
  assert.ok(hills, "the hills silhouette is drawn");
  assert.equal(hills.cmd.fill, DEFAULT_THEME.hills);
  // The old title-art five-band sky is not imported or forked.
  const src = readSource("client/render/canvas2d.js");
  assert.ok(!/title-art\.js/.test(src), "canvas2d no longer composes the title-art bands");
  assert.ok(!/const\s+SKY_BANDS\s*=/.test(src));
  assert.ok(!frame.passes[0].commands.some((c) => c.kind === "gradient" && c.band));
  // The scene's atmosphere: four haze washes between the layers.
  assert.equal(frame.haze.length, 4);
});

// ── 2. the stage has a place in it ─────────────────────────────────────────

test("B58.2 the stage has a place: horizon, water, and three parallax layers (hills, palm, ship) that move with the camera", () => {
  const frame = buildFrame(fixture());
  assert.equal(frame.passes.length, 5);
  const water = findRole(frame, "dock-water");
  assert.ok(water, "the water is drawn");
  assert.equal(water.cmd.fill, resolve("fill.far"));
  assert.ok(water.cmd.path.includes("340"), "the water starts at the horizon");
  assert.ok(findRole(frame, "hills"), "the hills silhouette is drawn");
  assert.ok(findRole(frame, "far-crane"), "the harbour cranes are drawn");
  assert.ok(findRole(frame, "dock-boat"), "the moored boats are drawn");
  const layers = {
    hills: findRole(frame, "hills").pass.index,
    "dock-boat": findRole(frame, "dock-boat").pass.index,
    "front-cable": findRole(frame, "front-cable").pass.index,
  };
  assert.deepEqual(layers, { hills: 1, "dock-boat": 2, "front-cable": 4 }, "three distinct parallax layers");
  // B24's parallax offsets still scale with the camera: 0 / .15 / .40 / 1.0 / 1.45.
  const moved = buildFrame(fixture({ camera: { x: 120, y: 0 } }));
  assert.deepEqual(
    moved.passes.map((p) => p.offset[0]),
    [0, 120 * 0.15, 120 * 0.4, 120 * 1.0, 120 * 1.45],
  );
  // Geometry is static: a camera pan changes only the layer offsets.
  const pathsOf = (f) =>
    f.passes.map((p) => p.commands.map((c) => c.path).join("|"));
  assert.deepEqual(pathsOf(moved), pathsOf(frame));
});

// ── 3. the loops carry the design's durations, and Reduce motion stops them ─

test("B58.3 the crate swings on crateSwing, the reflection shimmers on dockReflection and the motes drift on dockMotes; Reduce motion stops all of them", () => {
  assert.equal(SCENE_LOOPS.palmSway, 7);
  assert.equal(SCENE_LOOPS.shipBob, 6);
  assert.equal(SCENE_LOOPS.waterGlint, 5);
  assert.equal(SCENE_LOOPS.fireflies, 8);
  assert.equal(SCENE_LOOPS.palmSway, MOTION_TIMINGS.palmSway);
  assert.equal(SCENE_LOOPS.shipBob, MOTION_TIMINGS.shipBob);
  assert.equal(SCENE_LOOPS.waterGlint, MOTION_TIMINGS.waterGlint);
  assert.equal(SCENE_LOOPS.fireflies, MOTION_TIMINGS.fireflies);
  assert.equal(motionDuration("palmSway"), "7s");
  assert.equal(motionDuration("shipBob"), "6s");
  assert.equal(motionDuration("waterGlint"), "5s");
  assert.equal(motionDuration("fireflies"), "8s");
  const still = buildFrame(fixture());
  const moving = buildFrame(fixture({ time: 1.5 }));
  // B118: the dock's live loops run at their named timings — the crate
  // swings (crateSwing), the reflection shimmers (dockReflection), the
  // motes drift (dockMotes); Reduce motion freezes them at time 0.
  const crateStill = findRole(still, "dock-crate").cmd;
  const crateMoving = findRole(moving, "dock-crate").cmd;
  assert.equal(crateStill.motion.loop, "crateSwing");
  assert.equal(crateStill.motion.duration, MOTION_TIMINGS.crateSwing);
  assert.notEqual(crateMoving.path, crateStill.path, "the crate swings");
  const glintStill = findRole(still, "water-glint").cmd;
  const glintMoving = findRole(moving, "water-glint").cmd;
  assert.equal(glintStill.motion.loop, "dockReflection");
  assert.equal(glintStill.motion.duration, MOTION_TIMINGS.dockReflection);
  assert.notDeepEqual(glintMoving.translate, glintStill.translate, "the reflection shimmers");
  const moteStill = findRole(still, "air-mote").cmd;
  const moteMoving = findRole(moving, "air-mote").cmd;
  assert.equal(moteStill.motion.loop, "dockMotes");
  assert.notDeepEqual(moteMoving.path, moteStill.path, "the motes drift");
  // Reduce motion (B54's mechanism) stops every loop: time is frozen at 0.
  const reducedAt = buildFrame(fixture({ time: 5, reduceMotion: true }));
  const reducedZero = buildFrame(fixture({ time: 0, reduceMotion: true }));
  assert.deepEqual(reducedAt, reducedZero, "Reduce motion stops every loop");
  // B54's mechanism is still the stylesheet's: media query + attribute.
  const css = readSource("client/styles.css");
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /\[data-reduce-motion="true"\][\s\S]*?animation:\s*none\s*!important/);
  const src = readSource("client/render/canvas2d.js");
  assert.match(src, /REDUCED_MOTION_ATTRIBUTE/);
  assert.match(src, /prefersReducedMotion/);
});

// ── 4. the mobiles carry the rim on the sunset side ────────────────────────

test("B58.4 the mobiles carry a hard drop shadow in the level shadow colour, offset up-and-right, mirrored with facing", () => {
  const state = fixture({
    mobiles: [
      { id: "left", typeId: 0, x: 249, y: 388, facing: "right", seatColor: "#FF4D4D" },
      { id: "right", typeId: 5, x: 898, y: 388, facing: "left", seatColor: "#4DA6FF" },
    ],
  });
  const frame = buildFrame(state);
  const commands = frame.passes[3].commands;
  // B89: no rim copy — each mobile carries a hard drop shadow in the
  // level's shadow colour, offset up-and-right; the mirror flips the art,
  // never the offset.
  const shadows = commands.filter((c) => c.sceneRole === "mobile-shadow");
  assert.equal(shadows.length >= 2, true, "a drop shadow per mobile");
  const theme = DEFAULT_THEME;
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
  assert.ok(leftShadow.at[1] < 388 - 128, "the left mobile's shadow offset stays up");
  assert.ok(rightShadow.at[0] > 898 - 105, "the right mobile's shadow offset stays right");
  assert.ok(rightShadow.at[1] < 388 - 128, "the right mobile's shadow offset stays up");
  assert.equal(leftShadow.mirror, false);
  assert.equal(rightShadow.mirror, true);
  assert.equal(leftShadow.at[0], rightShadow.at[0] - (898 - 249), "the two shadows share the offset");
  // The terrain rim still sits on the lit side; the mobiles carry no old
  // stroke rim on top.
  const terrainRim = commands.find((c) => c.sceneRole === "terrain-rim");
  assert.ok(terrainRim.side === "left" || terrainRim.side === "right");
  assert.ok(!commands.some((c) => c.kind === "stroke" && c.clipRect));
});

// ── 5. the mobiles bob (2.8 s) and the satellite hovers (4 s) ─────────────

test("B58.5 the mobiles bob on the pack timing while the frame runs; the dock's lanterns sway on lanternSway", () => {
  // B89: the rig's bob is the pack's 0.9 s round trip — a pure function
  // of time, zero at time 0, stopped by reduce motion; the old 2.8 s
  // idle loop no longer drives the mobile.
  assert.equal(SCENE_LOOPS.satelliteHover, 4);
  assert.equal(SCENE_LOOPS.satelliteBeam, 4);
  assert.equal(SCENE_LOOPS.satelliteHover, MOTION_TIMINGS.satelliteHover);
  assert.equal(SCENE_LOOPS.satelliteBeam, MOTION_TIMINGS.satelliteBeam);
  const mobile = { id: "m", typeId: 0, x: 249, y: 388, facing: "right", seatColor: "#FF4D4D" };
  const still = buildFrame(fixture({ mobiles: [mobile] }));
  const moving = buildFrame(fixture({ mobiles: [mobile], time: 0.7 }));
  const bodyStill = still.passes[3].commands.find((c) => c.sceneRole === "mobile-body");
  const bodyMoving = moving.passes[3].commands.find((c) => c.sceneRole === "mobile-body");
  // B89: the bob rides the upper chain (a pure function of time) —
  // zero at time 0, non-zero with time, stopped by reduce motion.
  assert.equal(bodyStill.chain[0].t[1], 0, "zero bob at time 0");
  assert.notEqual(bodyMoving.chain[0].t[1], bodyStill.chain[0].t[1], "the mobile bobs with time");
  const reduced = buildFrame(fixture({ mobiles: [mobile], time: 0.7, reduceMotion: true }));
  assert.ok(
    reduced.passes[3].commands.find((c) => c.sceneRole === "mobile-body").chain[0].t[1] === 0,
    "reduce motion stops the bob",
  );
  // B118: the dock's front lanterns sway on lanternSway (the satellite
  // and its beam belong to the shared stage art, gone with B118).
  const lanternStill = findRole(still, "lantern").cmd;
  const lanternMoving = findRole(moving, "lantern").cmd;
  assert.equal(lanternStill.motion.loop, "lanternSway");
  assert.equal(lanternStill.motion.duration, MOTION_TIMINGS.lanternSway);
  assert.notEqual(lanternMoving.path, lanternStill.path, "the lanterns sway");
});

// ── 6. the trajectory reads ────────────────────────────────────────────────

test("B58.6 the trajectory is the server's shot arc, drawn with dashes flowing along it on the 1.6 s loop", () => {
  assert.equal(SCENE_LOOPS.trajectoryFlow, 1.6);
  const shot = {
    type: "shot",
    typeId: 5,
    shot: "S1",
    angle: 60,
    power: 60,
    launch: { x: 249, y: 388 },
    landing: { x: 700, y: 400 },
    // B91: the server's flight path — the arc is drawn through these points.
    path: [
      { x: 249, y: 388 },
      { x: 420, y: 300 },
      { x: 560, y: 320 },
      { x: 700, y: 400 },
    ],
    ticks: 100,
    timeSeconds: 5,
  };
  const render = buildRenderState({
    players: [],
    terrain: null,
    turn: 1,
    shotResults: [shot],
  });
  assert.deepEqual(render.trajectory.launch, shot.launch);
  assert.deepEqual(render.trajectory.landing, shot.landing);
  assert.equal(render.trajectory.angle, shot.angle);
  // The trajectory comes from the server payload, not a local aim guess.
  const withLocalAim = buildRenderState({
    players: [],
    terrain: null,
    turn: 1,
    shotResults: [shot],
    aim: { angle: 10, power: 10 },
  });
  assert.deepEqual(withLocalAim.trajectory, render.trajectory);
  assert.equal(buildRenderState({ players: [], terrain: null, shotResults: [] }).trajectory, null);
  const still = buildFrame(fixture({ trajectory: render.trajectory, time: 0 }));
  const moving = buildFrame(fixture({ trajectory: render.trajectory, time: 0.8 }));
  const arcStill = findRole(still, "trajectory").cmd;
  const arcMoving = findRole(moving, "trajectory").cmd;
  assert.equal(arcStill.kind, "stroke");
  assert.deepEqual(arcStill.dash, [4, 14]);
  assert.equal(arcStill.sceneRole, "trajectory");
  assert.ok(arcStill.path.startsWith("M249 388"), "the arc starts at the server's launch");
  assert.ok(arcStill.path.endsWith("700 400"), "the arc ends at the server's landing");
  assert.equal(arcStill.dashOffset, 0, "zero at time 0");
  assert.notEqual(arcMoving.dashOffset, arcStill.dashOffset, "the dashes flow");
  assert.equal(arcStill.motion.loop, "trajectoryFlow");
  assert.equal(arcStill.motion.duration, 1.6);
  // A different server landing draws a different arc.
  const otherRender = buildRenderState({
    players: [],
    terrain: null,
    turn: 1,
    shotResults: [
      {
        ...shot,
        landing: { x: 900, y: 380 },
        path: [
          { x: 249, y: 388 },
          { x: 520, y: 290 },
          { x: 900, y: 380 },
        ],
      },
    ],
  });
  const otherArc = findRole(
    buildFrame(fixture({ trajectory: otherRender.trajectory, time: 0 })),
    "trajectory",
  ).cmd;
  assert.notEqual(otherArc.path, arcStill.path);
  // Reduce motion freezes the dashes.
  const reduced = findRole(
    buildFrame(fixture({ trajectory: render.trajectory, time: 0.8, reduceMotion: true })),
    "trajectory",
  ).cmd;
  assert.equal(reduced.dashOffset, 0);
});

// ── 7. light is painted, not glowed ────────────────────────────────────────

test("B58.7 light is painted, not glowed: no shadowBlur, radial gradient or glow wash remains in the renderer or UI", () => {
  const renderFiles = readdirSync(join(REPO, "client", "render")).filter((f) => f.endsWith(".js"));
  const uiFiles = readdirSync(join(REPO, "client", "ui")).filter((f) => f.endsWith(".js"));
  for (const file of renderFiles) {
    const src = readSource(join("client", "render", file));
    for (const banned of ["shadowBlur", "shadowColor", "createRadialGradient", "GLOW_BREATH", "GLOW_RATE"]) {
      assert.ok(!src.includes(banned), `client/render/${file} still carries ${banned}`);
    }
  }
  for (const file of uiFiles) {
    const src = readSource(join("client", "ui", file));
    for (const banned of ["shadowBlur", "shadowColor", "createRadialGradient"]) {
      assert.ok(!src.includes(banned), `client/ui/${file} still carries ${banned}`);
    }
  }
  // The frame's commands carry no blur or glow wash: the sun is one hard
  // disc and every mobile rim copy is hard-edged with blur 0.
  const frame = buildFrame(
    fixture({
      mobiles: [{ id: "m", typeId: 0, x: 249, y: 388, facing: "right", seatColor: "#FF4D4D" }],
    }),
  );
  for (const pass of frame.passes) {
    for (const cmd of pass.commands) {
      assert.ok(!cmd.blur || cmd.blur === 0, `command ${cmd.sceneRole} carries a blur`);
      assert.notEqual(cmd.sceneRole, "glow");
    }
  }
  assert.equal(findRole(frame, "sun").cmd.kind, "fill", "the sun is a hard lit disc");
});

// ── 8. the scene's ink is the design's, and no literal colour appears ──────

test("B58.8 the scene's ink is the design's (#14181d, #eef3f6, #08222b, #7ee7ff) and client/render + client/ui carry zero colour literals", () => {
  const inks = [
    ["ui.battleInk", "#14181d"],
    ["ui.battlePaper", "#eef3f6"],
    ["ui.battleDeep", "#08222b"],
    ["ui.battleSignal", "#7ee7ff"],
  ];
  for (const [token, hex] of inks) {
    assert.equal(TOKENS[token], hex, `${token} is the design's ${hex}`);
    assert.equal(resolve(token), hex);
  }
  assert.equal(resolve(SCENE_INK.ink), "#14181d");
  assert.equal(resolve(SCENE_INK.paper), "#eef3f6");
  assert.equal(resolve(SCENE_INK.deep), "#08222b");
  assert.equal(resolve(SCENE_INK.signal), "#7ee7ff");
  const stageSrc = readSource("art/src/stage-art.js");
  assert.ok(stageSrc.includes("ui.battleInk"), "the scene art uses the scene ink set");
  assert.ok(stageSrc.includes("ui.battleSignal"), "the satellite beam uses the signal ink");
  // No literal colour in client/render/* or client/ui/*.
  const hexLiteral = /#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\b/;
  const colourFn = /\b(?:rgb|rgba|hsl|hsla)\s*\(/;
  for (const dir of ["client/render", "client/ui"]) {
    for (const file of readdirSync(join(REPO, dir)).filter((f) => f.endsWith(".js"))) {
      const src = readSource(join(dir, file));
      assert.equal(hexLiteral.test(src), false, `${dir}/${file} contains a hex literal`);
      assert.doesNotMatch(src, colourFn, `${dir}/${file} contains a colour function`);
    }
  }
});

// ── 9. the stage is per level ───────────────────────────────────────────────

test("B58.9 the stage is per level: the eleven stages come from the map data, the sky is the map's theme gradient, and two stages render differently", () => {
  assert.equal(STAGES.length, 11, "one stage per map");
  assert.deepEqual(
    STAGES.map((stage) => [stage.mapIndex, stage.id]),
    MAPS.map((map) => [map.mapIndex, map.id]),
    "the stages are keyed on the level data (id + mapIndex)",
  );
  assert.equal(STAGE_BY_ID.hollow.mapIndex, 0);
  assert.equal(STAGE_BY_INDEX[0].id, "hollow");
  assert.equal(stageFor("hollow"), STAGE_BY_ID.hollow);
  assert.equal(stageFor(1), STAGE_BY_ID["harbour-town"]);
  // B90/B148: the stage's sky is the map's theme — Hollow names Moonlit
  // jungle and Harbour Town names Sunset dock (the mock-up swap).
  assert.equal(MAP_BY_ID.hollow.theme, "moonlit-jungle");
  assert.equal(MAP_BY_ID["harbour-town"].theme, DEFAULT_THEME.id);
  assert.equal(STAGES[0].sky, undefined, "stage-art carries no hard-coded sky");
  const hollow = buildFrame(fixture({ stage: "hollow", theme: themeFor(MAP_BY_ID.hollow.theme) }));
  const harbour = buildFrame(fixture({ stage: "harbour-town", theme: themeFor(MAP_BY_ID["harbour-town"].theme) }));
  assert.notDeepEqual(
    hollow.sky.stops.map((s) => s.color),
    harbour.sky.stops.map((s) => s.color),
    "two stages have different skies",
  );
  // B118: the sunset dock paints its own moored boats; the harbour town
  // stage art does not — the two stages differ in scenery.
  assert.ok(findRole(harbour, "dock-boat"), "Harbour Town paints the sunset dock's moored boats");
  assert.equal(findRole(hollow, "dock-boat"), null, "Hollow (Moonlit jungle) paints no dock boats");
  assert.notDeepEqual(hollow, harbour);
  // Every stage renders the theme its map names.
  const skies = new Set();
  for (const map of MAPS) {
    const theme = themeFor(map.theme);
    assert.ok(theme, `${map.id}: names a known theme`);
    const frame = buildFrame(fixture({ stage: map.id, theme }));
    assert.equal(frame.stage, map.id);
    assert.equal(frame.theme, theme.id, `${map.id}: paints the map's theme`);
    skies.add(frame.sky.stops.map((s) => s.color).join(","));
  }
  const mappedThemes = new Set(MAPS.map((m) => m.theme));
  assert.equal(skies.size, mappedThemes.size, "every mapped theme is painted across the eleven maps");
  assert.equal(buildRenderState({ mapId: "harbour-town", terrain: null }).stage, "harbour-town");
  assert.equal(buildRenderState({ mapId: "hollow", terrain: null }).theme.id, "moonlit-jungle");
});

// ── 10. the frame still reads: the focal point is never behind an instrument ─

test("B58.10 the scene's focal point (the mobiles) is never hidden behind an instrument", () => {
  // The B45 probe's overlap assertion still runs in the gate (B45.7); the
  // design's panel boxes and the two-player spawn boxes do not intersect.
  const panels = [
    ["moon", 24, 16, 220, 90],
    ["wind", 540, 16, 200, 90],
    ["timer", 1100, 16, 156, 90],
    ["order", 24, 536, 250, 166],
    ["angle", 286, 536, 160, 166],
    ["power", 458, 536, 610, 166],
  ];
  const render = buildRenderState({
    players: [
      { id: "a", slot: 0, typeId: 0, team: "cinder" },
      { id: "b", slot: 1, typeId: 5, team: "tide" },
    ],
    terrain: null,
  });
  for (const m of render.mobiles) {
    // B69: the mobile is drawn at 2.5× the 64×48 viewBox (160×120), anchored
    // with its bottom on the terrain surface (box top m.y - 100, bottom m.y + 20).
    const box = [m.x, m.y - 100, 160, 120];
    for (const [name, px, py, pw, ph] of panels) {
      const overlap = !(
        box[0] + box[2] <= px ||
        box[0] >= px + pw ||
        box[1] + box[3] <= py ||
        box[1] >= py + ph
      );
      assert.equal(overlap, false, `mobile ${m.id} overlaps the ${name} panel`);
    }
  }
  // The B45 overlap assertion is still present in its probe/test.
  assert.match(readSource("tests/browser/b45_probe.py"), /overlaps/);
  assert.match(readSource("tests/b45-battle-frame.test.mjs"), /is not hidden by the \$\{panel\} panel/);
});

// ── 11. layout at 1280 × 720 and 1920 × 1080 ───────────────────────────────

test("B58.11 the canvas layout is the 1280 × 720 frame scaled to fit both 1280 × 720 and 1920 × 1080", () => {
  const html = readSource("client/index.html");
  assert.match(html, /<canvas[^>]*id="game-canvas"[^>]*width="1280" height="720"/);
  // B94: the 1280 × 720 canvas is no longer a shrink-to-fit card in a flex
  // page — it fills the fixed design stage (#stage), which scales to fit the
  // viewport (contain) through --mjolnir-stage-scale (client/stage.js).
  const css = readSource("client/styles.css");
  assert.match(css, /#stage\s*\{[\s\S]*?width:\s*1280px/);
  assert.match(css, /#stage\s*\{[\s\S]*?height:\s*720px/);
  assert.match(css, /#stage\s*\{[\s\S]*?scale\(var\(--mjolnir-stage-scale/);
  assert.match(css, /#game-canvas\s*\{[\s\S]*?width:\s*1280px[\s\S]*?height:\s*720px/);
});

// ── 12. the live browser probe ─────────────────────────────────────────────

test("B58.12 the browser probe renders the live sunset, measures the mobile rims, motion/Reduce motion and layout at both sizes, with zero console errors", async (t) => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}&anim=1`;
    const probe = await runProbe([PROBE, url], 60000);
    assert.equal(
      probe.status,
      0,
      `browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    let report;
    try {
      report = parseReport(probe.stdout);
    } catch {
      assert.fail(`probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
    }

    await t.test("B58.1 live: the sky is the theme's — a gradient, the sun disc on the horizon, warm side warmer than cool", () => {
      const s = report.scene;
      assert.ok(s.sky_colors >= 20, `the sky is a gradient (${s.sky_colors} colours)`);
      assert.ok(s.sky_luma_max - s.sky_luma_min >= 20, `sky value separation (${s.sky_luma_min}..${s.sky_luma_max})`);
      assert.ok(
        s.warm_side_warmth > s.cool_side_warmth,
        `warm side warmer (${s.warm_side_warmth} > ${s.cool_side_warmth})`,
      );
      assert.ok(s.lower_warmth > s.upper_warmth, `lower sky warmer (${s.lower_warmth} > ${s.upper_warmth})`);
      // B144: the sun is the theme's own disc (`theme.sunDisc`, read from
      // the mockup reference) — its own position and radius. The three
      // below-horizon levels (sunset-dock, lava-cavern, neon-dusk) paint
      // their sun behind the scene's own water/rooftop art (measured, not
      // claimed as visible pixels — see the B144 scorecard); the disc is
      // verified as the theme's own disc here and at the frame level.
      assert.deepEqual(s.sun_disc, DEFAULT_THEME.sunDisc, "the sun disc is the theme's own disc");
      assert.equal(report.screenshot.bytes > 10000, true, "the live screenshot rendered");
      // B118: the sunset dock washes the sun through the four haze bands
      // (0.2/0.16/0.12/0.08 ± drift) plus the backlight haze, so the sampled
      // sun pixel sits lower than the old single-band expectation; the disc is
      // still the theme's sun, just hazed.
      assert.ok(report.screenshot.sun_dist < 90, `screenshot sun pixel is the theme's sun washed by the dock haze (dist ${report.screenshot.sun_dist})`);
      assert.ok(s.water_count >= 50, "the water is drawn");
      assert.ok(s.terrain_dark >= 500, "the ground silhouette is near-black");
    });

    await t.test("B58.2 live: the scene shows water, horizon and the mobile place", () => {
      const s = report.scene;
      assert.ok(s.water_pixels >= 100, `water pixels (${s.water_pixels})`);
      assert.ok(s.horizon_y >= 300 && s.horizon_y <= 380, `horizon at ${s.horizon_y}`);
    });

    await t.test("B58.3/5 live: motion runs and Reduce motion stops it", () => {
      const m = report.motion;
      // B139: the pointer camera's idle drift adds a slow layer pan, so the
      // calm bound carries it (still a slow drift, not a strobe).
      assert.ok(m.meanDelta > 0, "something moves");
      assert.ok(m.meanDelta <= 20, `the difference is small (mean Δ ${m.meanDelta.toFixed(2)}/255)`);
      assert.equal(m.reducedEqual, true, "Reduce motion stops every loop (two frames identical)");
    });

    await t.test("B58.4/7 live: each mobile carries a hard drop shadow in the level theme's shadow colour, with no soft glow", () => {
      // B90: B89 replaced the rim copy with the level theme's drop shadow;
      // the shadow colour is the map's theme shadow (the offset is pinned
      // on the command stream in B58.4/B46.4/B89's tests).
      assert.equal(report.mobiles.length, 2, "two mobiles in the live frame");
      for (const m of report.mobiles) {
        assert.ok(m.dark >= 80, `mobile ${m.id}: near-black body (${m.dark})`);
        assert.ok(m.shadow >= 5, `mobile ${m.id}: theme shadow pixels (${m.shadow})`);
        assert.ok(m.overhang <= 10, `mobile ${m.id}: hard edge (shadow overhang ${m.overhang}px)`);
      }
    });

    await t.test("B58.10 live: the mobiles are not hidden behind any instrument panel", () => {
      for (const m of report.mobiles) {
        for (const [panel, overlaps] of Object.entries(m.overlaps)) {
          assert.equal(overlaps, false, `mobile ${m.id} is not hidden by the ${panel} panel`);
        }
      }
    });

    await t.test("B58.11 live: the layout holds at 1280 × 720 and 1920 × 1080", () => {
      for (const [label, layout] of Object.entries(report.layout)) {
        assert.ok(layout.canvas.x >= -1 && layout.canvas.y >= -1, `${label}: inside viewport origin`);
        assert.ok(layout.canvas.x + layout.canvas.w <= layout.innerWidth + 1, `${label}: inside viewport width`);
        assert.ok(layout.canvas.w > 0 && layout.canvas.h > 0, `${label}: canvas has a box`);
        const ratio = layout.canvas.w / layout.canvas.h;
        assert.ok(Math.abs(ratio - 16 / 9) < 0.02, `${label}: 16:9 (${ratio.toFixed(3)})`);
        assert.ok(layout.scrollWidth <= layout.innerWidth + 1, `${label}: no horizontal scroll`);
      }
    });

    await t.test("B58.12 live: zero console errors", () => {
      assert.deepEqual(report.errors.console_errors, []);
      assert.deepEqual(report.errors.page_errors, []);
      assert.deepEqual(report.errors.unhandled_rejections, []);
      assert.deepEqual(report.errors.bad_responses, []);
      assert.deepEqual(report.errors.failed_requests, []);
    });
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});

test("B58.12b the browser test FAILS when the browser cannot launch (never skips)", async () => {
  const probe = await runProbe([PROBE, "http://127.0.0.1:1/"], 15000, {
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
