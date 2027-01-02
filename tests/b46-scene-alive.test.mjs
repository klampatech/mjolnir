// tests/b46-scene-alive.test.mjs — B46: the scene comes alive.
//
// The frame's motion is a pure function of an explicit `time` input and
// is exactly zero at time 0, so the still composition B45 built is
// unchanged; the haze drifts, the sun's glow breathes and the parallax
// crawls at different rates — alive but calm. The live frame is checked
// in a real browser (headless Chromium through tests/browser/b46_probe.py
// against the real static server and the real game server): the depth
// strips (layers separated by value), the haze (the far layer's contrast
// against the sky vs the near layer's), the alive-but-calm motion (two
// frames a second apart differ, and by little), the render loop's frame
// time over 60 frames, and the shot path with zero console errors.
//
// A criterion that names a browser is checked WITH that browser, and the
// browser test FAILS (never skips) when the browser cannot launch.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { MAPS } from "../shared/terrain.js";
import LEVEL_THEMES from "../art/pack/roster-2026-12-29/level-themes.json" with { type: "json" };
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { TOKENS, resolve } from "../art/src/palette.js";
import { SCENE_LOOPS } from "../art/src/stage-art.js";
import { MOTION_TIMINGS } from "../art/src/ui/motion.js";
import { THEMES } from "../art/src/themes/index.js";

// B90: the default frame paints the first level theme (Sunset dock).
const DEFAULT_THEME = THEMES[0];
import { buildFrame } from "../client/render/canvas2d.js";
import { createLighting } from "../client/render/lighting.js";
import { HAZE_BANDS } from "../client/render/parallax.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b46_probe.py");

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

// A test-local seeded PRNG: the map's own seed drives a deterministic
// rolling heightmap (the sim's own randomness stays out of it).
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rollingHeights(seed) {
  const rng = mulberry32(seed);
  let h = 40;
  return Array.from({ length: 128 }, () => {
    h = Math.max(25, Math.min(55, h + Math.round((rng() - 0.5) * 6)));
    return h;
  });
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
        /* already gone */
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
    /* already gone */
  }
  await Promise.race([exited, sleep(2000)]);
  if (child.exitCode === null) {
    try {
      child.kill("SIGKILL");
    } catch {
      /* already gone */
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
        /* already gone */
      }
      reject(new Error(`b46 browser probe timed out\n${stdout}\n${stderr}`));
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

// ── the still frame is B45's frame: motion is zero at time 0 ───────────────

test("B46.1 the frame has depth: one sunset sky gradient, the haze washes, the far ridge, cranes, boats and water — and the still frame (time 0) is unchanged", () => {
  const frame = buildFrame(fixture());
  // The still frame is unchanged by the motion: time 0 is the default and
  // every motion field is zero there.
  assert.deepEqual(buildFrame(fixture()), buildFrame(fixture({ time: 0 })));
  assert.equal(frame.passes.length, 5);
  const sky = frame.passes[0].commands.filter((c) => c.kind === "gradient");
  assert.equal(sky.length, 1, "one theme gradient, not the old five flat bands");
  // B90: the sky is the theme's parsed five-stop gradient.
  assert.deepEqual(sky[0].stops.map((s) => s.offset), DEFAULT_THEME.sky.map((s) => s.offset));
  assert.deepEqual(
    sky[0].stops.map((s) => s.color.toLowerCase()),
    DEFAULT_THEME.sky.map((s) => s.color.toLowerCase()),
  );
  const sun = frame.passes[0].commands.find((c) => c.sceneRole === "sun");
  assert.ok(sun, "the sun disc is drawn on the horizon");
  assert.equal(frame.haze.length, 4, "four haze washes between the layers");
  const ops = frame.haze.map((b) => b.opacity);
  for (let i = 1; i < ops.length; i += 1) {
    assert.ok(ops[i] <= ops[i - 1], "haze washes are stronger toward the back");
  }
  const roleLayer = (role) =>
    frame.passes.find((pass) => pass.commands.some((c) => c.sceneRole === role))
      ?.index;
  // B118/B151: the Sunset dock scene's silhouettes — hills + cranes on
  // layer 1, boats + lighthouse + piling frame on layer 2, front frame on
  // layer 4 (the revised mock has no separate water fill; the quay is the
  // middle layer).
  assert.equal(roleLayer("hills"), 1, "the hills silhouette is on layer 1");
  assert.equal(roleLayer("far-crane"), 1, "the harbour cranes are on layer 1");
  assert.equal(roleLayer("dock-boat"), 2, "the moored boats are on layer 2");
  assert.equal(roleLayer("lighthouse"), 2, "the lighthouse is on layer 2");
  assert.equal(roleLayer("piling-frame"), 2, "the piling frame is on layer 2");
  assert.ok(roleLayer("front-cable") >= 0, "the front cables are drawn");
  for (const role of ["hills", "far-crane", "dock-boat", "lighthouse", "piling-frame"]) {
    const cmd = frame.passes
      .flatMap((p) => p.commands)
      .find((c) => c.sceneRole === role);
    assert.ok(cmd && cmd.kind === "fill", `${role} is a shaped silhouette`);
  }
  assert.ok(frame.passes[4].commands.length >= 1, "the near foreground is drawn");
  // The sky separates by value: the cool top is darker than the warm horizon.
  const luma = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return 0.2126 * ((n >> 16) & 0xff) + 0.7152 * ((n >> 8) & 0xff) + 0.0722 * (n & 0xff);
  };
  assert.ok(luma(DEFAULT_THEME.sky[0].color) < luma(DEFAULT_THEME.sky[2].color));
});

