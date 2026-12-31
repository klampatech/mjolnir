// client/render/terrain.js
//
// Owned by B24 — the playfield terrain silhouette (style-bible §3).
//
// The heightmap is plain data (`heights[col]`; solid for row >=
// heights[col], the fixed 128×72 grid at 10 px cells — shared/terrain.js
// owns the grid, this module only mirrors its geometry as render
// constants so no game state is imported). The silhouette is a
// deterministic path; a crater cut is already in the heightmap, so
// craters inherit the same treatment for free (B04's material: terrain
// and crater share one treatment). No mutator is imported and nothing is
// written back (B24 criterion 12).
//
// Colours are resolved by canvas2d at draw time; this module is pure
// geometry + the lit-side rule.

const CELL = 10; // mirrors shared/terrain.js CELL_SIZE (render mirror)
const WORLD_W = 1280;
const WORLD_H = 720;
/** Top-edge haze bounce (B04 material: fill.haze at 12–20 % alpha). */
const TOP_BOUNCE_ALPHA = 0.16;

/**
 * B69 — the ground's depth layers. Two distant ridges sit BEHIND the
 * playfield body, derived from the SAME heights (so they follow the level
 * and re-follow a carved crater): a far ridge in `fill.far`, a closer mid
 * ridge in `fill.mid`, then the near-black playfield body `fill.near`.
 * The surface band and the deeper band are strata inside the body, always
 * 16–50 px below the surface polyline (so they can never rise above it,
 * even on a steep crater wall).
 */
export const TERRAIN_DEPTH = Object.freeze({
  far: Object.freeze({
    role: "terrain-far",
    token: "fill.far",
    offset: -55,
    scale: 0.35,
    minY: 355,
  }),
  mid: Object.freeze({
    role: "terrain-mid",
    token: "fill.mid",
    offset: -25,
    scale: 0.6,
    minY: 370,
  }),
});

export const TERRAIN_STRATA = Object.freeze([
  Object.freeze({ name: "upper", from: 16, to: 24, token: "fill.mid", alpha: 0.85 }),
  Object.freeze({ name: "lower", from: 46, to: 50, token: "fill.far", alpha: 0.4 }),
]);

function clampWorldY(y) {
  return Math.max(0, Math.min(WORLD_H, Math.round(y * 10) / 10));
}

/** A smoothed (5-column moving average) surface, used only by the distant
 * depth ridges so they read as hills rather than a stair-step copy. */
function smoothedSurface(heights, cell = CELL, windowRadius = 4) {
  const n = heights.length;
  const surface = heights.map((h) => h * cell);
  const smooth = new Array(n);
  for (let i = 0; i < n; i += 1) {
    let sum = 0;
    let count = 0;
    for (let j = Math.max(0, i - windowRadius); j <= Math.min(n - 1, i + windowRadius); j += 1) {
      sum += surface[j];
      count += 1;
    }
    smooth[i] = sum / count;
  }
  return { surface, smooth };
}

/** A ridge silhouette behind the playfield: its top follows a damped copy
 * of the terrain's own surface, closed down to the frame bottom. */
export function terrainDepthPath(heights, layer, cell = CELL) {
  const { smooth } = smoothedSurface(heights, cell);
  const n = heights.length;
  const mean = smooth.reduce((sum, y) => sum + y, 0) / (n || 1);
  const yAt = (index) =>
    clampWorldY(
      Math.max(
        layer.minY,
        mean + layer.offset + (smooth[index] - mean) * layer.scale,
      ),
    );
  let d = `M0 ${yAt(0)}`;
  for (let col = 1; col < n; col += 1) {
    d += ` L${col * cell} ${yAt(col)}`;
  }
  d += ` L${(n - 1) * cell} ${WORLD_H} L0 ${WORLD_H} Z`;
  return d;
}

/** A strata band inside the playfield body: every column between
 * surface+from and surface+to. Because both edges are offset copies of the
 * same surface polyline, the band stays strictly below the surface. */
export function terrainStrataPath(heights, band, cell = CELL) {
  const n = heights.length;
  const top = (col) => clampWorldY(heights[col] * cell + band.from);
  const bottom = (col) => clampWorldY(heights[col] * cell + band.to);
  let d = `M0 ${top(0)}`;
  for (let col = 1; col < n; col += 1) d += ` L${col * cell} ${top(col)}`;
  for (let col = n - 1; col >= 0; col -= 1) d += ` L${col * cell} ${bottom(col)}`;
  d += " Z";
  return d;
}

/** The solid terrain silhouette: surface polyline + bottom close. */
export function terrainSilhouettePath(heights, cell = CELL) {
  const n = heights.length;
  let d = `M0 ${WORLD_H} L0 ${heights[0] * cell}`;
  for (let col = 1; col < n; col += 1) {
    d += ` L${col * cell} ${heights[col] * cell}`;
  }
  d += ` L${(n - 1) * cell} ${WORLD_H} Z`;
  return d;
}

/** Just the surface polyline — the rim and the haze bounce are strokes
 * along it. */
export function terrainSurfacePath(heights, cell = CELL) {
  let d = `M0 ${heights[0] * cell}`;
  for (let col = 1; col < heights.length; col += 1) {
    d += ` L${col * cell} ${heights[col] * cell}`;
  }
  return d;
}

/**
 * The playfield terrain treatment: the near-black body, a 2 px rim on
 * the lit side in the KEY LIGHT's colour (never a seat colour — style-bible
 * §3.3), and the soft haze bounce along the top edge. The lit side is
 * derived from the key light's vector (one source of truth).
 */
export function terrainRender(heights, lighting) {
  const surface = terrainSurfacePath(heights);
  return Object.freeze({
    body: terrainSilhouettePath(heights),
    depth: Object.freeze({
      far: Object.freeze({
        role: TERRAIN_DEPTH.far.role,
        token: TERRAIN_DEPTH.far.token,
        path: terrainDepthPath(heights, TERRAIN_DEPTH.far),
      }),
      mid: Object.freeze({
        role: TERRAIN_DEPTH.mid.role,
        token: TERRAIN_DEPTH.mid.token,
        path: terrainDepthPath(heights, TERRAIN_DEPTH.mid),
      }),
    }),
    strata: Object.freeze(
      TERRAIN_STRATA.map((band) =>
        Object.freeze({
          name: band.name,
          token: band.token,
          alpha: band.alpha,
          path: terrainStrataPath(heights, band),
        }),
      ),
    ),
    rim: Object.freeze({
      path: surface,
      side: lighting.side ?? (lighting.key.vector[0] >= 0 ? "right" : "left"),
      color: lighting.key.color,
      width: 2,
    }),
    bounce: Object.freeze({ path: surface, alpha: TOP_BOUNCE_ALPHA, width: 2 }),
    // B104: the ground's rim line — the theme's shadow colour along the
    // whole surface (not side-clipped), drawn from the same heightmap
    // polyline so it follows a carved crater with the terrain.
    groundRim: Object.freeze({ path: surface, width: 2, alpha: 0.4 }),
  });
}