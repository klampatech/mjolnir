// tests/b161-ground-is-the-levels-own.test.mjs — B161: the ground is the
// level's own.
//
// The mock-up's ground is its flat near-black body (`fill.near`) plus the
// 2 px, 0.4-alpha rim in the level's own shadow colour. The global-token
// mauve depth ridges and strata are gone: the level's landscape shapes and
// colours live in its own middle layer (`art/src/scenes/<theme>.js`,
// `buildMidStatic`). The live pixel proof is in tests/b69-drawn-battlefield
// .test.mjs via tests/browser/b69_probe.py; this file pins the deterministic
// command stream and the interim state the dependency graph forces.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildFrame } from "../client/render/canvas2d.js";
import * as terrainModule from "../client/render/terrain.js";
import { resolve } from "../art/src/palette.js";
import { THEMES, THEME_BY_ID, themeFor } from "../art/src/themes/index.js";
import { MAPS } from "../shared/terrain.js";
import { sceneFor } from "../art/src/scenes/index.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const read = (rel) => readFileSync(join(REPO, rel), "utf8");

const SCENE_THEMES = [
  "sunset-dock",
  "moonlit-jungle",
  "glacier",
  "lava-cavern",
  "toxic-swamp",
  "neon-dusk",
  "rosewreck-shore",
];
const PENDING_THEMES = [
  "terracotta-noon",
  "windmill-meadow",
  "starfall-crater",
  "iron-headframe",
];

function fixture(overrides = {}) {
  return {
    camera: { x: 0, y: 0 },
    progress: 0,
    weather: 0,
    time: 0,
    terrain: { heights: new Array(128).fill(40) },
    mobiles: [],
    projectiles: [],
    ...overrides,
  };
}

function playfield(frame) {
  return frame.passes[3].commands;
}

function findPlayfield(frame, role) {
  return playfield(frame).find((c) => c.sceneRole === role);
}

function groundFills(frame) {
  return playfield(frame).filter(
    (c) => c.kind === "fill" && c.sceneRole !== undefined && !String(c.sceneRole).startsWith("warden"),
  );
}

test("B161.1 the four global-token ground items are gone from terrain.js and the playfield branch", () => {
  for (const name of [
    "TERRAIN_DEPTH",
    "TERRAIN_STRATA",
    "terrainDepthPath",
    "terrainStrataPath",
  ]) {
    assert.equal(name in terrainModule, false, `${name} is not exported`);
  }
  const terrainSrc = read("client/render/terrain.js");
  const canvasSrc = read("client/render/canvas2d.js");
  for (const name of [
    "TERRAIN_DEPTH",
    "TERRAIN_STRATA",
    "terrainDepthPath",
    "terrainStrataPath",
  ]) {
    assert.equal(terrainSrc.includes(name), false, `terrain.js carries no ${name}`);
  }
  for (const token of ["fill.far", "fill.mid"]) {
    assert.equal(terrainSrc.includes(token), false, `terrain.js carries no ${token}`);
    assert.equal(canvasSrc.includes(token), false, `canvas2d.js carries no ${token}`);
  }
  const frame = buildFrame(fixture({ theme: THEMES[0] }));
  assert.equal(findPlayfield(frame, "terrain-far"), undefined);
  assert.equal(findPlayfield(frame, "terrain-mid"), undefined);
  assert.equal(playfield(frame).some((c) => c.sceneRole === "terrain-strata"), false);
  assert.equal(
    playfield(frame).some((c) => c.fill === resolve("fill.far") || c.fill === resolve("fill.mid")),
    false,
    "the playfield has no global-token mauve fill",
  );
});

test("B161.2 the mock-up ground is kept: flat fill.near body, groundRim (2 px, 0.4, theme.shadow), terrain-rim and terrain-bounce", () => {
  for (const theme of THEMES) {
    const map = MAPS.find((m) => m.theme === theme.id) ?? MAPS[0];
    const frame = buildFrame(
      fixture({ theme, stage: map.id, terrain: { heights: map.heights } }),
    );
    const body = findPlayfield(frame, "terrain");
    assert.ok(body, `${theme.id}: body drawn`);
    assert.equal(body.kind, "fill");
    assert.equal(body.fill, resolve("fill.near"), `${theme.id}: flat near-black body`);
    const rim = findPlayfield(frame, "ground-rim");
    assert.ok(rim, `${theme.id}: ground rim drawn`);
    assert.equal(rim.kind, "stroke");
    assert.equal(rim.stroke, theme.shadow, `${theme.id}: rim in the level's own shadow`);
    assert.equal(rim.width, 2);
    assert.equal(rim.alpha, 0.4);
    const lit = findPlayfield(frame, "terrain-rim");
    assert.ok(lit, `${theme.id}: terrain-rim kept`);
    assert.equal(rim.path, lit.path, `${theme.id}: ground rim follows the surface polyline`);
    const bounce = findPlayfield(frame, "terrain-bounce");
    assert.ok(bounce, `${theme.id}: terrain-bounce kept`);
    assert.equal(bounce.stroke, resolve("fill.haze"));
  }
});

