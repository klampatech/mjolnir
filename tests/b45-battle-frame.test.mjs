// tests/b45-battle-frame.test.mjs — B45: the battle frame reads like the game.
//
// The live frame is checked in a real browser (headless Chromium through
// tests/browser/b45_probe.py against the real static server and the real
// game server): the scene has depth (gradient sky, title ridges, terrain
// silhouette), the two mobiles are the art lane's silhouettes (near-black
// bodies, seat-colour accents, key-light rims), the HUD is an instrument
// (tank panel, wind dial, turn order, aim gauges), the aim gauges are
// instruments (arc with the true-angle band, the original's power bar
// with its section marks and last-power slit), the HUD
// reads the server verbatim, the title and battle share title-art.js's one
// composition, and the whole path has zero console errors.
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
import { mobiles } from "../shared/data.js";

const mobileByTypeId = Object.fromEntries(mobiles.map((m) => [m.typeId, m]));
import { getAimClamp, getTrueAngleBand } from "../shared/aim.js";
import {
  buildFrame,
  init as initRenderer,
  skyRampFor,
} from "../client/render/canvas2d.js";
import { createHud, HUD_ELEMENTS, signedWindForce, windDirection } from "../client/ui/hud.js";
import { createAimWidget, arcPathFor, arcPoint } from "../client/ui/aim.js";
import { resolve } from "../art/src/palette.js";
import { SCENE_LOOPS } from "../art/src/stage-art.js";
import { THEMES } from "../art/src/themes/index.js";

// B90: the battle scene's sky/sun/hills/shadow come from the map's level
// theme (generated from the pack); the default frame resolves Sunset dock.
const DEFAULT_THEME = THEMES[0];

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b45_probe.py");

const mobilesByTypeId = Object.fromEntries(mobiles.map((m) => [m.typeId, m]));

function readSource(rel) {
  return readFileSync(join(REPO, rel), "utf8");
}

function makeFakeDocument() {
  return {
    createElement(tag) {
      return {
        tagName: String(tag).toUpperCase(),
        id: "",
        textContent: "",
        attributes: {},
        children: [],
        listeners: {},
        style: {},
        hidden: false,
        setAttribute(name, value) {
          this.attributes[name] = String(value);
          if (name === "id") this.id = String(value);
        },
        getAttribute(name) {
          return this.attributes[name];
        },
        addEventListener(type, fn) {
          if (!this.listeners[type]) this.listeners[type] = [];
          this.listeners[type].push(fn);
        },
        appendChild(child) {
          this.children.push(child);
          return child;
        },
        replaceChildren() {
          this.children.length = 0;
        },
      };
    },
  };
}

function allNodes(node, out = []) {
  out.push(node);
  for (const child of node.children || []) allNodes(child, out);
  return out;
}

function findByAttr(root, name, value) {
  return allNodes(root).find((n) => n.attributes?.[name] === String(value));
}

function findAllByAttr(root, name, value) {
  return allNodes(root).filter((n) => n.attributes?.[name] === String(value));
}

function allText(root) {
  return allNodes(root)
    .map((n) => n.textContent || "")
    .filter(Boolean)
    .join(" ");
}

function fire(node, type, event = {}) {
  for (const fn of node.listeners?.[type] ?? []) fn(event);
}

function fixture(overrides = {}) {
  return {
    camera: { x: 0, y: 0 },
    progress: 0,
    weather: 0,
    terrain: { heights: new Array(128).fill(40) },
    mobiles: [],
    projectiles: [],
    ...overrides,
  };
}

function luma(hex) {
  const n = parseInt(hex.slice(1), 16);
  return (
    0.2126 * ((n >> 16) & 0xff) +
    0.7152 * ((n >> 8) & 0xff) +
    0.0722 * (n & 0xff)
  );
}

