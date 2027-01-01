// tests/b94-full-screen.test.mjs — B94: the game is a full screen.
//
// The frame math is pinned in node; the claims that name a real browser
// (the app fills the viewport at four window sizes, the stage fits and stays
// centred, the menu background covers the whole viewport, the canvas
// backing store follows cssWidth × devicePixelRatio across resizes and a dpr
// change, the ready room and HUD design boxes still land where the design
// puts them, the Fullscreen checkbox drives the browser's Fullscreen API)
// run in headless Chromium through tests/browser/b94_probe.py. The probe
// FAILS (non-zero, no JSON) when Chromium cannot launch; it never skips.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import {
  DESIGN_HEIGHT,
  DESIGN_WIDTH,
  MIN_BACKDROP_SIDE,
  backdropBounds,
  backingStoreSize,
  coverTransform,
  fitStage,
} from "../client/stage.js";
import {
  fullscreenSupported,
  isFullscreen,
  onFullscreenChange,
  setFullscreen,
} from "../client/fullscreen.js";
import { createSettingsScreen } from "../client/ui/settings.js";
import { createMemoryStorage } from "../art/src/ui/preferences.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b94_probe.py");
const VERDICTS = join(REPO, "docs", "playtest", "screenshot-verdicts.md");

const SIZES = [
  [1280, 720],
  [1440, 900],
  [1920, 1080],
  [1280, 1600],
];

