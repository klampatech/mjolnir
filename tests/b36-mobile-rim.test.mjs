// tests/b36-mobile-rim.test.mjs — B36: the lighting separates the shapes.
//
// THE RIM CARRIES THE LIGHT, NEVER A SEAT COLOUR (style-bible §3.3).
//
// Unit checks assert the command stream: the key light is warm #FFD166 in
// clear weather and cool #5A4A6A under active weather, every one of the 16
// mobiles gets a lit-side rim stroke in that colour, and the terrain rim no
// longer takes the seat colour. Pixel checks render through the real
// client/render/canvas2d.js in headless Chromium and read getImageData:
//   1. the mobile's lit edge is lit, the unlit edge is not
//   2. the rim is the key light's colour (warm / cool), never one of the 8 seats
//   3. the terrain rim exists on the lit side only
//   4. a near-black mobile on near-black terrain is split by its lit edge
//   5. the splash stays a flat fill with its keyline, with no rim on it
// Criterion 6 is MANUAL; criterion 7 is the existing suite + this gate.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildFrame } from "../client/render/canvas2d.js";
import {
  createLighting,
  keyColorFor,
  KEY_COLOR_CLEAR,
  KEY_COLOR_WEATHERED,
} from "../client/render/lighting.js";
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { resolve } from "../art/src/palette.js";
import * as designConstants from "../art/src/ui/design.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "pixel_probe.py");

const SEAT_COLORS = [
  "#FF3B5C",
  "#FF7A1A",
  "#FFD60A",
  "#9BFF3D",
  "#00E88F",
  "#22D3EE",
  "#4C8DFF",
  "#E85CFF",
];

// ── unit checks ────────────────────────────────────────────────────────────

function fixture(overrides = {}) {
  return {
    camera: { x: 0, y: 0 },
    progress: 1,
    weather: 0,
    terrain: { heights: new Array(128).fill(40) },
    mobiles: [],
    projectiles: [],
    ...overrides,
  };
}

test("B36: the key light's colour is warm in clear weather, cool under active weather, never a seat", () => {
  assert.equal(KEY_COLOR_CLEAR, "#FFD166");
  assert.equal(KEY_COLOR_WEATHERED, "#5A4A6A");
  assert.equal(keyColorFor(0), "#FFD166");
  assert.equal(keyColorFor("clear"), "#FFD166");
  for (const weather of [
    "overcast",
    "storm",
    "eclipse",
    1 << 14,
    1 << 19,
  ]) {
    assert.equal(keyColorFor(weather), "#5A4A6A", `colour for ${weather}`);
    assert.equal(
      createLighting({ weather }).key.color,
      "#5A4A6A",
      `lighting.key.color for ${weather}`,
    );
  }
  assert.equal(createLighting().key.color, "#FFD166");
  for (const seat of SEAT_COLORS) {
    assert.notEqual(keyColorFor(0), seat);
    assert.notEqual(keyColorFor("overcast"), seat);
  }
  // Weather also reaches the terrain rim: the stroke is the light, not the
  // Spring-green seat colour handed to the frame.
  for (const [weather, expected] of [
    [0, "#FFD166"],
    ["overcast", "#5A4A6A"],
  ]) {
    const frame = buildFrame(
      fixture({ weather, seatColor: "#00E88F", projectiles: [] }),
    );
    const play = frame.passes[3].commands;
    const rim = play.find(
      (c) => c.kind === "stroke" && (c.side === "left" || c.side === "right"),
    );
    assert.ok(rim, "terrain rim stroke exists");
    assert.equal(rim.stroke, expected, `terrain rim colour for weather ${weather}`);
    assert.notEqual(rim.stroke, "#00E88F", "terrain rim must not take the seat colour");
  }
});

