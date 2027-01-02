// tests/b122-toxic-swamp-scene.test.mjs — B122: the Toxic swamp scene.
//
// 1 the scene is selected by the theme — over all eleven maps the scene id
//   equals the map's theme id (Deeproot and Ironshaft are the Toxic swamp
//   maps);
// 2 the level's data lives in its own module under art/src/scenes/, and the
//   renderer carries no hex literal for it (colours from theme/palette);
//   B90's sky-sample line (x=400 at y 20/100/180/260) stays clear sky;
// 3 the far and middle static layers bake through B104; the live layer runs
//   at the named timings in art/src/ui/motion.js;
// 4 the lantern pods bob and glow, the pipe drips and the gas bubbles rise
//   between two moments;
// 5 the fog stays BEHIND the terrain: its bands are drawn in the middle
//   layer before the playfield and a mobile's pixels are never covered by
//   a fog pixel; the fog drifts in THREE bands at three depths;
// 6 the front frame is the twisted roots and reeds down both sides with the
//   top centre open, and nothing else;
// 7 props belong to columns and vanish when carved; scenery never solid;
// 8 Reduce motion stops the level's loops; shots still fly and the front
//   frame still fades;
// 9 a committed 1280×720 live capture beside the designer's mock-up
//   (level-5) with the verdict in docs/playtest/screenshot-verdicts.md,
//   read by a real headless-Chromium probe.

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
import { stepProjectile } from "../shared/ballistics.js";
import { THEMES, THEME_BY_ID, themeFor } from "../art/src/themes/index.js";
import { resolve } from "../art/src/palette.js";
import { MOTION_TIMINGS } from "../art/src/ui/motion.js";
import { createHostServer } from "../server/server.js";
import { sceneFor } from "../art/src/scenes/index.js";
import toxicSwamp, {
  buildFar,
  buildLive,
  buildMidStatic,
  buildFrontStatic,
  buildFrontLive,
} from "../art/src/scenes/toxic-swamp.js";
import {
  PROP_SHAPES,
  activeSurfaceProps,
  placeProps,
} from "../art/src/scenes/props.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b122_probe.py");
const SCREENSHOT = join(ROOT, "docs", "playtest", "b122-toxic-swamp.png");
const SIDE_BY_SIDE = join(ROOT, "docs", "playtest", "b122-vs-mockup.png");
const VERDICTS = join(ROOT, "docs", "playtest", "screenshot-verdicts.md");

const SAMPLE_X = 400;
const SAMPLE_Y = [20, 100, 180, 260];

const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

