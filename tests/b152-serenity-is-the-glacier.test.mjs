// tests/b152-serenity-is-the-glacier.test.mjs — B152: Serenity is the
// glacier (the revised 2027-01-01 mock-up level #3).
//
// The design of record is docs/design/mockups/2027-01-01-level-mockups.html
// level #3 (object L[2] with the V2 Serenity override and the -105 px hero
// lift): the pale ridge; the ice-shelf ridge and the berg with the whale
// frozen INSIDE it (alpha 0.5, over the ice, with its eye, two highlights
// and two crack lines) and the dark ice spikes; the rolling aurora
// ribbons and the sweeping glint; the snow at two depths; the corner
// overhangs with icicles hanging only from them (longest at the edges)
// and the broken corner walls; the mock-up's shard props on the i%7 == 0
// grid; the sun at [1040, 170, 42].
//
// The real headless-Chromium comparison is B146's harness (B146.1 runs
// level 3 in the gate and asserts it is nearest its own reference frame
// and inside the calibrated threshold; the side-by-side PNG is committed
// at docs/playtest/b146-level-3-vs-mockup.png). This file pins the scene's
// runtime commands, the sun/air/props, the four design notes and the
// committed evidence.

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
import glacier, {
  buildAir,
  buildFar,
  buildFrontStatic,
  buildLive,
  buildMidStatic,
} from "../art/src/scenes/glacier.js";
import { sceneFor } from "../art/src/scenes/index.js";
import {
  PROP_SHAPES,
  activeSurfaceProps,
  placeProps,
} from "../art/src/scenes/props.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const theme = THEME_BY_ID["glacier"];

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

test("B152.1 the far, middle, live and front-frame layers are the revised mock-up's own drawing", () => {
  const far = buildFar({ theme });
  const hills = far.filter((c) => c.sceneRole === "hills");
  assert.equal(hills.length, 1, "the pale ridge");
  assert.equal(hills[0].fill, theme.hills, "the ridge is the theme's hills colour");
  assert.ok(far.filter((c) => c.sceneRole === "sun-halo").length >= 1, "the painted sun halo");

  const mid = buildMidStatic({ theme });
  assert.equal(mid.filter((c) => c.sceneRole === "ice-shelf").length, 3, "the shelf ridge, the berg and the lower band");
  const berg = mid.filter((c) => c.sceneRole === "ice-shelf" && c.shelf === "berg");
  assert.equal(berg.length, 1);
  assert.equal(berg[0].fill, resolve("scene.glacierIce"), "the berg is the ice token");
  const whale = mid.filter((c) => c.sceneRole === "whale" && c.whale === "body");
  assert.equal(whale.length, 1, "the frozen whale");
  assert.equal(whale[0].alpha, 0.5, "the whale reads through the ice");
  assert.match(whale[0].path, /^M250 345 C/, "the whale keeps the mock's bezier silhouette, lifted with the layer");
  assert.equal(mid.filter((c) => c.sceneRole === "whale" && c.whale === "eye").length, 1);
  assert.equal(mid.filter((c) => c.sceneRole === "whale" && c.whale === "highlight").length, 2);
  assert.equal(mid.filter((c) => c.sceneRole === "whale" && c.whale === "crack").length, 2);
  assert.equal(mid.filter((c) => c.sceneRole === "ice-spike").length, 6, "three spikes, two commands each");
  assert.equal(mid.some((c) => c.stops !== undefined || c.radial !== undefined), false, "no gradient light");

  const live = buildLive({ motionTime: 1.3, theme });
  const aurora = live.filter((c) => c.sceneRole === "aurora");
  assert.equal(new Set(aurora.map((c) => c.ribbon)).size, 3, "three aurora ribbons");
  assert.equal(aurora.length, 480, "160 painted wash columns per ribbon");
  assert.equal(live.filter((c) => c.sceneRole === "glint").length, 1, "the glint sweeps over the whale");
  assert.equal(aurora[0].motion.loop, "auroraRoll");
  assert.equal(live.find((c) => c.sceneRole === "glint").motion.loop, "glintSweep");

  const front = buildFrontStatic({ theme });
  assert.equal(front.filter((c) => c.sceneRole === "overhang").length, 2, "the two corner overhangs");
  assert.equal(front.filter((c) => c.sceneRole === "icicle").length, 26, "icicles hang only from the overhangs, 13 per corner");
  assert.equal(front.filter((c) => c.sceneRole === "ice-wall").length, 2, "the broken corner walls");
  assert.equal(front.filter((c) => c.sceneRole === "icicle-frame").length, 0, "the v4 mock has no top bar");

  const frame = buildFrame(fixture());
  assert.equal(frame.scene, "glacier");
  assert.ok(commandsWithRole(frame, "ice-shelf").length >= 3);
  assert.ok(commandsWithRole(frame, "whale").length >= 1);
  assert.equal(commandsWithRole(frame, "sky-veil").length, 0);
});