test("B46.2 the parallax moves: a camera pan shifts the layers by different amounts, and the crawl drifts them at different rates", () => {
  // Camera pan: the offsets are the scroll factors × camera — far 0.15×,
  // mid 0.4×, playfield 1.0×, near 1.45×: every layer moves a different
  // amount, the far layer less than the near layer.
  const moved = buildFrame(fixture({ camera: { x: 120, y: 0 } }));
  const xs = moved.passes.map((p) => p.offset[0]);
  assert.deepEqual(xs, [0, 120 * 0.15, 120 * 0.4, 120 * 1.0, 120 * 1.45]);
  assert.ok(xs[1] < xs[4], "the far layer moves less than the near layer");
  assert.ok(xs[1] < xs[2], "the far layer moves less than the mid layer");
  // The crawl: with the camera still, the decorative layers drift at
  // different rates (sky and playfield never drift — the fight never moves).
  const crawled = buildFrame(fixture({ time: 1 }));
  const crawlXs = crawled.passes.map((p) => p.offset[0]);
  assert.deepEqual(crawlXs, [0, 0.5, 1.0, 0, 2.0]);
  assert.ok(crawlXs[1] < crawlXs[2] && crawlXs[2] < crawlXs[4]);
});

test("B46.3 the haze is real: the washes breathe with time and are zero-drift at time 0, and the reflection shimmers", () => {
  const still = buildFrame(fixture());
  // At time 0 the washes are exactly the module's opacities (the still
  // frame is the time-0 frame).
  assert.deepEqual(
    still.haze.map((b) => b.opacity),
    HAZE_BANDS.map((b) => b.opacity),
  );
  // With time the washes breathe (±6 %) — the haze drifts; the drift is
  // bounded by the constant.
  const drifted = buildFrame(fixture({ time: 0.5 }));
  for (const [i, band] of HAZE_BANDS.entries()) {
    const got = drifted.haze[i].opacity;
    const lo = band.opacity * (1 - 0.06) - 1e-9;
    const hi = band.opacity * (1 + 0.06) + 1e-9;
    assert.ok(got >= lo && got <= hi, `wash ${i} breathes within ±6 %`);
    assert.notEqual(got, band.opacity, `wash ${i} is moving`);
  }
  // B118: the reflection shimmer breathes on its named dockReflection loop.
  const stillGlint = still.passes[2].commands.find((c) => c.sceneRole === "water-glint");
  const driftedGlint = drifted.passes[2].commands.find((c) => c.sceneRole === "water-glint");
  assert.ok(stillGlint && driftedGlint);
  assert.notDeepEqual(driftedGlint.translate, stillGlint.translate, "the reflection shimmer moves with time");
  assert.equal(stillGlint.motion.duration, MOTION_TIMINGS.dockReflection);
});