function fixture(overrides = {}) {
  return {
    camera: { x: 0, y: 0 },
    progress: 0,
    weather: 0,
    time: 0,
    theme: THEME_BY_ID["toxic-swamp"],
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

function pngSize(path) {
  const buf = readFileSync(path);
  assert.ok(buf.length > 24, `${path}: non-empty PNG`);
  assert.equal(buf.toString("ascii", 1, 4), "PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bytes: buf.length };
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
      reject(new Error(`b122 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B122.1 the scene is selected by the theme — over all eleven maps the scene id equals the map's theme id", () => {
  const swampMaps = MAPS.filter((map) => map.theme === "toxic-swamp");
  assert.deepEqual(
    swampMaps.map((m) => m.id).sort(),
    ["deeproot"],
    "Toxic swamp: Deeproot only after B148 (Ironshaft is Iron headframe)",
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
    if (map.theme === "toxic-swamp") {
      assert.equal(frame.scene, "toxic-swamp");
    } else {
      assert.notEqual(frame.scene, "toxic-swamp", `${map.id} paints another scene`);
    }
  }
  assert.deepEqual([...THEMES].map((t) => t.id).sort(), [
    "glacier", "iron-headframe", "lava-cavern", "moonlit-jungle", "neon-dusk",
    "rosewreck-shore", "starfall-crater", "sunset-dock", "terracotta-noon",
    "toxic-swamp", "windmill-meadow",
  ]);
});

test("B122.2 the level's data lives in art/src/scenes/toxic-swamp.js (no hex literal) and the renderer draws what it says", () => {
  assert.equal(toxicSwamp.id, "toxic-swamp");
  for (const fn of [buildFar, buildMidStatic, buildLive, buildFrontStatic, buildFrontLive]) {
    assert.equal(typeof fn, "function");
    assert.equal(typeof toxicSwamp[fn.name], "function");
  }
  const sceneSrc = read("art/src/scenes/toxic-swamp.js");
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(sceneSrc), false, "the scene carries no hex literal");
  assert.match(sceneSrc, /from "\.\.\/palette\.js"/, "colours resolve from the palette");
  assert.match(sceneSrc, /MOTION_TIMINGS/, "timings come from motion.js");
  const rendererSrc = read("client/render/canvas2d.js");
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(rendererSrc), false, "the renderer carries no hex literal");
  for (const word of ["swamp", "mango", "pipe", "fog", "reed"]) {
    assert.equal(rendererSrc.includes(word), false, `the renderer does not hard-code the scene's ${word}`);
  }
  // The renderer's only "lantern" reference is the generic scene-frame
  // comment — never the scene's own lantern art.
  const lanternLines = rendererSrc.split("\n").filter((l) => l.includes("lantern"));
  assert.equal(lanternLines.length, 1);
  assert.match(lanternLines[0], /^\s*\/\//);
  assert.match(rendererSrc, /sceneWithArt/, "the renderer delegates to the scene's builders");

  const theme = THEME_BY_ID["toxic-swamp"];
  const far = buildFar({ theme });
  assert.equal(far.filter((c) => c.sceneRole === "hills").length, 1, "the ridge");
  assert.equal(far.filter((c) => c.sceneRole === "drowned-trunk").length, 16, "the drowned trunks");
  assert.equal(far.filter((c) => c.sceneRole === "sun-halo").length, 10, "the painted sun halo");
  const mid = buildMidStatic({ theme });
  assert.equal(mid.filter((c) => c.sceneRole === "mangrove").length, 2, "two lantern mangroves");
  assert.equal(mid.filter((c) => c.sceneRole === "mangrove-root").length, 14, "seven root legs each");
  assert.equal(mid.filter((c) => c.sceneRole === "mangrove-bough").length, 2, "the boughs");
  assert.equal(mid.filter((c) => c.sceneRole === "pipe-tank").length, 1, "the stilted tank");
  assert.equal(mid.filter((c) => c.sceneRole === "pipe-tank-roof").length, 1, "the tank roof");
  assert.equal(mid.filter((c) => c.sceneRole === "pipe-tank-leg").length, 3, "three tank legs");
  assert.equal(mid.filter((c) => c.sceneRole === "pipe-tank-band").length, 2, "two tank bands");
  assert.equal(mid.filter((c) => c.sceneRole === "pipe-body").length, 1, "the pipe body");
  assert.equal(mid.filter((c) => c.sceneRole === "pipe-support").length, 2, "two pipe supports");
  assert.equal(mid.filter((c) => c.sceneRole === "canopy").length, 29, "the canopy dots");
  const live = buildLive({ motionTime: 0, theme });
  assert.equal(live.filter((c) => c.sceneRole === "acid-stream").length, 1, "the acid stream");
  assert.equal(live.filter((c) => c.sceneRole === "lantern").length, 3, "three lantern pods");
  assert.equal(live.filter((c) => c.sceneRole === "lantern-cord").length, 3, "three lantern cords");
  assert.equal(live.filter((c) => c.sceneRole === "lantern-core").length, 3, "three lantern cores");
  assert.equal(new Set(live.filter((c) => c.sceneRole === "fog-band").map((c) => c.fog)).size, 27, "twenty-seven fog glows");
  const front = buildFrontStatic({ theme });
  assert.equal(front.filter((c) => c.sceneRole === "front-mass").length, 2, "the side masses");
  assert.equal(front.filter((c) => c.sceneRole === "front-branch").length, 4, "the branch hooks");
  assert.equal(front.filter((c) => c.sceneRole === "front-root").length, 6, "the root hooks");
  assert.equal(front.filter((c) => c.sceneRole === "front-reed").length, 20, "the reeds down both sides");
  // The top centre stays open in the front frame (the canopy covers the
  // top row of the middle layer in the revised mock).
  assertSampleClear(front, "front");

  const frame = buildFrame(fixture());
  assert.ok(commandsWithRole(frame, "hills").length >= 1);
  assert.ok(commandsWithRole(frame, "lantern").length >= 1);
  assert.ok(commandsWithRole(frame, "front-reed").length > 0);
});

test("B122.3 the far and middle static layers bake through B104; the live layer runs at the named motion timings", () => {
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
    "hills", "drowned-trunk", "mangrove", "mangrove-root", "mangrove-bough",
    "pipe-tank", "pipe-tank-roof", "pipe-tank-leg", "pipe-tank-band",
    "pipe-body", "pipe-support", "canopy",
  ]) {
    for (const { pass, cmd } of commandsWithRole(frame, role)) {
      assert.equal(pass.index, role === "hills" || role === "drowned-trunk" ? 1 : 2);
      assert.equal(Boolean(cmd.live), false, `the far/mid ${role} is static (baked)`);
    }
  }
  for (const { pass, cmd } of commandsWithRole(frame, "front-reed")) {
    assert.equal(pass.index, 4);
    assert.equal(Boolean(cmd.live), false, "the front reed is in the baked front frame");
  }

  const expectedTimings = {
    "acid-stream": ["pipeDrip", MOTION_TIMINGS.pipeDrip],
    "pool-glow": ["pipeDrip", MOTION_TIMINGS.pipeDrip],
    "lantern-cord": ["lanternBob", MOTION_TIMINGS.lanternBob],
    lantern: ["lanternBob", MOTION_TIMINGS.lanternBob],
    "lantern-core": ["lanternBob", MOTION_TIMINGS.lanternBob],
    "lantern-glow": ["lanternBob", MOTION_TIMINGS.lanternBob],
    "fog-band": ["fogDriftFar", MOTION_TIMINGS.fogDriftFar],
    mote: ["moteDrift", MOTION_TIMINGS.moteDrift],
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
  const fog = commandsWithRole(frame, "fog-band");
  assert.equal(new Set(fog.map(({ cmd }) => cmd.fog)).size, 27, "the fog drifts as 27 painted glows");
  const loops = new Set(fog.map(({ cmd }) => cmd.motion.loop));
  assert.deepEqual([...loops], ["fogDriftFar"], "the fog runs on its named drift timing");
  for (const { cmd } of fog) {
    assert.equal(cmd.live, true, "fog-band is live");
    assert.equal(cmd.motion.duration, MOTION_TIMINGS[cmd.motion.loop]);
  }
  assert.equal(MOTION_TIMINGS.lanternBob, 6.28);
  assert.equal(MOTION_TIMINGS.lanternGlow, 3.14);
  assert.equal(MOTION_TIMINGS.pipeDrip, 1.25);
  assert.equal(MOTION_TIMINGS.fogDriftFar, 141.67);
  assert.equal(MOTION_TIMINGS.fogDriftMid, 80.95);
  assert.equal(MOTION_TIMINGS.fogDriftNear, 56.67);
  assert.equal(MOTION_TIMINGS.bubbleRise, 4);
  assert.equal(MOTION_TIMINGS.moteDrift, 20);
  const sceneSrc = read("art/src/scenes/toxic-swamp.js");
  assert.doesNotMatch(sceneSrc, /duration:\s*\d/, "the scene invents no duration literal");
});

test("B122.4 the lantern pods bob and glow, the pipe pours and the fog drifts between moments", () => {
  const a = buildFrame(fixture({ time: 0 }));
  const b = buildFrame(fixture({ time: 1 }));
  const podA = findCmd(a, "lantern");
  const podB = findCmd(b, "lantern");
  assert.ok(podA && podB, "the lantern pod exists at both moments");
  assert.notEqual(podA.cmd.path, podB.cmd.path, "the lantern pod bobbed");
  const cordA = findCmd(a, "lantern-cord");
  const cordB = findCmd(b, "lantern-cord");
  assert.ok(cordA && cordB, "the lantern cord exists at both moments");
  assert.notEqual(cordA.cmd.path, cordB.cmd.path, "the lantern cord swung with the pod");
  const glowA = findCmd(a, "lantern-glow");
  const glowB = findCmd(b, "lantern-glow");
  assert.ok(glowA && glowB, "the lantern glow exists at both moments");
  assert.notEqual(glowA.cmd.path, glowB.cmd.path, "the lantern glow follows the pod");
  assert.ok(glowA.cmd.fill === THEME_BY_ID["toxic-swamp"].shadow, "the glow is the acid shadow");
  const fogA = findCmd(a, "fog-band");
  const fogB = findCmd(b, "fog-band");
  assert.ok(fogA && fogB, "the fog band exists at both moments");
  assert.notEqual(fogA.cmd.path, fogB.cmd.path, "the fog drifted");
});

test("B122.5 the fog stays BEHIND the terrain: drawn before the playfield, never over a mobile", () => {
  const frame = buildFrame(
    fixture({ mobiles: [{ id: "m1", typeId: 0, x: 640, y: 400 }] }),
  );
  const fog = commandsWithRole(frame, "fog-band");
  assert.ok(fog.length >= 1, "the fog bands exist");
  for (const { pass } of fog) {
    assert.equal(pass.index, 2, "the fog bands are in the middle layer");
  }
  for (const pass of frame.passes) {
    if (pass.index >= 3) {
      for (const cmd of pass.commands) {
        assert.notEqual(cmd.sceneRole, "fog-band", "no fog pixel is drawn over the playfield");
      }
    }
  }
  const mobilePasses = frame.passes.filter((p) =>
    p.commands.some((c) => c.sceneRole.startsWith("mobile")),
  );
  assert.ok(mobilePasses.length >= 1, "the mobiles are drawn");
  for (const pass of mobilePasses) {
    assert.equal(pass.index, 3, "the mobiles are drawn on the playfield pass");
  }
  const fogPassIndex = Math.min(...fog.map(({ pass }) => pass.index));
  const mobilePassIndex = Math.min(...mobilePasses.map((p) => p.index));
  assert.ok(
    fogPassIndex < mobilePassIndex,
    `the fog (pass ${fogPassIndex}) is drawn before the mobiles (pass ${mobilePassIndex})`,
  );
  // Three bands at three depths on one named drift loop.
  const rows = new Set(fog.map(({ cmd }) => cmd.fogRow));
  assert.deepEqual([...rows].sort(), [540, 590, 640], "the fog drifts at three depths");
  const loops = new Set(fog.map(({ cmd }) => cmd.motion.loop));
  assert.equal(loops.size, 1, "one named drift loop");
});

test("B122.6 the front frame is the twisted roots and reeds down both sides with the top centre open — nothing else", () => {
  const frame = buildFrame(fixture());
  const front = frame.passes[4];
  assert.equal(front.index, 4);
  const roles = new Set(front.commands.map((c) => c.sceneRole));
  assert.equal(roles.size, 4, "the front frame is the roots/reeds frame and nothing else");
  for (const role of ["front-mass", "front-branch", "front-root", "front-reed"]) {
    assert.ok(roles.has(role), `the front frame carries ${role}`);
  }
  for (const cmd of front.commands) {
    assert.equal(Boolean(cmd.live), false, "the front frame is static (baked)");
    assert.equal(cmd.solid, false);
    assert.equal(cmd.gameplay, false);
  }
  // The side masses close the corners from the top edge; the top centre
  // (x=400) is left open — no command's band contains the sample line.
  assertSampleClear(front.commands, "front");
  const masses = front.commands.filter((c) => c.sceneRole === "front-mass");
  assert.equal(masses.length, 2);
  assert.ok(masses.some((c) => c.path.includes("-240")), "the left mass closes the left corner");
  assert.ok(masses.some((c) => c.path.includes("1520")), "the right mass closes the right corner");
});

test("B122.7 the props belong to columns and vanish when carved; the scenery is never solid", () => {
  assert.equal(toxicSwamp.solid, false);
  assert.equal(toxicSwamp.props.length, 32);
  for (const prop of toxicSwamp.props) {
    assert.ok(["swamp-reed", "swamp-reed-head"].includes(prop.shape), `${prop.id} shape`);
    assert.equal(prop.column % 4, 0, "the mock-up's i%4 == 0 grid");
    assert.equal(prop.shape, prop.column % 8 === 0 ? "swamp-reed-head" : "swamp-reed");
    assert.ok(PROP_SHAPES[prop.shape], `${prop.shape} is a known prop shape`);
    assert.equal(PROP_SHAPES[prop.shape].fill, "fill.near");
  }
  const terrain = createTerrainForMap("deeproot");
  const placed = placeProps(toxicSwamp.props, terrain.heights);
  assert.equal(placed.length, toxicSwamp.props.length);
  for (const prop of placed) assert.equal(prop.solid, false);
  const before = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  assert.equal(commandsWithRole(before, "surface-prop").length, 32);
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
  assert.equal(remaining.length, 31, "the carved prop vanished");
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
  const render = buildRenderState({ mapId: "deeproot" });
  assert.ok(Array.isArray(render.surfaceProps) && render.surfaceProps.length === 32);
});

test("B122.8 Reduce motion stops the level's loops; shots still fly and the front frame still fades", () => {
  const reducedAt5 = buildFrame(fixture({ time: 5, reduceMotion: true }));
  const reducedAt0 = buildFrame(fixture({ time: 0, reduceMotion: true }));
  assert.deepEqual(reducedAt5, reducedAt0, "Reduce motion freezes every toxic-swamp loop");
  // 5.5 s: a quarter of the drip cycle past the reduced frame's phase
  // (5 s is exactly four drip periods, the same phase as 0).
  const moving = buildFrame(fixture({ time: 5.5 }));
  for (const role of ["lantern", "lantern-cord", "lantern-glow", "fog-band"]) {
    assert.notEqual(
      findCmd(reducedAt5, role).cmd.path,
      findCmd(moving, role).cmd.path,
      `without Reduce motion the ${role} moves`,
    );
  }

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

test("B122.9 real browser: the live Toxic swamp scene runs its timings on Deeproot and writes the 1280×720 capture beside the mock-up", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  const tmp = mkdtempSync(join(tmpdir(), "b122-"));
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}&anim=1`;
    const shotPath = join(tmp, "toxic-swamp.png");
    const sidePath = join(tmp, "side.png");
    const probe = await runProbe([PROBE, url, shotPath, sidePath], 120000);
    assert.equal(
      probe.status,
      0,
      `b122 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    assert.deepEqual(report.errors.console_errors, [], "zero console errors");
    assert.deepEqual(report.errors.page_errors, [], "zero page errors");
    assert.equal(report.frameA.scene, "toxic-swamp");
    assert.equal(report.frameA.theme, "toxic-swamp");
    assert.equal(report.frameA.stage, "deeproot");
    for (const role of ["lantern", "lantern-glow", "acid-stream", "fog-band", "mote"]) {
      assert.ok(report.frameA.liveRoles.includes(role), `live layer has ${role}`);
    }
    assert.equal(report.moved.lantern, true, "the lantern pods bobbed in the live frame");
    assert.equal(report.moved["lantern-cord"], true, "the lantern cords swung in the live frame");
    assert.equal(report.moved["fog-band"], true, "the fog drifted in the live frame");
    assert.equal(report.timings.lanternBob, MOTION_TIMINGS.lanternBob);
    assert.equal(report.timings.pipeDrip, MOTION_TIMINGS.pipeDrip);
    assert.equal(report.timings.fogDriftFar, MOTION_TIMINGS.fogDriftFar);
    assert.equal(report.timings.moteDrift, MOTION_TIMINGS.moteDrift);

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
    assert.ok(existsSync(SCREENSHOT), "docs/playtest/b122-toxic-swamp.png is committed");
    const committed = pngSize(SCREENSHOT);
    assert.equal(committed.width, 1280);
    assert.equal(committed.height, 720);
    assert.ok(committed.bytes > 10000);
    assert.ok(existsSync(SIDE_BY_SIDE), "docs/playtest/b122-vs-mockup.png is committed");
    const committedSide = pngSize(SIDE_BY_SIDE);
    assert.equal(committedSide.width, 2560);
    assert.equal(committedSide.height, 720);
    assert.ok(committedSide.bytes > 20000);
    const verdicts = readFileSync(VERDICTS, "utf8");
    assert.match(verdicts, /B122/);
    assert.match(verdicts, /Toxic swamp/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});