// shared/stage.js
//
// Owned by: B86 — the stage model (spec.md §8.2, asm/fact).
//
// A stage is the pre-match screen's model: the terrain, the three environmental
// hazard types (eight spawn slots each) and the eight boolean feature toggles.
// The tables are the source of truth: `weather.stageHazards` carries the three
// hazard types (tornado, amplification, electricity), their spawn-slot counts
// and the eight feature toggles (force, gust, electric, wind, return, heal,
// fog, version). This module reads them through shared/data.js, validates them
// and exposes the stage the server and the client both read.
//
// Provenance (spec.md §8.2 and the ours/adaptation rows beneath it):
//   - the three hazard types and the eight toggles are table facts (`fact`);
//   - the per-map hazard coordinates are NOT decoded (stage.dat's record layout
//     is checksum-only on the client and the toggle block's byte offset is
//     unpinned): `hazardSpawnsForMap()` places each type's eight slots
//     deterministically on the map surface from the map's seed (ours/adaptation);
//   - Return is the one confirmed rule (`fact`): stepping on a return pad swaps
//     two players' positions. The pad positions were not recovered, so
//     `returnPadsForMap()` places two pads per stage at 15 % and 85 % of the
//     stage width (ours/adaptation);
//   - the Wind toggle is wired to the wind rule (spec.md §8.3): on, the wind
//     applies; off, the stage is calm (ours/adaptation);
//   - Version is a version field, not a hazard (`fact` in the table note), and
//     is not changeable on the stage screen.
//
// The simulation is DETERMINISTIC and RENDERER-AGNOSTIC: no clock, no global
// random source.
// See tests/README.md, 'The layout rule'.

import { weather } from "./data.js";
import {
  CELL_SIZE,
  DEFAULT_MAP,
  GRID_COLS,
  MAP_BY_ID,
  surfaceYAtColumn,
} from "./terrain.js";

// ── names ───────────────────────────────────────────────────────────────
// The table's ids are the join keys (kept for traceability, as the data
// tables keep originalName); the player-facing names are ours (legal-stance
// §4: the game only ever shows our names).

const HAZARD_NAMES = Object.freeze({
  tornado: "Cyclone",
  amplification: "Amplifier",
  electricity: "Arc",
});

const TOGGLE_NAMES = Object.freeze({
  force: "Beacon",
  gust: "Squall",
  electric: "Current",
  wind: "Gale",
  return: "Warp",
  heal: "Mend",
  fog: "Mist",
  version: "Version",
});

// The defaults are ours: the per-map stage.dat configuration is undecoded.
// Wind and Return are the two toggles the spec ties to a rule, so both start
// on; the rest start off until a rule is recovered. Version is not a hazard.
const TOGGLE_DEFAULTS = Object.freeze({
  force: false,
  gust: false,
  electric: false,
  wind: true,
  return: true,
  heal: false,
  fog: false,
  version: false,
});

const TOGGLE_RULES = Object.freeze({
  wind: "the stage wind applies (spec.md §8.3; off = calm)",
  return: "stepping on a return pad swaps two players (spec.md §8.2 row 4)",
});

// ── the table rows ──────────────────────────────────────────────────────

const tableHazards = weather.stageHazards.hazardTypes;
const tableToggles = weather.stageHazards.featureToggles;

/** The three stage hazard types (id, ourName, eight spawn slots each). */
export const STAGE_HAZARD_TYPES = Object.freeze(
  tableHazards.map((row) =>
    Object.freeze({
      id: row.id,
      ourName: HAZARD_NAMES[row.id] ?? row.id,
      spawnSlots: row.spawnSlots,
      provenance: weather.stageHazards.provenance,
    }),
  ),
);

/** The eight boolean stage feature toggles, in table order. */
export const STAGE_FEATURE_TOGGLES = Object.freeze(
  tableToggles.map((row) =>
    Object.freeze({
      id: row.id,
      ourName: TOGGLE_NAMES[row.id] ?? row.id,
      default: TOGGLE_DEFAULTS[row.id] === true,
      changeable: row.id !== "version",
      rule: TOGGLE_RULES[row.id] ?? null,
      provenance: row.provenance ?? weather.stageHazards.provenance,
    }),
  ),
);