test("B36: every one of the 16 mobiles carries the gold rim copy behind its black silhouette, offset 3 % toward the light, hard-edged and mirrored with facing", () => {
  const { SHADOW_OFFSET_FRACTION } = designConstants;
  for (let typeId = 0; typeId < 16; typeId += 1) {
    const state = fixture({
      mobiles: [
        { id: "m", typeId, x: 120, y: 100, seatColor: "#FF3B5C", facing: "left" },
      ],
    });
    const commands = buildFrame(state).passes[3].commands;
    const shadows = commands.filter((c) => c.sceneRole === "mobile-rim-shadow");
    const bodies = commands.filter((c) => c.sceneRole === "mobile-body");
    assert.ok(shadows.length >= 1, `mobile ${typeId}: no rim copy`);
    assert.ok(bodies.length >= 1, `mobile ${typeId}: no black silhouette`);
    const [vw, vh] = BY_TYPE_ID[typeId].viewBox.slice(2);
    for (const rim of shadows) {
      assert.equal(rim.fill, resolve("design.rim"), `mobile ${typeId}: rim copy is the design gold`);
      assert.equal(rim.fill, "#ffd56a", `mobile ${typeId}: rim copy is #ffd56a`);
      assert.ok(rim.fill !== "#FF3B5C", `mobile ${typeId}: rim took the seat colour`);
      assert.equal(rim.facing, "left");
      assert.equal(rim.mirror, true, `mobile ${typeId}: facing left mirrors the shape`);
      assert.equal(rim.offsetFraction, SHADOW_OFFSET_FRACTION);
      assert.ok(Math.abs(Math.abs(rim.offset[0]) - vw * SHADOW_OFFSET_FRACTION) < 1e-9, "3% of width");
      assert.ok(Math.abs(rim.offset[1] + vh * SHADOW_OFFSET_FRACTION) < 1e-9, "3% up toward the light");
      assert.ok(rim.offset[0] < 0, "facing left puts the rim copy on the left");
      assert.equal(rim.hardEdge, true);
      assert.equal(rim.blur, 0, "no blur — hard edge");
      assert.equal(commands.indexOf(rim) < commands.indexOf(bodies[0]), true, "rim copy is drawn behind the black shape");
    }
    assert.equal(commands.some((c) => "shadowBlur" in c), false, "no soft glow");
    // The accent is still the player's hue with its near-black keyline.
    const accentFillIndex = commands.findIndex(
      (c) => c.kind === "fill" && c.sceneRole === "mobile-accent" && c.fill === "#FF3B5C",
    );
    const accentKeylineIndex = commands.findIndex(
      (c) => c.kind === "stroke" && c.sceneRole === "mobile-accent-keyline" && c.stroke === "#0B0810",
    );
    assert.ok(accentFillIndex >= 0, `mobile ${typeId}: accent fill missing`);
    assert.ok(accentKeylineIndex > accentFillIndex, `mobile ${typeId}: accent keyline order`);
    // Rim copies are drawn under the mobile's fills, so the splash cannot
    // receive the rim light.
    const firstMobileFillIndex = commands.findIndex(
      (c) => c.sceneRole === "mobile-body",
    );
    for (const rim of shadows) {
      assert.ok(
        commands.indexOf(rim) < firstMobileFillIndex,
        `mobile ${typeId}: rim copy must be under the mobile fills`,
      );
    }
  }

  // Facing the other way flips the rim copy to the right and un-mirrors.
  const rightState = fixture({
    sun: { x: 400, y: 100 },
    mobiles: [{ id: "m", typeId: 8, x: 120, y: 100, seatColor: "#FF3B5C", facing: "right" }],
  });
  const rightRim = buildFrame(rightState)
    .passes[3].commands.find((c) => c.sceneRole === "mobile-rim-shadow");
  assert.ok(rightRim.offset[0] > 0, "facing right puts the rim copy on the right");
  assert.equal(rightRim.mirror, false);
  assert.equal(rightRim.fill, "#ffd56a");
});

