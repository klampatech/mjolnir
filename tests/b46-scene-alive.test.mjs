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
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { TOKENS, resolve } from "../art/src/palette.js";
import {
  SKY_BANDS,
  TITLE_HAZE,
  TITLE_KEY_LIGHT,
} from "../art/src/title-art.js";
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
  const server = createHostServer({ host: "127.0.0.1", port: 0 });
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

test("B46.1 the frame has depth: five gradient sky bands, haze washes, the title ridges and a foreground — and the still frame (time 0) is B45's frame", () => {
  const frame = buildFrame(fixture());
  // The still frame is unchanged by the motion: time 0 is the default and
  // every motion field is zero there — B45's composition is intact.
  assert.deepEqual(buildFrame(fixture()), buildFrame(fixture({ time: 0 })));
  // Five layers of depth: the sky's five gradient bands (value), the
  // between-layer washes and the title haze (atmosphere), the far and mid
  // ridges, and the near foreground.
  assert.equal(frame.passes.length, 5);
  const sky = frame.passes[0].commands.filter((c) => c.kind === "gradient");
  assert.equal(sky.length, 5, "five gradient sky bands");
  assert.deepEqual(sky.map((c) => c.band), SKY_BANDS.map((b) => b.key));
  assert.equal(frame.haze.length, 4, "four haze washes between the layers");
  const ops = frame.haze.map((b) => b.opacity);
  for (let i = 1; i < ops.length; i += 1) {
    assert.ok(ops[i] <= ops[i - 1], "haze washes are stronger toward the back");
  }
  assert.equal(frame.titleHaze.length, 3, "the title haze treatment rides the layers");
  for (const [key, layerIndex] of [["far", 1], ["mid", 2]]) {
    const cmds = frame.passes[layerIndex].commands.filter(
      (c) => c.titleSilhouette === key,
    );
    assert.ok(cmds.some((c) => c.kind === "fill"), `${key} ridge is drawn`);
    assert.ok(
      cmds.some((c) => c.kind === "stroke"),
      `${key} ridge carries its lit rim`,
    );
  }
  assert.ok(frame.passes[4].commands.length >= 1, "the near foreground is drawn");
  // The sky separates by value: the title ramp's zenith is darker than its horizon.
  const luma = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return 0.2126 * ((n >> 16) & 0xff) + 0.7152 * ((n >> 8) & 0xff) + 0.0722 * (n & 0xff);
  };
  assert.ok(luma(resolve("sky.zenith")) < luma(resolve("sky.horizon")));
});

test("B46.2 the parallax moves: a camera pan shifts the layers by different amounts, and the crawl drifts them at different rates", () => {
  // Camera pan: the offsets are the scroll factors × camera — far 0.15×,
  // mid 0.4×, playfield 1.0×, near 1.6×: every layer moves a different
  // amount, the far layer less than the near layer.
  const moved = buildFrame(fixture({ camera: { x: 120, y: 0 } }));
  const xs = moved.passes.map((p) => p.offset[0]);
  assert.deepEqual(xs, [0, 120 * 0.15, 120 * 0.4, 120 * 1.0, 120 * 1.6]);
  assert.ok(xs[1] < xs[4], "the far layer moves less than the near layer");
  assert.ok(xs[1] < xs[2], "the far layer moves less than the mid layer");
  // The crawl: with the camera still, the decorative layers drift at
  // different rates (sky and playfield never drift — the fight never moves).
  const crawled = buildFrame(fixture({ time: 1 }));
  const crawlXs = crawled.passes.map((p) => p.offset[0]);
  assert.deepEqual(crawlXs, [0, 0.5, 1.0, 0, 2.0]);
  assert.ok(crawlXs[1] < crawlXs[2] && crawlXs[2] < crawlXs[4]);
});

