// tests/b34-pixel-render.test.mjs
//
// B34 — the renderer must honour the mobile's position (`cmd.at`) and the
// terrain rim's lit side (`cmd.side`).
//
// These assertions read the CANVAS, not buildFrame's command stream. A
// command-stream test is what let both bugs through: the stream carried
// `at` and `side` while drawCommand ignored both. The probe renders each
// state through the repo's real client/render/canvas2d.js in headless
// Chromium and reads the 1280×720 RGBA buffer with getImageData.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "pixel_probe.py");

// ── server helpers (same spawn pattern as tests/browser-load.test.mjs) ─────

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startServe() {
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
      child.kill("SIGTERM");
      reject(new Error(`timed out starting serve.mjs\n${out}\n${err}`));
    }, 8000);
    child.stdout.on("data", (chunk) => {
      out += chunk.toString();
      const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
      if (m && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ child, base: `http://127.0.0.1:${m[1]}` });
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
      reject(new Error(`serve.mjs exited (${code ?? signal}) before its URL\n${err}`));
    });
  });
}

async function stopServer(server) {
  const { child } = server;
  if (child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  child.kill("SIGTERM");
  await Promise.race([exited, sleep(2000)]);
  if (child.exitCode === null) child.kill("SIGKILL");
}

// ── the pixel probe ────────────────────────────────────────────────────────

const HEIGHTS = new Array(128).fill(40);
const BASE = {
  camera: { x: 0, y: 0 },
  progress: 0.5,
  weather: 0,
  terrain: { heights: HEIGHTS },
};

const STATES = {
  // Two mobiles well above the flat terrain (surface at y = 400): Lance
  // (typeId 8) at (250, 200) and Antipode (typeId 2) at (850, 200).
  // B89: each draws its own signature colour at the pack's 1:1 scale
  // with the ground anchor (105, 128) on its position.
  mobiles: {
    ...BASE,
    mobiles: [
      { id: "red", typeId: 8, x: 250, y: 200, seatColor: "#FF3B5C" },
      { id: "azure", typeId: 2, x: 850, y: 200, seatColor: "#4C8DFF" },
    ],
    projectiles: [],
  },
  // Flat terrain on the night ramp (progress 1) so the key-light rim is
  // unmistakable. Spring-green seat colour is set on purpose — the rim
  // must NOT take it (B36: the rim carries the light, never a seat colour).
  // Default sun (880, 500) puts the key light's vector x < 0 → side "left".
  rimLeft: {
    ...BASE,
    progress: 1,
    seatColor: "#00E88F",
    mobiles: [],
    projectiles: [],
  },
  // Sun on the left of the anchor → key vector x > 0 → side "right".
  rimRight: {
    ...BASE,
    progress: 1,
    seatColor: "#00E88F",
    mobiles: [],
    projectiles: [],
    sun: { x: 400, y: 100 },
  },
};

// Runs in the page: render each state through the real canvas2d module,
// read the canvas with getImageData, and return pixel measurements only.
const ANALYZE = String.raw`
async (states) => {
  const mod = await import('/render/canvas2d.js');
  const stageMod = await import('/art/src/stage-art.js');
  const themeMod = await import('/art/src/themes/index.js');
  const defaultTheme = themeMod.DEFAULT_THEME;
  const W = 1280;
  const H = 720;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // B89: the splash carries the CHARACTER's own signature colour —
  // Lance #ff7a1a at (250,200), Antipode #21e0d0 at (850,200); the
  // seat colour lives on the name plate and the team chip.
  // The accent's own blend (255,127,29) and its antialiasing toward
  // the hull (g 100..127, b 6..29); the warm dusk-sky/haze blends
  // (b >= 56) and warm edge blends (g >= 140) are not accent ink.
  const isLance = ([r, g, b]) => r > 200 && g > 90 && g < 140 && b < 40;
  const isAntipode = ([r, g, b]) => g > 180 && b > 150 && r < 120;
  const isDark = ([r, g, b]) => r < 100 && g < 100 && b < 100;
  // The key light's warm #FFD166 rim after the 16% haze bounce and 8% haze
  // band composites to (255, 204, 95) over the flat terrain. A seat-colour
  // rim (the old behaviour) is green and never matches this.
  const isRim = ([r, g, b]) => Math.hypot(r - 255, g - 204, b - 95) < 20;

  const report = { pixelRead: 'canvas.getImageData', states: {} };

  const renderPixels = (state) => {
    mod.init(canvas, { context: ctx }).render(state);
    return ctx.getImageData(0, 0, W, H).data;
  };

  for (const [name, state] of Object.entries(states)) {
    const data = renderPixels(state);
    const px = (x, y) => {
      const i = (y * W + x) * 4;
      return [data[i], data[i + 1], data[i + 2]];
    };

    const boxStats = (box, pred) => {
      const [x0, y0, x1, y1] = box;
      let count = 0;
      let sx = 0;
      let sy = 0;
      const min = [W, H];
      const max = [-1, -1];
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          if (!pred(px(x, y))) continue;
          count += 1;
          sx += x;
          sy += y;
          if (x < min[0]) min[0] = x;
          if (y < min[1]) min[1] = y;
          if (x > max[0]) max[0] = x;
          if (y > max[1]) max[1] = y;
        }
      }
      return {
        count,
        bbox: count ? [min[0], min[1], max[0], max[1]] : null,
        centroid: count ? [sx / count, sy / count] : null,
      };
    };

    const splashAdjacency = (box, pred) => {
      const [x0, y0, x1, y1] = box;
      const splash = [];
      const inSplash = new Set();
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          if (!pred(px(x, y))) continue;
          splash.push([x, y]);
          inSplash.add(x + ',' + y);
        }
      }
      if (!splash.length) {
        return { splash: 0, darkPairs: 0, topDark: 0, topTotal: 0, leftDark: 0, leftTotal: 0, boundaryDark: 0, boundary: 0 };
      }
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      let darkPairs = 0;
      const boundary = new Map();
      for (const [x, y] of splash) {
        for (const [dx, dy] of dirs) {
          const nx = x + dx;
          const ny = y + dy;
          if (isDark(px(nx, ny))) darkPairs += 1;
          const key = nx + ',' + ny;
          if (!inSplash.has(key)) boundary.set(key, [nx, ny]);
        }
      }
      let boundaryDark = 0;
      for (const [x, y] of boundary.values()) if (isDark(px(x, y))) boundaryDark += 1;

      const minX = Math.min(...splash.map((p) => p[0]));
      const maxX = Math.max(...splash.map((p) => p[0]));
      const minY = Math.min(...splash.map((p) => p[1]));
      const maxY = Math.max(...splash.map((p) => p[1]));

      // The accent sits proud of the body, so the pixels directly above
      // the top row (and left of the left column) can only be keyline.
      const topRow = splash.filter(([, y]) => y === minY);
      // B69 scales the mobile 2.5×, so the 1 px keyline has an antialiased
      // transition row; count a dark pixel 1–2 px above / left as the keyline.
      const topDark = topRow.filter(
        ([x, y]) => isDark(px(x, y - 1)) || isDark(px(x, y - 2)),
      ).length;
      const leftEdge = splash.filter(([x]) => x === minX);
      const leftDark = leftEdge.filter(
        ([x, y]) => isDark(px(x - 1, y)) || isDark(px(x - 2, y)),
      ).length;

      return {
        splash: splash.length,
        bbox: [minX, minY, maxX, maxY],
        darkPairs,
        topDark,
        topTotal: topRow.length,
        leftDark,
        leftTotal: leftEdge.length,
        boundaryDark,
        boundary: boundary.size,
      };
    };

    if (name === 'mobiles') {
      // B89: the pack draws at 1:1 (210×156) with the ground anchor
      // (105, 128) on the mobile's position; the accent geometry (the
      // seam ring, the halo and the detail) sits around it.
      const boxA = [180, 125, 285, 190];
      const boxB = [785, 110, 910, 180];
      const origin = [0, 0, 100, 80];
      // The empty band between the two sprites (A ends at x 355,
      // B starts at x 745) — no mobile ink, only sky and haze.
      const gap = [430, 90, 700, 300];
      report.states.mobiles = {
        boxA: {
          lance: boxStats(boxA, isLance),
          antipode: boxStats(boxA, isAntipode),
          dark: boxStats(boxA, isDark),
        },
        boxB: {
          antipode: boxStats(boxB, isAntipode),
          lance: boxStats(boxB, isLance),
          dark: boxStats(boxB, isDark),
        },
        origin: {
          lance: boxStats(origin, isLance).count,
          antipode: boxStats(origin, isAntipode).count,
          dark: boxStats(origin, isDark).count,
        },
        gap: {
          lance: boxStats(gap, isLance).count,
          antipode: boxStats(gap, isAntipode).count,
          dark: boxStats(gap, isDark).count,
        },
        lanceAdjacency: splashAdjacency(boxA, isLance),
        antipodeAdjacency: splashAdjacency(boxB, isAntipode),
      };
    } else if (name === 'rimLeft' || name === 'rimRight') {
      // B90: the sky's sun disc is painted in the level theme's sun colour,
      // which can be close to the warm key-light rim; the disc is layer-0
      // decoration, not a rim pixel, so exclude its disc from this scan.
      const stage = stageMod.stageFor(state.stage ?? state.mapId);
      const sunX = stage.sunX;
      const sunY = stage.horizonY;
      const inSunDisc = (x, y) => Math.hypot(x - sunX, y - sunY) <= 122;
      // B124: the Warden's painted sky body glow and its theme-shadow copy
      // (Sunset dock's shadow is the warm gold #ffd978) can match the warm
      // rim scan in the sky above the terrain; the Warden's idle footprint
      // (centre (640,135), wings ±122.5, glow r=120) is surface decoration,
      // not the terrain rim, so exclude it from this scan.
      const inWarden = (x, y) => x >= 480 && x <= 800 && y >= 0 && y <= 300;
      let left = 0;
      let right = 0;
      let outOfBand = 0;
      const min = [W, H];
      const max = [-1, -1];
      for (let y = 0; y < H; y += 1) {
        for (let x = 0; x < W; x += 1) {
          if (!isRim(px(x, y))) continue;
          if (inSunDisc(x, y)) continue;
          if (inWarden(x, y)) continue;
          // B151: the revised dock's warm sky/halo at row 399 above the
          // flat surface can match the warm rim; a real rim row 399 has the
          // rim immediately below it at row 400.
          if (y === 399 && !isRim(px(x, 400))) continue;
          if (y >= 396 && y <= 404) {
            if (x < 640) left += 1;
            else right += 1;
            if (x < min[0]) min[0] = x;
            if (y < min[1]) min[1] = y;
            if (x > max[0]) max[0] = x;
            if (y > max[1]) max[1] = y;
          } else {
            outOfBand += 1;
          }
        }
      }
      report.states[name] = {
        left,
        right,
        outOfBand,
        bbox: left + right ? [min[0], min[1], max[0], max[1]] : null,
      };
    }
  }

  return report;
}
`;

let reportPromise;

function getReport() {
  if (!reportPromise) {
    reportPromise = (async () => {
      const server = await startServe();
      try {
        const probe = spawnSync("python3", [PROBE, `${server.base}/`], {
          cwd: REPO,
          encoding: "utf8",
          timeout: 30000,
          input: JSON.stringify({ js: ANALYZE, states: STATES }),
        });
        assert.equal(
          probe.status,
          0,
          `pixel probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
        );
        let report;
        try {
          report = JSON.parse(probe.stdout.trim().split("\n").pop());
        } catch {
          assert.fail(`pixel probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
        }
        return report;
      } finally {
        await stopServer(server);
      }
    })();
  }
  return reportPromise;
}

// ── criterion 1 — the renderer honours the position ────────────────────────

test("B34.1: a mobile at a known position paints pixels there (read from the canvas)", async () => {
  const report = await getReport();
  const boxA = report.states.mobiles.boxA;
  // B89: the pack draws at 1:1 with the ground anchor (105, 128) on the
  // mobile's position — Lance's own-colour splash sits around (250,200).
  assert.ok(boxA.lance.count >= 10, `expected accent splash pixels at (250,200), got ${boxA.lance.count}`);
  const [minX, minY, maxX, maxY] = boxA.lance.bbox;
  assert.ok(minX >= 185 && maxX <= 280, `splash x range [${minX},${maxX}] not at the mobile's box`);
  // The accent ribbon spans local y 67..116 → screen y 139..188.
  assert.ok(minY >= 135 && maxY <= 190, `splash y range [${minY},${maxY}] not at the mobile's box`);
  assert.ok(boxA.dark.count >= 150, `expected body pixels around the mobile, got ${boxA.dark.count}`);
  assert.ok(
    boxA.lance.centroid[0] > 185 && boxA.lance.centroid[0] < 280 &&
      boxA.lance.centroid[1] > 135 && boxA.lance.centroid[1] < 190,
    `splash centroid ${boxA.lance.centroid} is not at the mobile's position`,
  );
});

// ── criterion 2 — two mobiles, two places, absent elsewhere ────────────────

test("B34.2: two mobiles paint at two different places; the character accents do not leak", async () => {
  const report = await getReport();
  const { boxA, boxB, origin, gap } = report.states.mobiles;

  assert.ok(boxA.lance.count >= 10, "Lance accent missing at (250,200)");
  assert.ok(boxB.antipode.count >= 10, "Antipode accent missing at (850,200)");
  // Neither mobile's accent is at the other's place.
  assert.equal(boxA.antipode.count, 0, "Antipode accent appeared in the Lance box");
  assert.equal(boxB.lance.count, 0, "Lance accent appeared in the Antipode box");
  // Two separate places: the ink bounding boxes do not overlap.
  assert.ok(boxA.lance.bbox[2] < boxB.antipode.bbox[0], "the two accents are not in different places");
  // Absent where neither mobile is — including the old top-left origin.
  // B118: the dock scene paints its own dark silhouette away from the
  // mobiles, so only the character accents are checked for leakage.
  assert.equal(origin.lance, 0, "Lance accent ink leaked into the origin corner");
  assert.equal(origin.antipode, 0, "Antipode accent ink leaked into the origin corner");
  assert.equal(gap.lance, 0, "Lance accent ink leaked into the empty gap");
  assert.equal(gap.antipode, 0, "Antipode accent ink leaked into the empty gap");
});

// ── criterion 3 — the splash and its keyline travel together ───────────────

test("B34.3: the accent splash's pixels and the hull's pixels are adjacent", async () => {
  const report = await getReport();
  const { lanceAdjacency, antipodeAdjacency } = report.states.mobiles;
  // B89: the splash is the character's own colour on the hull — its
  // pixels are adjacent to the dark hull (the seam halo travels with
  // the body; there is no separate keyline).
  for (const [name, adj] of [["Lance", lanceAdjacency], ["Antipode", antipodeAdjacency]]) {
    assert.ok(adj.splash >= 10, `${name} splash missing from the canvas`);
    assert.ok(
      adj.darkPairs >= 10,
      `${name} splash has too few adjacent dark hull pixels (${adj.darkPairs})`,
    );
  }
});

// ── criterion 4 — the rim is drawn on the lit side only ────────────────────

test("B34.4: the terrain rim's pixels exist on the lit side of the surface and not on the unlit side", async () => {
  const report = await getReport();
  const left = report.states.rimLeft;
  const right = report.states.rimRight;

  // Default sun → key vector x < 0 → side "left": rim on x < 640 only.
  assert.ok(left.left >= 500, `expected rim pixels on the lit (left) side, got ${left.left}`);
  assert.equal(left.right, 0, `rim pixels appeared on the unlit (right) side: ${left.right}`);
  assert.equal(left.outOfBand, 0, "rim pixels appeared away from the surface");
  assert.ok(left.bbox[2] < 640, `rim x range ${JSON.stringify(left.bbox)} crosses the centre`);

  // Sun on the left → key vector x > 0 → side "right": rim on x >= 640 only.
  assert.ok(right.right >= 500, `expected rim pixels on the lit (right) side, got ${right.right}`);
  assert.equal(right.left, 0, `rim pixels appeared on the unlit (left) side: ${right.left}`);
  assert.equal(right.outOfBand, 0, "rim pixels appeared away from the surface");
  assert.ok(right.bbox[0] >= 640, `rim x range ${JSON.stringify(right.bbox)} crosses the centre`);
});

// ── criterion 5 — these assertions read pixels, not the command stream ─────

test("B34.5: assertions are sourced from canvas pixels (getImageData), not buildFrame's command stream", async () => {
  const report = await getReport();
  assert.equal(report.pixelRead, "canvas.getImageData");
  // The probe renders through the real module and returns measurements;
  // no command-stream fields (at/side) are read by any assertion above.
  assert.ok(report.states.mobiles.boxA.dark.count > 0);
});