// ── the pixel probe ────────────────────────────────────────────────────────

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startServe() {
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
      child.kill("SIGTERM");
      reject(new Error(`timed out starting serve.mjs\n${out}\n${err}`));
    }, 8000);
    child.stdout.on("data", (chunk) => {
      out += chunk.toString();
      const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
      if (m && !settled) {
        settled = true;
        clearTimeout(timer);
        resolveStart({ child, base: `http://127.0.0.1:${m[1]}` });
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
  const exited = new Promise((resolveExit) => child.once("exit", resolveExit));
  child.kill("SIGTERM");
  await Promise.race([exited, sleep(2000)]);
  if (child.exitCode === null) child.kill("SIGKILL");
}

const HEIGHTS_40 = new Array(128).fill(40);
const HEIGHTS_30 = new Array(128).fill(30);
const MOBILE = { id: "m", typeId: 8, x: 300, y: 180, seatColor: "#FF3B5C", facing: "left" };
const GROUND_MOBILE = { id: "m", typeId: 8, x: 300, y: 310, seatColor: "#FF3B5C", facing: "left" };
const BASE = {
  camera: { x: 0, y: 0 },
  progress: 1,
  weather: 0,
  terrain: { heights: HEIGHTS_40 },
  projectiles: [],
};

const STATES = {
  clearSkyLeft: { ...BASE, mobiles: [MOBILE] },
  clearSkyRight: {
    ...BASE,
    sun: { x: 400, y: 100 },
    mobiles: [{ ...MOBILE, facing: "right" }],
  },
  overcastSkyLeft: { ...BASE, weather: "overcast", mobiles: [MOBILE] },
  mobileOnGround: {
    ...BASE,
    terrain: { heights: HEIGHTS_30 },
    mobiles: [GROUND_MOBILE],
  },
  mobileOnGroundOvercast: {
    ...BASE,
    weather: "overcast",
    terrain: { heights: HEIGHTS_30 },
    mobiles: [GROUND_MOBILE],
  },
  splashCheck: {
    ...BASE,
    mobiles: [{ ...MOBILE, seatColor: "#9BFF3D" }],
  },
  terrainClear: { ...BASE, mobiles: [] },
  terrainOvercast: { ...BASE, weather: "overcast", mobiles: [] },
  terrainRight: { ...BASE, sun: { x: 400, y: 100 }, mobiles: [] },
};

const ANALYZE = String.raw`
async (states) => {
  const mod = await import('/render/canvas2d.js');
  const W = 1280;
  const H = 720;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const SEATS = ['#FF3B5C','#FF7A1A','#FFD60A','#9BFF3D','#00E88F','#22D3EE','#4C8DFF','#E85CFF']
    .map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
  const isWarm = (c) => c[0] > 180 && c[1] > 140 && c[2] < 140 && c[0] - c[2] > 70 && c[1] - c[2] > 40;
  const isWarmSoft = (c) => c[0] > 150 && c[1] > 125 && c[2] < 120 && c[0] - c[2] > 65 && c[1] - c[2] > 35;
  const isCool = (c) => dist(c, [90, 74, 106]) <= 32 || dist(c, [102, 83, 103]) <= 28;
  const isGreenSeat = (c) => c[1] > c[0] + 20 && c[1] > c[2] + 15 && c[1] > 90;
  const isDark = (c) => c[0] < 100 && c[1] < 100 && c[2] < 100;

  const report = { pixelRead: 'canvas.getImageData', states: {} };

  for (const [name, state] of Object.entries(states)) {
    mod.init(canvas, { context: ctx }).render(state);
    const data = ctx.getImageData(0, 0, W, H).data;
    const px = (x, y) => {
      const i = (y * W + x) * 4;
      return [data[i], data[i + 1], data[i + 2]];
    };
    const scan = (x0, y0, x1, y1, pred) => {
      let count = 0;
      let minSeat = Infinity;
      const min = [W, H];
      const max = [-1, -1];
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const col = px(x, y);
          if (!pred(col)) continue;
          count += 1;
          if (x < min[0]) min[0] = x;
          if (y < min[1]) min[1] = y;
          if (x > max[0]) max[0] = x;
          if (y > max[1]) max[1] = y;
          for (const seat of SEATS) minSeat = Math.min(minSeat, dist(col, seat));
        }
      }
      return {
        count,
        bbox: count ? [min[0], min[1], max[0], max[1]] : null,
        minSeat: count ? Number(minSeat.toFixed(2)) : null,
      };
    };

    if (name === 'clearSkyLeft' || name === 'clearSkyRight' || name === 'overcastSkyLeft') {
      // B69: the mobile is 160×120 (2.5×), anchored bottom on the surface;
      // the lit-side split is the scaled sprite's centre (m.x + 80).
      const box = [295, 85, 470, 210];
      const splitX = 380; // m.x + 80, the scaled sprite's centre
      report.states[name] = {
        warmLeft: scan(box[0], box[1], splitX, box[3], isWarm),
        warmRight: scan(splitX, box[1], box[2], box[3], isWarm),
        coolLeft: scan(box[0], box[1], splitX, box[3], isCool),
        coolRight: scan(splitX, box[1], box[2], box[3], isCool),
        warmNearKey: scan(box[0], box[1], box[2], box[3], (c) => dist(c, [255, 209, 102]) <= 12),
        coolNearKey: scan(box[0], box[1], box[2], box[3], (c) => dist(c, [90, 74, 106]) <= 30 || dist(c, [102, 83, 103]) <= 10),
      };
    } else if (name === 'splashCheck') {
      const box = [370, 90, 425, 145];
      const pts = [];
      const colors = {};
      for (let y = box[1]; y < box[3]; y += 1) {
        for (let x = box[0]; x < box[2]; x += 1) {
          const col = px(x, y);
          if (col[1] > 200 && col[0] < 210 && col[2] < 180 && col[1] - col[2] > 70) {
            pts.push([x, y]);
            const k = col.join(',');
            colors[k] = (colors[k] || 0) + 1;
          }
        }
      }
      const set = new Set(pts.map((p) => p.join(',')));
      const top = Object.entries(colors).sort((a, b) => b[1] - a[1]);
      const minY = Math.min(...pts.map((p) => p[1]));
      const maxY = Math.max(...pts.map((p) => p[1]));
      const topHalfY = minY + (maxY - minY) / 2;
      let darkAdjacent = 0;
      let keyAdjacent = 0;
      let keyNear2Top = 0;
      for (const [x, y] of pts) {
        for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const nx = x + dx;
          const ny = y + dy;
          if (set.has(nx + ',' + ny)) continue;
          const col = px(nx, ny);
          if (isDark(col)) darkAdjacent += 1;
          if (isWarm(col) || isCool(col)) keyAdjacent += 1;
        }
        // On the top half the splash sits over sky, away from the body's
        // own lit edge: a rim/glow on the splash itself would show here.
        if (y <= topHalfY) {
          for (let dy = -2; dy <= 2; dy += 1) {
            for (let dx = -2; dx <= 2; dx += 1) {
              if (Math.max(Math.abs(dx), Math.abs(dy)) !== 2) continue;
              const col = px(x + dx, y + dy);
              if (isWarm(col) || isCool(col)) keyNear2Top += 1;
            }
          }
        }
      }
      report.states[name] = {
        lime: pts.length,
        dominant: top[0] ? top[0][0] : null,
        dominantCount: top[0] ? top[0][1] : 0,
        colorCount: top.length,
        darkAdjacent,
        keyAdjacent,
        keyNear2Top,
      };
    } else if (name === 'mobileOnGround' || name === 'mobileOnGroundOvercast') {
      // Terrain surface is y = 30 * 10 = 300. The mobile is at (300, 270)
      // and its body spans y 282..314, so y >= 301 is body against the
      // identical near-black terrain fill.
      report.states[name] = {
        warmBelowLeft: scan(300, 301, 380, 325, isWarmSoft),
        warmBelowRight: scan(380, 301, 460, 325, isWarmSoft),
        coolBelowLeft: scan(300, 301, 380, 325, isCool),
        coolBelowRight: scan(380, 301, 460, 325, isCool),
        terrainColor: px(280, 310),
        bodyColor: px(370, 280),
      };
    } else {
      const warmRim = (c) => dist(c, [255, 204, 95]) < 20;
      const coolRim = (c) => dist(c, [126, 100, 99]) < 20;
      report.states[name] = {
        warmRimLeft: scan(0, 399, 640, 402, warmRim),
        warmRimRight: scan(640, 399, 1280, 402, warmRim),
        coolRimLeft: scan(0, 399, 640, 402, (c) => coolRim(c) && !warmRim(c)),
        coolRimRight: scan(640, 399, 1280, 402, (c) => coolRim(c) && !warmRim(c)),
        greenSeatBand: scan(0, 396, 1280, 404, isGreenSeat),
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

// ── 1. the mobile's lit edge is lit, the unlit edge is not ─────────────────

test("B36.1: a mobile's lit edge carries the rim light and its unlit edge does not", async () => {
  const { states } = await getReport();
  const left = states.clearSkyLeft;
  assert.ok(left.warmLeft.count >= 20, `expected rim pixels on the lit left side, got ${left.warmLeft.count}`);
  assert.ok(
    left.warmLeft.count > left.warmRight.count * 2,
    `the rim copy sits on the lit left side (${left.warmLeft.count} left vs ${left.warmRight.count} right)`,
  );
  assert.ok(left.warmLeft.bbox[2] <= 380, `rim pixels cross the mobile's centre: ${JSON.stringify(left.warmLeft.bbox)}`);

  const right = states.clearSkyRight;
  assert.ok(right.warmRight.count >= 20, `expected rim pixels on the lit right side, got ${right.warmRight.count}`);
  assert.ok(
    right.warmRight.count > right.warmLeft.count * 2,
    `the rim copy sits on the lit right side (${right.warmRight.count} right vs ${right.warmLeft.count} left)`,
  );
  assert.ok(right.warmRight.bbox[0] >= 380, `rim pixels cross the mobile's centre: ${JSON.stringify(right.warmRight.bbox)}`);
});

