// shared/terrain.js
//
// Owned by: B14 — the terrain grid and crater carving.
//
// Two halves:
//   1. The terrain grid and the carve. The grid is a heightmap: one surface
//      row per x cell (`heights[col]`; rows below the surface are solid).
//      The carve is a deterministic circle of our own, LABELLED AN
//      ADAPTATION in spec.md §9: the original's exact carving algorithm is
//      unknown (unknowns.md U1, the decompilation names ApplyCraterExcavation
//      but its constants are unrecovered). When U1 closes, replace carveCrater.
//   2. The map spawn-slot structure: 8 slots a side, each with x_min, x_max
//      and y; four position modes (ordered, reversed, mirrored, random) and a
//      small-mode compact variant below the player threshold (spec.md §9,
//      proto/fact; the names and the threshold are ours).
//
// The simulation is DETERMINISTIC and RENDERER-AGNOSTIC. The carve accepts an
// injected seed and the random mode uses a seeded PRNG; there is no clock and
// no global random source in this module.
// See tests/README.md, 'The layout rule'.

// ── grid geometry ───────────────────────────────────────────────────────

/** Pixels per terrain cell. */
export const CELL_SIZE = 10;
export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;
/** Fixed grid dimensions: 128 columns x 72 rows. */
export const GRID_COLS = Math.floor(WORLD_WIDTH / CELL_SIZE);
export const GRID_ROWS = Math.floor(WORLD_HEIGHT / CELL_SIZE);

const DEFAULT_SURFACE_ROW = Math.floor(GRID_ROWS * 0.56);
// B68: the default map's seed. Kept at module scope so createTerrain() can
// generate the default level's profile without touching MAPS during module
// initialisation.
const DEFAULT_MAP_SEED = 104729;

// ── B68: seeded level profiles ──────────────────────────────────────────

const PROFILE_KNOTS = 9;
const PROFILE_MIN_ROW = 26;
const PROFILE_MAX_ROW = 56;
const PROFILE_BASE_ROW = 40;
const PROFILE_ROLLING_DAMP = 0.7;
// Ground falls away toward the middle of every level (a valley, with the
// spawn plateaus standing higher on the sides) so an arc threads over it.
const PROFILE_VALLEY_DEPTH = 7;

/**
 * Generate a deterministic, non-flat surface-height profile for a seed.
 *
 * The profile is smooth rolling ground built from seeded control heights
 * joined by smoothstep interpolation across the 128 columns. A hill and a
 * dip are always forced into the control points, so no map can generate a
 * flat slab. Same seed -> byte-identical array; there is no clock and no
 * global random source.
 *
 * @param {number} seed
 * @returns {number[]} 128 integer surface rows
 */
// B152/B153: the real map profiles from the art lane's generated maps
// (art/terrain/maps/*.js terrainProfile — the mock-up uses the same
// profiles). Sample the 33 control points onto the 128-column grid.
const SERENITY_REAL_PROFILE = [
  556, 552, 499, 483, 490, 495, 437, 414, 436, 426, 444, 483, 521, 555, 550,
  538, 523, 503, 481, 456, 472, 435, 436, 440, 421, 475, 473, 504, 506, 504,
  552, 584, 546,
];
const SKYLINE_REAL_PROFILE = [
  608, 586, 571, 571, 554, 558, 574, 596, 586, 576, 563, 554, 554, 580, 588,
  602, 606, 591, 578, 552, 561, 585, 586, 597, 594, 594, 582, 558, 564, 566,
  599, 615, 602,
];
const HEROS_SHORE_REAL_PROFILE = [
  615, 624, 612, 603, 601, 595, 603, 592, 577, 583, 592, 581, 583, 595, 585,
  577, 586, 586, 587, 580, 588, 595, 603, 611, 602, 622, 628, 611, 617, 629,
  626, 627, 606,
];
const DEEP_ROOT_REAL_PROFILE = [
  499, 465, 450, 441, 412, 444, 471, 482, 497, 500, 522, 511, 455, 415, 411,
  423, 413, 442, 469, 470, 504, 483, 487, 474, 430, 392, 420, 429, 431, 495,
  520, 533, 495,
];
// B156: Wyrmspire's real generated 33-point map profile (the mock-up's
// PROF row for L[3]) — the repo's own map profile the mock-up uses too.
const WYRM_SPIRE_REAL_PROFILE = [
  524, 438, 390, 431, 518, 569, 565, 473, 423, 403, 483, 539, 572, 520, 425,
  385, 420, 512, 558, 537, 464, 396, 400, 462, 534, 554, 480, 401, 382, 424,
  521, 554, 533,
];
// B157: Warmtower's real generated 33-point map profile (the mock-up's
// PROF row for L[7]) — the repo's own map profile the mock-up uses too.
const WARMTOWER_REAL_PROFILE = [
  551, 511, 497, 511, 527, 543, 557, 590, 604, 571, 543, 538, 518, 500, 511,
  505, 539, 544, 542, 557, 546, 539, 513, 492, 512, 518, 525, 559, 559, 555,
  591, 574, 573,
];

