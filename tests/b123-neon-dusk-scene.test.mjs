// tests/b123-neon-dusk-scene.test.mjs — B123: the Neon dusk scene.
//
// 1 the scene is selected by the theme — over all eleven maps the scene id
//   equals the map's theme id (Skyline and Starfall are the Neon dusk maps);
// 2 the level's data lives in its own module under art/src/scenes/, and the
//   renderer carries no hex literal for it (colours from theme/palette);
//   B90's sky-sample line (x=400 at y 20/100/180/260) stays clear sky;
// 3 the far and middle static layers bake through B104; the live layer runs
//   at the named timings in art/src/ui/motion.js;
// 4 the windows switch on and off, the monorail crosses and the neon ring
//   stutters — the level's live layer is running;
// 5 the scenery does NOT compete with the players: the real-browser probe
//   counts the fully-saturated pixels in the scenery and in the players'
//   accents on a full 1280x720 frame and the test fails if the scenery
//   outnumbers the accents;
// 6 the top-centre is not blocked by the front frame, and the star's fall
//   is visible against the sky;
// 7 props belong to columns and vanish when carved; scenery never solid;
// 8 Reduce motion stops the level's loops; shots still fly and the front
//   frame still fades;
// 9 a committed 1280×720 live capture beside the designer's mock-up
//   (level-6) with the verdict in docs/playtest/screenshot-verdicts.md,
//   read by a real headless-Chromium probe (fail-closed).

import { test, after } from "node:test";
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
import { stepProjectile } from "../shared/ballistics.js";
import { THEMES, THEME_BY_ID, themeFor } from "../art/src/themes/index.js";
import { resolve } from "../art/src/palette.js";
import { MOTION_TIMINGS } from "../art/src/ui/motion.js";
import { createHostServer } from "../server/server.js";
import { sceneFor } from "../art/src/scenes/index.js";
import neonDusk, {
  buildAir,
  buildFar,
  buildLive,
  buildMidStatic,
  buildFrontStatic,
  buildFrontLive,
} from "../art/src/scenes/neon-dusk.js";
import {
  PROP_SHAPES,
  activeSurfaceProps,
  placeProps,
} from "../art/src/scenes/props.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b123_probe.py");
const SCREENSHOT = join(ROOT, "docs", "playtest", "b123-neon-dusk.png");
const SIDE_BY_SIDE = join(ROOT, "docs", "playtest", "b123-vs-mockup.png");
const VERDICTS = join(ROOT, "docs", "playtest", "screenshot-verdicts.md");

const SAMPLE_X = 400;
const SAMPLE_Y = [20, 100, 180, 260];
const SATURATION_THRESHOLD = 0.55;

const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