// ── 2. the rim's colour is the light, not a seat ───────────────────────────

test("B36.2: the rim is #FFD166 in clear weather and the cool light under overcast — never a seat colour", async () => {
  const { states } = await getReport();

  const clear = states.clearSkyLeft;
  assert.ok(clear.warmNearKey.count >= 5, `no rim pixels close to #FFD166 (got ${clear.warmNearKey.count})`);
  assert.ok(clear.warmLeft.minSeat > 60, `clear rim is too close to a seat colour (min distance ${clear.warmLeft.minSeat})`);
  assert.equal(clear.coolLeft.count, 0, "cool colour appeared in clear weather");

  const overcast = states.overcastSkyLeft;
  assert.equal(overcast.warmLeft.count, 0, "warm rim appeared under overcast");
  assert.ok(overcast.coolLeft.count >= 20, `expected cool rim pixels under overcast, got ${overcast.coolLeft.count}`);
  assert.ok(overcast.coolNearKey.count >= 5, `no rim pixels close to the cool #5A4A6A light (got ${overcast.coolNearKey.count})`);
  assert.ok(overcast.coolLeft.minSeat > 60, `overcast rim is too close to a seat colour (min distance ${overcast.coolLeft.minSeat})`);

  // The terrain rim is the light too, and stops taking the nearest seat's
  // Spring-green (#00E88F) colour.
  const terrainClear = states.terrainClear;
  assert.ok(terrainClear.warmRimLeft.count >= 1000, `clear terrain rim missing (${terrainClear.warmRimLeft.count})`);
  assert.ok(terrainClear.warmRimLeft.minSeat > 60, `terrain warm rim near a seat colour (${terrainClear.warmRimLeft.minSeat})`);
  assert.equal(terrainClear.greenSeatBand.count, 0, "terrain rim took the Spring-green seat colour");

  const terrainOvercast = states.terrainOvercast;
  assert.equal(terrainOvercast.warmRimLeft.count, 0, "warm terrain rim appeared under overcast");
  assert.ok(terrainOvercast.coolRimLeft.count >= 1000, `cool terrain rim missing (${terrainOvercast.coolRimLeft.count})`);
  assert.ok(terrainOvercast.coolRimLeft.minSeat > 60, `terrain cool rim near a seat colour (${terrainOvercast.coolRimLeft.minSeat})`);
  assert.equal(terrainOvercast.greenSeatBand.count, 0, "terrain rim took the seat colour under overcast");
});