export function generateHeights(seed) {
  if (
    seed === 155921 ||
    seed === 181081 ||
    seed === 206369 ||
    seed === 231701 ||
    seed === 257053 ||
    seed === 282407
  ) {
    const profile =
      seed === 155921
        ? SERENITY_REAL_PROFILE
        : seed === 181081
          ? SKYLINE_REAL_PROFILE
          : seed === 206369
            ? HEROS_SHORE_REAL_PROFILE
            : seed === 231701
              ? DEEP_ROOT_REAL_PROFILE
              : seed === 257053
                ? WYRM_SPIRE_REAL_PROFILE
                : WARMTOWER_REAL_PROFILE;
    const heights = new Array(GRID_COLS);
    for (let col = 0; col < GRID_COLS; col += 1) {
      const x = Math.max(0, Math.min(1280, col * 10));
      const u = x / 40;
      const i = Math.min(31, Math.floor(u));
      const y = profile[i] + (profile[i + 1] - profile[i]) * (u - i);
      heights[col] = Math.round(y / 10);
    }
    return heights;
  }
  if (!Number.isInteger(seed)) {
    throw new RangeError(
      `terrain: seed must be an integer (got ${JSON.stringify(seed)})`,
    );
  }
  const rand = mulberry32(seed >>> 0);
  const control = [];
  for (let i = 0; i < PROFILE_KNOTS; i += 1) {
    control.push(33 + Math.floor(rand() * 13)); // 33..45
  }
  // Guarantee a hill and a dip somewhere in the profile: every map is a
  // level, never a flat line.
  const peakIndex = Math.floor(rand() * PROFILE_KNOTS);
  let dipIndex = Math.floor(rand() * (PROFILE_KNOTS - 1));
  if (dipIndex >= peakIndex) dipIndex += 1;
  control[peakIndex] = 44 + Math.floor(rand() * 7); // 44..50
  control[dipIndex] = 28 + Math.floor(rand() * 6); // 28..33

  const heights = new Array(GRID_COLS);
  const span = GRID_COLS - 1;
  const halfSpan = span / 2;
  for (let col = 0; col < GRID_COLS; col += 1) {
    const pos = (col / span) * (PROFILE_KNOTS - 1);
    const i = Math.min(PROFILE_KNOTS - 2, Math.floor(pos));
    const t = pos - i;
    const smooth = t * t * (3 - 2 * t);
    const rolling = control[i] + (control[i + 1] - control[i]) * smooth;
    // A broad valley in the middle: positive row offset means lower ground.
    const u = (col - halfSpan) / halfSpan;
    const valley = PROFILE_VALLEY_DEPTH * (1 - u * u);
    const value =
      PROFILE_BASE_ROW + (rolling - PROFILE_BASE_ROW) * PROFILE_ROLLING_DAMP + valley;
    heights[col] = Math.max(
      PROFILE_MIN_ROW,
      Math.min(PROFILE_MAX_ROW, Math.round(value)),
    );
  }
  return heights;
}

