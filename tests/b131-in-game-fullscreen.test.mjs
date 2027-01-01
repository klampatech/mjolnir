// tests/b131-in-game-fullscreen.test.mjs — B131: the in-game screen fills the
// window — no gradient padding, and it scales.
//
// The pure cover math is pinned here; the claims that name a real browser
// (the battle stage/canvas fills every viewport, the HUD frame keeps its
// contain fit with every outer panel inside, no HUD text overlap at any of
// the five sizes, the canvas backing store is the frame × dpr with the scene
// mapped uniformly, and Reduce motion / Animated backgrounds still toggle at
// every size) run in headless Chromium through tests/browser/b131_probe.py.
// The probe FAILS (non-zero, no JSON) when Chromium cannot launch.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import {
  DESIGN_HEIGHT,
  DESIGN_WIDTH,
  coverTransform,
  frameBackingStoreSize,
} from "../client/stage.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b131_probe.py");

const SIZES = [
  [1024, 768],
  [1280, 720],
  [1440, 900],
  [1550, 1150],
  [1920, 1080],
];

const HUD_PANELS = {
  moon: [24, 16, 220, 90],
  timer: [1100, 16, 156, 90],
  power: [640, 536, 610, 166],
};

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
        resolvePromise({ child, port: Number(m[1]), base: `http://127.0.0.1:${m[1]}` });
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
      reject(new Error(`b131 browser probe timed out\n${stdout}\n${stderr}`));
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