function fixture(overrides = {}) {
  return {
    camera: { x: 0, y: 0 },
    progress: 0,
    weather: 0,
    time: 0,
    theme: THEME_BY_ID["neon-dusk"],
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

/** The command's coordinate hull (control points included, so the band is
 * conservative — a hull that clears the sample line clears the drawn
 * curve). Arcs contribute their radius bulge. */
function bandOf(cmd) {
  const toks = cmd.path.match(/[A-Za-z]|-?\d+(?:\.\d+)?/g) || [];
  const xs = [];
  const ys = [];
  let x = 0;
  let y = 0;
  let i = 0;
  const put = (nx, ny) => {
    x = nx;
    y = ny;
    xs.push(nx);
    ys.push(ny);
  };
  while (i < toks.length) {
    const t = toks[i];
    if (t === "M" || t === "L") {
      put(parseFloat(toks[i + 1]), parseFloat(toks[i + 2]));
      i += 3;
    } else if (t === "H") {
      put(parseFloat(toks[i + 1]), y);
      i += 2;
    } else if (t === "V") {
      put(x, parseFloat(toks[i + 1]));
      i += 2;
    } else if (t === "Q") {
      xs.push(parseFloat(toks[i + 1]), parseFloat(toks[i + 3]));
      ys.push(parseFloat(toks[i + 2]), parseFloat(toks[i + 4]));
      x = parseFloat(toks[i + 3]);
      y = parseFloat(toks[i + 4]);
      i += 5;
    } else if (t === "C") {
      xs.push(
        parseFloat(toks[i + 1]),
        parseFloat(toks[i + 3]),
        parseFloat(toks[i + 5]),
      );
      ys.push(
        parseFloat(toks[i + 2]),
        parseFloat(toks[i + 4]),
        parseFloat(toks[i + 6]),
      );
      x = parseFloat(toks[i + 5]);
      y = parseFloat(toks[i + 6]);
      i += 7;
    } else if (t === "A") {
      const r = parseFloat(toks[i + 2]);
      const ex = parseFloat(toks[i + 6]);
      const ey = parseFloat(toks[i + 7]);
      xs.push(ex);
      ys.push(ey - r, ey + r);
      x = ex;
      y = ey;
      i += 8;
    } else {
      i += 1;
    }
  }
  return {
    x0: Math.min(...xs),
    x1: Math.max(...xs),
    y0: Math.min(...ys),
    y1: Math.max(...ys),
  };
}

function assertSampleClear(cmds, label) {
  for (const cmd of cmds) {
    const band = bandOf(cmd);
    for (const sy of SAMPLE_Y) {
      const covers =
        band.x0 <= SAMPLE_X &&
        band.x1 >= SAMPLE_X &&
        band.y0 <= sy &&
        band.y1 >= sy;
      assert.equal(covers, false, `${label}: ${cmd.sceneRole} covers (400, ${sy})`);
    }
  }
}

/** The y of a quadratic curve M x0 y0 Q cx cy x1 y1 at a given x. */
function quadraticYAtX(cmd, targetX) {
  const nums = (cmd.path.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  const [x0, y0, cx, cy, x1, y1] = nums;
  const xAt = (t) => (1 - t) * (1 - t) * x0 + 2 * t * (1 - t) * cx + t * t * x1;
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 60; k += 1) {
    const mid = (lo + hi) / 2;
    if (xAt(mid) < targetX) lo = mid;
    else hi = mid;
  }
  const t = (lo + hi) / 2;
  return (1 - t) * (1 - t) * y0 + 2 * t * (1 - t) * cy + t * t * y1;
}

function windowIds(frame) {
  return new Set(
    commandsWithRole(frame, "window").map(({ cmd }) => cmd.window),
  );
}

function pathStartX(cmd) {
  return parseFloat(cmd.path.match(/-?\d+(?:\.\d+)?/g)[0]);
}

function pngSize(path) {
  const buf = readFileSync(path);
  assert.ok(buf.length > 24, `${path}: non-empty PNG`);
  assert.equal(buf.toString("ascii", 1, 4), "PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bytes: buf.length };
}

function contrastRatio(a, b) {
  const parse = (hex) => [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
  const lin = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const lum = (hex) => {
    const [r, g, b] = parse(hex);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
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
      reject(new Error(`b123 browser probe timed out\n${stdout}\n${stderr}`));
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

// ── the shared real-browser probe run (B123.5 + B123.9) ───────────────────

const shared = { promise: null, resources: null };

function runSharedProbe() {
  if (!shared.promise) {
    shared.promise = (async () => {
      const staticServer = await startStaticServer();
      const gameServer = await startGameServer();
      const tmp = mkdtempSync(join(tmpdir(), "b123-"));
      shared.resources = { staticServer, gameServer, tmp };
      const port = gameServer.address().port;
      const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
      const url = `${staticServer.base}/?ws=${ws}&anim=1`;
      const shotPath = join(tmp, "neon-dusk.png");
      const sidePath = join(tmp, "side.png");
      const probe = await runProbe([PROBE, url, shotPath, sidePath], 120000);
      assert.equal(
        probe.status,
        0,
        `b123 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
      );
      const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
      return { report, shotPath, sidePath };
    })();
  }
  return shared.promise;
}

after(async () => {
  if (!shared.resources) return;
  const { staticServer, gameServer, tmp } = shared.resources;
  rmSync(tmp, { recursive: true, force: true });
  await stopGameServer(gameServer);
  await stopStaticServer(staticServer);
});

test("B123.1 the scene is selected by the theme — over all eleven maps the scene id equals the map's theme id", () => {
  const neonMaps = MAPS.filter((map) => map.theme === "neon-dusk");
  assert.deepEqual(
    neonMaps.map((m) => m.id).sort(),
    ["skyline"],
    "Neon dusk: Skyline only after B148 (Starfall is Starfall crater)",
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
    if (map.theme === "neon-dusk") {
      assert.equal(frame.scene, "neon-dusk");
    } else {
      assert.notEqual(frame.scene, "neon-dusk", `${map.id} paints another scene`);
    }
  }
  assert.deepEqual([...THEMES].map((t) => t.id).sort(), [
    "glacier", "iron-headframe", "lava-cavern", "moonlit-jungle", "neon-dusk",
    "rosewreck-shore", "starfall-crater", "sunset-dock", "terracotta-noon",
    "toxic-swamp", "windmill-meadow",
  ]);
});

test("B123.2 the level's data lives in art/src/scenes/neon-dusk.js (no hex literal) and the renderer draws what it says", () => {
  assert.equal(neonDusk.id, "neon-dusk");
  for (const fn of [buildFar, buildMidStatic, buildLive, buildFrontStatic, buildFrontLive]) {
    assert.equal(typeof fn, "function");
    assert.equal(typeof neonDusk[fn.name], "function");
  }
  const sceneSrc = read("art/src/scenes/neon-dusk.js");
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(sceneSrc), false, "the scene carries no hex literal");
  assert.match(sceneSrc, /from "\.\.\/palette\.js"/, "colours resolve from the palette");
  assert.match(sceneSrc, /MOTION_TIMINGS/, "timings come from motion.js");
  const rendererSrc = read("client/render/canvas2d.js");
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(rendererSrc), false, "the renderer carries no hex literal");
  for (const word of ["neon", "monorail", "rooftop", "tower", "window"]) {
    assert.equal(rendererSrc.includes(word), false, `the renderer does not hard-code the scene's ${word}`);
  }
  assert.match(rendererSrc, /sceneWithArt/, "the renderer delegates to the scene's builders");

  const theme = THEME_BY_ID["neon-dusk"];
  const far = buildFar({ theme });
  assert.equal(far.filter((c) => c.sceneRole === "sun-halo").length >= 1, true, "the painted sun halo (B58)");
  const hills = far.filter((c) => c.sceneRole === "hills");
  assert.equal(hills.length, 1, "the far horizon ridge (theme hills silhouette)");
  assert.equal(hills[0].fill, theme.hills, "the ridge is the theme's hills colour");
  const hillBand = bandOf(hills[0]);
  assert.ok(hillBand.y0 >= 320, "the ridge crest never rises above y=320");
  assert.ok(hillBand.y0 < 338, "the ridge crest sits in B90's y 240..338 hill band");
  assert.equal(far.filter((c) => c.sceneRole === "tower").length, 28, "the 28 far towers");
  assert.equal(far.filter((c) => c.sceneRole === "tower-aerial").length, 13, "the aerial masts");
  for (const cmd of far) {
    if (cmd.sceneRole === "tower" || cmd.sceneRole === "tower-aerial") {
      assert.equal(cmd.fill, resolve("scene.neonTower"), "the towers are the designer's scene.neonTower");
    }
  }

  const mid = buildMidStatic({ theme });
  assert.equal(mid.filter((c) => c.sceneRole === "rooftop").length, 14, "the nearer rooftops");
  assert.equal(mid.find((c) => c.sceneRole === "rooftop").fill, theme.hills, "the nearer rooftops are the theme's hills colour");
  assert.equal(mid.filter((c) => c.sceneRole === "rooftop-step").length, 14, "their roof steps");
  assert.equal(mid.filter((c) => c.sceneRole === "monorail-track").length, 1, "the monorail track");
  assert.equal(mid.filter((c) => c.sceneRole === "ring-mast").length, 1, "the ring mast");
  assert.equal(mid.filter((c) => c.sceneRole === "street-post").length, 6, "the street posts");

  const front = buildFrontStatic({ theme });
  assert.equal(front.filter((c) => c.sceneRole === "front-cable").length, 4, "four sagging cables");
  assert.equal(front.filter((c) => c.sceneRole === "fire-escape").length, 0, "the v3 mock draws no left fire-escape mass");
  assert.equal(front.filter((c) => c.sceneRole === "street-lamp").length, 4, "the street lamp (pole, arm, head, base)");

  // B149: the air particles live in the scene's buildAir hook, not the
  // live layer.
  assert.equal(buildLive({ theme }).filter((c) => c.sceneRole === "mote").length, 0, "the live layer carries no air motes");
  assert.equal(buildAir({ theme, motionTime: 0 }).filter((c) => c.sceneRole === "mote").length, 28, "28 pink air motes");

  // B90's sky-sample line (x=400, y 20/100/180/260) stays clear sky: no
  // static command's band contains it (the four front cables are thin
  // curves that pass between the sample ys a x=400 — checked on the curve
  // below), and no live command's band contains it at the sampled moments
  // (the falling star spans x 600..1180).
  assertSampleClear(
    [...far.filter((c) => c.sceneRole !== "sun-halo"), ...mid, ...front.filter((c) => c.sceneRole !== "front-cable")],
    "scene static",
  );
  for (const cable of front.filter((c) => c.sceneRole === "front-cable")) {
    const y = quadraticYAtX(cable, SAMPLE_X);
    for (const sy of SAMPLE_Y) {
      assert.ok(
        Math.abs(y - sy) > cable.width / 2 + 2,
        `front cable ${cable.cable} at x=400 is y=${y.toFixed(1)} — clear of sky sample y=${sy}`,
      );
    }
  }
  for (const time of [0, 0.35, 1, 4]) {
    assertSampleClear(
      buildLive({ motionTime: time, theme }).filter((c) => c.sceneRole !== "mote"),
      `scene live t=${time}`,
    );
  }

  const frame = buildFrame(fixture());
  assert.ok(commandsWithRole(frame, "tower").length === 28);
  assert.ok(commandsWithRole(frame, "window").length > 0);
  assert.ok(commandsWithRole(frame, "front-cable").length === 4);
});

test("B123.3 the far and middle static layers bake through B104; the live layer runs at the named motion timings", () => {
  const frame = buildFrame(fixture());
  assert.deepEqual(
    frame.passes.slice(1).filter((p) => p.bake).map((p) => [p.index, p.bake.role, p.bake.divisor]),
    [
      [1, "far", 3],
      [2, "mid", 2],
      [4, "front", 3],
    ],
  );
  for (const role of [
    "sun-halo", "tower", "tower-aerial", "rooftop", "rooftop-step",
    "monorail-track", "ring-mast", "street-post",
  ]) {
    for (const { pass, cmd } of commandsWithRole(frame, role)) {
      assert.equal(
        pass.index,
        role === "sun-halo" || role === "tower" || role === "tower-aerial" ? 1 : 2,
      );
      assert.equal(Boolean(cmd.live), false, `the far/mid ${role} is static (baked)`);
    }
  }
  for (const role of ["front-cable", "street-lamp"]) {
    for (const { pass, cmd } of commandsWithRole(frame, role)) {
      assert.equal(pass.index, 4);
      assert.equal(Boolean(cmd.live), false, "the front frame is static (baked)");
    }
  }

  const expectedTimings = {
    window: ["windowSwitch", MOTION_TIMINGS.windowSwitch],
    "monorail-car": ["monorailCross", MOTION_TIMINGS.monorailCross],
    "monorail-light": ["monorailCross", MOTION_TIMINGS.monorailCross],
    billboard: ["neonRing", MOTION_TIMINGS.neonRing],
    "billboard-sign": ["neonRing", MOTION_TIMINGS.neonRing],
    "billboard-glow": ["neonRing", MOTION_TIMINGS.neonRing],
    "sky-stripe": ["neonRing", MOTION_TIMINGS.neonRing],
    "sky-wash": ["neonRing", MOTION_TIMINGS.neonRing],
    "falling-star": ["starFall", MOTION_TIMINGS.starFall],
    mote: ["neonMotes", MOTION_TIMINGS.neonMotes],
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
  assert.equal(MOTION_TIMINGS.windowSwitch, 15.71);
  assert.equal(MOTION_TIMINGS.monorailCross, 13.68);
  assert.equal(MOTION_TIMINGS.neonRing, 5);
  assert.equal(MOTION_TIMINGS.neonRingStutter, 0.12);
  assert.equal(MOTION_TIMINGS.starFall, 4);
  assert.equal(MOTION_TIMINGS.starFallSpan, 0.7);
  assert.equal(MOTION_TIMINGS.neonMotes, 77.78);
  const sceneSrc = read("art/src/scenes/neon-dusk.js");
  assert.doesNotMatch(sceneSrc, /duration:\s*\d/, "the scene invents no duration literal");
});

test("B123.4 the windows switch on and off, the monorail crosses and the neon ring stutters — the level's live layer is running", () => {
  const a = buildFrame(fixture({ time: 0 }));
  const b = buildFrame(fixture({ time: 1 }));
  const idsA = windowIds(a);
  const idsB = windowIds(b);
  assert.ok(idsA.size > 0 && idsB.size > 0, "windows are lit at both moments");
  const switchedOff = [...idsA].filter((id) => !idsB.has(id));
  const switchedOn = [...idsB].filter((id) => !idsA.has(id));
  assert.ok(switchedOff.length > 0, "some windows switched off between t=0 and t=1");
  assert.ok(switchedOn.length > 0, "some windows switched on between t=0 and t=1");
  for (const { cmd } of commandsWithRole(a, "window")) {
    assert.equal(cmd.alpha, 0.55, "the windows are dimmed to 55% (the designer's risk note)");
    assert.ok(
      cmd.fill === resolve("scene.neonWindowPink") || cmd.fill === resolve("scene.neonWindowCyan"),
      "the window is pink or cyan from the palette",
    );
  }

  const car0 = buildFrame(fixture({ time: 0 })).passes[2].commands.find(
    (c) => c.sceneRole === "monorail-car" && c.car === 0,
  );
  const car4 = buildFrame(fixture({ time: 4 })).passes[2].commands.find(
    (c) => c.sceneRole === "monorail-car" && c.car === 0,
  );
  assert.ok(car0 && car4, "the monorail cars exist");
  assert.ok(pathStartX(car0) < 0, "at t=0 the monorail is still off the left edge");
  const x4 = pathStartX(car4);
  assert.ok(x4 > 0 && x4 < 1280, `at t=4 the monorail is crossing the frame (x=${x4.toFixed(1)})`);
  assert.ok(x4 > pathStartX(car0), "the monorail moves right across the frame");

  const signAt = (time) => findCmd(buildFrame(fixture({ time })), "billboard-sign", "ring").cmd;
  assert.equal(signAt(0).alpha, 0.3, "the billboard sign stutters dim at the start of its cycle");
  assert.equal(signAt(0.5).alpha, 1, "the billboard sign is bright outside its stutter window");
  assert.equal(signAt(5).alpha, 0.3, "the billboard sign stutters again at the next 5 s cycle");
  assert.equal(signAt(5.5).alpha, 1, "and bright again after the stutter");
  const sign0 = signAt(0);
  assert.equal(sign0.stroke, THEME_BY_ID["neon-dusk"].shadow);
  assert.equal(sign0.width, 5);
  const board = findCmd(a, "billboard", "board").cmd;
  assert.equal(board.kind, "fill");
  assert.equal(board.fill, resolve("scene.neonNight"), "the billboard board is the night silhouette colour");
  const glow = commandsWithRole(a, "billboard-glow");
  assert.ok(glow.length >= 3, "the painted billboard glow is concentric discs");
  assert.equal(glow.every(({ pass }) => pass.index === 2), true, "the billboard is in the live middle layer");
  assert.equal(commandsWithRole(a, "neon-ring").length, 0, "the v1 floating ring is gone");

  const star0 = findCmd(a, "falling-star").cmd;
  const starHalf = findCmd(buildFrame(fixture({ time: 0.35 })), "falling-star").cmd;
  assert.notEqual(star0.path, starHalf.path, "the star falls between t=0 and t=0.35");
  const starLate = buildFrame(fixture({ time: 3.9 }));
  assert.equal(commandsWithRole(starLate, "falling-star").length, 0, "the star is gone outside its fall span");
});

test("B123.5 the scenery does NOT compete with the players: the fully-saturated pixels in the scenery do not outnumber the players' accents on a full frame", async () => {
  // Measured in a real browser on a 1280×720 full frame with a full 4v4
  // roster at a live moment (time 0.5 s): both frames are rendered through
  // the real renderer pipeline (one with the mobiles, one with the mobiles
  // removed) and the fully-saturated pixels (HSV saturation >= threshold,
  // value >= 0.6) are counted.
  const { report } = await runSharedProbe();
  const sat = report.saturation;
  assert.equal(sat.time, 0.5);
  const counts = sat.thresholds[String(SATURATION_THRESHOLD)];
  assert.ok(counts, `the probe measured the ${SATURATION_THRESHOLD} saturation threshold`);
  assert.ok(counts.accents > 0, `the players' accents carry fully-saturated pixels (${counts.accents})`);
  assert.ok(
    counts.sceneryVisible <= counts.accents,
    `the fully-saturated scenery pixels in the full frame (${counts.sceneryVisible}) must not outnumber the players' accents (${counts.accents})`,
  );
  assert.ok(
    counts.sceneryTotal <= counts.accents,
    `the scenery's fully-saturated pixels (${counts.sceneryTotal}) must not outnumber the players' accents (${counts.accents})`,
  );
  // The strongest threshold (0.6) also stays within the accents — the
  // neon ring's magenta stroke is the only saturated scenery, and the
  // windows are dimmed pastel.
  const strict = sat.thresholds["0.6"];
  assert.ok(
    strict.sceneryTotal <= strict.accents,
    `at HSV saturation 0.6 the scenery (${strict.sceneryTotal}) still stays behind the accents (${strict.accents})`,
  );
});

test("B123.6 the top-centre is not blocked by the front frame, and the star's fall is visible against the sky", async () => {
  const theme = THEME_BY_ID["neon-dusk"];
  const front = buildFrontStatic({ theme });
  // No solid front-frame shape (fire escape, lamp, landings — anything but
  // the four thin cables) enters the top-centre band x 280..1000, y 0..260.
  for (const cmd of front) {
    if (cmd.sceneRole === "front-cable") continue;
    const band = bandOf(cmd);
    const intersects =
      band.x0 < 1000 && band.x1 > 280 && band.y0 < 260 && band.y1 > 0;
    assert.equal(
      intersects,
      false,
      `front ${cmd.sceneRole}/${cmd.part ?? ""} must not block the top-centre`,
    );
  }
  const cables = front.filter((c) => c.sceneRole === "front-cable");
  assert.equal(cables.length, 4);
  for (const cable of cables) {
    assert.ok(cable.width <= 4, "the only front art over the top-centre is the thin cables");
    for (const sy of SAMPLE_Y) {
      const y = quadraticYAtX(cable, SAMPLE_X);
      assert.ok(
        Math.abs(y - sy) > cable.width / 2 + 2,
        `cable ${cable.cable} at x=400 is y=${y.toFixed(1)} — clear of sky sample y=${sy}`,
      );
    }
  }
  // The cables' coverage of the top-centre band is a small fraction: the
  // sky reads through.
  const bandArea = (1000 - 280) * 260;
  let cableArea = 0;
  for (let x = 280; x <= 1000; x += 10) {
    for (const cable of cables) {
      const slope =
        (quadraticYAtX(cable, x + 5) - quadraticYAtX(cable, x - 5)) / 10;
      cableArea += 10 * cable.width * Math.sqrt(1 + slope * slope);
    }
  }
  assert.ok(
    cableArea / bandArea < 0.1,
    `the top-centre is open: cables cover ${(100 * cableArea / bandArea).toFixed(1)}% < 10%`,
  );

  // The star's fall is in the sky: light against the dark sky, entirely
  // above the horizon (340) and above every far tower's top (>=300).
  const starHex = resolve("scene.neonStar");
  assert.ok(
    contrastRatio(starHex, theme.sky[0].color) >= 2.5,
    `the star reads against the sky at ${contrastRatio(starHex, theme.sky[0].color).toFixed(2)} >= 2.5`,
  );
  const towerTops = buildFar({ theme })
    .filter((c) => c.sceneRole === "tower")
    .map((c) => bandOf(c).y0);
  const minTowerTop = Math.min(...towerTops);
  assert.ok(minTowerTop >= 300, `far towers start at y>=300 (min ${minTowerTop.toFixed(1)})`);
  for (const time of [0, 0.2, 0.4, 0.6]) {
    const star = findCmd(buildFrame(fixture({ time })), "falling-star");
    assert.ok(star, `the star is falling at t=${time}`);
    const band = bandOf(star.cmd);
    assert.ok(band.y1 < minTowerTop, `the star at t=${time} stays above every far tower`);
    assert.ok(band.y1 < 340, "the star stays above the horizon");
    assert.equal(star.cmd.stroke, starHex);
  }
  // In the real browser, the star's stroke renders visible light pixels
  // against the sky at the sampled live moment (time 0.5 s).
  const { report } = await runSharedProbe();
  const star = report.saturation.star;
  assert.ok(star, "the probe's full frame carries the falling star");
  assert.ok(star.litPixels >= 3, `the star rendered ${star.litPixels} lit pixels against the sky`);
  assert.ok(star.contrast >= 2.5, `the rendered star contrast ${star.contrast.toFixed(2)} >= 2.5`);
});

test("B123.7 the props belong to columns and vanish when carved; the scenery is never solid", () => {
  assert.equal(neonDusk.solid, false);
  assert.equal(neonDusk.props.length, 21);
  for (const prop of neonDusk.props) {
    assert.equal(prop.shape, "aerial", "the mock's i%6 == 0 props are aerials");
    assert.equal((prop.column - 2) % 6, 0, "on the mock-up's i%6 == 0 grid");
  }
  for (const prop of neonDusk.props) {
    assert.ok(PROP_SHAPES[prop.shape], `${prop.shape} is a known prop shape`);
    assert.equal(PROP_SHAPES[prop.shape].fill, "fill.near");
  }
  const terrain = createTerrainForMap("skyline");
  const placed = placeProps(neonDusk.props, terrain.heights);
  assert.equal(placed.length, neonDusk.props.length);
  for (const prop of placed) assert.equal(prop.solid, false);
  const before = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  assert.equal(commandsWithRole(before, "surface-prop").length, 21);
  for (const { cmd } of commandsWithRole(before, "surface-prop")) {
    assert.equal(cmd.solid, false);
    assert.equal(cmd.gameplay, false);
    assert.equal(cmd.kind, "fill");
    assert.equal(cmd.fill, resolve("fill.near"));
  }
  const col = placed[0].column;
  carveCrater(terrain, { col, row: terrain.heights[col] }, 0, 1207);
  assert.ok(!activeSurfaceProps(placed, terrain.heights).some((p) => p.column === col));
  const after = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  const remaining = commandsWithRole(after, "surface-prop");
  assert.equal(remaining.length, 20, "the carved prop vanished");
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
  const render = buildRenderState({ mapId: "skyline" });
  assert.ok(Array.isArray(render.surfaceProps) && render.surfaceProps.length === 21);
});

test("B123.8 Reduce motion stops the level's loops; shots still fly and the front frame still fades", () => {
  const reducedAt5 = buildFrame(fixture({ time: 5, reduceMotion: true }));
  const reducedAt0 = buildFrame(fixture({ time: 0, reduceMotion: true }));
  assert.deepEqual(reducedAt5, reducedAt0, "Reduce motion freezes every neon-dusk loop");
  const moving = buildFrame(fixture({ time: 0.5 }));
  assert.notDeepEqual(windowIds(reducedAt5), windowIds(moving), "without Reduce motion the windows switch");
  assert.notEqual(
    findCmd(reducedAt5, "monorail-car").cmd.path,
    findCmd(moving, "monorail-car").cmd.path,
    "without Reduce motion the monorail crosses",
  );
  assert.notEqual(
    findCmd(reducedAt5, "billboard-sign", "ring").cmd.alpha,
    findCmd(moving, "billboard-sign", "ring").cmd.alpha,
    "without Reduce motion the billboard sign stutters",
  );
  assert.notEqual(
    findCmd(reducedAt5, "falling-star").cmd.path,
    findCmd(moving, "falling-star").cmd.path,
    "without Reduce motion the star falls",
  );
  assert.notEqual(
    findCmd(reducedAt5, "mote").cmd.path,
    findCmd(moving, "mote").cmd.path,
    "without Reduce motion the air motes drift",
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

test("B123.9 real browser: the live Neon dusk scene runs its timings on Skyline and writes the 1280×720 capture beside the mock-up", async () => {
  const { report, shotPath, sidePath } = await runSharedProbe();
  assert.deepEqual(report.errors.console_errors, [], "zero console errors");
  assert.deepEqual(report.errors.page_errors, [], "zero page errors");
  assert.equal(report.frameA.scene, "neon-dusk");
  assert.equal(report.frameA.theme, "neon-dusk");
  assert.equal(report.frameA.stage, "skyline");
  for (const role of ["window", "monorail-car", "monorail-light", "billboard", "billboard-sign", "billboard-glow", "sky-stripe", "sky-wash", "mote"]) {
    assert.ok(report.frameA.liveRoles.includes(role), `live layer has ${role}`);
  }
  assert.equal(report.moved.window, true, "the windows switched in the live frames");
  assert.equal(report.moved["monorail-car"], true, "the monorail moved in the live frames");
  assert.ok(
    report.frameA.ringAlpha === 0.3 || report.frameA.ringAlpha === 1,
    `the billboard sign carries its stutter alpha (${report.frameA.ringAlpha})`,
  );
  assert.equal(report.timings.windowSwitch, MOTION_TIMINGS.windowSwitch);
  assert.equal(report.timings.monorailCross, MOTION_TIMINGS.monorailCross);
  assert.equal(report.timings.neonRing, MOTION_TIMINGS.neonRing);
  assert.equal(report.timings.neonMotes, MOTION_TIMINGS.neonMotes);

  const shot = pngSize(shotPath);
  assert.equal(shot.width, 1280);
  assert.equal(shot.height, 720);
  assert.ok(shot.bytes > 10000);
  const side = pngSize(sidePath);
  assert.equal(side.width, 2560);
  assert.equal(side.height, 720);
  assert.ok(side.bytes > 20000);

  // The committed evidence: the 1280×720 capture and the 2560×720
  // side-by-side beside the designer's mock-up (level-6.png).
  assert.ok(existsSync(SCREENSHOT), "docs/playtest/b123-neon-dusk.png is committed");
  const committed = pngSize(SCREENSHOT);
  assert.equal(committed.width, 1280);
  assert.equal(committed.height, 720);
  assert.ok(committed.bytes > 10000);
  assert.ok(existsSync(SIDE_BY_SIDE), "docs/playtest/b123-vs-mockup.png is committed");
  const committedSide = pngSize(SIDE_BY_SIDE);
  assert.equal(committedSide.width, 2560);
  assert.equal(committedSide.height, 720);
  assert.ok(committedSide.bytes > 20000);
  const verdicts = readFileSync(VERDICTS, "utf8");
  assert.match(verdicts, /B123/);
  assert.match(verdicts, /Neon dusk/);
});