test("B152.2 the air is the mock-up's snow at two depths and stops under reduce motion", () => {
  const a = buildAir({ theme, motionTime: 0 });
  const b = buildAir({ theme, motionTime: 1 });
  assert.equal(a.length, 115, "the mock's motes(t, 90, ...) + motes(t, 25, ...)");
  assert.equal(a.filter((c) => c.sceneRole === "snow-fine").length, 90, "the near, fast depth");
  assert.equal(a.filter((c) => c.sceneRole === "snow-fast").length, 25, "the far, slow depth");
  assert.equal(a.every((c) => c.kind === "particle" && c.live === true && c.air === true), true);
  assert.equal(a.every((c) => c.fill === resolve("scene.snow")), true, "white snow");
  assert.ok(a.some((cmd, i) => cmd.path !== b[i].path), "the snow drifts between moments");
  const still5 = buildFrame(fixture({ time: 5, reduceMotion: true }));
  const still0 = buildFrame(fixture({ time: 0, reduceMotion: true }));
  assert.deepEqual(still5, still0, "reduce motion freezes the level's particles and loops");
  assert.notEqual(
    commandsWithRole(buildFrame(fixture({ time: 1 })), "aurora")[0].cmd.path,
    commandsWithRole(buildFrame(fixture({ time: 0 })), "aurora")[0].cmd.path,
  );
  assert.equal(MOTION_TIMINGS.snowFine, 21.71);
  assert.equal(MOTION_TIMINGS.snowFast, 9.5);
});

test("B152.3 the sun is the mock-up's own [1040, 170, 42]", () => {
  assert.deepEqual({ ...theme.sunDisc }, { x: 1040, y: 170, r: 42 });
  const frame = buildFrame(fixture());
  const sun = frame.passes[0].commands.find((c) => c.sceneRole === "sun");
  assert.ok(sun);
  assert.equal(sun.cx, 1040);
  assert.equal(sun.cy, 170);
  assert.equal(sun.r, 42);
  assert.equal(sun.fill, theme.sun);
  assert.equal(sun.stops, undefined);
});

test("B152.4 the props are the mock-up's shards on their own columns, never solid", () => {
  assert.equal(sceneFor("glacier"), glacier);
  assert.equal(glacier.solid, false);
  assert.equal(glacier.props.length, 18);
  for (const prop of glacier.props) {
    assert.equal(prop.shape, "shard");
    assert.equal((prop.column + 16) % 7, 0, "the mock-up's i%7 == 0 grid");
    assert.equal(PROP_SHAPES[prop.shape].fill, "fill.near");
  }
  const terrain = terrainModule.createTerrainForMap("serenity");
  const placed = placeProps(glacier.props, terrain.heights);
  assert.equal(placed.length, 18);
  assert.equal(placed.every((p) => p.solid === false), true);
  const before = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  assert.equal(commandsWithRole(before, "surface-prop").length, 18);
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
  assert.equal(left.length, 17);
  assert.equal(left.some(({ cmd }) => cmd.column === carved), false);
  for (const pass of after.passes) {
    assert.equal(pass.solid, false);
    if (pass.index !== 3) {
      for (const cmd of pass.commands) assert.notEqual(cmd.solid, true);
    }
  }
  assert.equal(buildRenderState({ mapId: "serenity" }).surfaceProps.length, 18);
});

test("B152.5 the comparison is enabled for level 3 and its side-by-side PNG is committed", () => {
  const config = JSON.parse(read("tests/browser/b146_thresholds.json"));
  assert.ok(config.enabledLevels.includes(3), "level 3 is enabled in the gate comparison");
  assert.equal(config.frameDistanceThreshold, 18.44, "B146's calibrated threshold is unchanged");
  const sidePath = join(ROOT, "docs", "playtest", "b146-level-3-vs-mockup.png");
  assert.ok(existsSync(sidePath), "the side-by-side PNG is committed");
  assert.ok(statSync(sidePath).size > 20000);
  const size = pngSize(sidePath);
  assert.equal(size.width, 2560);
  assert.equal(size.height, 720);
});

test("B152.6 the mock-up's four design notes are recorded in the scene comment and the scorecard", () => {
  const sceneSrc = read("art/src/scenes/glacier.js");
  const scorecard = read(
    "queue/scorecards/b152-serenity-is-the-glacier-scorecard.md",
  );
  const notes = [
    "Ice shelf with a whale frozen inside the middle-distance",
    "Aurora ribbons roll, a glint sweeps across the ice over the",
    "Icicles hang from the top, longest at the edges.",
    "White drop shadow on a pale sky is the weakest",
  ];
  for (const note of notes) {
    assert.ok(sceneSrc.includes(note), `scene comment records: ${note}`);
    assert.ok(scorecard.includes(note), `scorecard records: ${note}`);
  }
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(sceneSrc), false, "no hex literal in the scene module");
});