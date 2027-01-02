// art/src/scenes/props.js — surface props anchored to a terrain column (B104).
//
// A surface prop is decoration that sits ON the terrain: it carries the
// column it belongs to and the height that column had when the prop was
// placed. The renderer draws a prop only while the column's height is still
// that same value — when a shot carves the ground under it, the column's
// height changes and the prop is gone (REQ B104.6).
//
// Props are never solid. They are foreground decoration on the playfield,
// not collision: the simulation's terrain grid knows nothing about them.

/** The generic prop shapes B104's system ships; B118–B123's scenes may add
 * their own recipes. Paths are in local coordinates (origin at the column's
 * surface point, y up is negative) and fill with palette tokens only. */
export const PROP_SHAPES = Object.freeze({
  post: Object.freeze({
    path: "M-1.5 0 V-12 H1.5 V0 Z M-4 -12 H4 V-9.5 H-4 Z",
    fill: "fill.near",
  }),
  tuft: Object.freeze({
    path: "M-5 0 L-3 -8 L-1 -2 L1 -9 L2 -2 L4 -7 L5 0 Z",
    fill: "fill.near",
  }),
  rock: Object.freeze({
    path: "M-5 0 Q-4 -6 0 -7 Q4 -6 5 0 Z",
    fill: "fill.near",
  }),
  // B150: the Moonlit jungle's surface props — the mock-up's five-blade
  // grass tuft (prop() fans five quadratic blades from the column, fill.near).
  "jungle-tuft": Object.freeze({
    path:
      "M-1.2 3 Q-10 -12 -22 -10 Q-10 -9 1.2 3 Z " +
      "M-1.2 3 Q-5 -12 -11 -10.6 Q-5 -9 1.2 3 Z " +
      "M-1.2 3 Q0 -12 0 -10.5 Q0 -9 1.2 3 Z " +
      "M-1.2 3 Q5 -12 11 -18 Q5 -9 1.2 3 Z " +
      "M-1.2 3 Q10 -12 22 -13.1 Q10 -9 1.2 3 Z",
    fill: "fill.near",
  }),
  // B118/B151: the Sunset dock's surface props — the mock-up's revised
  // piling with a lamp on the head (9×30 post + r7 lamp) and short
  // mooring post (9×3 bar).
  "piling-lamp": Object.freeze({
    path:
      "M0 -26 H9 V4 H0 Z " +
      "M-3 -26 A7 7 0 1 1 11 -26 A7 7 0 1 1 -3 -26 Z",
    fill: "fill.near",
  }),
  "mooring-post": Object.freeze({
    path: "M0 -4 H9 V-1 H0 Z",
    fill: "fill.near",
  }),
  // B120/B152: the Glacier's surface props — the mock-up's ice shard
  // standing on the surface (a thin tall triangle, apex 28 px up).
  shard: Object.freeze({
    path: "M-7 4 L2 -28 L9 4 Z",
    fill: "fill.near",
  }),
  // B154: the Rosewreck shore's surface props — the mock-up's wreck
  // shard (a low 19×12 triangle, fill.near).
  "wreck-shard": Object.freeze({
    path: "M-9 3 L-2 -9 L10 3 Z",
    fill: "fill.near",
  }),
  // B155: the Toxic swamp's revised surface props — the mock-up's bent
  // reed blade (a 2.5 px quadratic reed) and the taller variant with a
  // 6×14 seed head (drawn on every eighth mock column).
  "swamp-reed": Object.freeze({
    path: "M-1.2 3 Q-1.2 -12 1 -29 L3.4 -28.4 Q1.4 -12 1.3 3 Z",
    fill: "fill.near",
  }),
  "swamp-reed-head": Object.freeze({
    path:
      "M-1.2 3 Q-1.2 -12 1 -29 L3.4 -28.4 Q1.4 -12 1.3 3 Z " +
      "M-3 -34 H3 V-20 H-3 Z",
    fill: "fill.near",
  }),
  // B156: the Wyrmspire's revised surface props — the mock-up's rock
  // spike on every fifth column (a 16×~22 triangle, fill.near).
  "lava-spike": Object.freeze({
    path: "M-6 4 L0 -18 L10 4 Z",
    fill: "fill.near",
  }),
  // B157: the Warmtower's surface props — the mock-up's adobe lamp post:
  // a 6 px round-capped post 34 px tall (line [a,y,a,y-18,a,y-34], width
  // 6) with a 5 px hooked arm (line [a,y-16,a+12,y-16,a+12,y-28], width
  // 5), both fill.near.
  "terracotta-post": Object.freeze({
    path:
      "M-3 0 V-34 A3 3 0 1 1 3 -34 V0 A3 3 0 1 1 -3 0 Z " +
      "M0 -13.5 L2.14 -13.59 L4.16 -13.88 L6.04 -14.38 L7.78 -15.1 L9.37 -16.05 L10.77 -17.23 L11.95 -18.63 L12.9 -20.22 L13.62 -21.96 L14.12 -23.84 L14.41 -25.86 L14.5 -28 L9.5 -28 L9.43 -26.31 L9.22 -24.82 L8.88 -23.54 L8.43 -22.45 L7.88 -21.54 L7.23 -20.77 L6.46 -20.12 L5.55 -19.57 L4.46 -19.12 L3.18 -18.78 L1.69 -18.57 L0 -18.5 Z " +
      "M-2.5 -16 A2.5 2.5 0 1 0 2.5 -16 A2.5 2.5 0 1 0 -2.5 -16 Z " +
      "M9.5 -28 A2.5 2.5 0 1 0 14.5 -28 A2.5 2.5 0 1 0 9.5 -28 Z",
    fill: "fill.near",
  }),
  // B123: the Neon dusk's surface props — rooftop aerials (a thin mast
  // with a round tip) and short rails (a low horizontal bar).
  aerial: Object.freeze({
    path: "M0 -22 H3 V3 H0 Z M-2 -22 A3 3 0 1 1 4 -22 A3 3 0 1 1 -2 -22 Z",
    fill: "fill.near",
  }),
  rail: Object.freeze({
    path: "M-5 -12 H5 V-10 H-5 Z",
    fill: "fill.near",
  }),
});

