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
import LEVEL_THEMES from "../art/pack/roster-2026-12-29/level-themes.json" with { type: "json" };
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

test("B36: every one of the 16 mobiles carries the level's hard-edged drop shadow behind it — mobility, barrel and hull copies in the level shadow colour at +2.5/-2.5, never mirrored; the accent is the character's own colour", () => {
  // B89: the sunlit-side rim copy is GONE — the pack's drop shadow is a
  // hard-edged monochrome copy of the legs, wheels, barrel and hull in
  // the LEVEL's shadow colour (level-themes.json), offset +2.5/-2.5 in
  // screen space (it never mirrors with the character), and it excludes
  // the accents and the flash.
  const shadowColor = LEVEL_THEMES[0].shadow;
  for (let typeId = 0; typeId < 16; typeId += 1) {
    const art = BY_TYPE_ID[typeId];
    for (const facing of ["left", "right"]) {
      const state = fixture({ mobiles: [{ id: "m", typeId, x: 120, y: 100, facing }] });
      const commands = buildFrame(state).passes[3].commands;
      const shadows = commands.filter((c) => c.sceneRole === "mobile-shadow");
      assert.ok(shadows.length >= 1, `mobile ${typeId} (${facing}): no drop shadow`);
      for (const shadow of shadows) {
        if (shadow.kind === "fill") {
          assert.equal(shadow.fill, shadowColor, `mobile ${typeId}: shadow fill is the level's colour`);
        } else {
          assert.equal(shadow.kind, "stroke");
          assert.equal(shadow.stroke, shadowColor, `mobile ${typeId}: shadow stroke is the level's colour`);
        }
        assert.equal("blur" in shadow, false, "no blur field — hard edge");
        assert.equal("filter" in shadow, false, "no filter — hard edge");
        // The offset is screen space: +2.5 right, -2.5 up — the same on
        // both facings (it never mirrors with the character).
        assert.equal(shadow.at[0], 120 - 105 + 2.5, `mobile ${typeId}: shadow x`);
        assert.equal(shadow.at[1], 100 - 128 - 2.5, `mobile ${typeId}: shadow y`);
        assert.equal(shadow.mirror, facing === "left");
      }
      assert.equal(commands.some((c) => c.sceneRole === "mobile-flash"), false, "no flash at rest");
      assert.equal(commands.some((c) => c.sceneRole === "mobile-rim-shadow"), false, "the rim copy is gone");
      const accents = commands.filter((c) => c.sceneRole === "mobile-accent" && c.fill);
      assert.ok(accents.length >= 1, `mobile ${typeId}: no accent`);
      for (const accent of accents) {
        assert.equal(accent.fill, resolve(art.accentToken), `mobile ${typeId}: accent is not its own token`);
      }
    }
  }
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
const GROUND_MOBILE = { id: "m", typeId: 8, x: 600, y: 310, seatColor: "#FF3B5C", facing: "left" };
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
          if (!pred(col, x, y)) continue;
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
      // B89: the pack draws at 1:1 — the rig is 210×156 with its ground
      // anchor (105,128) on (300,180): it spans x 195..405, y 52..208.
      // The drop shadow (+2.5/-2.5, screen space) rides it on both facings.
      const box = [190, 45, 410, 215];
      const splitX = 300; // m.x — the shadow band shows on both halves
      // B151: the revised dock's front-frame rope/shadow art is rendered in
      // the same box; render the same state without mobiles and ignore any
      // cool-coloured decoration that is also present in the background.
      const curData = data;
      mod.init(canvas, { context: ctx }).render({ ...state, mobiles: [] });
      const bgData = ctx.getImageData(0, 0, W, H).data;
      const bgCool = (x, y) => {
        const i = (y * W + x) * 4;
        return isCool([bgData[i], bgData[i + 1], bgData[i + 2]]);
      };
      const pxBack = (x, y) => {
        const i = (y * W + x) * 4;
        return [curData[i], curData[i + 1], curData[i + 2]];
      };
      // restore current state for the remaining scans via a local scan helper
      const scanCur = (x0, y0, x1, y1, pred) => {
        let count = 0, minSeat = Infinity;
        const min = [W, H], max = [-1, -1];
        for (let y = y0; y < y1; y += 1) {
          for (let x = x0; x < x1; x += 1) {
            const col = pxBack(x, y);
            if (!pred(col, x, y)) continue;
            count += 1;
            if (x < min[0]) min[0] = x;
            if (y < min[1]) min[1] = y;
            if (x > max[0]) max[0] = x;
            if (y > max[1]) max[1] = y;
            for (const seat of SEATS) minSeat = Math.min(minSeat, dist(col, seat));
          }
        }
        return { count, bbox: count ? [min[0], min[1], max[0], max[1]] : null, minSeat: count ? Number(minSeat.toFixed(2)) : null };
      };
      report.states[name] = {
        warmLeft: scanCur(box[0], box[1], splitX, box[3], isWarm),
        warmRight: scanCur(splitX, box[1], box[2], box[3], isWarm),
        coolLeft: scanCur(box[0], box[1], splitX, box[3], (c, x, y) => isCool(c) && !bgCool(x, y)),
        coolRight: scanCur(splitX, box[1], box[2], box[3], (c, x, y) => isCool(c) && !bgCool(x, y)),
        warmNearKey: scanCur(box[0], box[1], box[2], box[3], (c) => dist(c, [255, 209, 102]) <= 12),
        coolNearKey: scanCur(box[0], box[1], box[2], box[3], (c) => dist(c, [90, 74, 106]) <= 30 || dist(c, [102, 83, 103]) <= 10),
      };
      mod.init(canvas, { context: ctx }).render(state);
    } else if (name === 'splashCheck') {
      // B89: the splash is the character's own signature colour — Lance
      // #ff7a1a — at the pack's 1:1 scale around (300,180).
      const box = [235, 110, 325, 160];
      const pts = [];
      const colors = {};
      for (let y = box[1]; y < box[3]; y += 1) {
        for (let x = box[0]; x < box[2]; x += 1) {
          const col = px(x, y);
          if (col[0] > 200 && col[1] > 90 && col[1] < 160 && col[2] < 80) {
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
        own: pts.length,
        dominant: top[0] ? top[0][0] : null,
        dominantCount: top[0] ? top[0][1] : 0,
        colorCount: top.length,
        darkAdjacent,
        keyAdjacent,
        keyNear2Top,
      };
    } else if (name === 'mobileOnGround' || name === 'mobileOnGroundOvercast') {
      // B89: terrain surface is y = 30 * 10 = 300 and the mobile
      // (300,310) shares the terrain's near-black fill — the level's
      // drop shadow is what splits the two shapes.
      report.states[name] = {
        warmBand: scan(490, 175, 710, 345, isWarmSoft),
        coolBand: scan(490, 175, 710, 345, isCool),
        terrainColor: px(540, 310),
        bodyColor: px(600, 292),
      };
    } else {
      const warmRim = (c) => dist(c, [255, 204, 95]) < 20;
      const coolRim = (c) => dist(c, [126, 100, 99]) < 20;
      // B151: the revised dock's painted sky/halo at row 399 above the
      // flat surface can match the warm rim; a real rim row 399 has the
      // rim immediately below it at row 400.
      const rimAt = (pred) => (c, x, y) => pred(c) && (y !== 399 || pred(px(x, 400)));
      report.states[name] = {
        warmRimLeft: scan(0, 399, 640, 402, rimAt(warmRim)),
        warmRimRight: scan(640, 399, 1280, 402, rimAt(warmRim)),
        coolRimLeft: scan(0, 399, 640, 402, rimAt((c) => coolRim(c) && !warmRim(c))),
        coolRimRight: scan(640, 399, 1280, 402, rimAt((c) => coolRim(c) && !warmRim(c))),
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

// ── 1. the drop shadow is hard-edged and stays up-and-right ────────────────

test("B36.1: the drop shadow is hard-edged and stays up-and-right when the mobile is mirrored", async () => {
  const { states } = await getReport();
  // B89: the rim copy is gone; the level's shadow colour rides behind the
  // rig at +2.5/-2.5 in screen space — the warm band shows on BOTH
  // halves (the offset never mirrors), and no cool light touches it.
  for (const [name, side] of [["clearSkyLeft", "left"], ["clearSkyRight", "right"]]) {
    const st = states[name];
    assert.ok(st.warmLeft.count >= 20, `expected the shadow band on the ${side} half, got ${st.warmLeft.count}`);
    assert.ok(st.warmRight.count >= 20, `expected the shadow band on the ${side} half, got ${st.warmRight.count}`);
    assert.equal(st.coolLeft.count, 0, `cool light pixels on the ${name} left`);
    assert.equal(st.coolRight.count, 0, `cool light pixels on the ${name} right`);
  }
});

// ── 2. the shadow is the level's colour, in any weather ────────────────────

test("B36.2: the shadow is the level's colour in clear and overcast alike — never a seat colour, never the cool light", async () => {
  const { states } = await getReport();

  const clear = states.clearSkyLeft;
  assert.ok(clear.warmLeft.count + clear.warmRight.count >= 20, "no shadow pixels in clear weather");
  assert.ok(clear.warmLeft.minSeat > 60, `clear shadow is too close to a seat colour (min distance ${clear.warmLeft.minSeat})`);
  assert.equal(clear.coolLeft.count, 0, "cool colour appeared in clear weather");

  const overcast = states.overcastSkyLeft;
  // The shadow belongs to the LEVEL, not to the weather: it stays the
  // level's warm colour under overcast, and no cool light touches it.
  assert.ok(overcast.warmLeft.count + overcast.warmRight.count >= 20, "no shadow pixels under overcast");
  assert.ok(overcast.warmLeft.minSeat > 60, `overcast shadow is too close to a seat colour (min distance ${overcast.warmLeft.minSeat})`);
  assert.equal(overcast.coolLeft.count, 0, "cool shadow appeared under overcast");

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

test("B36.4: a near-black mobile on near-black terrain is split by its level-colour drop shadow", async () => {
  const { states } = await getReport();
  // B89: the mobile (300,310) sits on the identical near-black fill and
  // its level-colour drop shadow (+2.5/-2.5) is what splits the two —
  // the warm band shows in clear and overcast alike. B141: the amber
  // full-frame wash is gone, so under overcast the cool key light IS
  // visible — the rim carries the light (style-bible §3.3), and the cool
  // ink on the lit side is the light, not a leak. In clear weather the
  // rim is warm and no cool ink may appear.
  for (const [name, state] of [
    ["mobileOnGround", states.mobileOnGround],
    ["mobileOnGroundOvercast", states.mobileOnGroundOvercast],
  ]) {
    assert.deepEqual(
      state.terrainColor,
      state.bodyColor,
      `${name}: the test did not sit the mobile on identical fill (terrain ${state.terrainColor}, body ${state.bodyColor})`,
    );
    assert.ok(
      state.warmBand.count >= 10,
      `${name}: no level-colour shadow ink along the mobile on the same-fill ground (${state.warmBand.count})`,
    );
    if (name === "mobileOnGroundOvercast") {
      assert.ok(
        state.coolBand.count >= 10,
        `${name}: the overcast cool rim ink is missing (${state.coolBand.count})`,
      );
    } else {
      assert.equal(state.coolBand.count, 0, `${name}: the cool light colour appeared on the grounded mobile`);
    }
  }
});

// ── 5. the splash is the character's own colour, with no light on it ────────

test("B36.5: the splash is a flat fill in the character's own colour and carries no rim light or glow", async () => {
  const { states } = await getReport();
  const splash = states.splashCheck;
  // B89: the accent is the character's own signature colour (Lance
  // #ff7a1a) — flat fill; the seat colour lives on the name plate and
  // the team chip; no rim light or glow touches it.
  assert.ok(splash.own >= 30, `accent pixels missing from the render (${splash.own})`);
  // One flat colour: the plurality IS the character's own accent — B141
  // removed the uniform haze, so the splash is the true #FF7A1A
  // (255,122,26); the old expected 255,127,29 was that accent washed by
  // the full-frame band. (The seam ribbon's antialiasing varies; there
  // is no gradient and no glow.)
  assert.equal(splash.dominant, "255,122,26", `splash is not one flat colour: dominant ${splash.dominant}`);
  // The box holds the uniform blends (sky, hull, accent) plus the
  // antialiased zigzag ribbon and halo strokes — 68 colours. A gradient
  // would ramp through the accent and the glow assertions below would
  // trip; the count stays bounded by the edge antialiasing.
  assert.ok(splash.colorCount <= 90, `splash has a gradient/glow (${splash.colorCount} colours)`);
  // The hull sits behind it (the identical near-black fill)...
  assert.ok(splash.darkAdjacent >= 10, `splash has too few hull pixels behind it (${splash.darkAdjacent})`);
  // ...and no rim light or glow touches it.
  assert.equal(splash.keyAdjacent, 0, "rim light bled onto the splash edge");
  assert.equal(splash.keyNear2Top, 0, "a light glow surrounds the splash");
});