const READY_PANELS = {
  "title-bar": [24, 18, 1232, 64],
  slots: [24, 96, 836, 380],
  stage: [876, 96, 380, 200],
  mobile: [876, 308, 380, 200],
  chat: [24, 494, 600, 206],
  "turn-time": [636, 494, 224, 206],
  items: [24, 586, 600, 114],
};
const HUD_PANELS = {
  moon: [24, 16, 220, 90],
  wind: [540, 16, 200, 90],
  timer: [1100, 16, 156, 90],
  "turn-order": [24, 536, 250, 166],
  "angle-gauge": [286, 536, 344, 166],
  power: [640, 536, 610, 166],
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startStaticServer() {
  return new Promise((resolve, reject) => {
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
        resolve({ child, port: Number(m[1]), base: `http://127.0.0.1:${m[1]}` });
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
  const exited = new Promise((resolve) => child.once("exit", resolve));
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
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return server;
}

async function stopGameServer(server) {
  await new Promise((resolve) => {
    server.closeAllConnections?.();
    server.close(() => resolve());
  });
}

function runProbe(args, timeoutMs, env = process.env) {
  return new Promise((resolve, reject) => {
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
      reject(new Error(`b94 browser probe timed out\n${stdout}\n${stderr}`));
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
      resolve({ status, stdout, stderr });
    });
  });
}

function pngSize(path) {
  const buf = readFileSync(path);
  assert.ok(buf.length > 24, "PNG has a header");
  assert.equal(buf.toString("ascii", 1, 4), "PNG", "file is a PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function near(actual, expected, label, tolerance = 2) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected} ±${tolerance}, got ${actual}`,
  );
}

function boxNear(actual, expected, label, tolerance = 2) {
  assert.ok(actual, `${label} exists`);
  near(actual.x, expected.x, `${label}.x`, tolerance);
  near(actual.y, expected.y, `${label}.y`, tolerance);
  near(actual.w, expected.w, `${label}.w`, tolerance);
  near(actual.h, expected.h, `${label}.h`, tolerance);
}

function expectedStage(vw, vh) {
  const scale = Math.min(vw / DESIGN_WIDTH, vh / DESIGN_HEIGHT);
  const width = DESIGN_WIDTH * scale;
  const height = DESIGN_HEIGHT * scale;
  return { scale, width, height, x: (vw - width) / 2, y: (vh - height) / 2 };
}

function designBox(design, stage) {
  const [x, y, w, h] = design;
  return {
    x: stage.x + x * stage.scale,
    y: stage.y + y * stage.scale,
    w: w * stage.scale,
    h: h * stage.scale,
  };
}

function rectNear(a, b, label, tolerance = 2) {
  near(a.x, b.x, `${label}.x`, tolerance);
  near(a.y, b.y, `${label}.y`, tolerance);
  near(a.w, b.w, `${label}.w`, tolerance);
  near(a.h, b.h, `${label}.h`, tolerance);
}

function rgbDistance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

// ───────────────────────────── 1. the fit math ─────────────────────────────

test("B94.1 the 1280 × 720 design stage scales to FIT (contain, centred) at every window size", () => {
  const cases = [
    [1280, 720, 1, 0, 0],
    [1440, 900, 1.125, 0, 45],
    [1920, 1080, 1.5, 0, 0],
    [1280, 1600, 1, 0, 440],
    // A wide window: the height limits the scale, the frame is centred
    // horizontally — contain, never cover, so nothing is cropped.
    [2560, 720, 1, 640, 0],
    // A narrow window: the width limits the scale.
    [640, 720, 0.5, 0, 180],
  ];
  for (const [vw, vh, scale, x, y] of cases) {
    const fit = fitStage(vw, vh);
    near(fit.scale, scale, `${vw}x${vh} scale`, 1e-9);
    near(fit.width, DESIGN_WIDTH * scale, `${vw}x${vh} width`, 1e-6);
    near(fit.height, DESIGN_HEIGHT * scale, `${vw}x${vh} height`, 1e-6);
    near(fit.x, x, `${vw}x${vh} x`, 1e-9);
    near(fit.y, y, `${vw}x${vh} y`, 1e-9);
    assert.ok(fit.x >= -1e-9 && fit.y >= -1e-9, `${vw}x${vh}: inside the viewport origin`);
    assert.ok(fit.x + fit.width <= vw + 1e-9, `${vw}x${vh}: inside the viewport width`);
    assert.ok(fit.y + fit.height <= vh + 1e-9, `${vw}x${vh}: inside the viewport height`);
    assert.ok(
      Math.abs(fit.width / fit.height - 16 / 9) < 1e-9,
      `${vw}x${vh}: always the 16:9 frame`,
    );
    // contain: one axis touches the viewport, the other fits inside.
    assert.ok(
      Math.abs(fit.width - vw) < 1e-6 || Math.abs(fit.height - vh) < 1e-6,
      `${vw}x${vh}: the stage touches one viewport edge (contain)`,
    );
  }
});

test("B94.1 canvas backing store is cssWidth × devicePixelRatio and changes on resize and dpr change", () => {
  const at1280 = backingStoreSize(1280, 720, 1);
  assert.equal(at1280.cssWidth, 1280);
  assert.equal(at1280.width, 1280);
  assert.equal(at1280.height, 720);
  assert.equal(at1280.width, Math.round(at1280.cssWidth * 1));

  const at1920 = backingStoreSize(1920, 1080, 1);
  assert.equal(at1920.cssWidth, 1920);
  assert.equal(at1920.width, 1920);
  assert.equal(at1920.height, 1080);
  assert.notEqual(at1920.width, at1280.width, "a resize changes the backing store");

  const dpr2 = backingStoreSize(1280, 720, 2);
  assert.equal(dpr2.dpr, 2);
  assert.equal(dpr2.width, Math.round(dpr2.cssWidth * 2));
  assert.equal(dpr2.width, 2560);
  assert.equal(dpr2.height, 1440);
  assert.notEqual(dpr2.width, at1280.width, "a dpr (zoom) change changes the backing store");

  const dpr2Hi = backingStoreSize(1440, 900, 2);
  assert.equal(dpr2Hi.width, Math.round(dpr2Hi.cssWidth * 2));
  assert.equal(dpr2Hi.width, 2880);
  assert.equal(dpr2Hi.height, 1620);

  // A missing/garbled dpr falls back to 1 rather than a zero-size canvas.
  assert.equal(backingStoreSize(1280, 720, 0).width, 1280);
  assert.equal(backingStoreSize(1280, 720, NaN).width, 1280);
});

test("B94.3 the menu gradient's square covers the whole viewport at every rotation", () => {
  // At the design viewport it is the design's own 1520 × 1520 at (-120, -400).
  const base = backdropBounds(1280, 720);
  assert.equal(base.side, MIN_BACKDROP_SIDE);
  assert.equal(base.left, -120);
  assert.equal(base.top, -400);
  for (const [vw, vh] of SIZES.concat([[2560, 720], [640, 720]])) {
    const b = backdropBounds(vw, vh);
    assert.ok(b.side >= Math.hypot(vw, vh), `${vw}x${vh}: side ≥ viewport diagonal`);
    assert.ok(b.left <= 0 && b.top <= 0, `${vw}x${vh}: starts left/above the viewport`);
    assert.ok(b.left + b.side >= vw, `${vw}x${vh}: reaches the right edge`);
    assert.ok(b.top + b.side >= vh, `${vw}x${vh}: reaches the bottom edge`);
    near(b.left + b.side / 2, vw / 2, `${vw}x${vh}: centred horizontally`, 1);
    near(b.top + b.side / 2, vh / 2, `${vw}x${vh}: centred vertically`, 1);
  }
});

// ───────────────────────────── 2. the Fullscreen setting ─────────────────────────────

test("B94.6 the Fullscreen setting is wired to the browser's Fullscreen API (unit)", async () => {
  const doc = {
    documentElement: {
      tagName: "HTML",
      async requestFullscreen() {
        doc.fullscreenElement = doc.documentElement;
      },
    },
    fullscreenElement: null,
    async exitFullscreen() {
      doc.fullscreenElement = null;
    },
    listeners: {},
    addEventListener(type, fn) {
      (this.listeners[type] ||= []).push(fn);
    },
    removeEventListener(type, fn) {
      this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn);
    },
    fire(type) {
      for (const fn of this.listeners[type] || []) fn();
    },
  };
  assert.equal(fullscreenSupported(doc), true);
  assert.equal(isFullscreen(doc), false);
  assert.equal(await setFullscreen(doc, true), true, "asking for fullscreen enters it");
  assert.equal(isFullscreen(doc), true);
  assert.equal(await setFullscreen(doc, false), false, "unchecking leaves fullscreen");
  assert.equal(isFullscreen(doc), false);

  // A refused request reports the browser's real state, not the wish.
  const refused = {
    documentElement: {
      async requestFullscreen() {
        throw new Error("not allowed");
      },
    },
    fullscreenElement: null,
    async exitFullscreen() {},
  };
  assert.equal(await setFullscreen(refused, true), false);

  // The fullscreenchange subscription fires and can be removed.
  const seen = [];
  const off = onFullscreenChange(doc, () => seen.push(isFullscreen(doc)));
  doc.fullscreenElement = doc.documentElement;
  doc.fire("fullscreenchange");
  assert.deepEqual(seen, [true]);
  off();
  doc.fire("fullscreenchange");
  assert.deepEqual(seen, [true], "unsubscribed listener no longer fires");
});

