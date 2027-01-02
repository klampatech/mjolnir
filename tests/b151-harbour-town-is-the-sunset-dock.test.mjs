// tests/b151-harbour-town-is-the-sunset-dock.test.mjs — B151: Harbour Town is
// the sunset dock (the revised 2027-01-01 mock-up level #2).
//
// The design of record is docs/design/mockups/2027-01-01-level-mockups.html
// level #2 (object L[0] with the V2 Harbour Town override and -55 px hero
// lift): the low ridge and two depths of cranes; varied boats, a lighthouse
// with its lit lamp room and cargo on a real crane jib; the shimmering
// reflection, a swinging crate and crossing gulls; ropes and a piling with
// two swaying lanterns; the mock-up's warm gold air motes; the sun at
// [900, 520, 75]; and the mock-up's pilings-with-a-lamp and short mooring
// posts on their own columns.
//
// The real headless-Chromium comparison is B146's harness (B146.1 runs level
// 2 in the gate and asserts it is nearest its own reference frame and inside
// the calibrated threshold; the side-by-side PNG is committed at
// docs/playtest/b146-level-2-vs-mockup.png). This file pins the scene's
// runtime commands, the sun/air/props, the four design notes, the reduced
// motion stop and the committed evidence.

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
import sunsetDock, {
  buildAir,
  buildFar,
  buildFrontLive,
  buildFrontStatic,
  buildLive,
  buildMidStatic,
} from "../art/src/scenes/sunset-dock.js";
import { sceneFor } from "../art/src/scenes/index.js";
import {
  PROP_SHAPES,
  activeSurfaceProps,
  placeProps,
} from "../art/src/scenes/props.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const theme = THEME_BY_ID["sunset-dock"];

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

test("B151.1 the far, middle, live and front-frame layers are the revised mock-up's own drawing", () => {
  const far = buildFar({ theme });
  assert.equal(far.filter((c) => c.sceneRole === "hills").length, 1, "the low ridge");
  assert.equal(far.filter((c) => c.sceneRole === "far-crane").length, 12, "three cranes with mast, jib and two cables");
  for (const a of [120, 330, 1050]) {
    assert.equal(far.filter((c) => c.sceneRole === "far-crane" && c.stand === a).length, 4, `crane at ${a}`);
  }

  const mid = buildMidStatic({ theme });
  assert.ok(mid.filter((c) => c.sceneRole === "dock-quay").length >= 3, "the quay and bank");
  const lighthouse = mid.filter((c) => c.sceneRole === "lighthouse");
  assert.deepEqual(lighthouse.map((c) => c.part), ["tower", "lamp-room", "roof", "light"]);
  assert.equal(lighthouse[3].fill, theme.sun, "the lit lamp room");
  assert.equal(mid.filter((c) => c.sceneRole === "dock-boat" && c.boat === "hull").length, 3, "three varied boats");
  assert.equal(mid.filter((c) => c.sceneRole === "dock-boat" && c.boat === "sail").length, 2, "the sailing boat's two sails");
  assert.equal(mid.filter((c) => c.sceneRole === "dock-boat" && c.boat === "boom").length, 4, "two booms on each working boat");
  assert.equal(mid.filter((c) => c.sceneRole === "piling-frame" && c.frame === "mast").length, 1);
  assert.equal(mid.filter((c) => c.sceneRole === "piling-frame" && c.frame === "jib").length, 1);
  assert.equal(mid.filter((c) => c.sceneRole === "piling-frame" && c.frame === "head-block").length, 1);
  assert.equal(mid.filter((c) => c.sceneRole === "piling-frame" && c.frame === "stay").length, 2);
  assert.equal(mid.filter((c) => c.sceneRole === "piling-frame" && c.frame === "rung").length, 10);
  assert.equal(mid.filter((c) => c.sceneRole === "sun-halo").length, 10, "painted halo discs, no radial gradient");
  assert.equal(mid.some((c) => c.stops !== undefined || c.radial !== undefined), false);

  const live = buildLive({ motionTime: 1.3, theme });
  assert.equal(live.filter((c) => c.sceneRole === "water-glint").length, 30, "the 30-dash gold reflection");
  assert.equal(live.filter((c) => c.sceneRole === "dock-crate").length, 2, "cable + crate");
  assert.equal(live.filter((c) => c.sceneRole === "dock-gull").length, 5, "five crossing gulls");
  assert.equal(live.filter((c) => c.sceneRole === "sun-ray").length, 0, "the V2 override has no sun rays");
  assert.equal(live.filter((c) => c.sceneRole === "water-glint")[0].motion.loop, "dockReflection");
  assert.equal(live.filter((c) => c.sceneRole === "dock-crate")[0].motion.loop, "crateSwing");
  assert.equal(live.filter((c) => c.sceneRole === "dock-gull")[0].motion.loop, "gullsCross");

  const front = buildFrontStatic({ theme });
  assert.equal(front.filter((c) => c.sceneRole === "front-cable").length, 2, "the two overhead ropes");
  assert.equal(front.filter((c) => c.sceneRole === "front-mast" && c.part === "mast").length, 1, "the piling mast");
  assert.equal(front.filter((c) => c.sceneRole === "front-mast" && c.part === "rung").length, 17);
  assert.equal(front.some((c) => c.sceneRole === "front-net"), false, "no netting in the revised mock");
  const frontLive = buildFrontLive({ motionTime: 1.3, theme });
  assert.equal(frontLive.filter((c) => c.sceneRole === "lantern" && c.part === "body").length, 2, "two swaying lanterns");
  assert.equal(frontLive.filter((c) => c.sceneRole === "lantern" && c.part === "glow").length, 6, "three painted glow discs per lantern");
  assert.ok(frontLive.filter((c) => c.part === "glow").every((c) => c.alpha < 1), "the glow discs are translucent");

  const frame = buildFrame(fixture());
  assert.equal(frame.scene, "sunset-dock");
  assert.ok(commandsWithRole(frame, "lighthouse").length >= 4);
  assert.ok(commandsWithRole(frame, "sun-halo").length >= 10);
  assert.equal(commandsWithRole(frame, "dock-backdrop").length, 1);
});

