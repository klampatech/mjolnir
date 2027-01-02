// tests/b119-moonlit-jungle-scene.test.mjs — B119: the Moonlit jungle scene.
//
// 1 the scene is selected by the theme — over all eleven maps the scene id
//   equals the map's theme id (Hollow is the only Moonlit jungle map after
//   B148's swap);
// 2 the level's data lives in its own module under art/src/scenes/, and the
//   renderer carries no hex literal for it (colours from theme/palette);
// 3 the far and middle static layers bake through B104; the live layer runs
//   at the named timings in art/src/ui/motion.js;
// 4 the idol's eyes wake and dim and the pair of eyes blinks — the live
//   layer moves between moments;
// 5 the fireflies stay ABOVE the ground line and BELOW shot brightness;
// 6 the fern fronds frame all four corners and nothing else;
// 7 props belong to columns and vanish when carved; scenery is never solid;
// 8 Reduce motion stops the level's loops; shots still fly and the front
//   frame still fades;
// 9 a committed 1280×720 live capture beside the designer's mock-up, with
//   the verdict in docs/playtest/screenshot-verdicts.md;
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
import moonlitJungle, {
  buildFar,
  buildLive,
  buildMidStatic,
  buildFrontStatic,
  buildFrontLive,
} from "../art/src/scenes/moonlit-jungle.js";
import {
  PROP_SHAPES,
  activeSurfaceProps,
  placeProps,
} from "../art/src/scenes/props.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b119_probe.py");
const SCREENSHOT = join(ROOT, "docs", "playtest", "b119-moonlit-jungle.png");
const SIDE_BY_SIDE = join(ROOT, "docs", "playtest", "b119-vs-mockup.png");
const VERDICTS = join(ROOT, "docs", "playtest", "screenshot-verdicts.md");

const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