test("B46.4 the key light is consistent: the terrain rim sits on the lit side on every map and moves with the sun, and the mobile drop shadow sits up-and-right", () => {
  const mobile = { id: "m0", typeId: 0, x: 640, y: 388, seatColor: "#FF4D4D" };
  const art = BY_TYPE_ID[0];
  const step = Math.min(art.viewBox[0] + art.viewBox[2] * 0.03, art.viewBox[2] * 0.03);
  for (const map of MAPS) {
    const lighting = createLighting({});
    const frame = buildFrame(
      fixture({ terrain: { heights: rollingHeights(map.seed) }, mobiles: [mobile] }),
    );
    const rim = frame.passes[3].commands.find(
      (c) => c.kind === "stroke" && c.gameplay && c.sceneRole === "terrain-rim",
    );
    assert.ok(rim, `${map.id}: the terrain rim is drawn`);
    assert.equal(rim.side, lighting.side, `${map.id}: the rim is on the lit side`);
    assert.equal(rim.stroke, lighting.key.color, `${map.id}: the rim carries the key light`);
    // B89: no rim copy — the mobile carries a hard drop shadow in the
    // level's shadow colour, offset up-and-right.
    const shadows = frame.passes[3].commands.filter((c) => c.sceneRole === "mobile-shadow");
    assert.ok(shadows.length >= 1, `${map.id}: the mobile drop shadow is drawn`);
    // The fixture carries no per-map theme: the frame's shadow is the
    // pack's first theme (Sunset dock) — the level data's shadow colour.
    const theme = LEVEL_THEMES[0];
    for (const shadow of shadows) {
      assert.equal(
        shadow.fill ?? shadow.stroke,
        theme.shadow,
        `${map.id}: the drop shadow carries the level shadow colour`,
      );
    }
    assert.equal(
      frame.passes[3].commands.some((c) => c.sceneRole === "mobile-rim-shadow"),
      false,
      `${map.id}: the rim copy is gone`,
    );
  }
  // One light, one agreement: moving the sun moves the terrain rim with it.
  const flipped = buildFrame(
    fixture({ sun: { x: 400, y: 100 }, mobiles: [mobile] }),
  );
  const flippedRim = flipped.passes[3].commands.find(
    (c) => c.kind === "stroke" && c.gameplay && c.sceneRole === "terrain-rim",
  );
  assert.equal(flippedRim.side, "right", "the rim follows the sun");
  // B89: the drop shadow's offset stays up-and-right when the character
  // faces the other way — the mirror flips the art, not the offset.
  const leftFacing = buildFrame(
    fixture({ mobiles: [{ ...mobile, facing: "left" }] }),
  );
  const leftShadows = leftFacing.passes[3].commands.filter((c) => c.sceneRole === "mobile-shadow");
  assert.ok(leftShadows.length >= 1, "facing left still drops a shadow");
  for (const shadow of leftShadows) {
    assert.equal(shadow.at[0] > mobile.x - 105, true, "the offset stays right");
    assert.equal(shadow.at[1] < mobile.y - 128, true, "the offset stays up");
    assert.equal(shadow.mirror, true, "the art mirrors with facing");
  }
});

test("B46.5 the frame is alive but calm: motion is a pure function of time, deterministic, and zero at time 0", () => {
  const a = buildFrame(fixture({ time: 1 }));
  const b = buildFrame(fixture({ time: 1 }));
  assert.deepEqual(a, b, "the same time always yields the same frame");
  const still = buildFrame(fixture());
  assert.notDeepEqual(a.haze, still.haze, "the haze moves with time");
  assert.notDeepEqual(
    a.passes.map((p) => p.offset),
    still.passes.map((p) => p.offset),
    "the parallax crawls with time",
  );
  // B118/B151: the dock's live layer — the crate swings, the gulls cross
  // and the reflection shimmers, all at their named timings (motion is a
  // pure function of time, zero at time 0); the V2 override has no sun rays.
  const crate = a.passes[2].commands.find((c) => c.sceneRole === "dock-crate" && c.part === "crate");
  assert.ok(crate && crate.live, "the cargo crate swings with time");
  const gull = a.passes[2].commands.find((c) => c.sceneRole === "dock-gull");
  assert.ok(gull && gull.live, "the gulls cross with time");
  const glint = a.passes[2].commands.find((c) => c.sceneRole === "water-glint");
  assert.ok(glint && glint.live, "the reflection shimmers with time");
  assert.equal(a.passes[2].commands.some((c) => c.sceneRole === "sun-ray"), false, "the revised dock has no sun rays");
  // Reduce motion stops every loop: the frame is the time-0 still frame.
  assert.deepEqual(
    buildFrame(fixture({ time: 5, reduceMotion: true })),
    buildFrame(fixture({ time: 0, reduceMotion: true })),
  );
});