/** The hazard ids, in table order. */
export const STAGE_HAZARD_IDS = Object.freeze(
  STAGE_HAZARD_TYPES.map((hazard) => hazard.id),
);

/** The feature toggle ids, in table order. */
export const STAGE_TOGGLE_IDS = Object.freeze(
  STAGE_FEATURE_TOGGLES.map((toggle) => toggle.id),
);

/** The default toggle set (wind and return on, the rest off). */
export const DEFAULT_STAGE_TOGGLES = Object.freeze(
  Object.fromEntries(
    STAGE_FEATURE_TOGGLES.map((toggle) => [toggle.id, toggle.default]),
  ),
);

// ── toggle validation ───────────────────────────────────────────────────

function assertToggleObject(input, context) {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError(`${context}: stage toggles must be a plain object`);
  }
}

/**
 * Validate and fold a partial/full toggle set over `base` (default: the
 * defaults). Unknown toggle ids and non-boolean values throw; the return is a
 * frozen object carrying all eight booleans.
 */
export function normaliseStageToggles(input = {}, base = DEFAULT_STAGE_TOGGLES) {
  assertToggleObject(base, "stage");
  assertToggleObject(input, "stage");
  const known = new Set(STAGE_TOGGLE_IDS);
  const merged = { ...base };
  for (const [id, value] of Object.entries(input)) {
    if (!known.has(id)) {
      throw new RangeError(
        `stage: unknown feature toggle ${JSON.stringify(id)}`,
      );
    }
    if (typeof value !== "boolean") {
      throw new TypeError(
        `stage: feature toggle ${JSON.stringify(id)} must be a boolean (got ${JSON.stringify(value)})`,
      );
    }
    merged[id] = value;
  }
  for (const id of STAGE_TOGGLE_IDS) {
    if (typeof merged[id] !== "boolean") {
      throw new TypeError(
        `stage: feature toggle ${JSON.stringify(id)} must be a boolean`,
      );
    }
  }
  return Object.freeze(
    Object.fromEntries(STAGE_TOGGLE_IDS.map((id) => [id, merged[id]])),
  );
}

/** Is the stage's wind rule on? (Wind off = calm.) */
export function isStageWindEnabled(toggles = DEFAULT_STAGE_TOGGLES) {
  return normaliseStageToggles(toggles).wind === true;
}

// ── deterministic hazard spawn slots ────────────────────────────────────

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mapOrThrow(mapId) {
  const id = mapId === undefined || mapId === null ? DEFAULT_MAP.id : mapId;
  const map = MAP_BY_ID[id];
  if (!map) {
    throw new RangeError(`stage: unknown map ${JSON.stringify(mapId)}`);
  }
  return map;
}

/**
 * The deterministic hazard spawn slots for a map: three hazard types × eight
 * slots each, on the map's generated surface. The per-map coordinates in
 * stage.dat were not recovered, so this placement is ours/adaptation.
 */
export function hazardSpawnsForMap(mapId = DEFAULT_MAP.id) {
  const map = mapOrThrow(mapId);
  const width = map.width ?? GRID_COLS * CELL_SIZE;
  return Object.freeze(
    STAGE_HAZARD_TYPES.map((type, typeIndex) => {
      const rand = mulberry32(
        (map.seed ^ Math.imul(0x9e3779b9, typeIndex + 1)) >>> 0,
      );
      const band = width / type.spawnSlots;
      const slots = [];
      for (let slotIndex = 0; slotIndex < type.spawnSlots; slotIndex += 1) {
        const centre = band * (slotIndex + 0.5);
        const jitter = Math.round((rand() * 2 - 1) * band * 0.18);
        const x = Math.max(
          CELL_SIZE,
          Math.min(
            width - CELL_SIZE,
            Math.round(centre + jitter + typeIndex * 4),
          ),
        );
        const col = Math.max(
          0,
          Math.min(GRID_COLS - 1, Math.floor(x / CELL_SIZE)),
        );
        const y = surfaceYAtColumn(map.heights, col);
        slots.push(Object.freeze({ slotIndex, x, y }));
      }
      return Object.freeze({
        id: type.id,
        ourName: type.ourName,
        spawnSlots: type.spawnSlots,
        slots: Object.freeze(slots),
      });
    }),
  );
}

// ── the Return rule (spec.md §8.2 row 4, fact) ──────────────────────────