/** One terrain column is 10 px wide in the render grid. */
export const PROP_CELL_PX = 10;

/**
 * Anchor prop recipes to the terrain's columns: each prop records the
 * height (row) of its column at placement time. Deterministic and pure.
 */
export function placeProps(props, heights, cell = PROP_CELL_PX) {
  const source = Array.isArray(props) ? props : [];
  const list = [];
  for (const prop of source) {
    if (!prop || !Number.isInteger(prop.column)) continue;
    if (!Array.isArray(heights) || !Number.isInteger(heights[prop.column])) continue;
    if (prop.baseHeight !== undefined && prop.baseHeight !== heights[prop.column]) continue;
    list.push(
      Object.freeze({
        id: String(prop.id ?? `${prop.shape ?? "prop"}-${prop.column}`),
        column: prop.column,
        shape: String(prop.shape ?? "tuft"),
        baseHeight: heights[prop.column],
        offsetX: Number.isFinite(prop.offsetX) ? prop.offsetX : cell / 2,
        height: Number.isFinite(prop.height) ? prop.height : null,
        solid: false,
      }),
    );
  }
  return Object.freeze(list);
}

/**
 * The props that are STILL there: a prop whose column's height changed
 * (carved by a crater) has vanished. Pure; never mutates the list.
 */
export function activeSurfaceProps(props, heights) {
  if (!Array.isArray(props)) return Object.freeze([]);
  return Object.freeze(
    props.filter(
      (prop) =>
        prop &&
        Number.isInteger(prop.column) &&
        Array.isArray(heights) &&
        Number.isInteger(prop.baseHeight) &&
        heights[prop.column] === prop.baseHeight,
    ),
  );
}

export default {
  PROP_SHAPES,
  PROP_CELL_PX,
  placeProps,
  activeSurfaceProps,
};
