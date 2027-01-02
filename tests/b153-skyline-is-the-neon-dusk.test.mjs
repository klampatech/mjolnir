// tests/b153-skyline-is-the-neon-dusk.test.mjs — B153: Skyline is the
// neon dusk (the revised 2027-01-01 mock-up level #4).
//
// The design of record is docs/design/mockups/2027-01-01-level-mockups.html
// level #4 (object L[5] with the V3 Skyline live wrapper): the 28-tower
// far skyline, the 14 nearer rooftop blocks with steps, the rooftop
// billboard (posts, board, stuttering pink circle and cyan zigzag), the
// five skyline washes, the 110 switching windows, the four-car monorail,
// the falling star, the front sagging cables + right mast/street lamp,
// the aerial props on the mock's i%6 == 0 grid, the 28 pink air motes,
// and the sun at [640, 470, 130] with its painted halo.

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
import neonDusk, {
  buildAir,
  buildFar,
  buildFrontStatic,
  buildLive,
  buildMidStatic,
} from "../art/src/scenes/neon-dusk.js";
import { sceneFor } from "../art/src/scenes/index.js";
import {
  PROP_SHAPES,
  activeSurfaceProps,
  placeProps,
} from "../art/src/scenes/props.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const theme = THEME_BY_ID["neon-dusk"];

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

test("B153.1 the far, middle, live and front-frame layers are the revised mock-up's own drawing", () => {
  const far = buildFar({ theme });
  assert.equal(far.filter((c) => c.sceneRole === "hills").length, 1, "the theme hills horizon");
  assert.equal(far.find((c) => c.sceneRole === "hills").fill, theme.hills);
  assert.ok(far.filter((c) => c.sceneRole === "sun-halo").length >= 1, "the painted sun halo");
  assert.equal(far.filter((c) => c.sceneRole === "tower").length, 28, "the 28 far towers");
  assert.equal(far.filter((c) => c.sceneRole === "tower-aerial").length, 13, "13 aerials");
  assert.equal(far.some((c) => c.radial !== undefined || c.stops !== undefined), false, "no gradient light");

  const mid = buildMidStatic({ theme });
  assert.equal(mid.filter((c) => c.sceneRole === "rooftop").length, 14, "14 nearer rooftops");
  assert.equal(mid.filter((c) => c.sceneRole === "rooftop-step").length, 14, "14 roof steps");
  assert.equal(mid.filter((c) => c.sceneRole === "monorail-track").length, 1);
  assert.equal(mid.filter((c) => c.sceneRole === "ring-mast").length, 1);
  assert.equal(mid.filter((c) => c.sceneRole === "street-post").length, 6);

  const live = buildLive({ motionTime: 0.5, theme });
  assert.equal(live.filter((c) => c.sceneRole === "billboard" && c.part === "board").length, 1, "the rooftop billboard");
  assert.equal(live.filter((c) => c.sceneRole === "billboard" && c.part === "post").length, 2, "billboard posts");
  assert.equal(live.filter((c) => c.sceneRole === "billboard-sign").length, 2, "the stuttering ring + zigzag");
  assert.equal(live.filter((c) => c.sceneRole === "sky-stripe").length, 5, "five vertical skyline washes");
  assert.equal(live.filter((c) => c.sceneRole === "sky-wash").length, 5, "five horizontal washes");
  assert.equal(live.filter((c) => c.sceneRole === "monorail-car").length, 4, "four monorail cars");
  assert.equal(live.filter((c) => c.sceneRole === "neon-ring").length, 0, "the v1 floating ring is gone");
  assert.ok(live.filter((c) => c.sceneRole === "billboard-glow").length >= 1, "painted billboard glow");

  const front = buildFrontStatic({ theme });
  assert.equal(front.filter((c) => c.sceneRole === "front-cable").length, 4, "four sagging cables");
  assert.equal(front.filter((c) => c.sceneRole === "street-lamp").length, 4, "the street lamp/mast");
  assert.equal(front.filter((c) => c.sceneRole === "fire-escape").length, 0, "the v3 mock draws no left fire-escape mass");

  const frame = buildFrame(fixture());
  assert.equal(frame.scene, "neon-dusk");
  assert.ok(commandsWithRole(frame, "tower").length === 28);
  assert.ok(commandsWithRole(frame, "billboard").length >= 1);
});

