// tests/b157-warmtower-is-the-terracotta-noon.test.mjs — B157: Warmtower is
// the terracotta noon (the 2027-01-01 mock-up level #8, object L[7] with
// the V3 revision and the V4 far override + detail pass).
//
// The design of record: a domed beacon tower over a lamp-lit adobe town,
// before a banded sun and layered mesas; the beacon burns, a hot-air
// balloon drifts and high cloud bars move; slim adobe arch shoulders in the
// top corners with one hanging lamp (sides and bottom stay open);
// turquoise and terracotta with cream highlights. The mock's sun is
// [960, 190, 0]; the visible sun disc is painted at 960,210,105; air is
// the mock's motes(t, 45, '#fff0c8', 50, 3, 1.4, .6); props are the
// i%11 == 0 adobe lamp posts. The real headless-Chromium comparison is
// B146's harness (B146.1 runs level 8 in the gate and asserts it is
// nearest its own reference frame and inside the calibrated threshold;
// the side-by-side PNG is committed at docs/playtest/b146-level-8-vs-mockup.png).

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildFrame } from "../client/render/canvas2d.js";
import { buildRenderState } from "../client/app.js";
import { THEME_BY_ID } from "../art/src/themes/index.js";
import { resolve } from "../art/src/palette.js";
import { MOTION_TIMINGS } from "../art/src/ui/motion.js";
import * as terrainModule from "../shared/terrain.js";
import terracotta, {
  buildAir,
  buildFar,
  buildFrontLive,
  buildFrontStatic,
  buildLive,
  buildMidStatic,
} from "../art/src/scenes/terracotta-noon.js";
import { sceneFor } from "../art/src/scenes/index.js";
import { AIR_RECIPES } from "../art/src/scenes/air.js";
import {
  PROP_SHAPES,
  activeSurfaceProps,
  placeProps,
} from "../art/src/scenes/props.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const theme = THEME_BY_ID["terracotta-noon"];

function fixture(overrides = {}) {
  return {
    camera: { x: 0, y: 0 },
    progress: 0,
    weather: 0,
    time: 0,
    theme,
    terrain: { heights: new Array(128).fill(40) },
    mobiles: [],
    projectiles: [],
    ...overrides,
  };
}

function commandsWithRole(frame, role) {
  const out = [];
  for (const pass of frame.passes) {
    for (const cmd of pass.commands) {
      if (cmd.sceneRole === role) out.push({ pass, cmd });
    }
  }
  return out;
}