/**
 * The pixel y of the ground surface at a column — the top edge of its first
 * solid cell. A mobile's placement `y` IS this surface row: the renderer's
 * pack ground anchor (the bottom of the treads) sits on it directly, with no
 * extra standing offset (B87 criterion 3, B99).
 */
export function surfaceYAtColumn(heights, col) {
  if (!Number.isInteger(col) || col < 0 || col >= GRID_COLS) {
    throw new RangeError(
      `terrain: column ${JSON.stringify(col)} is outside 0..${GRID_COLS - 1}`,
    );
  }
  return Math.max(0, heights[col] * CELL_SIZE);
}

function assertGridCell(terrain, col, row) {
  if (!Number.isInteger(col) || col < 0 || col >= terrain.cols) {
    throw new RangeError(
      `terrain: column ${JSON.stringify(col)} is outside 0..${terrain.cols - 1}`,
    );
  }
  if (!Number.isInteger(row) || row < 0 || row >= terrain.rows) {
    throw new RangeError(
      `terrain: row ${JSON.stringify(row)} is outside 0..${terrain.rows - 1}`,
    );
  }
}

/**
 * Create an empty terrain grid (a heightmap). Solid cells are rows
 * `row >= heights[col]`; rows above the surface are air.
 *
 * @param {{ surfaceRow?: number, heights?: number[] }} [options]
 */
export function createTerrain(options = {}) {
  const { surfaceRow, heights } = options;
  let values;
  if (heights !== undefined) {
    if (!Array.isArray(heights) || heights.length !== GRID_COLS) {
      throw new RangeError(
        `terrain: heights must be an array of ${GRID_COLS} entries`,
      );
    }
    values = heights.map((h, col) => {
      if (!Number.isInteger(h) || h < 0 || h > GRID_ROWS) {
        throw new RangeError(
          `terrain: heights[${col}] = ${JSON.stringify(h)} is outside 0..${GRID_ROWS}`,
        );
      }
      return h;
    });
  } else if (surfaceRow !== undefined) {
    if (!Number.isInteger(surfaceRow) || surfaceRow < 0 || surfaceRow > GRID_ROWS) {
      throw new RangeError(
        `terrain: surfaceRow must be an integer in 0..${GRID_ROWS} (got ${JSON.stringify(surfaceRow)})`,
      );
    }
    values = new Array(GRID_COLS).fill(surfaceRow);
  } else {
    // B68: a bare createTerrain() is the default map's seeded level profile,
    // never a flat slab. Explicit surfaceRow/heights still make fixtures.
    values = generateHeights(DEFAULT_MAP_SEED);
  }
  return {
    cols: GRID_COLS,
    rows: GRID_ROWS,
    cellSize: CELL_SIZE,
    heights: values,
  };
}

/** Copy a terrain state. */
export function cloneTerrain(terrain) {
  return {
    cols: terrain.cols,
    rows: terrain.rows,
    cellSize: terrain.cellSize,
    heights: [...terrain.heights],
  };
}

/** Is the cell at (col, row) solid terrain? */
export function isSolid(terrain, col, row) {
  if (
    !Number.isInteger(col) ||
    !Number.isInteger(row) ||
    col < 0 ||
    col >= terrain.cols ||
    row < 0 ||
    row >= terrain.rows
  ) {
    return false;
  }
  return row >= terrain.heights[col];
}

/** The surface row (first solid row) of a column, or terrain.rows if empty. */
export function surfaceRowAt(terrain, col) {
  assertGridCell(terrain, col, 0);
  return terrain.heights[col];
}

/** Deterministic byte string of a terrain state (for replay/equality checks). */
export function serializeTerrain(terrain) {
  return JSON.stringify({
    cols: terrain.cols,
    rows: terrain.rows,
    cellSize: terrain.cellSize,
    heights: terrain.heights,
  });
}

/**
 * Carve a circular crater of `radius` cells centred on `{ col, row }`.
 *
 * ADAPTATION (spec.md §9, unknowns.md U1): the original's exact carving
 * algorithm is unrecovered. This clean deterministic circle removes the
 * solid cells inside the circle and lowers the heightmap to the crater's
 * bottom; columns beyond the radius are untouched. `seed` is an explicit
 * injected input (validated, never a global random source) so the future
 * U1-measured carve can use it without changing the signature.
 *
 * @param {object} terrain - mutated in place, returned
 * @param {{ col: number, row: number }} impact
 * @param {number} radius - in cells
 * @param {number} [seed=0] - injected, deterministic
 */
