// tests/b150-hollow-is-the-moonlit-jungle.test.mjs — B150: Hollow is the
// moonlit jungle (the revised 2027-01-01 mock-up level #1).
//
// The design of record is docs/design/mockups/2027-01-01-level-mockups.html
// level #1 (object L[1] with the V2 Hollow override): the deep teal ridge
// and low bushes; rooted trees, a carved head seated on temple steps with
// vines down its cheeks; the idol's eyes waking and dimming, vines swaying,
// fireflies pulsing and a pair of eyes blinking in the brush; oversized fern
// fronds in all four corners; the mock-up's air; the mock-up's sun at
// [330, 190, 70]; and the mock-up's grass-tuft props on their own columns.
//
// The real headless-Chromium comparison is B146's harness (B146.1 runs
// level 1 in the gate and asserts it is nearest its own reference frame and
// inside the calibrated threshold; the side-by-side PNG is committed at
// docs/playtest/b146-level-1-vs-mockup.png). This file pins the scene's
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
import moonlitJungle, {
  buildAir,
  buildFar,
  buildFrontLive,
  buildFrontStatic,
  buildLive,
  buildMidStatic,
} from "../art/src/scenes/moonlit-jungle.js";
import { sceneFor } from "../art/src/scenes/index.js";
import {
  PROP_SHAPES,
  activeSurfaceProps,
  placeProps,
} from "../art/src/scenes/props.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const theme = THEME_BY_ID["moonlit-jungle"];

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

test("B150.1 the far, middle, live and front-frame layers are the revised mock-up's own drawing", () => {
  const far = buildFar({ theme });
  assert.equal(far.filter((c) => c.sceneRole === "hills").length, 1, "the deep teal ridge");
  assert.equal(far.filter((c) => c.sceneRole === "tree-crowns").length, 20, "the low bushes / crown band");
  assert.equal(far.filter((c) => c.sceneRole === "sun-halo").length, 10, "the sun halo is painted concentric discs");
  assert.equal(far.some((c) => c.sceneRole === "sun-halo" && c.stops !== undefined), false);

  const mid = buildMidStatic({ theme });
  const trunks = mid.filter((c) => c.sceneRole === "jungle-trunk" && c.trunk === "body");
  assert.equal(trunks.length, 3, "three rooted trees");
  for (const [i, a] of [90, 520, 1190].entries()) {
    // rooted: the flared base is wider than the trunk at the ground
    const pts = trunks[i].path.match(/-?\d+(?:\.\d+)?/g).map(Number);
    assert.deepEqual(pts.slice(0, 4), [a - 75, 660, a - 8, 520]);
    assert.deepEqual(pts.slice(-4), [a + 56, 520, a + 125, 660]);
  }
  assert.equal(mid.filter((c) => c.sceneRole === "jungle-trunk" && c.trunk === "branch").length, 6, "two branches per tree");
  assert.equal(mid.filter((c) => c.sceneRole === "canopy-leaves").length, 43, "the canopy leaf band");
  const steps = mid.filter((c) => c.sceneRole === "temple-step");
  assert.equal(steps.length, 3, "the three temple steps");
  assert.match(steps[0].path, /^M740 515 H1030 V560 H740 Z$/);
  assert.equal(steps[0].fill, theme.hills);
  assert.match(steps[1].path, /^M710 555 H1060 V600 H710 Z$/);
  assert.match(steps[2].path, /^M680 595 H1090 V640 H680 Z$/);
  const head = mid.find((c) => c.sceneRole === "stone-idol" && c.idol === "body");
  assert.ok(head, "the carved head");
  assert.match(head.path, /^M800 520 L780 380 L815 305 L885 285 L955 305 L990 380 L970 520 Z$/);
  assert.equal(mid.filter((c) => c.sceneRole === "undergrowth" && c.under === "moss").length, 4, "brow, nose, mouth, creeper");
  const cheekVines = mid.filter((c) => c.sceneRole === "undergrowth" && c.under === "vine");
  assert.equal(cheekVines.length, 2, "two vines down the cheeks");
  assert.match(cheekVines[0].path, /^M800 340 Q830 300 880 300$/);
  assert.match(cheekVines[1].path, /^M830 300 Q815 350 825 440$/);
  assert.equal(mid.filter((c) => c.sceneRole === "undergrowth" && c.under === "fleck").length, 20, "twenty moss flecks");

  const live = buildLive({ motionTime: 1.2, theme });
  const liveGlow = live.filter((c) => c.sceneRole === "idol-eyes" && c.part === "glow");
  assert.equal(liveGlow.length, 6, "two eyes x three painted glow discs");
  for (const r of [40, 28, 16]) {
    assert.equal(liveGlow.filter((c) => c.glow === r).length, 2, `two glow discs of r ${r}`);
  }
  for (const bar of live.filter((c) => c.sceneRole === "idol-eyes" && c.part === "bar")) {
    // the bars sit at the mock-up's y 432 for the two eyes at x 840/930
    assert.match(bar.path, /^M(823|913) 427 H(857|947) V436 H(823|913) Z$/);
  }
  assert.equal(live.filter((c) => c.sceneRole === "vine").length, 11, "eleven swaying vines");
  assert.equal(live.filter((c) => c.sceneRole === "brush-eyes").length, 2, "the blinking pair in the brush");
  assert.equal(live.filter((c) => c.sceneRole === "sun-halo").length, 8, "the live sun halo discs");

  const front = buildFrontStatic({ theme });
  assert.equal(front.filter((c) => c.sceneRole === "fern-frond" && c.part === "stem").length, 6, "six oversized fern fronds");
  assert.equal(front.every((c) => c.sceneRole === "fern-frond"), true, "the front frame is ferns");
  assert.deepEqual(buildFrontLive(), [], "the front frame is static");

  const frame = buildFrame(fixture({ time: 1.2 }));
  assert.equal(frame.scene, "moonlit-jungle");
  assert.ok(commandsWithRole(frame, "jungle-backdrop").length >= 1);
  assert.ok(commandsWithRole(frame, "temple-step").length >= 3);
  assert.ok(commandsWithRole(frame, "stone-idol").length >= 1);
});