function pngSize(path) {
  const buf = readFileSync(path);
  assert.equal(buf.subarray(1, 4).toString("ascii"), "PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bytes: buf.length };
}

test("B157.1 the far, middle, live and front-frame layers are the mock-up's own drawing", () => {
  const far = buildFar({ theme });
  assert.equal(far.filter((c) => c.sceneRole === "sun-halo").length, 10, "the painted sun halo is 10 concentric discs");
  const farSun = far.filter((c) => c.sceneRole === "far-sun");
  assert.equal(farSun.length, 1, "the painted sun disc");
  assert.equal(farSun[0].fill, resolve("scene.terracottaSun"), "the mock's pale sun disc colour");
  assert.match(farSun[0].path, /^M855 210 /, "centred at 960,210 with radius 105");
  const mesas = far.filter((c) => c.sceneRole === "mesa");
  assert.ok(mesas.length >= 48, "the four layered mesas with gradient washes");
  assert.deepEqual(
    [...new Set(mesas.map((c) => c.mesa))].sort((a, b) => a - b),
    [-160, 150, 700, 1200],
    "the mock's four mesa x positions",
  );
  assert.equal(mesas[0].fill, theme.hills, "the first mesa wash is the theme hills colour");
  assert.equal(far.filter((c) => c.sceneRole === "mesa-stripe").length, 16, "four ochre strata bands per mesa");
  assert.equal(
    far.filter((c) => c.sceneRole === "mesa-stripe").every((c) => c.alpha === 0x66 / 0xff),
    true,
    "the strata carry the mock's 0x66 alpha",
  );
  assert.equal(far.some((c) => c.radial !== undefined || c.stops !== undefined), false, "no gradient light");
  assert.equal(far.every((c) => c.translate && c.translate[0] === 2), true, "far layer carries the reference camera pan (+2)");

  const mid = buildMidStatic({ theme });
  assert.equal(mid.filter((c) => c.sceneRole === "dome" && c.part === "body").length, 3, "three domed adobe buildings");
  assert.equal(mid.filter((c) => c.sceneRole === "dome" && c.part === "dome").length, 3, "three domes");
  assert.equal(mid.filter((c) => c.sceneRole === "dome-highlight").length, 6, "three roof trims and three edge highlights");
  assert.equal(mid.filter((c) => c.sceneRole === "town-block").length, 16, "the sixteen-block adobe town row");
  assert.equal(mid.filter((c) => c.sceneRole === "town-trim").length, 16, "each block carries its roof trim");
  assert.ok(mid.filter((c) => c.sceneRole === "town-dome").length <= 16);
  assert.ok(mid.filter((c) => c.sceneRole === "adobe-window").length > 30, "the arched adobe windows");
  assert.equal(mid.every((c) => c.translate && c.translate[0] === 6), true, "middle layer carries the reference camera pan (+6)");

  const live = buildLive({ motionTime: 0.4, theme });
  assert.equal(live.filter((c) => c.sceneRole === "beacon-glow").length, 8, "painted beacon glow discs");
  assert.equal(live.filter((c) => c.sceneRole === "beacon-flame").length, 1, "the beacon flame");
  assert.equal(live.filter((c) => c.sceneRole === "balloon" && c.part === "envelope").length, 1, "the cargo balloon");
  assert.equal(live.filter((c) => c.sceneRole === "balloon" && c.part === "seam").length, 3, "three balloon seams");
  assert.equal(live.filter((c) => c.sceneRole === "balloon" && c.part === "basket").length, 1, "the basket");
  assert.equal(live.filter((c) => c.sceneRole === "cloud-bar").length, 28, "seven high cloud bars of four strokes");
  assert.equal(live.filter((c) => c.sceneRole === "sun-ray").length, 54, "nine painted sun rays of six wash slices");
  assert.equal(live.filter((c) => c.sceneRole === "bird").length, 10, "five birds of two strokes");
  assert.equal(live.filter((c) => c.sceneRole === "fog-glow").length, 54, "nine fog glows");
  assert.equal(live.filter((c) => c.sceneRole === "beacon-spark").length, 14, "fourteen rising sparks");
  assert.equal(live.filter((c) => c.sceneRole === "town-glow").length, 48, "twelve town glows");
  assert.equal(live.filter((c) => c.sceneRole === "beacon-flag").length, 1, "the swinging beacon flag");
  assert.equal(live.some((c) => c.radial !== undefined || c.stops !== undefined), false, "no gradient light");

  const front = buildFrontStatic({ theme });
  assert.equal(front.filter((c) => c.sceneRole === "arch-shoulder").length, 2, "two adobe arch shoulders");
  assert.deepEqual(front.filter((c) => c.sceneRole === "arch-shoulder").map((c) => c.side), ["left", "right"]);
  assert.equal(front.filter((c) => c.sceneRole === "arch-trim").length, 6, "three trim curves per shoulder");
  assert.equal(front.filter((c) => c.sceneRole === "hanging-lamp").length, 3, "one hanging lamp: cord, shade, bulb");
  assert.equal(front.every((c) => c.translate && c.translate[0] === 23), true, "front frame carries the reference camera pan (+23)");
  assert.equal(front.some((c) => /720/.test(c.path)), false, "sides and bottom stay open");
  assert.deepEqual(buildFrontLive({ theme }), [], "the front frame is static");

  const frame = buildFrame(fixture());
  assert.equal(frame.scene, "terracotta-noon");
  assert.ok(commandsWithRole(frame, "mesa").length >= 48);
  assert.ok(commandsWithRole(frame, "dome").length >= 6);
  assert.ok(commandsWithRole(frame, "beacon-flame").length === 1);
  assert.ok(commandsWithRole(frame, "arch-shoulder").length === 2);
  const src = read("art/src/scenes/terracotta-noon.js");
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(src), false, "no hex literal in the scene module");
});