export function carveCrater(terrain, impact, radius, seed = 0) {
  if (!impact || !Number.isInteger(impact.col) || !Number.isInteger(impact.row)) {
    throw new TypeError("terrain: impact must be { col, row } integers");
  }
  if (typeof radius !== "number" || !Number.isFinite(radius) || radius < 0) {
    throw new RangeError(
      `terrain: radius must be a finite non-negative number (got ${JSON.stringify(radius)})`,
    );
  }
  if (!Number.isInteger(seed)) {
    throw new RangeError(
      `terrain: seed must be an integer (got ${JSON.stringify(seed)})`,
    );
  }

  const { col, row } = impact;
  const rSquared = radius * radius;
  const minCol = Math.max(0, Math.ceil(col - radius));
  const maxCol = Math.min(terrain.cols - 1, Math.floor(col + radius));
  const eps = 1e-9;

  for (let c = minCol; c <= maxCol; c += 1) {
    const dx = c - col;
    const disc = rSquared - dx * dx;
    if (disc < 0) continue;
    const half = Math.sqrt(disc);
    const bottomRow = Math.floor(row + half + eps);
    // Heightmap ground-lowering: all solid cells from the old surface down
    // to the bottom of the circle are removed; cells below the circle and
    // columns beyond the radius are untouched.
    if (bottomRow >= terrain.heights[c]) {
      terrain.heights[c] = Math.min(terrain.rows, bottomRow + 1);
    }
  }
  return terrain;
}

// ── seeded PRNG (deterministic; same family used by the art lane) ───────

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rand) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

// ── spawn-slot structure ────────────────────────────────────────────────

export const SLOTS_PER_SIDE = 8;

/** The four spawn-position modes (names ours; count and random are facts). */
export const SPAWN_MODES = Object.freeze([
  "ordered",
  "reversed",
  "mirrored",
  "random",
]);

/** Small-mode compact variant below the player threshold (threshold ours). */
export const SMALL_MODE = Object.freeze({
  variant: "compact",
  belowPlayers: 4,
});

/** Normal-mode variant at or above the threshold. */
export const NORMAL_MODE = Object.freeze({
  variant: "normal",
  belowPlayers: SMALL_MODE.belowPlayers,
});

/** Which spawn variant applies to a player count. */
export function spawnVariantFor(playerCount) {
  if (!Number.isInteger(playerCount) || playerCount < 0) {
    throw new RangeError(
      `terrain: playerCount must be a non-negative integer (got ${JSON.stringify(playerCount)})`,
    );
  }
  return playerCount < SMALL_MODE.belowPlayers ? SMALL_MODE : NORMAL_MODE;
}

