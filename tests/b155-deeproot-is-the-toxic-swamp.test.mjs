// tests/b155-deeproot-is-the-toxic-swamp.test.mjs — B155: Deeproot is the
// toxic swamp (the 2027-01-01 mock-up level #6, object L[4] with the V2
// Deeproot override).
//
// The design of record: drowned mangroves and a rusted outflow pipe;
// lantern pods hanging from the boughs and bobbing and glowing; the pipe
// draining a stilted tank; twenty-seven fog glows drifting at three depths
// behind the terrain; twisted roots and reeds framing the sides and
// leaving the top centre open; 30 acid-green air motes; the mock-up's sun
// at [880, 230, 60]; and the mock-up's bent-reed props on their columns.
// The real headless-Chromium comparison is B146's harness (B146.1 runs
// level 6 in the gate and asserts it is nearest its own reference frame
// and inside the calibrated threshold; the side-by-side PNG is committed).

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
import toxicSwamp, {
  buildAir,
  buildFar,
  buildFrontLive,
  buildFrontStatic,
  buildLive,
  buildMidStatic,
} from "../art/src/scenes/toxic-swamp.js";
import { sceneFor } from "../art/src/scenes/index.js";
import {
  PROP_SHAPES,
  activeSurfaceProps,
  placeProps,
} from "../art/src/scenes/props.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const theme = THEME_BY_ID["toxic-swamp"];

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

test("B155.1 the far, middle, live and front-frame layers are the mock-up's own drawing", () => {
  const far = buildFar({ theme });
  const hills = far.find((c) => c.sceneRole === "hills");
  assert.ok(hills, "the ridge");
  assert.equal(hills.fill, resolve("scene.swampMoss"), "the mock's moss ridge");
  assert.equal(far.filter((c) => c.sceneRole === "drowned-trunk").length, 16, "the drowned trunks");
  assert.equal(far.filter((c) => c.sceneRole === "sun-halo").length, 10, "the sun halo is painted concentric discs");
  assert.equal(far.some((c) => c.radial !== undefined || c.stops !== undefined), false, "no gradient light");

  const mid = buildMidStatic({ theme });
  const mangroves = mid.filter((c) => c.sceneRole === "mangrove");
  assert.equal(mangroves.length, 2, "the two lantern mangroves");
  assert.deepEqual(mangroves.map((c) => c.mangrove), [140, 640]);
  assert.equal(mid.filter((c) => c.sceneRole === "mangrove-root").length, 14, "seven root legs each");
  const boughs = mid.filter((c) => c.sceneRole === "mangrove-bough");
  assert.equal(boughs.length, 2, "the two lantern boughs");
  assert.equal(boughs[0].path, "M150 200 Q320 130 470 175");
  assert.equal(boughs[1].path, "M650 210 Q560 150 430 180");
  assert.equal(mid.filter((c) => c.sceneRole === "pipe-tank").length, 1, "the stilted tank");
  assert.equal(mid.filter((c) => c.sceneRole === "pipe-tank-roof").length, 1);
  assert.equal(mid.filter((c) => c.sceneRole === "pipe-tank-leg").length, 3, "three tank legs");
  const bands = mid.filter((c) => c.sceneRole === "pipe-tank-band");
  assert.equal(bands.length, 2, "two tank bands");
  assert.equal(bands.every((c) => c.fill === resolve("scene.swampMoss")), true);
  const body = mid.find((c) => c.sceneRole === "pipe-body");
  assert.equal(body.path, "M880 345 H1050 V385 H880 Z", "the outflow pipe body");
  assert.equal(mid.filter((c) => c.sceneRole === "pipe-support").length, 2, "two pipe supports");
  assert.equal(mid.filter((c) => c.sceneRole === "canopy").length, 29, "the canopy dots");

  const live = buildLive({ motionTime: 0.4, theme });
  assert.equal(live.filter((c) => c.sceneRole === "acid-stream").length, 1, "the acid stream pours");
  assert.equal(live.filter((c) => c.sceneRole === "pool-glow").length, 8, "the painted pool glow");
  assert.equal(live.filter((c) => c.sceneRole === "lantern").length, 3, "three lantern pods");
  assert.equal(live.filter((c) => c.sceneRole === "lantern-cord").length, 3, "three lantern cords");
  assert.equal(live.filter((c) => c.sceneRole === "lantern-core").length, 3, "three lantern cores");
  assert.equal(live.filter((c) => c.sceneRole === "lantern-glow").length, 24, "three painted lantern glows");
  const fog = live.filter((c) => c.sceneRole === "fog-band");
  assert.equal(new Set(fog.map((c) => c.fog)).size, 27, "twenty-seven fog glows");
  assert.deepEqual([...new Set(fog.map((c) => c.fogRow))].sort(), [540, 590, 640], "three fog depths");
  assert.equal(live.some((c) => c.sceneRole === "bubble" || c.sceneRole === "acid-drip"), false, "the V1 bubbles/drips are gone");
  assert.equal(live.some((c) => c.radial !== undefined || c.stops !== undefined), false, "no gradient light");

  const front = buildFrontStatic({ theme });
  assert.equal(front.filter((c) => c.sceneRole === "front-mass").length, 2, "the side masses");
  assert.equal(front.filter((c) => c.sceneRole === "front-branch").length, 4, "the branch hooks");
  assert.equal(front.filter((c) => c.sceneRole === "front-root").length, 6, "the root hooks");
  assert.equal(front.filter((c) => c.sceneRole === "front-reed").length, 20, "the reeds down both sides");
  assert.deepEqual(buildFrontLive(), [], "the front frame is static");

  const frame = buildFrame(fixture({ time: 0.4 }));
  assert.equal(frame.scene, "toxic-swamp");
  assert.ok(commandsWithRole(frame, "pipe-tank").length === 1);
  assert.ok(commandsWithRole(frame, "lantern").length === 3);
  assert.ok(commandsWithRole(frame, "fog-band").length === 162);
});