test("B46.6 the scene palette did not drift: the fifteen scene tokens are unchanged plus B89's sixteen accent.mobile tokens (B54 added design/ui separately)", () => {
  const palette = JSON.parse(readSource("art/palette.json"));
  const tokens = ["sky", "fill", "accent"].flatMap((cat) =>
    Object.keys(palette[cat]).map((key) => `${cat}.${key}`),
  );
  // B89 added sixteen accent.mobile.<id> tokens (the characters' own
  // signature colours); the original fifteen scene tokens are unchanged.
  assert.equal(tokens.length, 31, "fifteen scene tokens plus sixteen accent.mobile tokens");
  assert.equal(tokens.filter((t) => t.startsWith("accent.mobile.")).length, 16);
  for (const token of tokens) {
    const [cat, ...rest] = token.split(".");
    assert.equal(TOKENS[token], palette[cat][rest.join(".")].hex);
  }
  // B54 added the 2026-12-29 design palette and the mockups' extras; the
  // old scene tokens stay intact so the current renderer is unchanged.
  assert.ok(Object.keys(palette.design).length > 0);
  assert.ok(Object.keys(palette.ui).length > 0);
  // B119: the Moonlit jungle scene adds seven scene.* tokens (the jungle
  // silhouette, the idol's moss, moss fleck, eye, the brush blink, the
  // firefly glow and core) on top of B58's two.
  // B120: the Glacier scene adds nine scene.* tokens (ice, whale, spike,
  // veil, three aurora ribbons, glint and snow) on top of B119's seven.
  // B121: the Lava cavern scene adds three scene.* tokens (the pour, the
  // rising streaks and the cage / cave mouths) on top of B120's nine.
  // B122: the Toxic swamp scene adds two scene.* tokens (the acid stream
  // and the fog bands) on top of B121's twelve.
  // B123: the Neon dusk scene adds six scene.* tokens (far towers, night
  // silhouettes, pink and cyan windows, monorail light strip, star) on top.
  // B150 adds the revised Moonlit jungle's deep-teal backdrop; B151 adds
  // the Sunset dock's haze-compensated lower-sky, quay and low ink tokens;
  // B154 adds the Rosewreck shore hull token; B155 adds the Toxic swamp's
  // moss token; B156 adds the eight revised Wyrmspire tokens; B157 adds the fourteen Warmtower tokens.
  assert.equal(Object.keys(palette.scene).length, 57, "B58's two scene tokens plus B119's seven, B120's nine, B121's three, B122's two, B123's six, B150's one, B151's three, B154's one, B155's one and B156's eight");
  assert.equal(
    Object.keys(TOKENS).length,
    31 +
      Object.keys(palette.design).length +
      Object.keys(palette.ui).length +
      Object.keys(palette.scene).length,
  );
});

