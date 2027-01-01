// client/render/bake.js — depth of field as a bake (B104).
//
// Depth of field is NOT a canvas filter: the renderer never sets a filter
// on any 2D context. The far and front layers are drawn once into offscreen
// canvases at 1/3 resolution, the middle layer at 1/2, and each is drawn
// back up at full 1760×720 size. The reduced resolution is the softness.
//
// Layer geometry is 1760×720 with a 240 px left offset (the world stays
// 1280×720). The 240 px margin on each side lets a layer slide the full ±90
// px of camera travel (1.45× scroll × 90 px = 130.5 px < 240 px) without ever
// showing a gap.
//
// The bake is a module-level cache keyed by the theme id: the levels are
// static per theme, and a per-frame bake would pay a per-frame cost for a
// picture that never changes.

export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;
export const LAYER_WIDTH = 1760;
export const LAYER_HEIGHT = 720;
export const LAYER_LEFT_OFFSET = 240;

/** Draw-small divisors: far 1/3, middle 1/2 (static part), front 1/3. */
export const BAKE_DIVISORS = Object.freeze({ far: 3, mid: 2, front: 3 });

/** The offscreen canvas size for a divisor: 1760/d × 720/d (rounded up to
 * whole pixels so the 1/3 canvases are 587×240; 1/2 is exactly 880×360). */
export function bakeDimensions(divisor) {
  return Object.freeze({
    width: Math.ceil(LAYER_WIDTH / divisor),
    height: Math.ceil(LAYER_HEIGHT / divisor),
  });
}

export const BAKE_DIMENSIONS = Object.freeze({
  far: bakeDimensions(BAKE_DIVISORS.far),
  mid: bakeDimensions(BAKE_DIVISORS.mid),
  front: bakeDimensions(BAKE_DIVISORS.front),
});

/** Which parallax index is baked, and under which role. Sky (0) and
 * playfield (3) are never baked. */
export const BAKE_ROLE_BY_INDEX = Object.freeze({ 1: "far", 2: "mid", 4: "front" });

/** The module-level cache: theme id -> { far?, mid?, front? }. */
const bakeCache = new Map();

/**
 * Fetch (or create) the baked offscreen canvas for one layer of one theme.
 * `createCanvas(width, height)` returns a canvas-like object (a DOM canvas
 * in the browser, a fake in a node test); `draw(ctx, commands)` renders the
 * layer's static draw commands into the offscreen context in layer
 * coordinates (the bake applies the 1/divisor scale and the 240 px offset).
 */
export function getBakedLayer({
  themeId,
  role,
  divisor,
  width,
  height,
  staticCommands,
  createCanvas,
  draw,
}) {
  let entry = bakeCache.get(themeId);
  if (!entry) {
    entry = {};
    bakeCache.set(themeId, entry);
  }
  if (entry[role]) return entry[role].canvas;
  const canvas = createCanvas(width, height);
  if (!canvas || typeof canvas.getContext !== "function") {
    throw new Error("bake: no offscreen canvas available");
  }
  canvas.width = width;
  canvas.height = height;
  const offscreen = canvas.getContext("2d");
  if (!offscreen) throw new Error("bake: no offscreen 2D context");
  offscreen.save();
  offscreen.scale(1 / divisor, 1 / divisor);
  offscreen.translate(LAYER_LEFT_OFFSET, 0);
  for (const cmd of staticCommands) draw(offscreen, cmd);
  offscreen.restore();
  entry[role] = Object.freeze({
    canvas,
    role,
    themeId,
    divisor,
    width,
    height,
  });
  return canvas;
}

/** The cached bake's metadata, for tests and probes. */
export function bakeCacheInfo() {
  return [...bakeCache.entries()].map(([themeId, layers]) =>
    Object.freeze({
      themeId,
      layers: Object.freeze(
        Object.keys(layers).map((role) => layers[role]),
      ),
    }),
  );
}

/** Drop the module cache (tests only — the renderer never needs to). */
export function clearBakeCache() {
  bakeCache.clear();
}

export default {
  WORLD_WIDTH,
  WORLD_HEIGHT,
  LAYER_WIDTH,
  LAYER_HEIGHT,
  LAYER_LEFT_OFFSET,
  BAKE_DIVISORS,
  BAKE_DIMENSIONS,
  BAKE_ROLE_BY_INDEX,
  bakeDimensions,
  getBakedLayer,
  bakeCacheInfo,
  clearBakeCache,
};