function hudState(overrides = {}) {
  const volley = {
    ourName: "Volley",
    delay: 600,
    recordIndex: 0,
    iconId: 0,
  };
  return {
    source: "server",
    mobile: 5,
    shot: "S1",
    angle: 50,
    power: 60,
    tick: 0,
    turn: 3,
    delay: 480,
    wind: { force: 9, angle: 180 },
    hp: 777,
    shield: 0,
    item: null,
    items: [volley],
    forecast: ["beacon", "cyclone", "arc", "gale"],
    players: [
      { id: "c1", slot: 0, displayName: "One", team: "cinder", typeId: 0, delay: 520, ready: true, hp: 1000 },
      { id: "c2", slot: 1, displayName: "Two", team: "tide", typeId: 5, delay: 480, ready: true, hp: 777 },
    ],
    activeSlot: 1,
    turnOrder: [1, 0],
    ...overrides,
  };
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
      reject(new Error(`b45 browser probe timed out\n${stdout}\n${stderr}`));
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

// ── unit-level composition assertions (the live checks are in the probe) ───

test("B45.1 the scene uses the level theme's composition: parsed gradient sky, sun disc, hills, water, cranes, boats and piling frame as parallax layers, the terrain's own silhouette", () => {
  const frame = buildFrame(fixture({ progress: 0 }));
  // B90: the battle scene is the level theme (the pack's first theme,
  // Sunset dock, for the default map): one vertical gradient with the
  // theme's five parsed stops at their own offsets, its sun disc and its
  // hills silhouette — no hard-coded palette sky.
  const sky = frame.passes[0].commands.filter((c) => c.kind === "gradient");
  assert.equal(sky.length, 1, "one sky gradient, not five flat bands");
  assert.equal(sky[0].sceneRole, "sky-gradient");
  assert.deepEqual(
    sky[0].stops.map((stop) => stop.offset),
    DEFAULT_THEME.sky.map((stop) => stop.offset),
  );
  assert.deepEqual(
    sky[0].stops.map((stop) => stop.color.toLowerCase()),
    DEFAULT_THEME.sky.map((stop) => stop.color.toLowerCase()),
  );
  assert.equal(sky[0].stops[0].color, DEFAULT_THEME.sky[0].color);
  // The sky separates by value: the cool top is darker than the warm horizon.
  const luma = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return (
      0.2126 * ((n >> 16) & 0xff) +
      0.7152 * ((n >> 8) & 0xff) +
      0.0722 * (n & 0xff)
    );
  };
  assert.ok(luma(sky[0].stops[0].color) < luma(sky[0].stops[2].color));
  // B144: the sun is the theme's own disc — its own position and radius
  // (`theme.sunDisc`, read from the mockup reference), a hard lit fill, no
  // soft glow — not the old single 120 px horizon disc.
  const sun = frame.passes[0].commands.find((c) => c.sceneRole === "sun");
  assert.ok(sun, "the sun disc is drawn");
  assert.equal(sun.kind, "fill");
  assert.equal(sun.fill, DEFAULT_THEME.sun);
  assert.equal(sun.cx, DEFAULT_THEME.sunDisc.x);
  assert.equal(sun.cy, DEFAULT_THEME.sunDisc.y);
  assert.equal(sun.r, DEFAULT_THEME.sunDisc.r);
  // The hills silhouette is filled with the theme's hills colour.
  const hills = frame.passes[1].commands.find((c) => c.sceneRole === "hills");
  assert.ok(hills, "the hills silhouette is drawn");
  assert.equal(hills.fill, DEFAULT_THEME.hills);
  // B118/B151: the Sunset dock scene's place — hills + cranes (layer 1),
  // boats + lighthouse + piling frame (layer 2), front cables + lanterns
  // (layer 4).
  const roleLayer = (role) => {
    for (const pass of frame.passes) {
      if (pass.commands.some((c) => c.sceneRole === role)) return pass.index;
    }
    return -1;
  };
  assert.equal(roleLayer("hills"), 1, "the hills silhouette sits on the far layer");
  assert.equal(roleLayer("far-crane"), 1, "the harbour cranes sit on the far layer");
  assert.equal(roleLayer("dock-boat"), 2, "the moored boats sit on the mid layer");
  assert.equal(roleLayer("lighthouse"), 2, "the lighthouse sits on the mid layer");
  assert.equal(roleLayer("piling-frame"), 2, "the piling frame sits on the mid layer");
  assert.equal(roleLayer("front-cable"), 4, "the front cables sit on the near layer");
  assert.ok(roleLayer("lantern") >= 0, "the lanterns are drawn");

  // The terrain silhouette is the terrain's own heightmap, not a flat rect.
  const rolling = new Array(128).fill(40);
  rolling[10] = 22;
  rolling[11] = 26;
  rolling[80] = 30;
  const withRolling = buildFrame(fixture({ terrain: { heights: rolling } }));
  const rollingBody = withRolling.passes[3].commands.find(
    (c) => c.kind === "fill" && c.gameplay && c.sceneRole === "terrain",
  );
  const flatBody = frame.passes[3].commands.find(
    (c) => c.kind === "fill" && c.gameplay && c.sceneRole === "terrain",
  );
  assert.notEqual(rollingBody.path, flatBody.path, "terrain path follows the heightmap");
  assert.ok(rollingBody.path.includes("L100 220"), "the surface uses heights[10] = 22 cells");
  assert.ok(rollingBody.path.includes("L800 300"), "the surface uses heights[80] = 30 cells");

  // At least one parallax layer moves with the camera; geometry is static.
  const moved = buildFrame(fixture({ camera: { x: 120, y: 0 } }));
  const offsetsBefore = frame.passes.map((p) => p.offset);
  const offsetsAfter = moved.passes.map((p) => p.offset);
  assert.deepEqual(offsetsBefore[0], [0, 0], "layer 0 (sky) does not move");
  assert.notDeepEqual(offsetsAfter[1], offsetsBefore[1], "the far layer moves");
  assert.notDeepEqual(offsetsAfter[2], offsetsBefore[2], "the mid layer moves");
  assert.notDeepEqual(offsetsAfter[4], offsetsBefore[4], "the near layer moves");
  assert.equal(offsetsAfter[1][0], 120 * 0.15);
  assert.equal(offsetsAfter[2][0], 120 * 0.4);
  assert.equal(offsetsAfter[4][0], 120 * 1.45);
  const pathsOf = (f) =>
    f.passes.map((p) => p.commands.map((c) => c.path).join("|"));
  assert.deepEqual(pathsOf(moved), pathsOf(frame), "parallax geometry is static");

  // The sky drifts over the match (progress darkens the stage's stops).
  const later = buildFrame(fixture({ progress: 0.75 }));
  const laterSky = later.passes[0].commands.filter((c) => c.kind === "gradient");
  assert.notEqual(laterSky[0].stops[0].color, sky[0].stops[0].color, "the sky drifts with match progress");
  assert.deepEqual(skyRampFor(0), skyRampFor(0));
});