test("B94.6 the settings Fullscreen checkbox drives the Fullscreen API and follows its real state (unit)", async () => {
  function node(tag) {
    return {
      tagName: String(tag).toUpperCase(),
      id: "",
      textContent: "",
      attributes: {},
      children: [],
      listeners: {},
      style: {},
      hidden: false,
      value: "",
      checked: false,
      setAttribute(name, value) {
        this.attributes[name] = String(value);
        if (name === "id") this.id = String(value);
      },
      getAttribute(name) {
        return this.attributes[name];
      },
      removeAttribute(name) {
        delete this.attributes[name];
      },
      addEventListener(type, fn) {
        (this.listeners[type] ||= []).push(fn);
      },
      appendChild(child) {
        this.children.push(child);
        return child;
      },
      replaceChildren() {
        this.children.length = 0;
      },
      querySelector() {
        return null;
      },
    };
  }
  const html = node("html");
  const doc = {
    createElement: node,
    documentElement: html,
    fullscreenElement: null,
    async requestFullscreen() {
      doc.fullscreenElement = html;
    },
    async exitFullscreen() {
      doc.fullscreenElement = null;
    },
    listeners: {},
    addEventListener(type, fn) {
      (this.listeners[type] ||= []).push(fn);
    },
    removeEventListener(type, fn) {
      this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn);
    },
    fire(type) {
      for (const fn of this.listeners[type] || []) fn();
    },
  };
  html.requestFullscreen = () => doc.requestFullscreen();
  const screen = createSettingsScreen({
    storage: createMemoryStorage(),
    language: "en",
  });
  const root = screen.render(doc);
  const walk = (n, out = []) => {
    out.push(n);
    for (const c of n.children || []) walk(c, out);
    return out;
  };
  const box = walk(root).find((n) => n.attributes["data-setting"] === "video.fullscreen");
  assert.ok(box, "the Fullscreen checkbox rendered");
  assert.equal(box.checked, false, "the real window is not fullscreen");
  assert.equal(box.attributes["data-value"], "false");

  // Click: asks the browser for fullscreen; the browser grants it.
  for (const fn of box.listeners.click || []) fn({ preventDefault() {} });
  await sleep(10);
  assert.equal(isFullscreen(doc), true, "the click entered OS-level fullscreen");
  assert.equal(box.checked, true);
  assert.equal(box.attributes["data-value"], "true");

  // Click again: leaves fullscreen.
  for (const fn of box.listeners.click || []) fn({ preventDefault() {} });
  await sleep(10);
  assert.equal(isFullscreen(doc), false);
  assert.equal(box.checked, false);
  assert.equal(box.attributes["data-value"], "false");

  // A browser-initiated exit (Esc) syncs the checkbox, not just our clicks.
  for (const fn of box.listeners.click || []) fn({ preventDefault() {} });
  await sleep(10);
  assert.equal(box.checked, true);
  doc.fullscreenElement = null;
  doc.fire("fullscreenchange");
  assert.equal(box.checked, false, "the checkbox follows the browser's real state");
});