test("B150.2 the air matches the mock-up's 34 pulsing fireflies and stops under reduce motion", () => {
  // The mock-up's air(t) for level 1: 34 fireflies, glow #d4ff8a radius 14,
  // core #efffc0 radius 1.6, x drift sin(t*.4+i)*70, y drift cos(t*.6+i)*30.
  const a = buildAir({ theme, motionTime: 0 });
  const b = buildAir({ theme, motionTime: 1 });
  assert.equal(a.length, 68, "34 glow + 34 core");
  const glow = a.filter((c) => c.part === "glow");
  const core = a.filter((c) => c.part === "core");
  assert.equal(glow.length, 34);
  assert.equal(core.length, 34);
  assert.equal(glow.every((c) => c.fill === resolve("scene.fireflyGlow") && c.r === 14), true);
  assert.equal(core.every((c) => c.fill === resolve("scene.fireflyCore") && c.r === 1.6), true);
  assert.ok(a.some((cmd, i) => cmd.path !== b[i].path), "the fireflies drift between moments");
  assert.equal(
    glow.some((c, i) => c.alpha !== b.filter((x) => x.part === "glow")[i].alpha),
    true,
    "the fireflies pulse on their own phase",
  );
  assert.ok(glow.every((c) => c.motion.loop === "fireflyPulse"));
  assert.equal(MOTION_TIMINGS.fireflyDriftX, 15.71);
  assert.equal(MOTION_TIMINGS.fireflyDriftY, 10.47);
  assert.equal(MOTION_TIMINGS.fireflyPulse, 4.19);

  // Above the ground line and below shot brightness (the mock's risk note).
  const surfaceMin = Math.min(...terrainModule.MAP_BY_ID.hollow.heights) * 10;
  assert.equal(surfaceMin, 350);
  for (const { cmd } of commandsWithRole(buildFrame(fixture()), "firefly")) {
    const nums = cmd.path.match(/-?\d+(?:\.\d+)?/g);
    for (const y of [nums[1], nums[8], nums[15]]) {
      assert.ok(Number(y) < surfaceMin, `firefly y=${y} stays above the ground line`);
    }
  }

  const still5 = buildFrame(fixture({ time: 5, reduceMotion: true }));
  const still0 = buildFrame(fixture({ time: 0, reduceMotion: true }));
  assert.deepEqual(still5, still0, "reduce motion freezes the level's particles and loops");
  assert.notDeepEqual(
    commandsWithRole(buildFrame(fixture({ time: 1 })), "vine")[0].cmd.path,
    commandsWithRole(buildFrame(fixture({ time: 0 })), "vine")[0].cmd.path,
  );
});