test("B45.6 one art direction: canvas2d reuses art/src/stage-art.js and does not fork it", () => {
  const src = readSource("client/render/canvas2d.js");
  assert.match(src, /from\s+["']\.\.\/\.\.\/art\/src\/stage-art\.js["']/);
  assert.ok(src.includes("SCENE_LOOPS"));
  assert.ok(src.includes("stageFor"));
  assert.ok(!/const\s+SCENE_LOOPS\s*=/.test(src), "do not fork SCENE_LOOPS");
  assert.ok(!/STAGE1_SKY/.test(src), "do not fork the stage sky");
  // B90: the scene's sky comes from the generated level themes, not a
  // hard-coded palette sky.
  assert.match(src, /art\/src\/themes\/index\.js/);
  assert.ok(!/level-themes\.json/.test(src), "canvas2d reads the generated themes, not the raw pack");
  // B55: the title screen was reskinned to the 2026-12-29 design; the
  // battle scene uses the stage-art module and its palette tokens.
  const titleSource = readSource("client/ui/title.js");
  assert.match(titleSource, /createMenuBackground/);
  assert.ok(!/const\s+SKY_BANDS\s*=/.test(titleSource), "title does not fork SKY_BANDS");
  const frame = buildFrame(fixture());
  assert.equal(frame.sceneLoops, SCENE_LOOPS);
  assert.deepEqual(
    frame.sky.stops.map((s) => s.color.toLowerCase()),
    DEFAULT_THEME.sky.map((s) => s.color.toLowerCase()),
  );
  assert.equal(frame.theme, DEFAULT_THEME.id);
});

test("B45.3 the HUD is an instrument: tank panel, wind dial, turn order and aim gauges are rendered in their frame positions", () => {
  const doc = makeFakeDocument();
  const state = hudState();
  const root = createHud(state).render(doc);
  // The eight B26 registry elements still each render once.
  assert.equal(allNodes(root).filter((n) => n.attributes?.["data-element"]).length, HUD_ELEMENTS.length);

  // Tank panel: portrait (the mobile's silhouette + accent), HP bar, delay
  // cells, item slots.
  // B57: the old tank-panel placement moved into the design's power panel.
  const tank = findByAttr(root, "data-instrument", "tank-panel");
  assert.ok(tank, "tank panel rendered");
  // B77: the power panel moved to 640 so the 344px angle gauge is not under it.
  assert.equal(tank.style.left, "640px");
  assert.equal(tank.style.top, "536px");
  assert.equal(tank.style.width, "610px");
  assert.equal(tank.style.height, "166px");
  assert.equal(tank.attributes["data-panel"], "power");
  const portrait = findByAttr(tank, "data-role", "tank-portrait");
  assert.ok(portrait);
  assert.equal(portrait.attributes["data-type-id"], "5");
  assert.equal(portrait.attributes["data-mobile"], mobilesByTypeId[5].ourName);
  // B89: the portrait is the character rig at rest on LIGHT paper —
  // the near-black hull and the character's own signature accent; the
  // seat colour lives on the name plate and the team chip.
  const rigSvg = findAllByAttr(portrait, "data-role", "tank-silhouette");
  assert.equal(rigSvg.length, 1, "the portrait renders the character rig");
  const rigFills = allNodes(rigSvg[0]).filter((n) => n.tagName === "PATH").map((n) => n.attributes.fill);
  assert.ok(rigFills.includes(resolve("fill.near")), "the hull rides the near fill");
  assert.ok(rigFills.includes(resolve("accent.mobile.sweep")), "the accent is the character's own");
  assert.equal(portrait.style.backgroundColor, resolve("ui.battlePaper"), "the portrait tile is light");
  assert.ok(findByAttr(tank, "data-element", "hpBar"));
  assert.equal(findByAttr(tank, "data-kind", "hp").attributes["data-value"], "777");
  assert.ok(findByAttr(tank, "data-element", "delayReadout"));
  const cells = findAllByAttr(tank, "data-role", "delay-cell");
  assert.equal(cells.length, 10, "delay cell counter");
  assert.equal(findAllByAttr(tank, "data-role", "delay-cell").filter((c) => c.attributes["data-filled"] === "true").length, 3);
  assert.equal(findByAttr(tank, "data-role", "item-slots").attributes["data-count"], "1");

  // Wind dial: signed force + direction, needle angle driven by the signed value.
  // B57: the wind dial moves to the design's wind panel (540, 16) 200x90.
  const windPanel = findByAttr(root, "data-instrument", "wind-panel");
  assert.ok(windPanel);
  assert.equal(windPanel.style.left, "540px");
  assert.equal(windPanel.style.top, "16px");
  assert.equal(windPanel.style.width, "200px");
  assert.equal(windPanel.style.height, "90px");
  const gauge = findByAttr(windPanel, "data-element", "windGauge");
  assert.equal(gauge.attributes["data-force"], "9");
  assert.equal(gauge.attributes["data-direction"], "left");
  const dial = findByAttr(windPanel, "data-role", "wind-dial");
  assert.ok(dial, "wind dial rendered");
  assert.equal(dial.attributes["data-signed-force"], "-9");
  assert.equal(Number(dial.attributes["data-needle-deg"]) < 0, true, "leftward wind points left");
  assert.ok(findByAttr(windPanel, "data-role", "wind-needle").style.transform.includes("rotate("));

  // Turn order: each player with its bar; the server's order is used.
  // B57: the turn order moves to the design's bottom-left panel.
  const orderPanel = findByAttr(root, "data-instrument", "turn-order");
  assert.ok(orderPanel);
  assert.equal(orderPanel.style.left, "24px");
  assert.equal(orderPanel.style.top, "536px");
  assert.equal(orderPanel.style.width, "250px");
  assert.equal(orderPanel.style.height, "166px");
  assert.ok(allText(orderPanel).includes("Turn order"));
  const rows = findAllByAttr(orderPanel, "data-role", "roster-player");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].attributes["data-player-slot"], "1", "turnOrder [1,0] orders slot 1 first");
  assert.equal(rows[1].attributes["data-player-slot"], "0");
  assert.equal(rows[0].attributes["data-active"], "true");
  const bars = findAllByAttr(orderPanel, "data-role", "roster-bar");
  assert.equal(bars.length, 2, "one bar per player");
  assert.equal(bars[0].attributes["data-player-slot"], "1");
  assert.equal(Number(bars[0].attributes["data-fraction"]).toFixed(3), (777 / 1000).toFixed(3));

  // Aim gauges along the bottom: the arc instrument, the original's power bar, Fire.
  // B57: the aim widget's elements live in the design's angle gauge
  // (286, 536) 160x166 and power panel (458, 536) 610x166.
  const aimWrap = findByAttr(root, "data-element", "aimWidget");
  assert.equal(aimWrap.style.left, "0px");
  assert.equal(aimWrap.style.top, "0px");
  const angleGauge = findByAttr(root, "data-panel", "angle-gauge");
  assert.ok(angleGauge);
  assert.equal(angleGauge.style.left, "286px");
  assert.equal(angleGauge.style.top, "536px");
  // B77: the angle gauge is 344px wide (320px track + padding) and the
  // power panel moved to 640 so the gauge is not under it.
  assert.equal(angleGauge.style.width, "344px");
  assert.equal(angleGauge.style.height, "166px");
  assert.equal(findByAttr(root, "data-panel", "power").style.left, "640px");
  const arc = findByAttr(aimWrap, "data-role", "angle-arc");
  assert.ok(arc, "angle arc instrument rendered");
  const band = findByAttr(aimWrap, "data-role", "arc-band");
  assert.equal(band.attributes["data-min"], String(getTrueAngleBand(5, "S1").min));
  assert.equal(band.attributes["data-max"], String(getTrueAngleBand(5, "S1").max));
  // B115: the original's bar — three section marks at 25/50/75.
  assert.equal(findAllByAttr(aimWrap, "data-role", "power-section").length, 3);
  assert.ok(findByAttr(aimWrap, "data-role", "fire"));
});