function generateSpawnTable(seed, width, height, heights) {
  const rand = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  const halfWidth = width / 2;
  const band = halfWidth / SLOTS_PER_SIDE;
  const slots = [];
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  for (let sideIndex = 0; sideIndex < 2; sideIndex += 1) {
    const side = sideIndex === 0 ? "left" : "right";
    const sideMin = sideIndex * halfWidth;
    const sideMax = sideMin + halfWidth;
    for (let slotIndex = 0; slotIndex < SLOTS_PER_SIDE; slotIndex += 1) {
      const centerBase = sideMin + (slotIndex + 0.5) * band;
      const jitter = Math.round((rand() * 2 - 1) * 8);
      const half = 18 + Math.round(rand() * 8);
      const x_min = clamp(
        Math.round(centerBase - half + jitter),
        Math.round(sideMin + 4),
        Math.round(sideMax - 20),
      );
      const x_max = clamp(
        Math.round(centerBase + half + jitter),
        x_min + 8,
        Math.round(sideMax - 4),
      );
      // B87: the slot's y is regenerated with the map's profile and is the
      // single anchor y every placement in this slot uses. Because a mode can
      // place the mobile anywhere in [x_min, x_max] (random picks any x), the
      // y is the surface row at the slot's LOWEST ground — the largest height
      // row in the slot's column range — so the mobile's feet rest on solid
      // terrain at every placement column (checked with isSolid, never with
      // surfaceYAtColumn). The placement's y IS the surface row: the pack's
      // ground anchor lands the treads on it with no standing offset. Keep
      // the old PRNG draw so the B04 x_min/x_max slots stay where they were.
      rand();
      const firstCol = clamp(Math.floor(x_min / CELL_SIZE), 0, GRID_COLS - 1);
      const lastCol = clamp(Math.floor(x_max / CELL_SIZE), 0, GRID_COLS - 1);
      let lowCol = firstCol;
      for (let col = firstCol + 1; col <= lastCol; col += 1) {
        if (heights[col] > heights[lowCol]) lowCol = col;
      }
      const y = surfaceYAtColumn(heights, lowCol);
      slots.push({ side, slotIndex, x_min, x_max, y });
    }
  }
  return {
    slotsPerSide: SLOTS_PER_SIDE,
    modes: [...SPAWN_MODES],
    smallMode: { ...SMALL_MODE },
    slots,
  };
}

// The eleven map configurations (legal-stance.md §4.3 names; dimensions and
// seeds match the B04 art lane's generated maps so the spawn tables agree).
// B90/B148: every map names one of the eleven level themes (art/src/themes/,
// the generated data from the pack) — one map per theme, exactly the newest
// mock-up's assignment (Hollow and Harbour Town swapped). The theme is a
// per-map field so the simulation's map list stays the one authority both
// ends read.
const MAP_SOURCES = [
  { id: "hollow", name: "Hollow", mapIndex: 0, width: 1280, height: 720, seed: DEFAULT_MAP_SEED, theme: "moonlit-jungle" },
  { id: "harbour-town", name: "Harbour Town", mapIndex: 1, width: 1280, height: 720, seed: 130363, theme: "sunset-dock" },
  { id: "serenity", name: "Serenity", mapIndex: 2, width: 1280, height: 720, seed: 155921, theme: "glacier" },
  { id: "skyline", name: "Skyline", mapIndex: 3, width: 1280, height: 720, seed: 181081, theme: "neon-dusk" },
  { id: "heros-shore", name: "Hero's Shore", mapIndex: 4, width: 1280, height: 720, seed: 206369, theme: "rosewreck-shore" },
  { id: "deeproot", name: "Deeproot", mapIndex: 5, width: 1280, height: 720, seed: 231701, theme: "toxic-swamp" },
  { id: "wyrmspire", name: "Wyrmspire", mapIndex: 6, width: 1280, height: 720, seed: 257053, theme: "lava-cavern" },
  { id: "warmtower", name: "Warmtower", mapIndex: 7, width: 1280, height: 720, seed: 282407, theme: "terracotta-noon" },
  { id: "practice-slope", name: "Practice Slope", mapIndex: 8, width: 1280, height: 720, seed: 307759, theme: "windmill-meadow" },
  { id: "starfall", name: "Starfall", mapIndex: 9, width: 1280, height: 720, seed: 333113, theme: "starfall-crater" },
  { id: "ironshaft", name: "Ironshaft", mapIndex: 10, width: 1280, height: 720, seed: 358471, theme: "iron-headframe" },
];

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const MAPS = deepFreeze(
  MAP_SOURCES.map((source) => {
    // B68: each map's height profile is generated from its seed once, here,
    // and carried on the map so the renderer and the simulation read the
    // same level.
    const heights = generateHeights(source.seed);
    return {
      ...source,
      heights,
      spawn: generateSpawnTable(source.seed, source.width, source.height, heights),
    };
  }),
);

export const MAP_BY_ID = deepFreeze(
  Object.fromEntries(MAPS.map((map) => [map.id, map])),
);

export const MAP_BY_NAME = deepFreeze(
  Object.fromEntries(MAPS.map((map) => [map.name, map])),
);

export const DEFAULT_MAP = MAPS[0];