test("B151.2 the air matches the mock-up's 40 warm gold motes and stops under reduce motion", () => {
  const a = buildAir({ theme, motionTime: 0 });
  const b = buildAir({ theme, motionTime: 1 });
  assert.equal(a.length, 40, "the mock's motes(t, 40, '#ffe6c4', 12, -6, 1.6, .6)");
  assert.equal(a.every((c) => c.kind === "particle" && c.live === true && c.air === true), true);
  assert.equal(a.every((c) => c.fill === resolve("design.sand")), true, "warm gold #ffe6c4");
  assert.ok(a.some((cmd, i) => cmd.path !== b[i].path), "the motes drift between moments");
  assert.ok(a.every((c) => c.alpha === 0.6));
  const still5 = buildFrame(fixture({ time: 5, reduceMotion: true }));
  const still0 = buildFrame(fixture({ time: 0, reduceMotion: true }));
  assert.deepEqual(still5, still0, "reduce motion freezes the level's particles and loops");
  assert.notEqual(
    commandsWithRole(buildFrame(fixture({ time: 1 })), "dock-crate")[1].cmd.path,
    commandsWithRole(buildFrame(fixture({ time: 0 })), "dock-crate")[1].cmd.path,
  );
  assert.equal(MOTION_TIMINGS.crateSwing, 6.98);
});

test("B151.3 the sun is the mock-up's own [900, 520, 75]", () => {
  assert.deepEqual({ ...theme.sunDisc }, { x: 900, y: 520, r: 75 });
  const frame = buildFrame(fixture());
  const sun = frame.passes[0].commands.find((c) => c.sceneRole === "sun");
  assert.ok(sun);
  assert.equal(sun.cx, 900);
  assert.equal(sun.cy, 520);
  assert.equal(sun.r, 75);
  assert.equal(sun.fill, theme.sun);
  assert.equal(sun.stops, undefined);
});

test("B151.4 the props are the mock-up's pilings-with-a-lamp and short mooring posts, each vanishing when carved, never solid", () => {
  assert.equal(sceneFor("sunset-dock"), sunsetDock);
  assert.equal(sunsetDock.solid, false);
  assert.equal(sunsetDock.props.length, 70);
  for (const prop of sunsetDock.props) {
    const mod = (prop.column + 16) % 9;
    if (mod === 0) assert.equal(prop.shape, "piling-lamp");
    else assert.ok(mod >= 1 && mod <= 4 && prop.shape === "mooring-post");
    assert.equal(PROP_SHAPES[prop.shape].fill, "fill.near");
  }
  const terrain = terrainModule.createTerrainForMap("harbour-town");
  const placed = placeProps(sunsetDock.props, terrain.heights);
  assert.equal(placed.length, 70);
  assert.equal(placed.every((p) => p.solid === false), true);
  const before = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  assert.equal(commandsWithRole(before, "surface-prop").length, 70);
  const carved = placed[0].column;
  terrainModule.carveCrater(terrain, { col: carved, row: terrain.heights[carved] }, 0, 151);
  assert.equal(activeSurfaceProps(placed, terrain.heights).some((p) => p.column === carved), false);
  const after = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  const left = commandsWithRole(after, "surface-prop");
  assert.equal(left.length, 69);
  assert.equal(left.some(({ cmd }) => cmd.column === carved), false);
  for (const pass of after.passes) {
    assert.equal(pass.solid, false);
    if (pass.index !== 3) {
      for (const cmd of pass.commands) assert.notEqual(cmd.solid, true);
    }
  }
  assert.equal(buildRenderState({ mapId: "harbour-town" }).surfaceProps.length, 70);
});

test("B151.5 the comparison is enabled for level 2 and its side-by-side PNG is committed", () => {
  const config = JSON.parse(read("tests/browser/b146_thresholds.json"));
  assert.ok(config.enabledLevels.includes(2), "level 2 is enabled in the gate comparison");
  assert.equal(config.frameDistanceThreshold, 18.44, "B146's calibrated threshold is unchanged");
  const sidePath = join(ROOT, "docs", "playtest", "b146-level-2-vs-mockup.png");
  assert.ok(existsSync(sidePath), "the side-by-side PNG is committed");
  assert.ok(statSync(sidePath).size > 20000);
  const size = pngSize(sidePath);
  assert.equal(size.width, 2560);
  assert.equal(size.height, 720);
});

test("B151.6 the mock-up's four design notes are recorded in the scene comment and the scorecard", () => {
  const sceneSrc = read("art/src/scenes/sunset-dock.js");
  const scorecard = read(
    "queue/scorecards/b151-harbour-town-is-the-sunset-dock-scorecard.md",
  );
  const notes = [
    "Harbor at golden hour: two depths of cranes and moored boats.",
    "The reflection shimmers, a cargo crate swings and gulls",
    "Ropes and a piling frame the view; lanterns sway from the",
    "The warm gold drop shadow and the low sun make this",
  ];
  for (const note of notes) {
    assert.ok(sceneSrc.includes(note), `scene comment records: ${note}`);
    assert.ok(scorecard.includes(note), `scorecard records: ${note}`);
  }
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(sceneSrc), false, "no hex literal in the scene module");
});