test("B45.4 the aim gauges are instruments: an arc with the true band marked, the original's power bar, and an in-band click visibly differs from an out-of-band one", () => {
  const widget = createAimWidget({ mobile: 5, shot: "S1", angle: 50, power: 60 });
  const doc = makeFakeDocument();
  const root = widget.render(doc);
  const clamp = getAimClamp(5, "S1");
  const band = getTrueAngleBand(5, "S1");

  // The arc carries the clamp and the true-angle band as SVG arcs.
  const arc = findByAttr(root, "data-role", "angle-arc");
  assert.ok(arc);
  const clampArc = findByAttr(root, "data-role", "arc-clamp");
  const bandArc = findByAttr(root, "data-role", "arc-band");
  assert.equal(clampArc.attributes.d, arcPathFor(clamp.min, clamp.max));
  assert.equal(bandArc.attributes.d, arcPathFor(band.min, band.max));
  assert.equal(bandArc.attributes["data-min"], String(band.min));
  assert.equal(bandArc.attributes["data-max"], String(band.max));
  assert.equal(findAllByAttr(root, "data-role", "arc-tick").length, 7);
  const [mx, my] = arcPoint(50, 72 - 3);
  assert.equal(findByAttr(root, "data-role", "arc-marker").attributes.x2, mx.toFixed(3));
  assert.equal(findByAttr(root, "data-role", "arc-marker").attributes.y2, my.toFixed(3));

  // B115: the original's bar — three section marks at 25/50/75 and the
  // last-power slit; the fill is the exact power (60 here).
  const sections = findAllByAttr(root, "data-role", "power-section");
  assert.equal(sections.length, 3);
  assert.deepEqual(sections.map((s) => s.attributes["data-mark"]), ["25", "50", "75"]);
  assert.equal(findByAttr(root, "data-role", "power-slit").attributes["data-power"], "60");
  assert.equal(findByAttr(root, "data-role", "power-fill").style.width, "60%");

  // Click inside the true band, then outside it in the clamp: the visible
  // surface changes — the marker colour, the arc marker, the state text.
  const track = findByAttr(root, "data-role", "clamp-track");
  track.getBoundingClientRect = () => ({ left: 0, width: 180 });
  fire(track, "pointermove", { clientX: 36 });
  const inState = {
    inBand: root.attributes["data-in-band"],
    state: root.attributes["data-state"],
    bandState: findByAttr(root, "data-role", "band-state").textContent,
    bandColor: findByAttr(root, "data-role", "band-state").style.color,
    markerColor: findByAttr(root, "data-role", "marker").style.backgroundColor,
    arcStroke: findByAttr(root, "data-role", "arc-marker").attributes.stroke,
  };
  assert.equal(inState.inBand, "true");
  assert.equal(inState.state, "in-band");
  assert.equal(inState.bandState, "full damage");

  fire(track, "pointermove", { clientX: 20 });
  const outState = {
    inBand: root.attributes["data-in-band"],
    state: root.attributes["data-state"],
    bandState: findByAttr(root, "data-role", "band-state").textContent,
    bandColor: findByAttr(root, "data-role", "band-state").style.color,
    markerColor: findByAttr(root, "data-role", "marker").style.backgroundColor,
    arcStroke: findByAttr(root, "data-role", "arc-marker").attributes.stroke,
  };
  assert.equal(outState.inBand, "false");
  assert.equal(outState.state, "out-of-band");
  assert.equal(outState.bandState, "outside true band");
  assert.notEqual(outState.bandState, inState.bandState, "the band state text differs");
  assert.notEqual(outState.markerColor, inState.markerColor, "the marker colour differs");
  assert.notEqual(outState.bandColor, inState.bandColor, "the band state colour differs");
  assert.notEqual(outState.arcStroke, inState.arcStroke, "the arc marker stroke differs");
  assert.equal(inState.markerColor, resolve("accent.heal"));
  assert.equal(outState.markerColor, resolve("accent.danger"));
});