/** Create a fresh terrain grid carrying a map's seeded height profile. */
export function createTerrainForMap(mapId = DEFAULT_MAP.id) {
  const map = MAP_BY_ID[mapId];
  if (!map) {
    throw new RangeError(
      `terrain: unknown map ${JSON.stringify(mapId)}`,
    );
  }
  return createTerrain({ heights: map.heights });
}

export const SPAWN_SLOTS = DEFAULT_MAP.spawn.slots;
export const SPAWN_SLOTS_LEFT = Object.freeze(
  SPAWN_SLOTS.filter((slot) => slot.side === "left"),
);
export const SPAWN_SLOTS_RIGHT = Object.freeze(
  SPAWN_SLOTS.filter((slot) => slot.side === "right"),
);

const COMPACT_SLOT_ORDER = Object.freeze([3, 4, 2, 5, 1, 6, 0, 7]);

/**
 * Assign a spawn placement to each player, deterministically.
 *
 * @param {string} mapId
 * @param {number} playerCount
 * @param {"ordered"|"reversed"|"mirrored"|"random"} [mode="ordered"]
 * @param {number} [seed=0]
 * @returns {Readonly<{mapId:string, mode:string, variant:string, placements: ReadonlyArray<object>}>}
 */
export function assignSpawnPositions(mapId, playerCount, mode = "ordered", seed = 0) {
  const map = MAP_BY_ID[mapId];
  if (!map) {
    throw new RangeError(
      `terrain: unknown map ${JSON.stringify(mapId)}`,
    );
  }
  if (!Number.isInteger(playerCount) || playerCount < 0 || playerCount > 8) {
    throw new RangeError(
      `terrain: playerCount must be an integer 0..8 (got ${JSON.stringify(playerCount)})`,
    );
  }
  if (!SPAWN_MODES.includes(mode)) {
    throw new RangeError(
      `terrain: unknown spawn mode ${JSON.stringify(mode)}`,
    );
  }
  if (!Number.isInteger(seed)) {
    throw new RangeError(
      `terrain: seed must be an integer (got ${JSON.stringify(seed)})`,
    );
  }

  const rand = mulberry32((seed ^ 0x85ebca6b) >>> 0);
  const left = map.spawn.slots.filter((slot) => slot.side === "left");
  const right = map.spawn.slots.filter((slot) => slot.side === "right");
  const leftOrder = mode === "random" ? shuffle(left, rand) : left;
  const rightOrder = mode === "random" ? shuffle(right, rand) : right;
  const variant = spawnVariantFor(playerCount);
  const slotOrder =
    variant.variant === "compact"
      ? COMPACT_SLOT_ORDER
      : map.spawn.slots
          .filter((slot) => slot.side === "left")
          .map((_, index) => index);

  const placements = [];
  for (let playerIndex = 0; playerIndex < playerCount; playerIndex += 1) {
    const side = playerIndex % 2 === 0 ? "left" : "right";
    const rank = Math.floor(playerIndex / 2);
    const slots = side === "left" ? leftOrder : rightOrder;
    const slot = slots[slotOrder[rank] % slots.length];

    let x;
    if (mode === "random") {
      x = slot.x_min + Math.floor(rand() * (slot.x_max - slot.x_min + 1));
    } else if (mode === "ordered") {
      x = slot.x_min;
    } else if (mode === "reversed") {
      x = slot.x_max;
    } else {
      // mirrored: each side aims at its inward edge
      x = side === "left" ? slot.x_max : slot.x_min;
    }
    x = Math.max(slot.x_min, Math.min(slot.x_max, Math.round(x)));
    // B87: the placement's y IS its slot's y (one anchor per slot, identical
    // for every mode and player count), not a fresh surface read at the
    // placement's x — the slot table and the placement can no longer
    // disagree about where a mobile stands.
    const y = slot.y;

    placements.push(
      Object.freeze({
        playerIndex,
        side,
        slotIndex: slot.slotIndex,
        x,
        y,
      }),
    );
  }

  return Object.freeze({
    mapId,
    mode,
    variant: variant.variant,
    placements: Object.freeze(placements),
  });
}