test("B153.2 the air is the mock-up's 28 pink motes and stops under reduce motion", () => {
  const a = buildAir({ theme, motionTime: 0 });
  const b = buildAir({ theme, motionTime: 1 });
  assert.equal(a.length, 28, "the mock's motes(t, 28, ...)");
  assert.equal(a.every((c) => c.kind === "particle" && c.live === true && c.air === true), true);
  assert.equal(a.every((c) => c.fill === theme.sun), true, "pink motes (the theme's sun colour)");
  assert.ok(a.some((cmd, i) => cmd.path !== b[i].path), "the motes drift between moments");
  const still5 = buildFrame(fixture({ time: 5, reduceMotion: true }));
  const still0 = buildFrame(fixture({ time: 0, reduceMotion: true }));
  assert.deepEqual(still5, still0, "reduce motion freezes the level's particles and loops");
  assert.notEqual(
    commandsWithRole(buildFrame(fixture({ time: 1 })), "window").length,
    commandsWithRole(buildFrame(fixture({ time: 0 })), "window").length,
  );
  assert.equal(MOTION_TIMINGS.neonMotes, 77.78);
});

test("B153.3 the sun is the mock-up's own [640, 470, 130]", () => {
  assert.deepEqual({ ...theme.sunDisc }, { x: 640, y: 470, r: 130 });
  const frame = buildFrame(fixture());
  const sun = frame.passes[0].commands.find((c) => c.sceneRole === "sun");
  assert.ok(sun);
  assert.equal(sun.cx, 640);
  assert.equal(sun.cy, 470);
  assert.equal(sun.r, 130);
  assert.equal(sun.fill, theme.sun);
  assert.equal(sun.stops, undefined);
});

test("B153.4 the props are the mock-up's aerials on their own columns, never solid", () => {
  assert.equal(sceneFor("neon-dusk"), neonDusk);
  assert.equal(neonDusk.solid, false);
  assert.equal(neonDusk.props.length, 21);
  for (const prop of neonDusk.props) {
    assert.equal(prop.shape, "aerial");
    assert.equal((prop.column - 2) % 6, 0, "the mock-up's i%6 == 0 grid");
    assert.equal(PROP_SHAPES[prop.shape].fill, "fill.near");
  }
  const terrain = terrainModule.createTerrainForMap("skyline");
  const placed = placeProps(neonDusk.props, terrain.heights);
  assert.equal(placed.length, 21);
  assert.equal(placed.every((p) => p.solid === false), true);
  const before = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  assert.equal(commandsWithRole(before, "surface-prop").length, 21);
  const carved = placed[0].column;
  terrainModule.carveCrater(terrain, { col: carved, row: terrain.heights[carved] }, 0, 152);
  assert.equal(
    activeSurfaceProps(placed, terrain.heights).some((p) => p.column === carved),
    false,
    "the carved column's prop vanishes",
  );
  const after = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  const left = commandsWithRole(after, "surface-prop");
  assert.equal(left.length, 20);
  assert.equal(left.some(({ cmd }) => cmd.column === carved), false);
  for (const pass of after.passes) {
    assert.equal(pass.solid, false);
    if (pass.index !== 3) {
      for (const cmd of pass.commands) assert.notEqual(cmd.solid, true);
    }
  }
  assert.equal(buildRenderState({ mapId: "skyline" }).surfaceProps.length, 21);
});

test("B153.5 the comparison is enabled for level 4 and its side-by-side PNG is committed", () => {
  const config = JSON.parse(read("tests/browser/b146_thresholds.json"));
  assert.ok(config.enabledLevels.includes(4), "level 4 is enabled in the gate comparison");
  assert.equal(config.frameDistanceThreshold, 18.44, "B146's calibrated threshold is unchanged");
  const sidePath = join(ROOT, "docs", "playtest", "b146-level-4-vs-mockup.png");
  assert.ok(existsSync(sidePath), "the side-by-side PNG is committed");
  assert.ok(statSync(sidePath).size > 20000);
  const size = pngSize(sidePath);
  assert.equal(size.width, 2560);
  assert.equal(size.height, 720);
});

test("B153.6 the mock-up's four design notes are recorded in the scene comment and the scorecard", () => {
  const sceneSrc = read("art/src/scenes/neon-dusk.js");
  const scorecard = read(
    "queue/scorecards/b153-skyline-is-the-neon-dusk-scorecard.md",
  );
  const notes = [
    "Rooftops against a striped retro sun.",
    "Windows switch on and off, a monorail crosses, a billboard",
    "Sagging cables, a fire-escape mast and a street lamp.",
    "Magenta shadow. Pink and cyan scenery competes with",
  ];
  for (const note of notes) {
    assert.ok(sceneSrc.includes(note), `scene comment records: ${note}`);
    assert.ok(scorecard.includes(note), `scorecard records: ${note}`);
  }
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(sceneSrc), false, "no hex literal in the scene module");
});