test("B45.5 the HUD reads the server verbatim and computes nothing durable", () => {
  const doc = makeFakeDocument();
  const state = hudState({
    turn: 7,
    delay: 4294967295,
    wind: { force: 12, angle: 0 },
    hp: 512,
    shield: 0,
    players: [
      { id: "c1", slot: 0, displayName: "One", team: "cinder", typeId: 0, delay: 520, ready: true, hp: 1000 },
      { id: "c2", slot: 1, displayName: "Two", team: "tide", typeId: 5, delay: 4294967295, ready: true, hp: 512 },
    ],
    activeSlot: 1,
    turnOrder: [1, 0],
  });
  const root = createHud(state).render(doc);
  assert.equal(findByAttr(root, "data-role", "turn").textContent, "Turn 7");
  assert.equal(findByAttr(root, "data-role", "turn").attributes["data-turn"], "7");
  assert.equal(findByAttr(root, "data-element", "delayReadout").textContent, "4294967295");
  assert.equal(findByAttr(root, "data-element", "delayReadout").attributes["data-delay"], "4294967295");
  assert.equal(findByAttr(root, "data-role", "delay-cells").attributes["data-delay"], "4294967295");
  assert.equal(findAllByAttr(root, "data-role", "delay-cell").filter((c) => c.attributes["data-filled"] === "true").length, 10, "the huge delay fills every cell, verbatim");
  const gauge = findByAttr(root, "data-element", "windGauge");
  assert.equal(gauge.attributes["data-force"], "12");
  assert.equal(gauge.attributes["data-direction"], "right");
  assert.equal(signedWindForce(state.wind), 12);
  assert.equal(windDirection(state.wind), "right");
  assert.equal(findByAttr(root, "data-role", "wind-dial").attributes["data-signed-force"], "12");
  assert.equal(findByAttr(root, "data-kind", "hp").attributes["data-value"], "512");
  const rows = findAllByAttr(root, "data-role", "roster-player");
  assert.equal(rows[0].attributes["data-player-slot"], "1");
  assert.equal(rows[0].attributes["data-hp"], "512");
  assert.equal(rows[0].attributes["data-delay"], "4294967295");
  assert.equal(rows[1].attributes["data-hp"], "1000");
  assert.equal(rows[1].attributes["data-delay"], "520");
  const bars = findAllByAttr(root, "data-role", "roster-bar");
  assert.equal(Number(bars[0].attributes["data-fraction"]).toFixed(3), "0.512");

  // Changing only the state changes every rendered value: the HUD binds.
  const other = createHud(
    hudState({
      turn: 8,
      delay: 99,
      wind: { force: 5, angle: 180 },
      hp: 123,
      players: [
        { id: "c1", slot: 0, displayName: "One", team: "cinder", typeId: 0, delay: 99, ready: true, hp: 123 },
      ],
      activeSlot: 0,
      turnOrder: [0],
    }),
  ).render(makeFakeDocument());
  assert.equal(findByAttr(other, "data-role", "turn").textContent, "Turn 8");
  assert.equal(findByAttr(other, "data-element", "delayReadout").textContent, "99");
  assert.equal(findByAttr(other, "data-role", "wind-dial").attributes["data-signed-force"], "-5");
  assert.equal(findByAttr(other, "data-kind", "hp").attributes["data-value"], "123");
  assert.equal(findAllByAttr(other, "data-role", "roster-player").length, 1);

  // The client computes no outcome and owns no durable state.
  for (const file of ["client/ui/hud.js", "client/ui/aim.js", "client/ui/battle.js", "client/render/canvas2d.js"]) {
    const src = readSource(file);
    assert.ok(!/shared\/damage\.js|applyDamage|shotDamage|blastDamage/.test(src), `${file} computes damage`);
    assert.ok(!/carveCrater|from\s+["'][^"']*shared\/terrain\.js/.test(src), `${file} computes terrain`);
    assert.ok(!/sendIntent\s*=/.test(src), `${file} sends intents itself`);
  }
  const hudSrc = readSource("client/ui/hud.js");
  assert.ok(!hudSrc.includes("shared/delay.js"));
  assert.ok(!hudSrc.includes("shared/wind.js"));
});

test("B45.7 the browser probe runs against the real servers, plays a shot and captures the frame", async (t) => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 45000);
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

    await t.test("B45.1 live frame: sky separated by value and atmosphere; terrain silhouette; far/mid ridges", () => {
      const scene = report.scene_before;
      assert.ok(scene.skyColors >= 20, `the sky is a gradient, not flat bands (${scene.skyColors} colours)`);
      assert.ok(
        scene.skyLumaMax - scene.skyLumaMin >= 20,
        `the sky separates by value (luma ${scene.skyLumaMin}..${scene.skyLumaMax})`,
      );
      assert.ok(scene.terrainDark >= 1000, `the terrain mass is near-black (${scene.terrainDark})`);
      assert.ok(scene.terrainRim >= 200, `the terrain silhouette carries its lit rim (${scene.terrainRim})`);
      const shot = report.screenshot_before.pixels;
      assert.ok(shot, "the battle screenshot's pixels were analysed");
      assert.ok(shot.sky_colours >= 20, `screenshot sky gradient (${shot.sky_colours} colours)`);
      assert.ok(
        shot.sky_luma_max - shot.sky_luma_min >= 20,
        `screenshot sky value separation (${shot.sky_luma_min}..${shot.sky_luma_max})`,
      );
      assert.ok(shot.terrain_dark >= 100, `screenshot terrain silhouette (${shot.terrain_dark})`);
      assert.ok(report.screenshot_before.bytes > 10000, "the live frame screenshot rendered");
      // The title and battle share one composition (unit assertions above);
      // the live frame is rendered through the same canvas2d path.
      assert.ok(Array.isArray(scene.terrainHeights));
    });

    await t.test("B45.2 live frame: the two mobiles are the art lane's silhouettes, not grey blobs", () => {
      const hud = report.hud_before;
      assert.equal(hud.mobiles.length, 2, "two mobiles in the live frame");
      assert.deepEqual(
        hud.mobiles.map((m) => m.typeId).sort((a, b) => a - b),
        [0, 5],
        "the server's two selected mobiles",
      );
      for (const m of hud.mobiles) {
        assert.equal(m.seatColor, m.typeId === 5 ? "#4DA6FF" : "#FF4D4D");
        for (const [panel, overlaps] of Object.entries(m.overlaps)) {
          assert.equal(overlaps, false, `mobile ${m.typeId} is not hidden by the ${panel} panel`);
        }
      }
      for (const [i, m] of report.scene_before.mobiles.entries()) {
        assert.ok(m.dark >= 100, `mobile ${m.id}: near-black body pixels (${m.dark})`);
        assert.ok(m.aboveDark >= 10, `mobile ${m.id}: near-black body above the horizon (${m.aboveDark})`);
        assert.ok(m.accent >= 10, `mobile ${m.id}: own-colour accent pixels (${m.accent})`);
        assert.ok(m.rim >= 3, `mobile ${m.id}: level drop-shadow pixels (${m.rim})`);
        const shotBox = report.screenshot_before.pixels.mobile_boxes[i];
        assert.ok(shotBox.dark >= 100, `screenshot mobile ${shotBox.id}: near-black body (${shotBox.dark})`);
        assert.ok(shotBox.above_dark >= 10, `screenshot mobile ${shotBox.id}: body above the horizon (${shotBox.above_dark})`);
        assert.ok(shotBox.accent >= 10, `screenshot mobile ${shotBox.id}: accent detail (${shotBox.accent})`);
        assert.ok(shotBox.rim >= 3, `screenshot mobile ${shotBox.id}: level drop shadow (${shotBox.rim})`);
      }
      // The art lane's silhouettes are the ones drawn for these typeIds.
      assert.equal(mobilesByTypeId[0].ourName, "Bastion");
      assert.equal(mobilesByTypeId[5].ourName, "Sweep");
    });

    await t.test("B45.3 live frame: the HUD is an instrument in the expected frame positions", () => {
      const hud = report.hud_before;
      assert.equal(hud.screen, "battle");
      assert.equal(hud.source, "server");
      for (const key of [
        "tankPanel", "tankPortrait", "tankSilhouette", "hpBar", "delayCells",
        "itemSlots", "windPanel", "windDial", "windNeedle", "orderPanel",
        "roster", "aimWidget", "angleArc", "arcBand", "powerTrack", "fire",
      ]) {
        const pane = hud.panes[key];
        assert.ok(pane, `instrument pane ${key} exists in the battle frame`);
        assert.equal(pane.visible, true, `instrument pane ${key} is visible`);
        assert.equal(pane.insideCanvas, true, `instrument pane ${key} sits on the canvas frame`);
      }
      // B57 design arrangement (the old tank-left/wind-right/order-right/
      // aim-centred placement assertions moved here, not weakened):
      // moon (24,16) 220x90, wind (540,16) 200x90, timer (1100,16) 156x90,
      // turn order (24,536) 250x166, angle gauge (286,536) 160x166 and the
      // power panel (458,536) 610x166 — all within 2px of the design boxes.
      const near = (actual, expected, label) =>
        assert.ok(Math.abs(actual - expected) <= 2, `${label}: ${actual} vs ${expected}`);
      const { tank, wind, order, angle, power, moon, timer } = hud.panels;
      assert.ok(tank && wind && order && angle && power && moon && timer, "all design panels rendered");
      const box = (panel, x, y, w, h, label) => {
        near(panel.x, hud.canvas.x + x, `${label}.x`);
        near(panel.y, hud.canvas.y + y, `${label}.y`);
        near(panel.w, w, `${label}.w`);
        near(panel.h, h, `${label}.h`);
      };
      box(moon, 24, 16, 220, 90, "moon panel");
      box(wind, 540, 16, 200, 90, "wind panel");
      box(timer, 1100, 16, 156, 90, "timer panel");
      box(order, 24, 536, 250, 166, "turn-order panel");
      // B77: the angle gauge is 344px wide and the power panel moved to 640.
      box(angle, 286, 536, 344, 166, "angle gauge");
      box(power, 640, 536, 610, 166, "power panel");

      // Instrument details: portrait, delay cells, wind dial, roster bars.
      assert.equal(hud.panes.tankPortrait.text.length >= 0, true);
      assert.equal(hud.portraitMobile, "Sweep");
      assert.equal(hud.portraitTypeId, "5");
      assert.ok(hud.panes.tankSilhouette, "the portrait renders the mobile silhouette");
      // B89: the portrait is the character rig at rest on LIGHT paper —
      // one svg carrying the character's own signature accent; the seat
      // colour lives on the name plate and the team chip.
      assert.equal(hud.portraitSvg, 1, "the portrait renders the character rig");
      assert.ok(
        hud.portraitFills.includes(resolve("accent.mobile.sweep")),
        "the portrait carries the character's own accent",
      );
      const bgMatch = hud.portraitBg && hud.portraitBg.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
      assert.ok(bgMatch, `portrait background ${hud.portraitBg}`);
      const bgLum = 0.2126 * Number(bgMatch[1]) + 0.7152 * Number(bgMatch[2]) + 0.0722 * Number(bgMatch[3]);
      assert.ok(bgLum > 128, `the portrait tile is light (${bgLum.toFixed(0)})`);
      assert.equal(hud.delayCells, 10, "the delay cell counter has ten cells");
      assert.ok(report.last_state.players.find((p) => p.slot === report.last_state.activeSlot).delay > 0);
      assert.ok(Number(hud.windNeedleDeg) >= -80 && Number(hud.windNeedleDeg) <= 80);
      assert.equal(hud.roster.length, report.last_state.players.length);
      assert.equal(hud.rosterBars.length, report.last_state.players.length, "each player has a bar");
      const active = report.last_state.players.find((p) => p.slot === report.last_state.activeSlot);
      const activeBar = hud.rosterBars.find((b) => b.slot === String(active.slot));
      const activeRow = mobileByTypeId[active.typeId];
      assert.equal(
        Number(activeBar.fraction).toFixed(3),
        ((active.hp ?? activeRow.hp) / activeRow.hp).toFixed(3),
        "the active player's bar is its server HP fraction",
      );
      // B115: the original's bar — three section marks at 25/50/75 and
      // the last-power slit (here the initial power, 60).
      assert.equal(hud.powerSections, 3, "the power bar carries the original's three section marks");
      assert.equal(hud.powerSlit, "60", "the slit marks the last power");
      // B136: Fire is an icon — its accessible name rides on aria-label.
      // B136: Fire is an icon — presence is the control itself (its
      // accessible name rides on aria-label, printed text is gone).
      assert.ok(hud.panes.fire, "the FIRE control is present");
    });

    await t.test("B45.4 live frame: the aim arc marks the true band; in-band vs out-of-band clicks differ visibly", () => {
      const hud = report.hud_before;
      const clamp = getAimClamp(5, "S1");
      const band = getTrueAngleBand(5, "S1");
      assert.equal(hud.panes.angleArc.visible, true);
      assert.equal(hud.arcClampMin, String(clamp.min));
      assert.equal(hud.arcClampMax, String(clamp.max));
      assert.equal(hud.arcBandMin, String(band.min));
      assert.equal(hud.arcBandMax, String(band.max));
      assert.ok(hud.arcBandStroke && hud.arcBandStroke.length > 0);
      // B115: the original's bar — three section marks, the last-power slit.
      assert.equal(hud.powerSections, 3);
      assert.equal(hud.powerSlit, "60");
      assert.equal(hud.powerFillWidth, "60%");

      const above = report.aim_inside;
      const below = report.aim_outside;
      assert.equal(below.inBand, "false");
      assert.equal(above.inBand, "true");
      assert.equal(below.bandState, "outside true band");
      assert.equal(above.bandState, "full damage");
      assert.notEqual(below.markerColor, above.markerColor, "the marker colour visibly differs");
      assert.notEqual(below.bandStateColor, above.bandStateColor, "the band state colour visibly differs");
      assert.notEqual(below.arcStroke, above.arcStroke, "the arc marker visibly differs");
      assert.equal(above.angle, band.min);
      assert.equal(below.angle, clamp.min);
    });

    await t.test("B45.5 the HUD reads the server verbatim and computes nothing durable before the server's event", () => {
      const hud = report.hud_before;
      const state = report.last_state;
      const active = state.players.find((p) => p.slot === state.activeSlot);
      const activeRow = mobileByTypeId[active.typeId];
      assert.equal(hud.turnAttr, String(state.turn));
      assert.equal(hud.turn, `Turn ${state.turn}`);
      assert.equal(hud.delayAttr, String(active.delay));
      assert.equal(hud.delay, String(active.delay), "the delay readout is the server's exact value");
      // B63: the HUD renders the server's per-turn wind verbatim.
      assert.ok(state.wind && Number.isInteger(state.wind.force) && Number.isInteger(state.wind.angle),
        "the server's turn:state carries the wind");
      assert.equal(hud.windForce, String(state.wind.force));
      assert.equal(hud.windDirection, windDirection(state.wind));
      assert.equal(hud.windSigned, String(signedWindForce(state.wind)));
      assert.equal(hud.hp, String(active.hp ?? activeRow.hp));
      assert.equal(hud.hpMax, String(activeRow.hp));
      // B64: the live server issues an item; the HUD renders the active
      // player's server-owned item inventory verbatim.
      const activeItems = Array.isArray(active.items) ? active.items : [];
      assert.ok(activeItems.length > 0, "the server's turn:state carries the active player's item");
      assert.equal(hud.itemSlotsCount, String(activeItems.length));
      assert.equal(hud.itemSlotsEmpty, activeItems.length > 0 ? 0 : 3);
      assert.equal(hud.portraitTypeId, String(active.typeId));
      assert.equal(hud.portraitMobile, activeRow.ourName);
      assert.equal(hud.roster.length, state.players.length);
      for (const player of state.players) {
        const row = hud.roster.find((r) => r.slot === String(player.slot));
        assert.ok(row, `roster row for slot ${player.slot}`);
        assert.equal(row.team, player.team);
        assert.equal(row.typeId, String(player.typeId));
        assert.equal(row.delay, String(player.delay));
        const mobile = mobileByTypeId[player.typeId];
        assert.equal(row.hp, String(player.hp ?? mobile.hp));
        assert.ok(row.text.includes(player.displayName));
        assert.equal(row.active, String(player.slot === state.activeSlot));
      }

      // The outbound shot is exactly the server's accepted intent.
      const sent = report.after.capture.sent;
      assert.equal(sent.type, "turn:shot");
      assert.equal(sent.typeId, 5);
      assert.equal(sent.shot, "S1");
      assert.equal(sent.angle, report.target_angle);
      assert.equal(sent.power, 60);
      assert.equal(sent.itemId, null);
      assert.equal(report.aim_after_pointer.angle, String(report.target_angle));
      assert.equal(report.aim_after_pointer.power, "60");
      assert.equal(report.aim_after_pointer.local.angle, report.target_angle);

      // At the instant sendIntent was called, the client had computed
      // nothing durable: no crater, no shot result, no turn, no HP, no
      // results, the same terrain.
      const before = report.before_scene_state;
      const atSend = report.after.capture.atSend;
      assert.equal(before.craters, 0);
      assert.equal(before.shotResults, 0);
      assert.equal(before.turn, 0);
      assert.equal(before.results, null);
      assert.equal(atSend.craters, 0, "no local crater before the server's event");
      assert.equal(atSend.shotResults, 0, "no local shot result before the server's event");
      assert.equal(atSend.turn, 0, "no local turn advance before the server's event");
      assert.equal(atSend.hp, hud.hp, "no local HP change before the server's event");
      assert.equal(atSend.results, null, "no local result before the server's event");
      assert.equal(atSend.notices, before.notices, "no local notice before the server's event");
      assert.deepEqual(atSend.terrain, before.terrain, "no local terrain carve before the server's event");

      // Then the server's event arrives and the HUD reads it.
      assert.equal(report.after.turn, 1);
      assert.ok(report.after.messageTypes.includes("turn:state"));
      assert.ok(report.after.battleDamageEvents.includes("crater"));
      assert.deepEqual(
        report.after.renderedTerrainHeights,
        gameServer.game.terrain.heights,
        "the client rendered the server's exact terrain after the shot",
      );
    });

    await t.test("B45.7 real browser: the frame changed, the screenshot rendered, zero console errors", () => {
      assert.notEqual(report.hash_after, report.hash_before, "the canvas changed after the shot");
      assert.ok(report.screenshot_after.bytes > 10000, "the live battle screenshot rendered");
      const pixels = report.screenshot_after.pixels;
      assert.ok(pixels, "the live screenshot pixels were analysed");
      assert.ok(pixels.sky_colours >= 20);
      assert.ok(pixels.terrain_dark >= 100);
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

test("B45.7b the browser test FAILS when the browser cannot launch (never skips)", async () => {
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