// ───────────────────────────── 3. the real browser ─────────────────────────────

test("B94.2 real browser: full screen at 1280×720, 1440×900, 1920×1080 and 1280×1600 — fit, background, crisp canvas, scaled DOM, fullscreen wiring", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  const dir = mkdtempSync(join(tmpdir(), "b94-fullscreen-"));
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}&anim=1`;
    const probe = await runProbe([PROBE, url, dir], 90000);
    assert.equal(
      probe.status,
      0,
      `b94 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());

    assert.deepEqual(report.events.console_errors, [], "zero console errors");
    assert.deepEqual(report.events.page_errors, [], "zero page errors");
    assert.deepEqual(report.events.bad_responses, [], "no failed asset requests");

    const NIGHT = [28, 13, 16]; // design.night — the old flat gutter colour

    // ── 1/2/3/7: the app fills the viewport, the frame fits and centres,
    // the menu background covers the whole viewport at every size ─────────
    for (const [w, h] of SIZES) {
      const key = `${w}x${h}`;
      const sample = report.sizes[key];
      assert.ok(sample, `${key} measured`);
      const { stage, title } = sample;
      const exp = expectedStage(w, h);

      // 1. The app IS the viewport: no scrollbar, no dead page below.
      assert.deepEqual(stage.viewport, { width: w, height: h }, `${key}: viewport`);
      assert.deepEqual(stage.scroll, { width: w, height: h }, `${key}: no scroll overflow`);
      rectNear(stage.app, { x: 0, y: 0, w, h }, `${key} #app`, 0.6);

      // 2. The 1280 × 720 stage fits (contain, centred) and stays 16:9.
      near(stage.stageScale, exp.scale, `${key}: stage scale`, 1e-4);
      rectNear(
        stage.stage,
        { x: exp.x, y: exp.y, w: exp.width, h: exp.height },
        `${key} #stage`,
        0.75,
      );
      assert.ok(
        Math.abs(stage.stage.w / stage.stage.h - 16 / 9) < 0.001,
        `${key}: the stage is 16:9`,
      );
      assert.ok(
        stage.stage.x >= -0.5 &&
          stage.stage.y >= -0.5 &&
          stage.stage.x + stage.stage.w <= w + 0.5 &&
          stage.stage.y + stage.stage.h <= h + 0.5,
        `${key}: the stage is contained (nothing cropped)`,
      );
      // The frame scales WITH the design: the title panel's design box
      // (250, 552, 780, 84) lands where the design puts it.
      rectNear(title.root, stage.stage, `${key} title root`, 0.75);
      boxNear(title.panel, designBox([250, 552, 780, 84], exp), `${key} title menu panel`, 2);
      for (const item of title.menuItems) {
        assert.ok(item.rect.w > 0 && item.rect.h > 0, `${key}: ${item.item} has a box`);
        assert.ok(
          item.rect.x >= -0.5 &&
            item.rect.y >= -0.5 &&
            item.rect.right <= w + 0.5 &&
            item.rect.bottom <= h + 0.5,
          `${key}: ${item.item} is inside the viewport`,
        );
      }

      // 3. The menu background covers the whole viewport, not only the frame.
      rectNear(stage.backdrop, { x: 0, y: 0, w, h }, `${key} #menu-backdrop`, 0.6);
      assert.ok(stage.background, `${key}: the menu background is on the page`);
      assert.equal(stage.background.family, "menuBackground");
      assert.equal(stage.background.icon, "hammer");
      assert.equal(
        stage.background.insideScreenRoot,
        false,
        `${key}: the background is hoisted to viewport level (not clipped to the frame)`,
      );
      rectNear(stage.background.rect, { x: 0, y: 0, w, h }, `${key} menu background`, 0.6);
      rectNear(stage.pattern, { x: 0, y: 0, w, h }, `${key} menu pattern`, 0.6);
      const g = stage.gradient;
      assert.ok(g, `${key}: the gradient layer exists`);
      assert.match(g.backgroundImage, /linear-gradient/, `${key}: the design gradient is painted`);
      assert.ok(g.left <= 0.5 && g.top <= 0.5, `${key}: gradient starts at/above the viewport`);
      assert.ok(g.left + g.width >= w - 0.5, `${key}: gradient reaches the right edge`);
      assert.ok(g.top + g.height >= h - 0.5, `${key}: gradient reaches the bottom edge`);
      assert.ok(g.width >= MIN_BACKDROP_SIDE, `${key}: gradient keeps the design's square size floor`);
      if (w === 1280 && h === 720) {
        near(g.left, -120, "design viewport: gradient left", 1);
        near(g.top, -400, "design viewport: gradient top", 1);
        near(g.width, 1520, "design viewport: gradient side", 1);
      }

      // Outside the frame the pixels are the same scene (not a black/flat gutter).
      const outside = sample.outside_pixels;
      if (exp.y > 8 || exp.x > 8) {
        assert.ok(
          Object.keys(outside).length > 0,
          `${key}: there is a region outside the frame to sample`,
        );
      }
      for (const [name, pixel] of Object.entries(outside)) {
        assert.ok(
          rgbDistance(pixel.rgb, NIGHT) > 25,
          `${key}: ${name} gutter is the scene, not the flat night colour (got ${pixel.rgb})`,
        );
      }
      if (outside.top && outside.bottom) {
        assert.notDeepEqual(
          outside.top.rgb,
          outside.bottom.rgb,
          `${key}: the scene outside the frame is the gradient, not one flat colour`,
        );
      }

      // 7. The four evidence screenshots are fresh, real and full-size.
      assert.ok(sample.screenshot.bytes > 10000, `${key}: screenshot has real bytes`);
      assert.deepEqual(
        pngSize(sample.screenshot.path),
        { width: w, height: h },
        `${key}: screenshot is ${w}×${h}`,
      );
    }

    // ── 4. the canvas backing store is cssWidth × dpr (dpr 1 + dpr 2) ────
    for (const [w, h] of SIZES) {
      const hud = report.battle[`${w}x${h}`];
      assert.equal(
        hud.canvasBacking.width,
        Math.round(hud.canvas.w * 1),
        `${w}x${h}: canvas backing width is cssWidth × dpr (dpr 1)`,
      );
      assert.equal(
        hud.canvasBacking.height,
        Math.round(hud.canvas.h * 1),
        `${w}x${h}: canvas backing height is cssHeight × dpr (dpr 1)`,
      );
      // B131: the in-game canvas fills the viewport (the frame), and the
      // design scene maps onto it with the uniform COVER transform (no
      // letterbox, no stretch).
      near(hud.canvas.w, w, `${w}x${h}: canvas cssWidth fills the viewport`, 0.75);
      near(hud.canvas.h, h, `${w}x${h}: canvas cssHeight fills the viewport`, 0.75);
      const cover = coverTransform(w, h);
      near(cover.scale, Math.max(w / DESIGN_WIDTH, h / DESIGN_HEIGHT), `${w}x${h}: cover scale`, 1e-9);
      assert.ok(cover.width >= w - 1e-6 && cover.height >= h - 1e-6, `${w}x${h}: cover fills both axes`);
      assert.ok(
        Math.abs(cover.width - w) < 1e-6 || Math.abs(cover.height - h) < 1e-6,
        `${w}x${h}: cover touches both edges (no letterbox)`,
      );
    }
    assert.notEqual(
      report.battle["1280x720"].canvasBacking.width,
      report.battle["1920x1080"].canvasBacking.width,
      "a resize changes the canvas backing store (1280 → 1920)",
    );

    const d2a = report.dpr2.at_1280x720.title.canvas;
    const d2b = report.dpr2.at_1440x900.title.canvas;
    assert.equal(d2a.width, 2560, "dpr 2 at 1280×720: backing is cssWidth × 2");
    assert.equal(d2a.height, 1440);
    assert.equal(d2b.width, 2880, "dpr 2 at 1440×900: backing is cssWidth × 2");
    assert.equal(d2b.height, 1620);
    assert.notEqual(d2a.width, d2b.width, "a resize at dpr 2 changes the backing store");
    assert.equal(
      d2a.width,
      Math.round(1280 * 2),
      "dpr 2 backing is exactly cssWidth × dpr",
    );

    // ── 5. the ready room and the HUD scale WITH the frame; B65's and
    // B67's rect claims still hold at every size (design coords scaled) ───
    for (const [w, h] of SIZES) {
      const key = `${w}x${h}`;
      const exp = expectedStage(w, h);
      const ready = report.readyRoom[key];
      assert.ok(ready, `${key}: ready room measured`);
      near(ready.stageScale, exp.scale, `${key}: ready room stage scale`, 1e-4);
      rectNear(
        ready.stage,
        { x: exp.x, y: exp.y, w: exp.width, h: exp.height },
        `${key} ready stage`,
        0.75,
      );
      rectNear(ready.root, ready.stage, `${key} ready room root`, 1);
      assert.deepEqual(ready.scroll, { width: w, height: h }, `${key}: no scroll in ready room`);
      for (const [name, box] of Object.entries(READY_PANELS)) {
        assert.ok(ready.panels[name], `${key}: ready panel ${name} rendered`);
        boxNear(
          ready.panels[name],
          designBox(box, exp),
          `${key} ready ${name}`,
          2.5,
        );
        assert.ok(
          ready.panels[name].x >= -1 &&
            ready.panels[name].y >= -1 &&
            ready.panels[name].right <= w + 1 &&
            ready.panels[name].bottom <= h + 1,
          `${key}: ready panel ${name} is inside the viewport`,
        );
      }
      boxNear(ready.ready, designBox([876, 520, 380, 70], exp), `${key} Ready button`, 2.5);
      boxNear(ready.leave, designBox([876, 642, 380, 56], exp), `${key} Leave button`, 2.5);

      const hud = report.battle[key];
      assert.equal(hud.missing, undefined, `${key}: battle HUD measured`);
      near(hud.stageScale, exp.scale, `${key}: battle stage scale`, 1e-4);
      // B131: the in-game stage fills the viewport; the HUD frame keeps the
      // contain fit inside it (designBox with exp), so every panel stays in
      // the viewport and in its design position.
      rectNear(
        hud.stage,
        { x: 0, y: 0, w, h },
        `${key} battle stage fills the viewport`,
        0.75,
      );
      rectNear(hud.canvas, hud.stage, `${key} battle canvas fills the stage`, 1);
      assert.deepEqual(hud.scroll, { width: w, height: h }, `${key}: no scroll in battle`);
      for (const [name, box] of Object.entries(HUD_PANELS)) {
        assert.ok(hud.panels[name], `${key}: HUD panel ${name} rendered`);
        boxNear(
          hud.panels[name],
          designBox(box, exp),
          `${key} HUD ${name}`,
          2.5,
        );
      }
      assert.ok(hud.textCount >= 30, `${key}: the HUD rendered its text (${hud.textCount})`);
      assert.deepEqual(hud.outside, [], `${key}: every HUD text rect is inside its panel`);
      assert.deepEqual(hud.overlaps, [], `${key}: no HUD text overlaps`);
    }

    // ── 6. the Fullscreen checkbox is wired to the browser's API ─────────
    const fs = report.fullscreen;
    assert.equal(fs.before.present, true, "the Fullscreen checkbox exists");
    assert.equal(fs.before.apiSupported, true, "the browser has the Fullscreen API");
    assert.equal(fs.before.fullscreenElement, null, "the window starts windowed");
    assert.equal(fs.before.checked, false, "the checkbox shows the real (windowed) state");
    assert.equal(fs.after_on.fullscreenElement, "HTML", "checking it enters OS-level fullscreen");
    assert.equal(fs.after_on.checked, true, "the checkbox is checked");
    assert.equal(fs.after_on.dataValue, "true");
    assert.equal(fs.after_off.fullscreenElement, null, "unchecking it leaves fullscreen");
    assert.equal(fs.after_off.checked, false);
    assert.equal(fs.after_off.dataValue, "false");
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});