// ── 3. the terrain rim is on the lit side only ─────────────────────────────

test("B36.3: the terrain rim exists on the lit side of the surface and not on the unlit side", async () => {
  const { states } = await getReport();
  const left = states.terrainClear;
  assert.ok(left.warmRimLeft.count >= 1000, `lit-left terrain rim missing (${left.warmRimLeft.count})`);
  assert.equal(left.warmRimRight.count, 0, `terrain rim appeared on the unlit right side: ${left.warmRimRight.count}`);
  assert.ok(left.warmRimLeft.bbox[2] < 640, `lit rim crosses the centre: ${JSON.stringify(left.warmRimLeft.bbox)}`);

  const right = states.terrainRight;
  assert.ok(right.warmRimRight.count >= 1000, `lit-right terrain rim missing (${right.warmRimRight.count})`);
  assert.equal(right.warmRimLeft.count, 0, `terrain rim appeared on the unlit left side: ${right.warmRimLeft.count}`);
  assert.ok(right.warmRimRight.bbox[0] >= 640, `lit rim crosses the centre: ${JSON.stringify(right.warmRimRight.bbox)}`);

  const overcast = states.terrainOvercast;
  assert.ok(overcast.coolRimLeft.count >= 1000, `cool lit-left rim missing (${overcast.coolRimLeft.count})`);
  assert.equal(overcast.coolRimRight.count, 0, `cool rim appeared on the unlit right side: ${overcast.coolRimRight.count}`);
});