test("B46.7 one art direction: the battle frame renders through stage-art.js and the motion does not fork it", () => {
  const src = readSource("client/render/canvas2d.js");
  assert.match(src, /from\s+["']\.\.\/\.\.\/art\/src\/stage-art\.js["']/);
  assert.ok(!/const\s+SCENE_LOOPS\s*=/.test(src), "do not fork SCENE_LOOPS");
  assert.ok(!/STAGE1_SKY/.test(src), "do not fork the stage sky");
  assert.match(src, /art\/src\/themes\/index\.js/);
  const frame = buildFrame(fixture());
  assert.deepEqual(
    frame.sky.stops.map((s) => s.color.toLowerCase()),
    DEFAULT_THEME.sky.map((s) => s.color.toLowerCase()),
  );
  assert.equal(frame.theme, DEFAULT_THEME.id);
  assert.equal(frame.sceneLoops, SCENE_LOOPS);
  // The motion lives in the renderer's own time-driven code; stage-art.js
  // stays pure data (no animation constants forked into it).
  const stageSrc = readSource("art/src/stage-art.js");
  assert.ok(!/Math\.sin|Math\.cos|requestAnimationFrame/.test(stageSrc));
});

test("B46.8 the browser probe runs against the real servers, measures the live frame and plays a shot", async (t) => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    // anim=1 opts the page into the frame-loop (B46): the haze drifts,
    // the glow breathes and the parallax crawls, so the two frames a
    // second apart differ (C5). Every other probe loads without it and
    // renders B45's still frame (B33.6 stays byte-identical).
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

    await t.test("B46.1 live frame: the depth strips separate the layers by value", () => {
      const s = report.strips;
      assert.equal(typeof s.skyTop, "number");
      assert.equal(typeof s.skyUpper, "number");
      assert.equal(typeof s.farBand, "number");
      assert.equal(typeof s.nearBand, "number");
      // B151: the revised golden-hour dock has its warm horizon sky and
      // golden quay/far band close in luma (the design note's "warm gold
      // drop shadow and low sun"), so the separation is pinned where the
      // depth actually reads: the cool top sky vs the warm horizon band,
      // and the dark near foreground vs both.
      assert.ok(
        Math.abs(s.skyTop - s.skyUpper) >= 8,
        `top vs horizon sky separated (${s.skyTop.toFixed(1)} vs ${s.skyUpper.toFixed(1)})`,
      );
      assert.ok(
        Math.abs(s.skyMean - s.nearBand) >= 40,
        `sky vs near foreground separated (${s.skyMean.toFixed(1)} vs ${s.nearBand.toFixed(1)})`,
      );
      assert.ok(
        Math.abs(s.farBand - s.nearBand) >= 30,
        `far band vs near foreground separated (${s.farBand.toFixed(1)} vs ${s.nearBand.toFixed(1)})`,
      );
    });

    await t.test("B46.2 live frame: the haze is real — the far layer's contrast against the sky is lower than the near layer's", () => {
      const h = report.haze;
      assert.ok(h.farDelta < h.nearDelta, `far ${h.farDelta.toFixed(1)} < near ${h.nearDelta.toFixed(1)} against the sky`);
    });

    await t.test("B46.3 live frame: alive but calm — two frames a second apart differ, and by little", () => {
      const a = report.alive;
      // "Something moves": the haze drift, the glow breath, the crawl and
      // (B139) the pointer camera's slow idle drift when no pointer is over
      // the canvas. The camera drift moves the parallax layers by a few px
      // per second, so the calm measure is ≤ 20/255 — alive, not a strobe.
      assert.ok(a.meanDelta > 0, "something moves");
      assert.ok(a.meanDelta <= 20, `the difference is small (mean Δ ${a.meanDelta.toFixed(2)}/255)`);
    });

    await t.test("B46.4 live frame: the render loop holds the frame budget", () => {
      const f = report.frameTime;
      assert.equal(f.samples, 60, "60 frames measured");
      assert.ok(f.median < 33, `median frame time ${f.median.toFixed(1)} ms < 33 ms`);
    });

    await t.test("B46.5 a real browser plays a shot and captures the frame, with zero console errors", () => {
      const shot = report.shot;
      assert.ok(shot.turn >= 1, "the shot advanced the turn (the server's)");
      assert.ok(shot.craters >= 1, "the shot carved a crater (the server's)");
      assert.ok(shot.messageTypes.includes("turn:state"), "the server's state arrived");
      assert.equal(typeof report.hash_after, "number", "the frame was captured");
      assert.notEqual(report.hash_before, report.hash_after, "the frame changed");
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

test("B46.8b the browser test FAILS when the browser cannot launch (never skips)", async () => {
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