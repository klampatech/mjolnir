// tests/b154-heros-shore-is-the-rosewreck-shore.test.mjs — B154: Hero's
// Shore is the rosewreck shore (the 2027-01-01 mock-up level #5, L[6]).
//
// The design of record: dawn over a wrecked sailing ship and its bare
// ribs, foam lines rolling in, leaning palms framing both sides, and 25
// pale rose motes; sun at [620, 480, 80]. This file pins the scene's
// runtime commands, sun/air/props, the four design notes and the
// committed evidence.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildFrame } from "../client/render/canvas2d.js";
import { buildRenderState } from "../client/app.js";
import { THEME_BY_ID } from "../art/src/themes/index.js";
import { MOTION_TIMINGS } from "../art/src/ui/motion.js";
import * as terrainModule from "../shared/terrain.js";
import rosewreck, {
  buildAir,
  buildFar,
  buildFrontStatic,
  buildLive,
  buildMidStatic,
} from "../art/src/scenes/rosewreck-shore.js";
import { sceneFor } from "../art/src/scenes/index.js";
import {
  PROP_SHAPES,
  activeSurfaceProps,
  placeProps,
} from "../art/src/scenes/props.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const theme = THEME_BY_ID["rosewreck-shore"];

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

test("B154.1 the far, middle, live and front-frame layers are the mock-up's own drawing", () => {
  const far = buildFar({ theme });
  assert.equal(far.filter((c) => c.sceneRole === "hills").length, 1, "the rose hills ridge");
  assert.equal(far.find((c) => c.sceneRole === "hills").fill, theme.hills);
  assert.equal(far.filter((c) => c.sceneRole === "far-headland").length, 1, "the sea-teal headland");
  assert.ok(far.filter((c) => c.sceneRole === "sun-halo").length >= 1, "the painted sun halo");
  assert.equal(far.some((c) => c.radial !== undefined || c.stops !== undefined), false, "no gradient light");

  const mid = buildMidStatic({ theme });
  assert.equal(mid.filter((c) => c.sceneRole === "sea-band").length, 1, "the sea-teal band");
  assert.equal(mid.filter((c) => c.sceneRole === "wreck-hull").length, 1, "the wrecked hull");
  assert.equal(mid.filter((c) => c.sceneRole === "wreck-rib").length, 7, "seven bare ribs");
  assert.equal(mid.filter((c) => c.sceneRole === "wreck-keel").length, 1);
  assert.equal(mid.filter((c) => c.sceneRole === "wreck-mast").length, 3, "the leaning mast pole/yard/sail");

  const live = buildLive({ motionTime: 0.4, theme });
  assert.equal(live.length, 70, "5 rows × 14 rolling foam crests");
  assert.equal(live.every((c) => c.sceneRole === "foam" && c.kind === "stroke"), true);
  assert.equal(live.every((c) => c.stroke === theme.sun), true, "the foam is the pale rose sun colour");

  const front = buildFrontStatic({ theme });
  assert.equal(front.filter((c) => c.sceneRole === "palm-trunk").length, 2, "the two leaning palms");
  assert.equal(front.filter((c) => c.sceneRole === "palm-frond").length, 20, "five fronds × midrib+leaflets per side");
  assert.equal(front.every((c) => c.stroke === theme.shadow || c.fill === "#140806" || c.stroke === "#140806"), true);

  const frame = buildFrame(fixture());
  assert.equal(frame.scene, "rosewreck-shore");
  assert.ok(commandsWithRole(frame, "wreck-hull").length === 1);
  assert.ok(commandsWithRole(frame, "palm-trunk").length === 2);
});