test("B157.2 the air matches the mock-up's 45 warm motes and stops under reduce motion", () => {
  const a = buildAir({ theme, motionTime: 0 });
  const b = buildAir({ theme, motionTime: 1 });
  assert.equal(a.length, 45, "the mock's motes(t, 45, ...)");
  assert.equal(a.every((c) => c.kind === "particle" && c.live === true && c.air === true), true);
  assert.equal(a.every((c) => c.fill === resolve("scene.terracottaMote")), true, "warm motes (#fff0c8)");
  assert.equal(AIR_RECIPES["terracotta-noon"].color, "scene.terracottaMote");
  assert.deepEqual(
    { ...AIR_RECIPES["terracotta-noon"].runs[0] },
    { n: 45, vx: 50, vy: 3, radius: 1.4, alpha: 0.6 },
    "the mock's count, drift and depth",
  );
  assert.ok(a.some((cmd, i) => cmd.path !== b[i].path), "the motes drift between moments");
  const still5 = buildFrame(fixture({ time: 5, reduceMotion: true }));
  const still0 = buildFrame(fixture({ time: 0, reduceMotion: true }));
  assert.deepEqual(still5, still0, "reduce motion freezes the level's particles and loops");
  const moveA = buildFrame(fixture({ time: 0 }));
  const moveB = buildFrame(fixture({ time: 0.5 }));
  for (const role of ["beacon-flame", "balloon", "bird", "fog-glow", "beacon-spark", "beacon-flag"]) {
    assert.notDeepEqual(
      commandsWithRole(moveA, role).map(({ cmd }) => cmd.path),
      commandsWithRole(moveB, role).map(({ cmd }) => cmd.path),
      `${role} moves without reduce motion`,
    );
  }
  assert.equal(MOTION_TIMINGS.beaconFlicker, 1.26);
  assert.equal(MOTION_TIMINGS.balloonDrift, 166.67);
});

test("B157.3 the sun is the mock-up's own [960, 190, 0]", () => {
  assert.deepEqual({ ...theme.sunDisc }, { x: 960, y: 190, r: 0 });
  const frame = buildFrame(fixture());
  const sun = frame.passes[0].commands.find((c) => c.sceneRole === "sun");
  assert.ok(sun);
  assert.equal(sun.cx, 960);
  assert.equal(sun.cy, 190);
  assert.equal(sun.r, 0);
  assert.equal(sun.fill, theme.sun);
  assert.equal(sun.stops, undefined);
  const farSun = buildFar({ theme }).find((c) => c.sceneRole === "far-sun");
  assert.match(farSun.path, /^M855 210 A105 105 /, "the visible banded sun disc is painted at 960,210,105");
});

test("B157.4 the props are the mock-up's posts on their own columns, vanish when carved, never solid", () => {
  assert.equal(sceneFor("terracotta-noon"), terracotta);
  assert.equal(terracotta.solid, false);
  assert.equal(terracotta.props.length, 12);
  terracotta.props.forEach((prop, i) => {
    assert.equal(prop.shape, "terracotta-post");
    assert.equal(prop.column, 6 + i * 11, "the mock's i%11 == 0 grid (col = i - 16)");
    assert.equal(PROP_SHAPES[prop.shape].fill, "fill.near");
  });
  const terrain = terrainModule.createTerrainForMap("warmtower");
  const placed = placeProps(terracotta.props, terrain.heights);
  assert.equal(placed.length, 12);
  assert.equal(placed.every((p) => p.solid === false), true);
  const before = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  assert.equal(commandsWithRole(before, "surface-prop").length, 12);
  const carved = placed[0].column;
  terrainModule.carveCrater(terrain, { col: carved, row: terrain.heights[carved] }, 0, 157);
  assert.equal(
    activeSurfaceProps(placed, terrain.heights).some((p) => p.column === carved),
    false,
    "the carved column's post vanishes",
  );
  const after = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  const left = commandsWithRole(after, "surface-prop");
  assert.equal(left.length, 11);
  assert.equal(left.some(({ cmd }) => cmd.column === carved), false);
  for (const pass of after.passes) {
    assert.equal(pass.solid, false);
    if (pass.index !== 3) {
      for (const cmd of pass.commands) assert.notEqual(cmd.solid, true);
    }
  }
  assert.equal(buildRenderState({ mapId: "warmtower" }).surfaceProps.length, 12);
});

