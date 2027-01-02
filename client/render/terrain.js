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
const WORLD_H = 720;
/** Top-edge haze bounce (B04 material: fill.haze at 12–20 % alpha). */
const TOP_BOUNCE_ALPHA = 0.16;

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
 * The playfield terrain treatment (B161): the flat near-black body, the
 * surface's lit-side key-light rim, the soft haze bounce and the level's
 * own shadow-colour ground rim line. The ground's landscape shapes and
 * colours are the level's middle layer (art/src/scenes/<theme>.js); this
 * module draws no global-token depth ridges or strata. The lit side is
 * derived from the key light's vector (one source of truth).
 */
export function terrainRender(heights, lighting) {
  const surface = terrainSurfacePath(heights);
  return Object.freeze({
    body: terrainSilhouettePath(heights),
    rim: Object.freeze({
      path: surface,
      side: lighting.side ?? (lighting.key.vector[0] >= 0 ? "right" : "left"),
      color: lighting.key.color,
      width: 2,
    }),
    bounce: Object.freeze({ path: surface, alpha: TOP_BOUNCE_ALPHA, width: 2 }),
    // B104/B161: the ground's rim line — the theme's shadow colour along the
    // whole surface (not side-clipped), drawn from the same heightmap
    // polyline so it follows a carved crater with the terrain.
    groundRim: Object.freeze({ path: surface, width: 2, alpha: 0.4 }),
  });
}