test("B150.3 the sun is the mock-up's own [330, 190, 70]", () => {
  assert.deepEqual({ ...theme.sunDisc }, { x: 330, y: 190, r: 70 });
  const frame = buildFrame(fixture());
  const sun = frame.passes[0].commands.find((c) => c.sceneRole === "sun");
  assert.ok(sun, "the sun disc is on the sky layer");
  assert.equal(sun.cx, 330);
  assert.equal(sun.cy, 190);
  assert.equal(sun.r, 70);
  assert.equal(sun.fill, theme.sun);
  assert.equal(sun.stops, undefined, "the sun is a flat painted disc, not a glow");
});

test("B150.4 the props are the mock-up's jungle tufts: each on its column, vanishing when carved, never solid", () => {
  assert.equal(sceneFor("moonlit-jungle"), moonlitJungle);
  assert.equal(moonlitJungle.solid, false);
  assert.equal(moonlitJungle.props.length, 42);
  for (const prop of moonlitJungle.props) {
    assert.equal(prop.shape, "jungle-tuft");
    assert.equal((prop.column - 2) % 3, 0, "every third column from 2");
    assert.equal(PROP_SHAPES[prop.shape].fill, "fill.near");
  }
  const terrain = terrainModule.createTerrainForMap("hollow");
  const placed = placeProps(moonlitJungle.props, terrain.heights);
  assert.equal(placed.length, 42);
  assert.equal(placed.every((p) => p.solid === false), true);
  const before = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  const propsBefore = commandsWithRole(before, "surface-prop");
  assert.equal(propsBefore.length, 42);
  for (const { cmd } of propsBefore) {
    assert.equal(cmd.solid, false);
    assert.equal(cmd.gameplay, false);
    assert.equal(cmd.fill, resolve("fill.near"));
  }
  const carved = placed[0].column;
  terrainModule.carveCrater(terrain, { col: carved, row: terrain.heights[carved] }, 1, 150);
  assert.equal(activeSurfaceProps(placed, terrain.heights).some((p) => p.column === carved), false);
  const after = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  const propsAfter = commandsWithRole(after, "surface-prop");
  assert.equal(propsAfter.length, 41);
  assert.equal(propsAfter.some(({ cmd }) => cmd.column === carved), false);
  for (const pass of after.passes) {
    assert.equal(pass.solid, false);
    if (pass.index !== 3) {
      for (const cmd of pass.commands) assert.notEqual(cmd.solid, true);
    }
  }
  const render = buildRenderState({ mapId: "hollow" });
  assert.equal(render.surfaceProps.length, 42);
});

test("B150.5 the comparison is enabled for level 1 and its side-by-side PNG is committed", () => {
  const config = JSON.parse(read("tests/browser/b146_thresholds.json"));
  assert.ok(config.enabledLevels.includes(1), "level 1 is enabled in the gate comparison");
  assert.equal(config.frameDistanceThreshold, 18.44, "B146's calibrated threshold is unchanged");
  const sidePath = join(ROOT, "docs", "playtest", "b146-level-1-vs-mockup.png");
  assert.ok(existsSync(sidePath), "the side-by-side PNG is committed");
  assert.ok(statSync(sidePath).size > 20000);
  const size = pngSize(sidePath);
  assert.equal(size.width, 2560);
  assert.equal(size.height, 720);
});

test("B150.6 the mock-up's four design notes are recorded in the scene comment and the scorecard", () => {
  const sceneSrc = read("art/src/scenes/moonlit-jungle.js");
  const scorecard = read(
    "queue/scorecards/b150-hollow-is-the-moonlit-jungle-scorecard.md",
  );
  const notes = [
    "Moonlit canopy with a half-buried stone idol.",
    "The idol's eyes wake and dim, vines sway, fireflies pulse",
    "Oversized fern fronds in all four corners",
    "Cyan drop shadow against deep teal. Fireflies stay",
  ];
  for (const note of notes) {
    assert.ok(sceneSrc.includes(note), `scene comment records: ${note}`);
    assert.ok(scorecard.includes(note), `scorecard records: ${note}`);
  }
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(sceneSrc), false, "no hex literal in the scene module");
});