test("B154.2 the air is the mock-up's 25 pale rose motes and stops under reduce motion", () => {
  const a = buildAir({ theme, motionTime: 0 });
  const b = buildAir({ theme, motionTime: 1 });
  assert.equal(a.length, 25, "the mock's motes(t, 25, ...)");
  assert.equal(a.every((c) => c.kind === "particle" && c.live === true && c.air === true), true);
  assert.equal(a.every((c) => c.fill === theme.sun), true, "pale rose motes (theme.sun #fff0e0)");
  assert.ok(a.some((cmd, i) => cmd.path !== b[i].path), "the motes drift between moments");
  const still5 = buildFrame(fixture({ time: 5, reduceMotion: true }));
  const still0 = buildFrame(fixture({ time: 0, reduceMotion: true }));
  assert.deepEqual(still5, still0, "reduce motion freezes the level's particles and loops");
  assert.notEqual(
    commandsWithRole(buildFrame(fixture({ time: 0.5 })), "foam")[0].cmd.path,
    commandsWithRole(buildFrame(fixture({ time: 0 })), "foam")[0].cmd.path,
  );
  assert.equal(MOTION_TIMINGS.moteDrift, 20);
});

test("B154.3 the sun is the mock-up's own [620, 480, 80]", () => {
  assert.deepEqual({ ...theme.sunDisc }, { x: 620, y: 480, r: 80 });
  const frame = buildFrame(fixture());
  const sun = frame.passes[0].commands.find((c) => c.sceneRole === "sun");
  assert.ok(sun);
  assert.equal(sun.cx, 620);
  assert.equal(sun.cy, 480);
  assert.equal(sun.r, 80);
  assert.equal(sun.fill, theme.sun);
  assert.equal(sun.stops, undefined);
});

test("B154.4 the props are the mock-up's shards on their own columns, never solid", () => {
  assert.equal(sceneFor("rosewreck-shore"), rosewreck);
  assert.equal(rosewreck.solid, false);
  assert.equal(rosewreck.props.length, 16);
  for (const prop of rosewreck.props) {
    assert.equal(prop.shape, "wreck-shard");
    assert.equal(prop.column % 8, 0, "the mock-up's i%8 == 0 grid");
    assert.equal(PROP_SHAPES[prop.shape].fill, "fill.near");
  }
  const terrain = terrainModule.createTerrainForMap("heros-shore");
  const placed = placeProps(rosewreck.props, terrain.heights);
  assert.equal(placed.length, 16);
  assert.equal(placed.every((p) => p.solid === false), true);
  const before = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  assert.equal(commandsWithRole(before, "surface-prop").length, 16);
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
  assert.equal(left.length, 15);
  assert.equal(left.some(({ cmd }) => cmd.column === carved), false);
  for (const pass of after.passes) {
    assert.equal(pass.solid, false);
    if (pass.index !== 3) {
      for (const cmd of pass.commands) assert.notEqual(cmd.solid, true);
    }
  }
  assert.equal(buildRenderState({ mapId: "heros-shore" }).surfaceProps.length, 16);
});

test("B154.5 the comparison is enabled for level 5 and its side-by-side PNG is committed", () => {
  const config = JSON.parse(read("tests/browser/b146_thresholds.json"));
  assert.ok(config.enabledLevels.includes(5), "level 5 is enabled in the gate comparison");
  assert.equal(config.frameDistanceThreshold, 18.44, "B146's calibrated threshold is unchanged");
  const sidePath = join(ROOT, "docs", "playtest", "b146-level-5-vs-mockup.png");
  assert.ok(existsSync(sidePath), "the side-by-side PNG is committed");
  assert.ok(statSync(sidePath).size > 20000);
  const size = pngSize(sidePath);
  assert.equal(size.width, 2560);
  assert.equal(size.height, 720);
});

test("B154.6 the mock-up's four design notes are recorded in the scene comment and the scorecard", () => {
  const sceneSrc = read("art/src/scenes/rosewreck-shore.js");
  const scorecard = read(
    "queue/scorecards/b154-heros-shore-is-the-rosewreck-shore-scorecard.md",
  );
  const notes = [
    "Dawn over a wrecked sailing ship and its bare ribs.",
    "Foam lines roll in.",
    "Leaning palms frame both sides.",
    "Rose and sea-teal, cool against the dock’s orange.",
  ];
  for (const note of notes) {
    assert.ok(sceneSrc.includes(note), `scene comment records: ${note}`);
    assert.ok(scorecard.includes(note), `scorecard records: ${note}`);
  }
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(sceneSrc), false, "no hex literal in the scene module");
});