function fixture(overrides = {}) {
  return {
    camera: { x: 0, y: 0 },
    progress: 0,
    weather: 0,
    time: 0,
    theme: THEME_BY_ID["moonlit-jungle"],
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
      reject(new Error(`b119 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B119.1 the scene is selected by the theme — over all eleven maps the scene id equals the map's theme id", () => {
  const jungleMaps = MAPS.filter((map) => map.theme === "moonlit-jungle");
  assert.deepEqual(
    jungleMaps.map((m) => m.id).sort(),
    ["hollow"],
    "Moonlit jungle: only Hollow (B148 swap)",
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
    if (map.theme === "moonlit-jungle") {
      assert.equal(frame.scene, "moonlit-jungle");
    } else {
      assert.notEqual(frame.scene, "moonlit-jungle", `${map.id} paints another scene`);
    }
  }
  assert.deepEqual([...THEMES].map((t) => t.id).sort(), [
    "glacier", "iron-headframe", "lava-cavern", "moonlit-jungle", "neon-dusk",
    "rosewreck-shore", "starfall-crater", "sunset-dock", "terracotta-noon",
    "toxic-swamp", "windmill-meadow",
  ]);
});

test("B119.2 the level's data lives in art/src/scenes/moonlit-jungle.js (no hex literal) and the renderer draws what it says", () => {
  assert.equal(moonlitJungle.id, "moonlit-jungle");
  for (const fn of [buildFar, buildMidStatic, buildLive, buildFrontStatic, buildFrontLive]) {
    assert.equal(typeof fn, "function");
    assert.equal(typeof moonlitJungle[fn.name], "function");
  }
  const sceneSrc = read("art/src/scenes/moonlit-jungle.js");
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(sceneSrc), false, "the scene carries no hex literal");
  assert.match(sceneSrc, /from "\.\.\/palette\.js"/, "colours resolve from the palette");
  assert.match(sceneSrc, /MOTION_TIMINGS/, "timings come from motion.js");
  const rendererSrc = read("client/render/canvas2d.js");
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(rendererSrc), false, "the renderer carries no hex literal");
  for (const word of ["moonlit", "jungle", "idol", "fern", "vine", "blink"]) {
    assert.equal(rendererSrc.includes(word), false, `the renderer does not hard-code the scene's ${word}`);
  }
  assert.match(rendererSrc, /sceneWithArt/, "the renderer delegates to the scene's builders");

  const theme = THEME_BY_ID["moonlit-jungle"];
  const far = buildFar({ theme });
  const hills = far.find((c) => c.sceneRole === "hills");
  assert.equal(hills.fill, theme.hills, "the ridge is the theme's hills colour (B90)");
  assert.equal(far.filter((c) => c.sceneRole === "tree-crowns").length, 20, "the crown band is twenty crowns");
  assert.equal(far.filter((c) => c.sceneRole === "sun-halo").length, 10, "the painted sky halo is concentric discs");
  assert.equal(far.filter((c) => c.sceneRole === "jungle-backdrop").length, 1, "the level's deep-teal backdrop");
  const mid = buildMidStatic({ theme });
  assert.equal(mid.filter((c) => c.sceneRole === "jungle-trunk" && c.trunk === "body").length, 3, "three rooted trunks");
  assert.equal(mid.filter((c) => c.sceneRole === "jungle-trunk" && c.trunk === "branch").length, 6, "two branches each");
  assert.equal(mid.filter((c) => c.sceneRole === "canopy-leaves").length, 43, "the revised canopy band");
  assert.equal(mid.filter((c) => c.sceneRole === "temple-step").length, 3, "three temple steps");
  assert.equal(mid.filter((c) => c.sceneRole === "stone-idol" && c.idol === "body").length, 1, "the carved head");
  assert.equal(mid.filter((c) => c.sceneRole === "undergrowth" && c.under === "fleck").length, 20, "twenty moss flecks");
  assert.equal(mid.filter((c) => c.sceneRole === "undergrowth" && c.under === "vine").length, 2, "two cheek vines");
  const front = buildFrontStatic({ theme });
  assert.equal(front.filter((c) => c.sceneRole === "fern-frond" && c.part === "stem").length, 6, "six fern fronds");
  assert.equal(front.every((c) => c.sceneRole === "fern-frond"), true, "the front frame is ferns and nothing else");

  const frame = buildFrame(fixture());
  assert.ok(commandsWithRole(frame, "hills").length >= 1);
  assert.ok(commandsWithRole(frame, "tree-crowns").length >= 20);
  assert.ok(commandsWithRole(frame, "jungle-trunk").length >= 6);
  assert.ok(commandsWithRole(frame, "fern-frond").length >= 6);
});

test("B119.3 the far and middle static layers bake through B104; the live layer runs at the named motion timings", () => {
  const frame = buildFrame(fixture());
  assert.deepEqual(
    frame.passes.slice(1).filter((p) => p.bake).map((p) => [p.index, p.bake.role, p.bake.divisor]),
    [
      [1, "far", 3],
      [2, "mid", 2],
      [4, "front", 3],
    ],
  );
  for (const role of ["hills", "tree-crowns"]) {
    for (const { pass, cmd } of commandsWithRole(frame, role)) {
      assert.equal(pass.index, 1);
      assert.equal(Boolean(cmd.live), false, `the far ${role} is static (baked)`);
    }
  }
  for (const role of ["jungle-trunk", "canopy-leaves", "temple-step", "stone-idol", "undergrowth"]) {
    for (const { pass, cmd } of commandsWithRole(frame, role)) {
      assert.equal(pass.index, 2);
      assert.equal(Boolean(cmd.live), false, `${role} is in the baked middle static part`);
    }
  }
  for (const { pass, cmd } of commandsWithRole(frame, "fern-frond")) {
    assert.equal(pass.index, 4);
    assert.equal(Boolean(cmd.live), false, "fern-frond is in the baked front frame");
  }

  const expectedTimings = {
    "idol-eyes": ["idolGlow", MOTION_TIMINGS.idolGlow],
    vine: ["vineSway", MOTION_TIMINGS.vineSway],
    "brush-eyes": ["eyeBlink", MOTION_TIMINGS.eyeBlink],
    firefly: ["fireflyPulse", MOTION_TIMINGS.fireflyPulse],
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
  assert.equal(MOTION_TIMINGS.idolGlow, 8.98);
  assert.equal(MOTION_TIMINGS.vineSway, 7.85);
  assert.equal(MOTION_TIMINGS.eyeBlink, 7);
  assert.equal(MOTION_TIMINGS.eyeBlinkOpen, 5.5);
  assert.equal(MOTION_TIMINGS.fireflyPulse, 4.19);
  assert.equal(MOTION_TIMINGS.fireflyDriftX, 15.71);
  assert.equal(MOTION_TIMINGS.fireflyDriftY, 10.47);
  const sceneSrc = read("art/src/scenes/moonlit-jungle.js");
  assert.doesNotMatch(sceneSrc, /duration:\s*\d/, "the scene invents no duration literal");
});

test("B119.4 the idol's eyes wake and dim and the pair blinks — the live layer moves between moments", () => {
  const a = buildFrame(fixture({ time: 0 }));
  const b = buildFrame(fixture({ time: 1 }));
  const glowA = findCmd(a, "idol-eyes", "glow");
  const glowB = findCmd(b, "idol-eyes", "glow");
  assert.ok(glowA && glowB, "the idol glow exists at both moments");
  assert.notEqual(glowA.cmd.alpha, glowB.cmd.alpha, "the idol glow pulses");
  const vineA = findCmd(a, "vine");
  const vineB = findCmd(b, "vine");
  assert.ok(vineA && vineB);
  assert.notEqual(vineA.cmd.path, vineB.cmd.path, "the vine swayed");
  const flyA = findCmd(a, "firefly", "glow");
  const flyB = findCmd(b, "firefly", "glow");
  assert.ok(flyA && flyB);
  assert.notEqual(flyA.cmd.alpha, flyB.cmd.alpha, "the firefly pulse moved");
  // The blink: open at t=0 (0 % 7 < 5.5), shut at t=6 (6 % 7 >= 5.5).
  const open = findCmd(buildFrame(fixture({ time: 0 })), "brush-eyes");
  const shut = findCmd(buildFrame(fixture({ time: 6 })), "brush-eyes");
  assert.ok(open && shut, "the brush eyes exist at both moments");
  assert.equal(open.cmd.alpha, 0.9, "the eyes are open at t=0");
  assert.equal(shut.cmd.alpha, 0, "the eyes are shut at t=6");

  // The live layer's shape: 8 idol-eye commands (2 eyes x 3 painted glow
  // discs + bar), 2 brush eyes, 11 vines, 68 firefly commands (34 glows +
  // 34 cores), plus the 8 painted live sun-halo discs.
  const frame = buildFrame(fixture());
  assert.equal(commandsWithRole(frame, "idol-eyes").length, 8);
  assert.equal(commandsWithRole(frame, "brush-eyes").length, 2);
  assert.equal(commandsWithRole(frame, "vine").length, 11);
  assert.equal(commandsWithRole(frame, "firefly").length, 68);
});

test("B119.5 the fireflies stay ABOVE the ground line and BELOW shot brightness", () => {
  const terrain = createTerrainForMap("hollow");
  const surfaceMin = Math.min(...terrain.heights) * 10;
  assert.equal(surfaceMin, 350, "the ground line of Hollow");
  const frame = buildFrame(
    fixture({
      terrain: { heights: [...terrain.heights] },
      projectiles: [{ id: "p", typeId: 0, x: 500, y: 200, seconds: 0.4 }],
    }),
  );
  // The shot light: the shell body at full alpha — the brightest pixel
  // the shot paints.
  const shot = findCmd(frame, "projectile");
  assert.ok(shot, "the shot light exists");
  const shotLum = lum(shot.cmd.fill);
  assert.ok(shotLum > 0.2, `the shot light luma ${shotLum.toFixed(3)}`);

  const flies = commandsWithRole(frame, "firefly");
  assert.equal(flies.length, 68);
  let maxFlyLum = 0;
  for (const { cmd } of flies) {
    // dotPath(cx, cy, r): the centre y sits at tokens 1, 8 and 15.
    const nums = cmd.path.match(/-?\d+(?:\.\d+)?/g);
    assert.equal(nums.length, 16);
    const ys = [nums[1], nums[8], nums[15]];
    for (const y of ys) {
      assert.ok(
        Number(y) < surfaceMin,
        `the firefly at y=${y} sits above the ground line (${surfaceMin})`,
      );
    }
    const eff = lum(cmd.fill) * (cmd.alpha ?? 1);
    maxFlyLum = Math.max(maxFlyLum, eff);
    assert.ok(
      eff <= shotLum,
      `the firefly pixel (luma ${eff.toFixed(3)}) is not brighter than the shot light (${shotLum.toFixed(3)})`,
    );
  }
  assert.ok(maxFlyLum > 0, "the fireflies paint something");
  assert.ok(
    maxFlyLum <= shotLum,
    `the brightest firefly pixel ${maxFlyLum.toFixed(3)} <= shot light ${shotLum.toFixed(3)}`,
  );
});

test("B119.6 the fern fronds frame all four corners and nothing else", () => {
  const frame = buildFrame(fixture());
  const front = frame.passes[4];
  assert.equal(front.index, 4);
  const roles = new Set(front.commands.map((c) => c.sceneRole));
  assert.deepEqual([...roles], ["fern-frond"], "the front frame is ferns and nothing else");
  for (const cmd of front.commands) {
    assert.equal(Boolean(cmd.live), false, "the ferns are static (baked)");
    assert.equal(cmd.solid, false);
    assert.equal(cmd.gameplay, false);
  }
  // The six frond stems anchor at the recipe's corner positions; the
  // anchors cover all four corners.
  const stems = front.commands.filter((c) => c.part === "stem");
  assert.equal(stems.length, 6);
  const anchors = stems.map((c) => c.path.match(/^M(-?[\d.]+) (-?[\d.]+)/)).map((m) => [Number(m[1]), Number(m[2])]);
  const covers = (left, bottom) =>
    anchors.some(([x, y]) => (left ? x < 0 : x > 1280) && (bottom ? y > 360 : y < 360));
  assert.ok(covers(true, true), "the bottom-left corner is framed");
  assert.ok(covers(false, true), "the bottom-right corner is framed");
  assert.ok(covers(true, false), "the top-left corner is framed");
  assert.ok(covers(false, false), "the top-right corner is framed");
});

test("B119.7 the props belong to columns and vanish when carved; the scenery is never solid", () => {
  assert.equal(moonlitJungle.solid, false);
  assert.equal(moonlitJungle.props.length, 42, "a tuft on every third column");
  assert.deepEqual(
    moonlitJungle.props.map((p) => p.column),
    Array.from({ length: 42 }, (_, i) => 2 + i * 3),
    "columns 2, 5, ... 125 (the mock-up's x = 25 mod 30)",
  );
  for (const prop of moonlitJungle.props) {
    assert.equal(prop.shape, "jungle-tuft", `${prop.id} shape`);
    assert.ok(PROP_SHAPES[prop.shape], `${prop.shape} is a known prop shape`);
    assert.equal(PROP_SHAPES[prop.shape].fill, "fill.near");
  }
  const terrain = createTerrainForMap("hollow");
  const placed = placeProps(moonlitJungle.props, terrain.heights);
  assert.equal(placed.length, moonlitJungle.props.length);
  for (const prop of placed) assert.equal(prop.solid, false);
  const before = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  assert.equal(commandsWithRole(before, "surface-prop").length, 42);
  for (const { cmd } of commandsWithRole(before, "surface-prop")) {
    assert.equal(cmd.solid, false);
    assert.equal(cmd.gameplay, false);
    assert.equal(cmd.kind, "fill");
    assert.equal(cmd.fill, resolve("fill.near"));
  }
  const col = placed[0].column;
  carveCrater(terrain, { col, row: terrain.heights[col] }, 1, 1193);
  assert.ok(!activeSurfaceProps(placed, terrain.heights).some((p) => p.column === col));
  const after = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  const remaining = commandsWithRole(after, "surface-prop");
  assert.equal(remaining.length, 41, "the carved prop vanished");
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
  const render = buildRenderState({ mapId: "hollow" });
  assert.ok(Array.isArray(render.surfaceProps) && render.surfaceProps.length === 42);
});

test("B119.8 Reduce motion stops the level's loops; shots still fly and the front frame still fades", () => {
  const reducedAt5 = buildFrame(fixture({ time: 5, reduceMotion: true }));
  const reducedAt0 = buildFrame(fixture({ time: 0, reduceMotion: true }));
  assert.deepEqual(reducedAt5, reducedAt0, "Reduce motion freezes every jungle loop");
  const moving = buildFrame(fixture({ time: 5 }));
  assert.notEqual(
    findCmd(reducedAt5, "idol-eyes", "glow").cmd.alpha,
    findCmd(moving, "idol-eyes", "glow").cmd.alpha,
    "without Reduce motion the idol glow pulses",
  );
  assert.notEqual(
    findCmd(reducedAt5, "vine").cmd.path,
    findCmd(moving, "vine").cmd.path,
    "without Reduce motion the vines sway",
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

test("B119.9 real browser: the live Moonlit jungle scene runs its timings on Hollow and writes the 1280×720 capture beside the mock-up", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  const tmp = mkdtempSync(join(tmpdir(), "b119-"));
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}&anim=1`;
    const shotPath = join(tmp, "jungle.png");
    const sidePath = join(tmp, "side.png");
    const probe = await runProbe([PROBE, url, shotPath, sidePath], 120000);
    assert.equal(
      probe.status,
      0,
      `b119 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    assert.deepEqual(report.errors.console_errors, [], "zero console errors");
    assert.deepEqual(report.errors.page_errors, [], "zero page errors");
    assert.equal(report.frameA.scene, "moonlit-jungle");
    assert.equal(report.frameA.theme, "moonlit-jungle");
    assert.equal(report.frameA.stage, "hollow");
    for (const role of ["idol-eyes", "vine", "brush-eyes", "firefly"]) {
      assert.ok(report.frameA.liveRoles.includes(role), `live layer has ${role}`);
    }
    assert.equal(report.moved.idolGlow, true, "the idol glow pulsed in the live frame");
    assert.equal(report.moved.vines, true, "the vines swayed in the live frame");
    assert.equal(report.moved.fireflies, true, "the fireflies pulsed in the live frame");
    assert.equal(report.timings.idolGlow, MOTION_TIMINGS.idolGlow);
    assert.equal(report.timings.vines, MOTION_TIMINGS.vineSway);
    assert.equal(report.timings.blink, MOTION_TIMINGS.eyeBlink);
    assert.equal(report.timings.fireflies, MOTION_TIMINGS.fireflyPulse);

    const shot = pngSize(shotPath);
    assert.equal(shot.width, 1280);
    assert.equal(shot.height, 720);
    assert.ok(shot.bytes > 10000);
    const side = pngSize(sidePath);
    assert.equal(side.width, 2560);
    assert.equal(side.height, 720);
    assert.ok(side.bytes > 20000);

    // The committed evidence: the 1280×720 capture and the 2560×720
    // side-by-side beside the designer's mock-up (level-2.png).
    assert.ok(existsSync(SCREENSHOT), "docs/playtest/b119-moonlit-jungle.png is committed");
    const committed = pngSize(SCREENSHOT);
    assert.equal(committed.width, 1280);
    assert.equal(committed.height, 720);
    assert.ok(committed.bytes > 10000);
    assert.ok(existsSync(SIDE_BY_SIDE), "docs/playtest/b119-vs-mockup.png is committed");
    const committedSide = pngSize(SIDE_BY_SIDE);
    assert.equal(committedSide.width, 2560);
    assert.equal(committedSide.height, 720);
    assert.ok(committedSide.bytes > 20000);
    const verdicts = readFileSync(VERDICTS, "utf8");
    assert.match(verdicts, /B119/);
    assert.match(verdicts, /Moonlit jungle/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});