test("B46.3 the haze is real: the washes and title bands breathe with time and are zero-drift at time 0", () => {
  const still = buildFrame(fixture());
  // At time 0 the washes are exactly the module's opacities (the still
  // frame is B45's frame).
  assert.deepEqual(
    still.haze.map((b) => b.opacity),
    HAZE_BANDS.map((b) => b.opacity),
  );
  assert.deepEqual(
    still.titleHaze.map((b) => b.opacity),
    TITLE_HAZE.map((b) => b.opacity),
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
  // The title haze bands keep their keys, heights and opacities (the
  // treatment is the title's own) and wobble with time.
  for (const [i, band] of TITLE_HAZE.entries()) {
    assert.equal(still.titleHaze[i].key, band.key);
    assert.equal(still.titleHaze[i].height, band.height);
    assert.equal(still.titleHaze[i].opacity, band.opacity);
    assert.equal(still.titleHaze[i].y, band.y + (-110));
    assert.notEqual(drifted.titleHaze[i].y, still.titleHaze[i].y, "the haze drifts");
  }
});

test("B46.4 the key light is consistent: the rim sits on the lit side of the sun on every map, and moves with the sun", () => {
  const mobile = { id: "m0", typeId: 0, x: 640, y: 388, seatColor: "#FF4D4D" };
  const art = BY_TYPE_ID[0];
  const [vx, , vw] = art.viewBox;
  const half = vw / 2;
  for (const map of MAPS) {
    const lighting = createLighting({});
    const frame = buildFrame(
      fixture({ terrain: { heights: rollingHeights(map.seed) }, mobiles: [mobile] }),
    );
    const rim = frame.passes[3].commands.find(
      (c) => c.kind === "stroke" && c.gameplay && c.width === 2,
    );
    assert.ok(rim, `${map.id}: the terrain rim is drawn`);
    assert.equal(rim.side, lighting.side, `${map.id}: the rim is on the lit side`);
    assert.equal(rim.stroke, lighting.key.color, `${map.id}: the rim carries the key light`);
    const mobileRim = frame.passes[3].commands.find(
      (c) => c.kind === "stroke" && c.clipRect,
    );
    assert.ok(mobileRim, `${map.id}: the mobile rim is drawn`);
    assert.deepEqual(
      mobileRim.clipRect,
      lighting.side === "left" ? [vx, art.viewBox[1], half, art.viewBox[3]] : [vx + half, art.viewBox[1], half, art.viewBox[3]],
      `${map.id}: the mobile rim is clipped to the lit half`,
    );
  }
  // One light, one agreement: moving the sun moves the rim with it.
  const flipped = buildFrame(
    fixture({ sun: { x: 400, y: 100 }, mobiles: [mobile] }),
  );
  const flippedRim = flipped.passes[3].commands.find(
    (c) => c.kind === "stroke" && c.gameplay && c.width === 2,
  );
  assert.equal(flippedRim.side, "right", "the rim follows the sun");
  const flippedMobile = flipped.passes[3].commands.find(
    (c) => c.kind === "stroke" && c.clipRect,
  );
  assert.equal(flippedMobile.clipRect[0], vx + half, "the mobile rim follows the sun");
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
  const sun = a.passes[0].commands.find((c) => c.fill === resolve("sky.sunCore"));
  assert.ok(sun.alpha < 1, "the glow breathes below full alpha");
  assert.ok(sun.alpha >= 1 - 0.08 - 1e-9, "the breath is bounded");
});

test("B46.6 the scene palette did not drift: the fifteen scene tokens are unchanged (B54 added design/ui separately)", () => {
  const palette = JSON.parse(readSource("art/palette.json"));
  const tokens = ["sky", "fill", "accent"].flatMap((cat) =>
    Object.keys(palette[cat]).map((key) => `${cat}.${key}`),
  );
  assert.equal(tokens.length, 15, "fifteen scene tokens");
  for (const token of tokens) {
    assert.equal(TOKENS[token], palette[token.split(".")[0]][token.split(".")[1]].hex);
  }
  // B54 added the 2026-12-29 design palette and the mockups' extras; the
  // old scene tokens stay intact so the current renderer is unchanged.
  assert.ok(Object.keys(palette.design).length > 0);
  assert.ok(Object.keys(palette.ui).length > 0);
  assert.equal(Object.keys(TOKENS).length, 15 + Object.keys(palette.design).length + Object.keys(palette.ui).length);
});

test("B46.7 one art direction: the battle frame renders through title-art.js and the motion does not fork it", () => {
  const src = readSource("client/render/canvas2d.js");
  assert.match(src, /from\s+["']\.\.\/\.\.\/art\/src\/title-art\.js["']/);
  assert.ok(!/const\s+SKY_BANDS\s*=/.test(src), "do not fork SKY_BANDS");
  assert.ok(!/const\s+TITLE_HAZE\s*=/.test(src), "do not fork TITLE_HAZE");
  const frame = buildFrame(fixture());
  assert.equal(frame.skyBands, SKY_BANDS);
  assert.equal(frame.keyLightToken, TITLE_KEY_LIGHT);
  for (const [i, band] of TITLE_HAZE.entries()) {
    assert.equal(frame.titleHaze[i].key, band.key);
    assert.equal(frame.titleHaze[i].height, band.height);
    assert.equal(frame.titleHaze[i].opacity, band.opacity);
  }
  // The motion lives in the renderer's own constants; title-art.js stays
  // pure data (no animation constants forked into it).
  const titleSrc = readSource("art/src/title-art.js");
  assert.ok(!/Math\.sin|Math\.cos|requestAnimationFrame/.test(titleSrc));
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

    await t.test("B46.1 live frame: at least four layers separated by value", () => {
      const s = report.strips;
      const means = [s.skyTop, s.skyUpper, s.farBand, s.nearBand];
      assert.equal(means.length, 4, "four depth strips sampled");
      for (let i = 0; i < means.length; i += 1) {
        for (let j = i + 1; j < means.length; j += 1) {
          assert.ok(
            Math.abs(means[i] - means[j]) >= 8,
            `strips ${i} and ${j} separated by value (${means[i].toFixed(1)} vs ${means[j].toFixed(1)})`,
          );
        }
      }
    });

    await t.test("B46.2 live frame: the haze is real — the far layer's contrast against the sky is lower than the near layer's", () => {
      const h = report.haze;
      assert.ok(h.farDelta < h.nearDelta, `far ${h.farDelta.toFixed(1)} < near ${h.nearDelta.toFixed(1)} against the sky`);
    });

    await t.test("B46.3 live frame: alive but calm — two frames a second apart differ, and by little", () => {
      const a = report.alive;
      // "Something moves": the haze drift, the glow breath and the crawl
      // shift every pixel a little — the mean difference is the calm
      // measure (≤ 4/255 ≈ 1.6 %). A thin silhouette edge creeping ≤ 2 px
      // a second is the crawl itself, not a distraction.
      assert.ok(a.meanDelta > 0, "something moves");
      assert.ok(a.meanDelta <= 4, `the difference is small (mean Δ ${a.meanDelta.toFixed(2)}/255)`);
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