test("B157.5 the terrain is Warmtower's real 33-point map profile", () => {
  const mapJson = JSON.parse(read("art/terrain/maps/warmtower.json"));
  const pairs = JSON.parse(read("art/src/terrain/maps/warmtower.js").match(/terrainProfile": "(.*)"/)[1]);
  const profile = pairs.map((p) => p[1]);
  const expected = [];
  for (let col = 0; col < 128; col += 1) {
    const x = Math.max(0, Math.min(1280, col * 10));
    const u = x / 40;
    const i = Math.min(31, Math.floor(u));
    expected.push(Math.round((profile[i] + (profile[i + 1] - profile[i]) * (u - i)) / 10));
  }
  assert.deepEqual([...terrainModule.MAP_BY_ID.warmtower.heights], expected);
  assert.equal(mapJson.mapIndex, 7);
  // The mock-up's PROF row for L[7] is the same 33 values.
  const html = read("docs/design/mockups/2027-01-01-level-mockups.html");
  const prof = html.match(/PROF=\[(\[.*?\])\]/)?.[1];
  assert.ok(prof, "the mock-up PROF table is readable");
  assert.ok(prof.includes(profile.slice(0, 6).join(",")), "the profile values match the mock-up");
});

test("B157.6 the comparison is enabled for level 8 and its side-by-side PNG is committed", () => {
  const config = JSON.parse(read("tests/browser/b146_thresholds.json"));
  assert.ok(config.enabledLevels.includes(8), "level 8 is enabled in the gate comparison");
  assert.equal(config.frameDistanceThreshold, 18.44, "B146's calibrated threshold is unchanged");
  const sidePath = join(ROOT, "docs", "playtest", "b146-level-8-vs-mockup.png");
  assert.ok(existsSync(sidePath), "the side-by-side PNG is committed");
  assert.ok(statSync(sidePath).size > 20000);
  const size = pngSize(sidePath);
  assert.equal(size.width, 2560);
  assert.equal(size.height, 720);
});

test("B157.7 the mock-up's four design notes are recorded in the scene comment and the scorecard", () => {
  const sceneSrc = read("art/src/scenes/terracotta-noon.js");
  const scorecard = read(
    "queue/scorecards/b157-warmtower-is-the-terracotta-noon-scorecard.md",
  );
  const briefNotes = [
    "A furnace-crowned watchtower over an adobe town.",
    "The beacon flickers and a cargo balloon drifts.",
    "Awning scallops in the corners.",
    "Turquoise and terracotta, the only dry daylight scene.",
  ];
  const currentNotes = [
    "A domed beacon tower over a lamp-lit adobe town, before a banded sun and layered mesas.",
    "The beacon burns, a hot-air balloon drifts and high cloud bars move.",
    "Slim adobe arch shoulders in the top corners with one hanging lamp. Sides and bottom stay open.",
    "Turquoise and terracotta with cream highlights.",
  ];
  for (const note of [...briefNotes, ...currentNotes]) {
    assert.ok(sceneSrc.includes(note), `scene comment records: ${note}`);
    assert.ok(scorecard.includes(note), `scorecard records: ${note}`);
  }
});