/** How close a combatant's x must be to a pad centre to stand on it. */
export const RETURN_PAD_RADIUS = 12;

/** The two return pads for a stage: 15 % and 85 % of the stage width. */
export function returnPadsForMap(mapId = DEFAULT_MAP.id) {
  const map = mapOrThrow(mapId);
  const width = map.width ?? GRID_COLS * CELL_SIZE;
  const cols = Math.max(1, Math.round(width / CELL_SIZE));
  const offset = Math.floor(cols * 0.15);
  const padCols = [offset, cols - 1 - offset];
  return Object.freeze(
    padCols.map((col, index) =>
      Object.freeze({
        id: index === 0 ? "left" : "right",
        side: index === 0 ? "left" : "right",
        col,
        x: col * CELL_SIZE,
        y: surfaceYAtColumn(map.heights, col),
      }),
    ),
  );
}

function padForPosition(pads, position) {
  if (!position || !Number.isFinite(position.x)) return null;
  return (
    pads.find((pad) => Math.abs(position.x - pad.x) <= RETURN_PAD_RADIUS) ??
    null
  );
}

/**
 * Plan the Return swap after a player steps onto a return pad.
 *
 * The spec ties Return to one rule: it swaps two players' positions (and the
 * original client plays a sound at both ends). Our pads are the stage's two
 * return pads (ours/adaptation). When the Return toggle is on and `moverId`
 * stands on one pad while another player stands on the matching pad, both
 * players swap positions; with the toggle off, or nobody on the matching pad,
 * nothing happens.
 *
 * Pure: returns null or `{ pads, swaps: [{ id, slot, fromX, fromY, toX, toY }] }`
 * (one entry per endpoint, so both ends can be reported).
 */
export function planReturnSwap({
  mapId = DEFAULT_MAP.id,
  toggles = DEFAULT_STAGE_TOGGLES,
  moverId = null,
  positions = [],
} = {}) {
  const current = normaliseStageToggles(toggles);
  if (!current.return || moverId === null || moverId === undefined) return null;
  if (!Array.isArray(positions)) {
    throw new TypeError("stage: positions must be an array");
  }
  const pads = returnPadsForMap(mapId);
  const mover = positions.find(
    (position) => position?.id === moverId || position?.slot === moverId,
  );
  const moverPad = padForPosition(pads, mover);
  if (!moverPad) return null;
  const otherPad = pads.find((pad) => pad.id !== moverPad.id);
  const other = positions.find(
    (position) =>
      position &&
      position !== mover &&
      position.id !== mover?.id &&
      position.slot !== mover?.slot &&
      padForPosition([otherPad], position) !== null,
  );
  if (!other) return null;
  return Object.freeze({
    pads: Object.freeze([moverPad.id, otherPad.id]),
    swaps: Object.freeze([
      Object.freeze({
        id: mover.id,
        slot: mover.slot,
        fromX: mover.x,
        fromY: mover.y,
        toX: other.x,
        toY: other.y,
      }),
      Object.freeze({
        id: other.id,
        slot: other.slot,
        fromX: other.x,
        fromY: other.y,
        toX: mover.x,
        toY: mover.y,
      }),
    ]),
  });
}

// ── the stage model ─────────────────────────────────────────────────────

/**
 * The complete stage model for a map and toggle set. The server and the
 * client both read this — hazards, toggles and return pads from one place.
 */
export function stageForMap(mapId = DEFAULT_MAP.id, toggles = DEFAULT_STAGE_TOGGLES) {
  const map = mapOrThrow(mapId);
  return Object.freeze({
    mapId: map.id,
    name: map.name,
    toggles: normaliseStageToggles(toggles),
    hazards: hazardSpawnsForMap(map.id),
    returnPads: returnPadsForMap(map.id),
    provenance: Object.freeze({
      hazards: weather.stageHazards.provenance,
      toggles: weather.stageHazards.provenance,
      placement: "adaptation",
    }),
  });
}

export default {
  STAGE_HAZARD_TYPES,
  STAGE_FEATURE_TOGGLES,
  STAGE_TOGGLE_IDS,
  DEFAULT_STAGE_TOGGLES,
  normaliseStageToggles,
  isStageWindEnabled,
  hazardSpawnsForMap,
  returnPadsForMap,
  planReturnSwap,
  stageForMap,
};