// ───────────────────────────── 4. the committed evidence ─────────────────────────────

test("B94.7 the four committed screenshots exist at the four sizes and their verdicts are YES", () => {
  const shots = [
    ["b94-1280x720.png", 1280, 720],
    ["b94-1440x900.png", 1440, 900],
    ["b94-1920x1080.png", 1920, 1080],
    ["b94-1280x1600.png", 1280, 1600],
  ];
  const verdicts = readFileSync(VERDICTS, "utf8");
  for (const [name, width, height] of shots) {
    const path = join(REPO, "docs", "playtest", name);
    assert.ok(existsSync(path), `docs/playtest/${name} exists`);
    assert.ok(statSync(path).size > 10000, `docs/playtest/${name} is a real screenshot`);
    assert.deepEqual(pngSize(path), { width, height }, `${name} is ${width}×${height}`);
    const re = new RegExp(`^\\s*-\\s*${name.replace(".", "\\.")}:\\s*YES\\b`, "m");
    assert.match(verdicts, re, `${name}'s examined verdict is YES`);
  }
});

test("B94.2b the browser probe FAILS when the browser cannot launch (never skips)", async () => {
  const probe = await runProbe(
    [PROBE, "http://127.0.0.1:1/", tmpdir()],
    15000,
    { ...process.env, PLAYWRIGHT_BROWSERS_PATH: "/nonexistent-browser-path" },
  );
  assert.notEqual(
    probe.status,
    0,
    `probe must fail when Chromium cannot launch:\n${probe.stdout}\n${probe.stderr}`,
  );
  assert.equal(probe.stdout.trim(), "", "no JSON report is produced without a browser");
});