// ── 4. near-black on near-black is still two shapes ────────────────────────

test("B36.4: a near-black mobile on near-black terrain is split by its lit edge", async () => {
  const { states } = await getReport();
  for (const [name, warmKey, coolKey] of [
    ["mobileOnGround", "warm", "cool"],
    ["mobileOnGroundOvercast", "cool", "warm"],
  ]) {
    const state = states[name];
    assert.deepEqual(
      state.terrainColor,
      state.bodyColor,
      `${name}: the test did not sit the mobile on identical fill (terrain ${state.terrainColor}, body ${state.bodyColor})`,
    );
    const lit =
      state.litBelowLeft ??
      (warmKey === "warm" || coolKey === "warm"
        ? (state.warmBelowLeft?.count ?? 0) + (state.warmBelowRight?.count ?? 0)
        : (state.coolBelowLeft?.count ?? 0) + (state.coolBelowRight?.count ?? 0));
    const litCount =
      warmKey === "warm"
        ? state.warmBelowLeft.count + state.warmBelowRight.count
        : state.coolBelowLeft.count + state.coolBelowRight.count;
    const otherCount =
      warmKey === "warm"
        ? state.coolBelowLeft.count + state.coolBelowRight.count
        : state.warmBelowLeft.count + state.warmBelowRight.count;
    assert.ok(
      litCount >= 10,
      `${name}: no key-light ink along the mobile's lit edge on the same-fill ground (${litCount})`,
    );
    assert.equal(
      otherCount,
      0,
      `${name}: the wrong light colour appeared on the grounded mobile (${otherCount})`,
    );
    void lit;
  }
});

// ── 5. the rim does not bleed into the splash ──────────────────────────────

test("B36.5: the splash stays a flat fill with its keyline, and carries no rim light or glow", async () => {
  const { states } = await getReport();
  const splash = states.splashCheck;
  assert.ok(splash.lime >= 30, `accent pixels missing from the render (${splash.lime})`);
  // Flat fill: nearly all pixels of the splash are one colour (the haze
  // wash over the player's seat fill), with only the antialias rim varied.
  assert.ok(
    splash.dominantCount / splash.lime >= 0.85,
    `splash is not a flat fill: dominant ${splash.dominantCount}/${splash.lime}`,
  );
  // The 2.5× shape has more antialiased edge pixels against several
  // backgrounds; the fill itself is one colour (dominant ≥ 85 %).
  assert.ok(splash.colorCount <= 40, `splash has a gradient/glow (${splash.colorCount} colours)`);
  // Its keyline is drawn around it...
  assert.ok(splash.darkAdjacent >= 10, `splash has too few keyline pixels (${splash.darkAdjacent})`);
  // ...and no key-light-coloured rim or glow touches it.
  assert.equal(splash.keyAdjacent, 0, "rim light bled onto the splash edge");
  assert.equal(splash.keyNear2Top, 0, "a key-light glow surrounds the splash");
});
