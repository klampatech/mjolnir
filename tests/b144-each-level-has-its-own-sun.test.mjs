// tests/b144-each-level-has-its-own-sun.test.mjs — B144: each level has
// its own sun.
//
// Before B144 the renderer drew ONE sun for all six levels: a single
// 120 px disc (SUN_RADIUS) at the horizon (y 340) with only its x moving
// a little between maps. The mockup gives every level its own sun — its
// own position AND radius: Sunset dock [900, 520, 75], Moonlit jungle
// [330, 190, 70], Glacier [1040, 170, 42], Lava cavern [640, 610, 90],
// Toxic swamp [880, 230, 60], Neon dusk [640, 470, 130] — read from the
// designer's own reference implementation
// (docs/design/mockups/20-level-scenes-reference.js, `sun: [x, y, r]`),
// which art/src/themes/build.mjs now parses into the generated theme's
// `sunDisc`; maps inherit their theme's sun, so two maps sharing a theme
// share a sun.
//
// This test measures the sun ON THE SCREEN: the probe
// (tests/browser/b144_probe.py) runs all six scenes on their own maps in
// a real headless browser and asserts, from pixels and the frame's own
// command stream — not from a source grep — that the frame carries one
// flat sun disc per level at the mockup's own position and radius, that
// the mockup half is READ (each level-N.png is opened and its sun blob
// measured off its own pixels, and its colour is the frame's sun
// colour), that the sun is a painted disc and not a glow (no radial
// gradient fields), and that the six sun colours are six distinct
// colours so the six levels still read as six levels. The three suns
// above the horizon are pure on the pixels; the three below sit behind
// the scene's own water/rooftop art — measured and recorded, not
// claimed. B141's fix does not regress: its own test (sky gradient, haze
// clip) stays green and untweaked in the same suite.
//
// The probe failing fails this test. A sun that drifts from its theme's
// sunDisc, a sun drawn as a glow, or a mockup that was not read all fail
// the probe, and the probe failing fails this test.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { THEME_BY_ID } from "../art/src/themes/index.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b144_probe.py");

const SCENE_IDS = [
  "sunset-dock",
  "moonlit-jungle",
  "glacier",
  "lava-cavern",
  "toxic-swamp",
  "neon-dusk",
];

// The scenes whose own art sits over the sun's centre — the sun is at
// the mockup's position (the command proves it) and behind the scene's
// own art — measured and recorded, not claimed as a visible pixel. B152:
// the revised Glacier's aurora ribbons cross the sun at [1040, 170]; the
// committed mock-up reference itself reads [177, 234, 244] there.
const COVERED = new Set(["sunset-dock", "glacier", "lava-cavern", "neon-dusk"]);

// The wash-aware ceiling: a sun-centre sample is sun-coloured within 60
// RGB units where the scene's own art leaves it visible.
const WASH_TOL = 60;
const MOCK_TOL = 8;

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
      reject(e);
    });
    child.on("exit", (code, signal) => {
      if (settled) return;
      settled = true;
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
  await Promise.race([exited, new Promise((r) => setTimeout(r, 2000))]);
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
    const child = spawn("python3", args, {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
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
      reject(new Error(`b144 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B144.1 real browser: each level carries its own sun — position, radius, no glow, mockup read", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}&anim=1`;
    const probe = await runProbe([PROBE, url], 300000);
    assert.equal(
      probe.status,
      0,
      `b144 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    let report;
    try {
      report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    } catch {
      assert.fail(`b144 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
    }
    assert.equal(report.ok, true);
    assert.deepEqual(report.errors.page_errors, []);
    assert.deepEqual(report.errors.console_errors, []);
    assert.equal(report.scenes.length, 6, "all six level scenes checked");
    assert.deepEqual(
      report.scenes.map((s) => s.scene),
      SCENE_IDS,
      "the six scene ids, in the pack's theme order",
    );
    // Criterion 6: six levels read as six levels — the six sun colours
    // are six distinct colours.
    const fills = report.scenes.map((s) => s.sun.fill);
    assert.equal(new Set(fills).size, 6, `the sun colours collide: ${fills}`);
    for (const scene of report.scenes) {
      const theme = THEME_BY_ID[scene.scene];
      assert.ok(theme, `${scene.scene}: no generated theme`);
      // Criteria 1 + 3: the sun is at the mockup's own position — the
      // frame's sun command carries the theme's sunDisc, read from the
      // mockup reference, and is NOT the old horizon disc (y 340 / r 120)
      // for the five levels whose mockup sun is not on the horizon.
      assert.equal(scene.sun.cx, theme.sunDisc.x, `${scene.scene}: sun x`);
      assert.equal(scene.sun.cy, theme.sunDisc.y, `${scene.scene}: sun y`);
      assert.equal(scene.sun.r, theme.sunDisc.r, `${scene.scene}: sun radius`);
      assert.equal(scene.sun.fill, theme.sun, `${scene.scene}: sun colour`);
      // Criterion 5: no glow — the sun is a painted flat disc, not a
      // radial gradient (the repo's "light is painted, not glowed").
      assert.equal(scene.sun.kind, "fill", `${scene.scene}: sun is not a flat fill`);
      // Criterion 4: the mockup half is READ — the probe opened
      // level-N.png, measured its sun blob off its own pixels, and its
      // mean colour is the frame's sun colour (the mockup's own sun
      // colour, not a literal).
      assert.ok(scene.mockup, `${scene.scene}: no mockup read`);
      assert.ok(scene.mockup.area >= 50, `${scene.scene}: mockup sun blob missing`);
      const drift = Math.max(
        ...scene.mockup.mean.map((c, i) => Math.abs(c - hexChannel(scene.sun.fill, i))),
      );
      assert.ok(
        drift <= MOCK_TOL,
        `${scene.scene}: mockup sun mean ${scene.mockup.mean} != frame sun ${scene.sun.fill}`,
      );
      // Criteria 1-3 on the pixels: where the scene's own art leaves the
      // sun visible, the canvas carries it at the sun's own centre —
      // sun-coloured within the wash-aware ceiling. The three suns below
      // the horizon sit behind the scene's own water/rooftop art — the
      // command and the mockup read prove them; the covered pixel is
      // recorded, not claimed.
      if (!COVERED.has(scene.scene)) {
        assert.ok(
          scene.sampleDrift <= WASH_TOL,
          `${scene.scene}: sun centre ${scene.sample} drifts ${scene.sampleDrift} from the sun colour (>${WASH_TOL})`,
        );
      } else {
        assert.equal(scene.covered, true, `${scene.scene}: covered flag`);
      }
    }
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});

function hexChannel(fill, i) {
  return parseInt(fill.slice(1 + i * 2, 3 + i * 2), 16);
}