test("B155.2 the air is the mock-up's 30 acid-green motes and stops under reduce motion", () => {
  const a = buildAir({ theme, motionTime: 0 });
  const b = buildAir({ theme, motionTime: 1 });
  assert.equal(a.length, 30, "the mock's motes(t, 30, ...)");
  assert.equal(a.every((c) => c.kind === "particle" && c.live === true && c.air === true), true);
  assert.equal(a.every((c) => c.fill === theme.shadow), true, "acid-green motes (theme.shadow #d4ff3d)");
  assert.ok(a.some((cmd, i) => cmd.path !== b[i].path), "the motes drift between moments");
  const still5 = buildFrame(fixture({ time: 5, reduceMotion: true }));
  const still0 = buildFrame(fixture({ time: 0, reduceMotion: true }));
  assert.deepEqual(still5, still0, "reduce motion freezes the level's particles and loops");
  const moving = buildFrame(fixture({ time: 0.5 }));
  for (const role of ["lantern", "lantern-glow", "fog-band"]) {
    assert.notEqual(
      commandsWithRole(moving, role)[0].cmd.path,
      commandsWithRole(buildFrame(fixture({ time: 0 })), role)[0].cmd.path,
      `without Reduce motion the ${role} moves`,
    );
  }
  assert.equal(MOTION_TIMINGS.moteDrift, 20);
});

test("B155.3 the sun is the mock-up's own [880, 230, 60]", () => {
  assert.deepEqual({ ...theme.sunDisc }, { x: 880, y: 230, r: 60 });
  const frame = buildFrame(fixture());
  const sun = frame.passes[0].commands.find((c) => c.sceneRole === "sun");
  assert.ok(sun);
  assert.equal(sun.cx, 880);
  assert.equal(sun.cy, 230);
  assert.equal(sun.r, 60);
  assert.equal(sun.fill, theme.sun);
  assert.equal(sun.stops, undefined);
});

test("B155.4 the props are the mock-up's reeds on their own columns, never solid", () => {
  assert.equal(sceneFor("toxic-swamp"), toxicSwamp);
  assert.equal(toxicSwamp.solid, false);
  assert.equal(toxicSwamp.props.length, 32);
  assert.equal(toxicSwamp.props.filter((p) => p.shape === "swamp-reed-head").length, 16);
  assert.equal(toxicSwamp.props.filter((p) => p.shape === "swamp-reed").length, 16);
  for (const prop of toxicSwamp.props) {
    assert.equal(prop.column % 4, 0, "the mock-up's i%4 == 0 grid");
    assert.equal(prop.shape, prop.column % 8 === 0 ? "swamp-reed-head" : "swamp-reed");
    assert.equal(PROP_SHAPES[prop.shape].fill, "fill.near");
  }
  const terrain = terrainModule.createTerrainForMap("deeproot");
  const placed = placeProps(toxicSwamp.props, terrain.heights);
  assert.equal(placed.length, 32);
  assert.equal(placed.every((p) => p.solid === false), true);
  const before = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  assert.equal(commandsWithRole(before, "surface-prop").length, 32);
  const carved = placed[0].column;
  terrainModule.carveCrater(terrain, { col: carved, row: terrain.heights[carved] }, 0, 155);
  assert.equal(
    activeSurfaceProps(placed, terrain.heights).some((p) => p.column === carved),
    false,
    "the carved column's prop vanishes",
  );
  const after = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  const left = commandsWithRole(after, "surface-prop");
  assert.equal(left.length, 31);
  assert.equal(left.some(({ cmd }) => cmd.column === carved), false);
  for (const pass of after.passes) {
    assert.equal(pass.solid, false);
    if (pass.index !== 3) {
      for (const cmd of pass.commands) assert.notEqual(cmd.solid, true);
    }
  }
  assert.equal(buildRenderState({ mapId: "deeproot" }).surfaceProps.length, 32);
});

test("B155.5 the comparison is enabled for level 6 and its side-by-side PNG is committed", () => {
  const config = JSON.parse(read("tests/browser/b146_thresholds.json"));
  assert.ok(config.enabledLevels.includes(6), "level 6 is enabled in the gate comparison");
  assert.equal(config.frameDistanceThreshold, 18.44, "B146's calibrated threshold is unchanged");
  const sidePath = join(ROOT, "docs", "playtest", "b146-level-6-vs-mockup.png");
  assert.ok(existsSync(sidePath), "the side-by-side PNG is committed");
  assert.ok(statSync(sidePath).size > 20000);
  const size = pngSize(sidePath);
  assert.equal(size.width, 2560);
  assert.equal(size.height, 720);
});

test("B155.6 the mock-up's four design notes are recorded in the scene comment and the scorecard", () => {
  const sceneSrc = read("art/src/scenes/toxic-swamp.js");
  const scorecard = read(
    "queue/scorecards/b155-deeproot-is-the-toxic-swamp-scorecard.md",
  );
  const notes = [
    "Drowned mangroves and a rusted outflow pipe.",
    "Lantern pods bob and glow, the pipe pours and fog drifts.",
    "Twisted roots and reeds frame the sides and leave the top center open.",
    "Acid-green shadow. Keep fog behind the terrain so it never hides a mobile. Ironshaft could push the pipework further.",
  ];
  for (const note of notes) {
    assert.ok(sceneSrc.includes(note), `scene comment records: ${note}`);
    assert.ok(scorecard.includes(note), `scorecard records: ${note}`);
  }
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(sceneSrc), false, "no hex literal in the scene module");
});
