// tests/b141-sky-carries-theme.test.mjs — B141: the haze does not wash
// the sky.
//
// The six level scenes each carry their theme's own five-stop sky
// gradient (art/src/themes/<theme>.js, drawn by client/render/
// canvas2d.js). Before B141 the four amber haze bands stacked over the
// full frame — 45.6 % #FFC24B over every sky — so all six levels
// rendered the same warm tan sky. B141 clips each band to the terrain
// side of the horizon (its pair's gap), so the sky carries the theme's
// own gradient and the mockup's single sun-coloured backlight wash
// (B104) is the only wash it carries.
//
// This test measures the sky ON THE SCREEN: the probe
// (tests/browser/b141_probe.py) runs all six scenes on their own maps
// in a real headless browser and asserts, from pixels — not from the
// data — that the top band is the theme's first sky stop (within
// tolerance, not washed toward #FFC24B), that every sky sample sits on
// the theme's gradient interpolation (a drifting sky fails), that the
// rendered sky is closest to its own designer mockup PNG (all six
// mockup PNGs are opened and read off their pixels, and the committed
// side-by-side's live half is compared with its mockup half), and that
// the backlight haze is still the theme's sun colour at the mockup's
// falloff. A scene whose sky drifts from its theme's gradient fails
// the probe, and the probe failing fails this test.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b141_probe.py");

const SCENE_IDS = [
  "sunset-dock",
  "moonlit-jungle",
  "glacier",
  "lava-cavern",
  "toxic-swamp",
  "neon-dusk",
];

// The scenes whose top of frame is NOT sky: moonlit jungle's canopy band,
// toxic swamp's root band and (B156) the lava cavern's own ceiling band.
// Their top sample is checked unwashed; the sky bands below carry the
// gradient. The probe asserts the same exclusion.
const TOP_BAND_SCENE_ART = new Set(["moonlit-jungle", "toxic-swamp", "lava-cavern"]);

const TOL = 6;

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
      reject(new Error(`b141 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B141.1 real browser: the six levels' skies carry their theme gradients, not the amber haze", async () => {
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
      `b141 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    let report;
    try {
      report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    } catch {
      assert.fail(`b141 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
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
    for (const scene of report.scenes) {
      // Criterion 1: the sky band is not washed toward #FFC24B, and in
      // the scenes whose top of frame is sky the top band is the
      // theme's first sky stop within tolerance (the probe asserted it;
      // the numbers are re-checked here). Moonlit jungle's top of frame
      // is the scene's own canopy band, toxic swamp's is its own root
      // band and B156's lava cavern is the cavern CEILING (its own
      // stalactite band) — checked unwashed, their sky bands below
      // carry the gradient.
      const amber = [255, 194, 75];
      assert.ok(
        Math.hypot(...scene.top.map((c, i) => c - amber[i])) >= 100,
        `${scene.scene}: top band ${scene.top} is washed toward #FFC24B`,
      );
      if (!TOP_BAND_SCENE_ART.has(scene.scene)) {
        assert.ok(
          Math.max(...scene.top.map((c, i) => Math.abs(c - scene.firstStop[i]))) <= 8,
          `${scene.scene}: top band ${scene.top} vs first stop ${scene.firstStop}`,
        );
      }
      // Criteria 2 + 3: every sky sample sits on the theme's gradient —
      // a drifting sky fails.
      assert.ok(
        scene.maxDrift <= TOL,
        `${scene.scene}: sky drifts ${scene.maxDrift} from the theme gradient (> ${TOL})`,
      );
      // Criteria 4 + 8: all six rendered skies are closest to their
      // own mockup PNG's sky (read off the mockup image, not a literal).
      assert.ok(scene.pairwise, `${scene.scene}: no mockup comparison`);
      assert.equal(scene.pairwise.liveY, 100, "rendered sky sampled at the sky row");
      assert.equal(scene.pairwise.mockupY, 140, "mockup sky read at the clear row");
      assert.ok(
        scene.pairwise.own < Math.min(...Object.values(scene.pairwise.others)),
        `${scene.scene}: rendered sky is not closest to its own mockup`,
      );
      // Criterion 5: the backlight haze is the theme's sun colour at
      // the mockup's falloff, and the sky carries no amber wash.
      assert.equal(scene.haze.color, scene.sun);
      assert.equal(scene.haze.y0, 340);
      assert.equal(scene.haze.y1, 620);
      assert.equal(scene.haze.maxAlpha, scene.scene === "glacier" ? 0.13 : 0.28);
    }
    // Criterion 7: the committed side-by-side was opened and its two
    // halves compared — the mockup half is the level-3.png PNG and the
    // live half's sky agrees with it (a stale/drifted capture fails).
    assert.ok(report.sideBySide && report.sideBySide.ok === true, "side-by-side read");
    assert.equal(report.sideBySide.rowY, 140);
    assert.ok(report.sideBySide.drift <= 40, "live half agrees with the mockup half");
    assert.ok(
      report.sideBySide.mockupSky.every(
        (c, i) => Math.abs(c - report.sideBySide.mockupPngSky[i]) <= 2,
      ),
      "the side-by-side's mockup half is the designer's level-3.png",
    );
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});