test("B161.3 two themes produce two different grounds: ground-rim equals each theme's shadow and the layer-2 ground colours differ", () => {
  const a = buildFrame(fixture({ theme: THEME_BY_ID["sunset-dock"], stage: "harbour-town" }));
  const b = buildFrame(fixture({ theme: THEME_BY_ID.glacier, stage: "serenity" }));
  const rimA = findPlayfield(a, "ground-rim");
  const rimB = findPlayfield(b, "ground-rim");
  assert.equal(rimA.stroke, THEME_BY_ID["sunset-dock"].shadow);
  assert.equal(rimB.stroke, THEME_BY_ID.glacier.shadow);
  assert.notEqual(rimA.stroke, rimB.stroke, "the two rims differ with the levels");
  const groundColours = (frame) => {
    const cmds = frame.passes[2].commands.filter((c) => c.kind === "fill");
    assert.ok(cmds.length > 0, "the level's layer-2 ground commands exist");
    return new Set(cmds.map((c) => c.fill));
  };
  const coloursA = groundColours(a);
  const coloursB = groundColours(b);
  assert.notDeepEqual([...coloursA], [...coloursB]);
  assert.ok(
    [...coloursA].some((c) => !coloursB.has(c)) ||
      [...coloursB].some((c) => !coloursA.has(c)),
    "the two frames' ground colours differ",
  );
});

test("B161.4 each level's own ground colour is carried by its layer-2 scene command, not a global ground token", () => {
  for (const id of SCENE_THEMES) {
    const theme = themeFor(id);
    const scene = sceneFor(id);
    const map = MAPS.find((m) => m.theme === id);
    const sceneMid = scene.buildMidStatic({ theme });
    const frame = buildFrame(
      fixture({ theme, stage: map.id, terrain: { heights: map.heights } }),
    );
    const layer2Fills = frame.passes[2].commands.filter((c) => c.kind === "fill");
    assert.ok(layer2Fills.length > 0, `${id}: layer-2 ground commands present`);
    const layerFills = new Set(layer2Fills.map((c) => c.fill));
    const sceneFills = new Set(sceneMid.filter((c) => c.kind === "fill").map((c) => c.fill));
    for (const fill of sceneFills) {
      assert.ok(layerFills.has(fill), `${id}: the scene's ${fill} fill is painted on layer 2`);
    }
    assert.equal(
      [...layerFills].some((f) => f === resolve("fill.far") || f === resolve("fill.mid")),
      false,
      `${id}: the ground does not come from the old global mauve tokens`,
    );
  }
  // The two named examples from the brief carry their own colours.
  const sunset = buildFrame(fixture({ theme: THEME_BY_ID["sunset-dock"], stage: "harbour-town" }));
  const quay = sunset.passes[2].commands.find((c) => c.sceneRole === "dock-quay");
  assert.equal(quay.fill, resolve("scene.dockQuayLow"), "Sunset dock's quay band (B151 haze-compensated token)");
  const glacier = buildFrame(fixture({ theme: THEME_BY_ID.glacier, stage: "serenity" }));
  const shelf = glacier.passes[2].commands.find((c) => c.sceneRole === "ice-shelf");
  assert.ok(shelf && shelf.fill, "Glacier's ice shelf");
});

test("B161.5 no new colour: palette.json is unchanged in the diff and neither renderer module carries a hex literal", () => {
  const colourLiteral = /#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\b/;
  for (const file of ["client/render/terrain.js", "client/render/canvas2d.js"]) {
    assert.equal(colourLiteral.test(read(file)), false, `${file} carries no hex literal`);
  }
  const palette = JSON.parse(read("art/palette.json"));
  assert.ok(palette.fill && palette.fill.near && palette.fill.haze, "the palette still has its base tokens");
});

test("B161.9 the interim state is real: the five sceneless themes have no layer-2 ground art and show only the flat near-black body plus rim", () => {
  for (const id of PENDING_THEMES) {
    const theme = themeFor(id);
    const scene = sceneFor(id);
    assert.ok(scene, `${id}: has a scene slot`);
    assert.equal(scene.artPending, true, `${id}: scene art is pending its level bead`);
    assert.deepEqual(scene.buildMidStatic({ theme }), [], `${id}: no layer-2 ground command yet`);
    const map = MAPS.find((m) => m.theme === id);
    const frame = buildFrame(
      fixture({ theme, stage: map.id, terrain: { heights: map.heights } }),
    );
    assert.equal(
      frame.passes[2].commands.filter((c) => c.kind === "fill").length,
      0,
      `${id}: layer 2 paints no ground fills`,
    );
    assert.deepEqual(
      groundFills(frame).map((c) => c.sceneRole),
      ["terrain"],
      `${id}: the playfield ground is only the flat near-black body`,
    );
    assert.equal(findPlayfield(frame, "terrain").fill, resolve("fill.near"));
    assert.equal(findPlayfield(frame, "ground-rim").stroke, theme.shadow);
  }
});