function near(actual, expected, label, tol = 0.75) {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${label}: expected ${expected} ±${tol}, got ${actual}`,
  );
}

function rectNear(a, b, label, tol = 1.5) {
  near(a.x, b.x, `${label}.x`, tol);
  near(a.y, b.y, `${label}.y`, tol);
  near(a.w, b.w, `${label}.w`, tol);
  near(a.h, b.h, `${label}.h`, tol);
}

function expectedFit(vw, vh) {
  const scale = Math.min(vw / DESIGN_WIDTH, vh / DESIGN_HEIGHT);
  const width = DESIGN_WIDTH * scale;
  const height = DESIGN_HEIGHT * scale;
  return { scale, width, height, x: (vw - width) / 2, y: (vh - height) / 2 };
}

function designBox(design, fit) {
  const [x, y, w, h] = design;
  return {
    x: fit.x + x * fit.scale,
    y: fit.y + y * fit.scale,
    w: w * fit.scale,
    h: h * fit.scale,
  };
}

test("B131.0 the battle frame covers the viewport uniformly: the cover transform never letterboxes or stretches the 1280×720 scene", () => {
  for (const [w, h] of SIZES) {
    const cover = coverTransform(w, h);
    const expected = Math.max(w / DESIGN_WIDTH, h / DESIGN_HEIGHT);
    near(cover.scale, expected, `${w}x${h} cover scale`, 1e-9);
    near(cover.width, DESIGN_WIDTH * expected, `${w}x${h} cover width`, 1e-9);
    near(cover.height, DESIGN_HEIGHT * expected, `${w}x${h} cover height`, 1e-9);
    assert.ok(cover.width >= w - 1e-9 && cover.height >= h - 1e-9, `${w}x${h}: covers the frame`);
    assert.ok(
      Math.abs(cover.width - w) < 1e-9 || Math.abs(cover.height - h) < 1e-9,
      `${w}x${h}: touches both frame axes (cover, not letterbox)`,
    );
    assert.ok(cover.offsetX <= 1e-9 && cover.offsetY <= 1e-9, `${w}x${h}: centred crop offsets`);
    assert.ok(
      Math.abs(cover.width / cover.height - DESIGN_WIDTH / DESIGN_HEIGHT) < 1e-9,
      `${w}x${h}: the scene stays 16:9 (never stretched)`,
    );
    const backing = frameBackingStoreSize(w, h, 1);
    assert.equal(backing.width, Math.round(w));
    assert.equal(backing.height, Math.round(h));
    assert.equal(backing.cssWidth, w);
    assert.equal(backing.cssHeight, h);
  }
});

test("B131.1 real browser: the in-game screen fills 1024×768 … 1920×1080, the HUD frame scales with every outer panel inside, no HUD text overlaps, the canvas backing store follows the frame, and the Reduce motion / Animated backgrounds settings work at every size", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 180000);
    assert.equal(
      probe.status,
      0,
      `b131 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());

    assert.deepEqual(report.errors.console_errors, [], "zero console errors");
    assert.deepEqual(report.errors.page_errors, [], "zero page errors");
    assert.deepEqual(report.errors.unhandled_rejections, [], "zero unhandled rejections");
    assert.deepEqual(report.errors.bad_responses, [], "no failed responses");
    assert.deepEqual(report.errors.failed_requests, [], "no failed requests");

    for (const [w, h] of SIZES) {
      const key = `${w}x${h}`;
      const b = report.battle[key];
      assert.ok(b, `${key}: battle measured at this size`);
      assert.equal(b.stageDataBattle, "true", `${key}: the battle stage is in its full-window mode`);
      // 1. the in-game screen fills the viewport; the menu gradient is hidden.
      rectNear(b.stage, { x: 0, y: 0, w, h }, `${key} battle stage fills viewport`, 1);
      rectNear(b.canvas, { x: 0, y: 0, w, h }, `${key} battle canvas fills viewport`, 1);
      assert.equal(b.backdropVisibility, "hidden", `${key}: the menu gradient backdrop is hidden in battle`);
      assert.ok(
        b.corners.every((c) => !c.inMenuBackdrop && c.family !== "menuBackground"),
        `${key}: no corner of the viewport shows the menu gradient (${JSON.stringify(b.corners)})`,
      );
      assert.deepEqual(b.scroll, { width: w, height: h }, `${key}: no scroll overflow`);

      // 4. canvas backing store = frame × dpr; the scene map is uniform cover.
      assert.equal(b.dpr, 1, `${key}: dpr 1`);
      assert.equal(b.canvasBacking.width, Math.round(b.canvas.w * b.dpr), `${key}: backing width = cssWidth × dpr`);
      assert.equal(b.canvasBacking.height, Math.round(b.canvas.h * b.dpr), `${key}: backing height = cssHeight × dpr`);
      const cover = coverTransform(w, h);
      assert.ok(cover.width >= w && cover.height >= h, `${key}: the scene covers the frame`);
      assert.ok(Array.isArray(b.canvasSamples) && b.canvasSamples.length === 5, `${key}: sampled the drawn canvas`);
      assert.ok(
        b.canvasSamples.every((px) => px[3] === 255),
        `${key}: the scene paints every corner of the frame (not letterboxed/transparent): ${JSON.stringify(b.canvasSamples)}`,
      );
      assert.ok(
        new Set(b.canvasSamples.map((px) => px.slice(0, 3).join(","))).size >= 2,
        `${key}: the frame is the painted scene, not one flat fill`,
      );

      // 2. the HUD frame scales with the viewport (contain) and the outer
      // panels are fully on screen and fully inside the frame.
      const fit = expectedFit(w, h);
      const frame = { x: fit.x, y: fit.y, w: fit.width, h: fit.height };
      rectNear(b.battleRoot, frame, `${key} HUD frame`, 1.5);
      rectNear(b.hud, frame, `${key} HUD root`, 1.5);
      for (const [name, design] of Object.entries(HUD_PANELS)) {
        const panel = b.panels[name];
        assert.ok(panel, `${key}: HUD panel ${name} rendered`);
        const want = designBox(design, fit);
        rectNear(panel, want, `${key} HUD ${name}`, 2.5);
        assert.ok(
          panel.x >= -0.5 && panel.y >= -0.5 && panel.right <= w + 0.5 && panel.bottom <= h + 0.5,
          `${key}: HUD ${name} is fully on screen`,
        );
        assert.ok(
          panel.x >= frame.x - 0.5 &&
            panel.y >= frame.y - 0.5 &&
            panel.right <= frame.x + frame.w + 0.5 &&
            panel.bottom <= frame.y + frame.h + 0.5,
          `${key}: HUD ${name} is fully inside the HUD frame`,
        );
      }

      // 3. the HUD's text layout re-measured at this size: every text inside
      // its panel and no pairwise text-rect overlap.
      assert.ok(b.textCount >= 30, `${key}: the HUD rendered its text (${b.textCount})`);
      assert.deepEqual(b.textOutside, [], `${key}: every HUD text rect is inside its panel`);
      assert.deepEqual(b.overlaps, [], `${key}: no HUD text overlaps`);

      // 5. Reduce motion and Animated backgrounds toggle and persist.
      const s = report.settings[key];
      assert.ok(s, `${key}: settings measured`);
      assert.equal(s.initial.reduceMotion.checked, false, `${key}: Reduce motion starts off`);
      assert.equal(s.initial.parallax.checked, true, `${key}: Animated backgrounds starts on`);
      assert.notEqual(s.initial.gradientAnimation, "none", `${key}: menu gradient animates by default`);
      assert.equal(s.afterReduceMotion.htmlReduce, "true", `${key}: Reduce motion sets html data-reduce-motion`);
      assert.equal(s.afterReduceMotion.reduceMotion.checked, true, `${key}: Reduce motion checkbox checks`);
      assert.equal(s.afterReduceMotion.reduceMotion.value, "true", `${key}: Reduce motion data-value true`);
      assert.equal(s.afterReduceMotion.stored.reduceMotion, true, `${key}: Reduce motion persisted`);
      assert.equal(s.afterReduceMotion.gradientAnimation, "none", `${key}: Reduce motion stops the ambient animation`);
      assert.equal(s.afterAnimatedBackgrounds.parallax.checked, false, `${key}: Animated backgrounds toggles off`);
      assert.equal(s.afterAnimatedBackgrounds.parallax.value, "false", `${key}: Animated backgrounds data-value false`);
      assert.equal(s.afterAnimatedBackgrounds.stored.parallax, false, `${key}: Animated backgrounds persisted`);
      assert.equal(s.afterAnimatedBackgrounds.htmlReduce, "true", `${key}: Reduce motion still on after the second toggle`);
    }
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});
