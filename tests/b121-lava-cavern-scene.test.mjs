// tests/b121-lava-cavern-scene.test.mjs — B121: the Lava cavern scene.
//
// 1 the scene is selected by the theme — over all eleven maps the scene id
//   equals the map's theme id (Wyrmspire and Warmtower are the Lava
//   cavern maps);
// 2 the level's data lives in its own module under art/src/scenes/, and the
//   renderer carries no hex literal for it (colours from theme/palette);
// 3 the far and middle static layers bake through B104; the live layer runs
//   at the named timings in art/src/ui/motion.js;
// 4 the two lava sheets pour, the lake shimmer drifts and the cage swings
//   between moments; the mobile's silhouette against the sky behind it
//   reads at or above the 2.5:1 floor;
// 5 the cavern ceiling is SCENERY ONLY: a high-angle shot's flight path
//   passes through the ceiling band unobstructed and lands beyond it;
// 6 the front frame closes the top and the bottom corners (the tightest
//   frame) and carries nothing else;
// 7 props belong to columns and vanish when carved; scenery never solid;
// 8 Reduce motion stops the level's loops; shots still fly and the front
//   frame still fades;
// 9 a committed 1280×720 live capture beside the designer's mock-up (level-4)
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
import { stepProjectile } from "../shared/ballistics.js";
import { THEMES, THEME_BY_ID, themeFor } from "../art/src/themes/index.js";
import { resolve } from "../art/src/palette.js";
import { MOTION_TIMINGS } from "../art/src/ui/motion.js";
import { createHostServer } from "../server/server.js";
import { sceneFor } from "../art/src/scenes/index.js";
import lavaCavern, {
  buildFar,
  buildLive,
  buildMidStatic,
  buildFrontStatic,
  buildFrontLive,
} from "../art/src/scenes/lava-cavern.js";
import {
  PROP_SHAPES,
  activeSurfaceProps,
  placeProps,
} from "../art/src/scenes/props.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b121_probe.py");
const SCREENSHOT = join(ROOT, "docs", "playtest", "b121-lava-cavern.png");
const SIDE_BY_SIDE = join(ROOT, "docs", "playtest", "b121-vs-mockup.png");
const VERDICTS = join(ROOT, "docs", "playtest", "screenshot-verdicts.md");

const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

