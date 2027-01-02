// client/render/mock-scene.js
//
// THE MOCK-UP'S OWN LEVEL RENDERING, running in the game.
//
// The level mock-up is one HTML file with its own drawing code inside it.
// That code is lifted out of it VERBATIM by tools/extract-mock-scene.mjs
// into art/src/scenes/mock/runtime.js, and this module DRAWS it: the sky,
// the sun, the baked far and middle layers, the live layer, the soft
// sun-coloured haze behind the terrain, the air and the front frame — in
// the mock-up's own order, with the mock-up's own seeds, its own bake
// divisors and its own camera mapping.
//
// Nothing here re-implements the mock. It runs it.
//
// The order is the mock-up's `frame()`:
//   sky → sun → far (baked ⅓) → middle (baked ½) → live → haze →
//   terrain and mobiles (the game's own playfield) → air → front (baked ⅓)
//
// The haze is ONE soft wash in the level's sun colour, clipped to the
// ground side of the horizon. There is no band stack: the four flat haze
// bands the style bible asked for are what put a hard amber edge across
// every level, and the mock-up never had them.

import { createMockRuntime, MOCK_ORDER } from "../../art/src/scenes/mock/runtime.js";

const WORLD_W = 1280;
const WORLD_H = 720;
const LAYER_W = 1760;
const LAYER_LEFT = 240;
const K = "#140806";

/** The mock-up's own camera mapping: p(f) = -cam × 90 × f. */
function parallaxFor(cam) {
  return (f) => -cam * 90 * f;
}

/**
 * The mock level for a map index (the maps are in the mock-up's own
 * display order), or null when the index is out of range.
 */
export function mockLevelIndexFor(mapIndex) {
  if (!Number.isInteger(mapIndex) || mapIndex < 0 || mapIndex >= MOCK_ORDER.length) {
    return null;
  }
  return MOCK_ORDER[mapIndex];
}

/**
 * The renderer for the mock-up's levels. It holds the extracted runtime
 * and one bake set per level.
 */
export function createMockSceneRenderer({ createCanvas }) {
  const runtime = createMockRuntime({ createCanvas });
  const bakes = new Map();

  /** The bake set for a level, baked once, the mock-up's way. */
  function bakesFor(levelIndex) {
    let entry = bakes.get(levelIndex);
    if (entry) return entry;
    runtime.useLevel(levelIndex);
    const level = runtime.level;
    entry = {
      far: runtime.bake((x) => level.far(x), 3, 11 + levelIndex),
      mid: runtime.bake((x) => level.mid(x), 2, 23 + levelIndex),
      front: runtime.bake((x) => level.front(x), 3, 37 + levelIndex),
    };
    bakes.set(levelIndex, entry);
    return entry;
  }

  /** The sky, the sun, the far and middle layers, the live layer and the
   * haze — everything the mock-up draws BEFORE the terrain. */
  function paintBackground(ctx, { levelIndex, time, cam }) {
    const baked = bakesFor(levelIndex);
    const theme = runtime.themes[levelIndex];
    const level = runtime.levels[levelIndex];
    const p = parallaxFor(cam);
    const { glow, dot } = runtime.helpers;

    // The sky — the level's own five-stop gradient.
    const sky = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    const stops = theme.sky.split(",");
    stops.forEach((entry, i) => {
      const [colour, percent] = entry.split(" ");
      sky.addColorStop(percent ? parseFloat(percent) / 100 : i ? 1 : 0, colour);
    });
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // The sun — the level's own disc, with its own halo.
    const [sx, sy, sr] = level.sun;
    glow(ctx, sx + p(0.05), sy, sr * 4, theme.sun, 0.5);
    dot(ctx, sx + p(0.05), sy, sr, theme.sun);

    // The far and middle layers — the mock-up's own bakes.
    ctx.drawImage(baked.far, p(0.15) - LAYER_LEFT, 0, LAYER_W, WORLD_H);
    ctx.drawImage(baked.mid, p(0.4) - LAYER_LEFT, 0, LAYER_W, WORLD_H);

    // The live layer — the mock-up's own animation, on its own seed.
    runtime.setTarget(ctx);
    runtime.useLevel(levelIndex, baked);
    runtime.helpers.seed(3);
    level.live(time, p);

    // The haze — ONE soft wash in the level's sun colour, behind the
    // terrain. The mock-up's own alpha ceiling (the glacier is paler).
    const haze = ctx.createLinearGradient(0, 340, 0, 620);
    haze.addColorStop(0, `${theme.sun}00`);
    haze.addColorStop(1, `${theme.sun}${levelIndex === 2 ? "22" : "48"}`);
    ctx.fillStyle = haze;
    ctx.fillRect(0, 340, WORLD_W, 380);
  }

  /** The air and the front frame — everything the mock-up draws AFTER
   * the terrain and the mobiles. */
  function paintForeground(ctx, { levelIndex, time, cam, frontAlpha = 1 }) {
    const baked = bakesFor(levelIndex);
    const theme = runtime.themes[levelIndex];
    const level = runtime.levels[levelIndex];
    const p = parallaxFor(cam);
    runtime.setTarget(ctx);
    runtime.useLevel(levelIndex, baked);

    // The air — the level's own particles, in screen space.
    level.air(time);

    // The front frame — the mock-up's own frame, faded when a shot is
    // high or near the sides.
    ctx.save();
    ctx.globalAlpha = frontAlpha;
    ctx.drawImage(baked.front, p(1.45) - LAYER_LEFT, 0, LAYER_W, WORLD_H);
    for (const [ax, len, top] of level.swing || []) {
      const x = ax + p(1.45);
      const end = x + Math.sin(time * 1.3) * 18;
      runtime.helpers.line(ctx, [x, top, x, len, end, len + 60], 3, K);
      runtime.helpers.glow(ctx, end, len + 75, 70, theme.sun, 0.55);
      runtime.helpers.rect(ctx, end - 10, len + 60, 20, 28, K);
      runtime.helpers.rect(ctx, end - 5, len + 66, 10, 16, theme.sun);
    }
    ctx.restore();
  }

  return {
    runtime,
    paintBackground,
    paintForeground,
    /** True when this renderer can draw — a canvas factory is needed for
     * the bakes, and the browser has one. */
    available: typeof createCanvas === "function",
  };
}

export default createMockSceneRenderer;