function fixture(overrides = {}) {
  return {
    camera: { x: 0, y: 0 },
    progress: 0,
    weather: 0,
    time: 0,
    theme: THEME_BY_ID["lava-cavern"],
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

/** The theme's sky colour at a y (the five parsed stops, lerped). */
function skyAt(theme, y) {
  const stops = theme.sky;
  const offset = y / 720;
  if (offset <= stops[0].offset) return stops[0].color;
  for (let i = 1; i < stops.length; i += 1) {
    if (offset <= stops[i].offset) {
      const a = stops[i - 1];
      const b = stops[i];
      const t = b.offset === a.offset ? 0 : (offset - a.offset) / (b.offset - a.offset);
      const mix = (x, y2) => Math.round(x + (y2 - x) * t);
      const pa = parseInt(a.color.slice(1), 16);
      const pb = parseInt(b.color.slice(1), 16);
      const r = mix((pa >> 16) & 0xff, (pb >> 16) & 0xff);
      const g = mix((pa >> 8) & 0xff, (pb >> 8) & 0xff);
      const bl = mix(pa & 0xff, pb & 0xff);
      return `#${((r << 16) | (g << 8) | bl).toString(16).padStart(6, "0")}`;
    }
  }
  return stops[stops.length - 1].color;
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
      reject(new Error(`b121 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B121.1 the scene is selected by the theme — over all eleven maps the scene id equals the map's theme id", () => {
  const lavaMaps = MAPS.filter((map) => map.theme === "lava-cavern");
  assert.deepEqual(
    lavaMaps.map((m) => m.id).sort(),
    ["wyrmspire"],
    "Lava cavern: Wyrmspire only after B148 (Warmtower is Terracotta noon)",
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
    if (map.theme === "lava-cavern") {
      assert.equal(frame.scene, "lava-cavern");
    } else {
      assert.notEqual(frame.scene, "lava-cavern", `${map.id} paints another scene`);
    }
  }
  assert.deepEqual([...THEMES].map((t) => t.id).sort(), [
    "glacier", "iron-headframe", "lava-cavern", "moonlit-jungle", "neon-dusk",
    "rosewreck-shore", "starfall-crater", "sunset-dock", "terracotta-noon",
    "toxic-swamp", "windmill-meadow",
  ]);
});

test("B121.2 the level's data lives in art/src/scenes/lava-cavern.js (no hex literal) and the renderer draws what it says", () => {
  assert.equal(lavaCavern.id, "lava-cavern");
  for (const fn of [buildFar, buildMidStatic, buildLive, buildFrontStatic, buildFrontLive]) {
    assert.equal(typeof fn, "function");
    assert.equal(typeof lavaCavern[fn.name], "function");
  }
  const sceneSrc = read("art/src/scenes/lava-cavern.js");
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(sceneSrc), false, "the scene carries no hex literal");
  assert.match(sceneSrc, /from "\.\.\/palette\.js"/, "colours resolve from the palette");
  assert.match(sceneSrc, /MOTION_TIMINGS/, "timings come from motion.js");
  const rendererSrc = read("client/render/canvas2d.js");
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(rendererSrc), false, "the renderer carries no hex literal");
  for (const word of ["lava", "forge", "cage", "stalactite"]) {
    assert.equal(rendererSrc.includes(word), false, `the renderer does not hard-code the scene's ${word}`);
  }
  // The renderer's only "ember" reference is the UI palette token
  // (design.ember) — never the scene's own ember colour.
  assert.equal((rendererSrc.match(/ember/g) || []).length, 1);
  assert.match(rendererSrc, /resolve\("design\.ember"\)/);
  assert.match(rendererSrc, /sceneWithArt/, "the renderer delegates to the scene's builders");

  const theme = THEME_BY_ID["lava-cavern"];
  const far = buildFar({ theme });
  const hills = far.find((c) => c.sceneRole === "hills");
  assert.equal(hills.fill, resolve("scene.lavaRidge"), "the ridge is the mock's dark maroon");
  assert.equal(far.filter((c) => c.sceneRole === "spire").length, 2, "the coiled spire body and cap");
  assert.equal(far.filter((c) => c.sceneRole === "spire-coil").length, 5, "the five coils");
  assert.equal(far.filter((c) => c.sceneRole === "sun-halo").length, 10, "the painted sun halo");
  assert.equal(far.some((c) => c.radial !== undefined || c.stops !== undefined), false, "no gradient light");
  const mid = buildMidStatic({ theme });
  assert.equal(mid.filter((c) => c.sceneRole === "stalactite").length, 12, "the ceiling stalactites");
  assert.equal(mid.filter((c) => c.sceneRole === "hanging-rock").length, 1, "the hanging rock");
  assert.equal(mid.filter((c) => c.sceneRole === "rock-spire").length, 4, "the four jagged rock spires");
  assert.equal(mid.filter((c) => c.sceneRole === "rock-maw").length, 2, "the two rock maws the sheets pour from");
  const live = buildLive({ motionTime: 0, theme });
  assert.equal(live.filter((c) => c.sceneRole === "lake").length, 1, "the lake band");
  assert.equal(live.filter((c) => c.sceneRole === "spout-glow").length, 16, "two painted mouth glows");
  assert.equal(live.filter((c) => c.sceneRole === "lava-sheet").length, 6, "two sheets of three painted washes");
  assert.equal(live.filter((c) => c.sceneRole === "fall-streak").length, 18, "nine falling streaks per spout");
  assert.equal(live.filter((c) => c.sceneRole === "spout-maw").length, 2, "the maw overlays");
  assert.equal(live.filter((c) => c.sceneRole === "spout-lip").length, 2, "the lit maw lips");
  assert.equal(live.filter((c) => c.sceneRole === "pool-glow").length, 16, "two painted pool glows");
  assert.equal(live.filter((c) => c.sceneRole === "lake-shimmer").length, 12, "the lake shimmer bars");
  assert.equal(live.filter((c) => c.sceneRole === "cage").length, 7, "the chain, five bars and base");
  assert.equal(live.some((c) => c.sceneRole === "bubble" || c.sceneRole === "under-glow"), false, "the V1 bubbles/under-glow are gone");
  assert.equal(live.some((c) => c.radial !== undefined || c.stops !== undefined), false, "no gradient light");
  const front = buildFrontStatic({ theme });
  assert.equal(front.filter((c) => c.sceneRole === "front-stalactite").length, 6, "heavy stalactites across the top");
  assert.equal(front.filter((c) => c.sceneRole === "boulder").length, 2, "boulders close the bottom corners");

  const frame = buildFrame(fixture());
  assert.ok(commandsWithRole(frame, "hills").length >= 1);
  assert.ok(commandsWithRole(frame, "fall-streak").length >= 1);
  assert.ok(commandsWithRole(frame, "front-stalactite").length > 0);
});

test("B121.3 the far and middle static layers bake through B104; the live layer runs at the named motion timings", () => {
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
    "hills", "spire", "spire-coil", "sun-halo", "stalactite", "hanging-rock",
    "rock-spire", "rock-maw",
  ]) {
    for (const { pass, cmd } of commandsWithRole(frame, role)) {
      assert.equal(pass.index, role === "hills" || role === "spire" || role === "spire-coil" || role === "sun-halo" ? 1 : 2);
      assert.equal(Boolean(cmd.live), false, `the far/mid ${role} is static (baked)`);
    }
  }
  for (const { pass, cmd } of commandsWithRole(frame, "front-stalactite")) {
    assert.equal(pass.index, 4);
    assert.equal(Boolean(cmd.live), false, "the heavy stalactite is in the baked front frame");
  }

  const expectedTimings = {
    lake: ["lakeShimmer", MOTION_TIMINGS.lakeShimmer],
    "spout-glow": ["lavafallPour", MOTION_TIMINGS.lavafallPour],
    "lava-sheet": ["lavafallPour", MOTION_TIMINGS.lavafallPour],
    "fall-streak": ["lavaSheetPour", MOTION_TIMINGS.lavaSheetPour],
    "spout-maw": ["lavaSheetPour", MOTION_TIMINGS.lavaSheetPour],
    "spout-lip": ["lavaSheetPour", MOTION_TIMINGS.lavaSheetPour],
    "pool-glow": ["lavafallPour", MOTION_TIMINGS.lavafallPour],
    "lake-shimmer": ["lakeShimmer", MOTION_TIMINGS.lakeShimmer],
    cage: ["cageSwing", MOTION_TIMINGS.cageSwing],
    ember: ["emberRise", MOTION_TIMINGS.emberRise],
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
  assert.equal(MOTION_TIMINGS.lavafallPour, 2.64);
  assert.equal(MOTION_TIMINGS.lavaSheetPour, 1.82);
  assert.equal(MOTION_TIMINGS.lakeShimmer, 70);
  assert.equal(MOTION_TIMINGS.cageSwing, 8.98);
  assert.equal(MOTION_TIMINGS.emberRise, 13.82);
  const sceneSrc = read("art/src/scenes/lava-cavern.js");
  assert.doesNotMatch(sceneSrc, /duration:\s*\d/, "the scene invents no duration literal");
});

test("B121.4 the lava sheets pour, the lake shimmer drifts and the cage swings between moments; the mobile reads against the sky", () => {
  const a = buildFrame(fixture({ time: 0 }));
  const b = buildFrame(fixture({ time: 1 }));
  const streakA = commandsWithRole(a, "fall-streak");
  const streakB = commandsWithRole(b, "fall-streak");
  assert.ok(streakA.length >= 1 && streakB.length >= 1);
  assert.notEqual(streakA[0].cmd.path, streakB[0].cmd.path, "the sheet streaks travel down");
  const shimmerA = commandsWithRole(a, "lake-shimmer");
  const shimmerB = commandsWithRole(b, "lake-shimmer");
  assert.ok(shimmerA.length >= 1 && shimmerB.length >= 1);
  assert.notEqual(shimmerA[0].cmd.path, shimmerB[0].cmd.path, "the lake shimmer drifts");
  const cageA = findCmd(a, "cage");
  const cageB = findCmd(b, "cage");
  assert.ok(cageA && cageB, "the cage exists at both moments");
  assert.notEqual(cageA.cmd.path, cageB.cmd.path, "the cage swung");

  // The mobile's silhouette against the sky behind it reads at or above
  // the 2.5:1 floor — the cavern sky behind the mobiles is the dark
  // maroon band (the bright orange horizon sits below the ground line),
  // so no darkening veil is needed (recorded in the scorecard).
  const terrain = createTerrainForMap("wyrmspire");
  const mobileY = terrain.heights[64] * 10;
  const sky = skyAt(THEME_BY_ID["lava-cavern"], mobileY);
  const mobileFill = resolve("accent.mobile.bastion");
  assert.ok(
    contrastRatio(mobileFill, sky) >= 2.5,
    `the mobile reads at ${contrastRatio(mobileFill, sky).toFixed(2)} >= 2.5 against ${sky}`,
  );
});

test("B121.5 the cavern ceiling is scenery only: a high-angle shot passes through the band unobstructed", () => {
  const frame = buildFrame(fixture());
  // The ceiling band's scenery (stalactites, rock maws, far spire,
  // front stalactites) is never solid and never gameplay.
  for (const role of ["stalactite", "rock-maw", "spire", "front-stalactite"]) {
    for (const { cmd } of commandsWithRole(frame, role)) {
      assert.equal(cmd.solid, false, `${role} is scenery, never solid`);
      assert.equal(cmd.gameplay, false, `${role} is scenery, never gameplay`);
    }
  }
  for (const pass of frame.passes) {
    if (pass.index !== 3) {
      for (const cmd of pass.commands) {
        assert.notEqual(cmd.solid, true);
        assert.notEqual(cmd.gameplay, true);
      }
    }
  }
  // Fire a high-angle shot through the ceiling band: the flight path
  // rises through the band (y <= 300) unobstructed — no scenery intercepts
  // it, because none of it is solid — and lands on the ground beyond it.
  const terrain = createTerrainForMap("wyrmspire");
  const cell = 10;
  const startCol = 20;
  const startX = startCol * cell + 5;
  const groundY = terrain.heights[startCol] * cell;
  const projectile = {
    position: { x: startX, y: groundY },
    velocity: { x: 30, y: -185 },
    acceleration: { x: 0, y: 60 },
    ticks: 0,
    timeSeconds: 0,
  };
  const path = [{ x: startX, y: groundY }];
  let landing = null;
  for (let i = 0; i < 4000 && !landing; i += 1) {
    stepProjectile(projectile);
    const x = projectile.position.x;
    const y = projectile.position.y;
    path.push({ x, y });
    const col = Math.floor(x / cell);
    const row = Math.floor(y / cell);
    if (col >= 0 && col < terrain.heights.length && row >= terrain.heights[col]) {
      landing = { col, row, x, y };
    }
  }
  assert.ok(landing, "the shot lands on the ground");
  const minY = Math.min(...path.map((p) => p.y));
  assert.ok(minY <= 300, `the shot's path passed through the ceiling band (apex ${minY})`);
  assert.equal(landing.col > startCol, true, "the shot landed beyond the band it passed through");
  assert.equal(landing.row >= terrain.heights[landing.col], true, "the shot landed on the terrain");
});

test("B121.6 the front frame closes the top and the bottom corners — the tightest frame — and nothing else", () => {
  const frame = buildFrame(fixture());
  const front = frame.passes[4];
  assert.equal(front.index, 4);
  const roles = new Set(front.commands.map((c) => c.sceneRole));
  assert.equal(roles.size, 2, "the front frame is the heavy stalactites and the boulders and nothing else");
  for (const role of ["front-stalactite", "boulder"]) {
    assert.ok(roles.has(role), `the front frame carries ${role}`);
  }
  for (const cmd of front.commands) {
    assert.equal(Boolean(cmd.live), false, "the front frame is static (baked)");
    assert.equal(cmd.solid, false);
    assert.equal(cmd.gameplay, false);
  }
  // The top corners are closed by heavy stalactites hanging from y=0
  // (the middle is left open — B90's sample line stays clear sky); the
  // bottom corners are closed by the boulders.
  const tops = front.commands.filter((c) => c.sceneRole === "front-stalactite");
  assert.equal(tops.length, 6);
  for (const cmd of tops) {
    // The stalactites hang from the top edge (y=0) down to their tip.
    const nums = cmd.path.match(/-?\d+(?:\.\d+)?/g).map(Number);
    assert.equal(nums[1], 0, "the stalactite hangs from the top edge");
    assert.ok(nums[5] > 0, "the stalactite has a tip below the edge");
  }
  const leftTop = tops.filter((c) => c.stalactite < 0);
  const rightTop = tops.filter((c) => c.stalactite > 1000);
  assert.ok(leftTop.length >= 2 && rightTop.length >= 2, "the top corners carry heavy stalactites");
  const boulders = front.commands.filter((c) => c.sceneRole === "boulder");
  assert.equal(boulders.length, 2);
  for (const cmd of boulders) {
    // The boulders close the bottom corners: they reach the bottom edge
    // (y=720) at the frame's side.
    const nums = cmd.path.match(/-?\d+(?:\.\d+)?/g).map(Number);
    assert.ok(nums.includes(720), `the ${cmd.boulder} boulder reaches the bottom edge`);
    assert.ok(
      cmd.boulder === "left" ? nums.includes(-200) : nums.includes(1480),
      `the ${cmd.boulder} boulder closes the corner at its side`,
    );
  }
});

test("B121.7 the props belong to columns and vanish when carved; the scenery is never solid", () => {
  assert.equal(lavaCavern.solid, false);
  assert.equal(lavaCavern.props.length, 26);
  for (const prop of lavaCavern.props) {
    assert.equal(prop.shape, "lava-spike", `${prop.id} shape`);
    assert.equal(prop.column % 5, 0, "the mock-up's i%5 == 0 grid");
    assert.ok(PROP_SHAPES[prop.shape], `${prop.shape} is a known prop shape`);
    assert.equal(PROP_SHAPES[prop.shape].fill, "fill.near");
  }
  const terrain = createTerrainForMap("wyrmspire");
  const placed = placeProps(lavaCavern.props, terrain.heights);
  assert.equal(placed.length, lavaCavern.props.length);
  for (const prop of placed) assert.equal(prop.solid, false);
  const before = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  assert.equal(commandsWithRole(before, "surface-prop").length, 26);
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
  assert.equal(remaining.length, 25, "the carved prop vanished");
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
  const render = buildRenderState({ mapId: "wyrmspire" });
  assert.ok(Array.isArray(render.surfaceProps) && render.surfaceProps.length === 26);
});

test("B121.8 Reduce motion stops the level's loops; shots still fly and the front frame still fades", () => {
  const reducedAt5 = buildFrame(fixture({ time: 5, reduceMotion: true }));
  const reducedAt0 = buildFrame(fixture({ time: 0, reduceMotion: true }));
  assert.deepEqual(reducedAt5, reducedAt0, "Reduce motion freezes every lava-cavern loop");
  const moving = buildFrame(fixture({ time: 5 }));
  assert.notEqual(
    findCmd(reducedAt5, "fall-streak").cmd.path,
    findCmd(moving, "fall-streak").cmd.path,
    "without Reduce motion the sheet streaks travel down",
  );
  assert.notEqual(
    findCmd(reducedAt5, "lake-shimmer").cmd.path,
    findCmd(moving, "lake-shimmer").cmd.path,
    "without Reduce motion the lake shimmer drifts",
  );
  assert.notEqual(
    findCmd(reducedAt5, "cage").cmd.path,
    findCmd(moving, "cage").cmd.path,
    "without Reduce motion the cage swings",
  );
  assert.notEqual(
    findCmd(reducedAt5, "ember").cmd.path,
    findCmd(moving, "ember").cmd.path,
    "without Reduce motion the embers rise",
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

test("B121.9 real browser: the live Lava cavern scene runs its timings on Wyrmspire and writes the 1280×720 capture beside the mock-up", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  const tmp = mkdtempSync(join(tmpdir(), "b121-"));
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}&anim=1`;
    const shotPath = join(tmp, "lava-cavern.png");
    const sidePath = join(tmp, "side.png");
    const probe = await runProbe([PROBE, url, shotPath, sidePath], 120000);
    assert.equal(
      probe.status,
      0,
      `b121 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    assert.deepEqual(report.errors.console_errors, [], "zero console errors");
    assert.deepEqual(report.errors.page_errors, [], "zero page errors");
    assert.equal(report.frameA.scene, "lava-cavern");
    assert.equal(report.frameA.theme, "lava-cavern");
    assert.equal(report.frameA.stage, "wyrmspire");
    for (const role of ["lake", "fall-streak", "cage", "ember", "lake-shimmer"]) {
      assert.ok(report.frameA.liveRoles.includes(role), `live layer has ${role}`);
    }
    assert.equal(report.moved["fall-streak"], true, "the sheet streaks travelled down in the live frame");
    assert.equal(report.moved["lake-shimmer"], true, "the lake shimmer drifted in the live frame");
    assert.equal(report.moved.cage, true, "the cage swung in the live frame");
    assert.equal(report.timings.lavafallPour, MOTION_TIMINGS.lavafallPour);
    assert.equal(report.timings.lavaSheetPour, MOTION_TIMINGS.lavaSheetPour);
    assert.equal(report.timings.cageSwing, MOTION_TIMINGS.cageSwing);
    assert.equal(report.timings.emberRise, MOTION_TIMINGS.emberRise);
    assert.equal(report.timings.lakeShimmer, MOTION_TIMINGS.lakeShimmer);

    const shot = pngSize(shotPath);
    assert.equal(shot.width, 1280);
    assert.equal(shot.height, 720);
    assert.ok(shot.bytes > 10000);
    const side = pngSize(sidePath);
    assert.equal(side.width, 2560);
    assert.equal(side.height, 720);
    assert.ok(side.bytes > 20000);

    // The committed evidence: the 1280×720 capture and the 2560×720
    // side-by-side beside the designer's mock-up (level-4.png).
    assert.ok(existsSync(SCREENSHOT), "docs/playtest/b121-lava-cavern.png is committed");
    const committed = pngSize(SCREENSHOT);
    assert.equal(committed.width, 1280);
    assert.equal(committed.height, 720);
    assert.ok(committed.bytes > 10000);
    assert.ok(existsSync(SIDE_BY_SIDE), "docs/playtest/b121-vs-mockup.png is committed");
    const committedSide = pngSize(SIDE_BY_SIDE);
    assert.equal(committedSide.width, 2560);
    assert.equal(committedSide.height, 720);
    assert.ok(committedSide.bytes > 20000);
    const verdicts = readFileSync(VERDICTS, "utf8");
    assert.match(verdicts, /B121/);
    assert.match(verdicts, /Lava cavern/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});