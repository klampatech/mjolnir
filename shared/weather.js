// shared/weather.js
//
// Owned by: B17 — the weather events (B16 owns the wind in shared/wind.js).
//
// Vocabulary: the original protocol's login bitmask names seven effects at
// bits 13..19 and four unnamed slots at bits 20..23 (spec.md §8.1, proto/fact).
// We expose them under OUR names from legal-stance.md §4.4 — Beacon, Cyclone,
// Arc, Gale, Warden, Nightsong, Umbra — and the four unnamed slots stay
// unnamed. No original effect name appears in this module's exports.
//
// One behaviour is a FACT: the Moon — our Nightsong — heals 8% of max HP.
// The round machinery (2-turn rounds, 4-entry forecast, per-map weights, a
// new type wipes the others) is an ADAPTATION from a third-party remake and
// is labelled as such in spec.md §8.4.
//
// The randomisation is seeded by a PRNG passed in by the caller; this module
// owns no global random source and reads no clock.
//
// The simulation is DETERMINISTIC and RENDERER-AGNOSTIC: it must stay
// importable in plain node, with no DOM, no canvas and no network.
// See tests/README.md, 'The layout rule'.

import { MAPS, MAP_BY_ID } from "./terrain.js";

/** The seven named effects, in protocol bit order (bits 13..19). */
export const WEATHER_EFFECTS = Object.freeze([
  Object.freeze({ id: "beacon", ourName: "Beacon", protocolBit: 13, mask: 1 << 13 }),
  Object.freeze({ id: "cyclone", ourName: "Cyclone", protocolBit: 14, mask: 1 << 14 }),
  Object.freeze({ id: "arc", ourName: "Arc", protocolBit: 15, mask: 1 << 15 }),
  Object.freeze({ id: "gale", ourName: "Gale", protocolBit: 16, mask: 1 << 16 }),
  Object.freeze({ id: "warden", ourName: "Warden", protocolBit: 17, mask: 1 << 17 }),
  Object.freeze({ id: "nightsong", ourName: "Nightsong", protocolBit: 18, mask: 1 << 18 }),
  Object.freeze({ id: "umbra", ourName: "Umbra", protocolBit: 19, mask: 1 << 19 }),
]);

export const WEATHER_EFFECT_IDS = Object.freeze(WEATHER_EFFECTS.map((e) => e.id));
export const WEATHER_EFFECT_NAMES = Object.freeze(
  WEATHER_EFFECTS.map((e) => e.ourName),
);

/** The four unnamed event slots at bits 20..23 — present, no name attached. */
export const UNNAMED_EVENT_SLOTS = Object.freeze(
  [20, 21, 22, 23].map((protocolBit) =>
    Object.freeze({ protocolBit, ourName: null }),
  ),
);

/** The one FACT in the weather area: Nightsong heals 8% of max HP. */
export const NIGHTSONG_HEAL_FRACTION = 0.08;

/** The round machinery — adaptation (spec.md §8.4). */
export const WEATHER_RULES = Object.freeze({
  provenance: "adaptation",
  roundLengthTurns: 2,
  forecastLength: 4,
  weightsPerMap: true,
  newTypeWipesOthers: true,
});

export const ROUND_LENGTH_TURNS = WEATHER_RULES.roundLengthTurns;
export const FORECAST_LENGTH = WEATHER_RULES.forecastLength;

/**
 * Enable named effects from the protocol bitmask. Bits outside 13..19
 * (including the unnamed slots 20..23 and non-effect bits like 4) enable
 * none of the seven named effects.
 */
export function enabledEffects(mask) {
  if (!Number.isInteger(mask) || mask < 0) {
    throw new RangeError(
      `weather: mask must be a non-negative integer (got ${JSON.stringify(mask)})`,
    );
  }
  return Object.freeze(
    WEATHER_EFFECTS.filter((effect) => ((mask >>> effect.protocolBit) & 1) === 1),
  );
}

/** The effect row for an id or ourName, or throw. */
export function weatherEffect(idOrName) {
  const effect = WEATHER_EFFECTS.find(
    (e) => e.id === idOrName || e.ourName === idOrName,
  );
  if (!effect) {
    throw new RangeError(
      `weather: unknown weather effect ${JSON.stringify(idOrName)}`,
    );
  }
  return effect;
}

/** The Nightsong heal for a maximum HP: floor(0.08 * maxHp), an integer. */
export function nightsongHeal(maxHp) {
  if (!Number.isInteger(maxHp) || maxHp < 0) {
    throw new RangeError(
      `weather: maxHp must be a non-negative integer (got ${JSON.stringify(maxHp)})`,
    );
  }
  return Math.floor(NIGHTSONG_HEAL_FRACTION * maxHp);
}

/**
 * Apply Nightsong's heal to a combatant `{ hp, maxHp }`, capped at maxHp.
 * Returns the HP actually restored (never exceeds maxHp).
 */
export function applyNightsongHeal(combatant) {
  if (!combatant || typeof combatant !== "object") {
    throw new TypeError("weather: combatant must be { hp, maxHp }");
  }
  const heal = nightsongHeal(combatant.maxHp);
  const next = Math.min(combatant.maxHp, combatant.hp + heal);
  const applied = next - combatant.hp;
  combatant.hp = next;
  return applied;
}

// Per-map weather weights — adaptation (spec.md §8.4: weather weights are
// per map). Keys are our effect ids; every map has its own distribution.
// Order matches WEATHER_EFFECTS: beacon, cyclone, arc, gale, warden,
// nightsong, umbra.
const MAP_WEIGHT_ROWS = {
  hollow: [20, 15, 15, 15, 15, 10, 10],
  "harbour-town": [15, 20, 15, 15, 10, 15, 10],
  serenity: [15, 15, 20, 15, 10, 15, 10],
  skyline: [15, 15, 15, 20, 10, 15, 10],
  "heros-shore": [15, 15, 15, 15, 20, 10, 10],
  deeproot: [10, 15, 15, 15, 15, 20, 10],
  wyrmspire: [10, 15, 15, 15, 15, 10, 20],
  warmtower: [25, 10, 15, 15, 15, 10, 10],
  "practice-slope": [15, 15, 20, 25, 10, 10, 5],
  starfall: [15, 20, 15, 10, 10, 20, 10],
  ironshaft: [10, 10, 20, 15, 15, 15, 15],
};

const WEIGHT_KEYS = WEATHER_EFFECT_IDS;
const WEIGHTS_BY_MAP = {};
for (const map of MAPS) {
  const row = MAP_WEIGHT_ROWS[map.id];
  if (!row || row.length !== WEIGHT_KEYS.length) {
    throw new Error(`weather: missing per-map weights for ${map.id}`);
  }
  const weights = {};
  WEIGHT_KEYS.forEach((id, index) => {
    weights[id] = row[index];
  });
  WEIGHTS_BY_MAP[map.id] = Object.freeze(weights);
}

/** Per-map weather weights, frozen and keyed by our map ids. */
export const MAP_WEATHER_WEIGHTS = Object.freeze(WEIGHTS_BY_MAP);

/** The frozen weight object for a map id. */
export function weatherWeightsForMap(mapId) {
  if (!MAP_BY_ID[mapId]) {
    throw new RangeError(`weather: unknown map ${JSON.stringify(mapId)}`);
  }
  return MAP_WEATHER_WEIGHTS[mapId];
}

/** Deterministic seeded PRNG helper (mulberry32) — caller passes it in. */
export function createSeededRng(seed) {
  if (!Number.isInteger(seed)) {
    throw new RangeError(
      `weather: seed must be an integer (got ${JSON.stringify(seed)})`,
    );
  }
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Choose one effect id by weight using the supplied PRNG.
 * The PRNG is passed in; this function never touches a global random source.
 */
export function chooseWeightedEffect(weights, rng) {
  if (!weights || typeof weights !== "object") {
    throw new TypeError("weather: weights must be an object");
  }
  if (typeof rng !== "function") {
    throw new TypeError("weather: rng must be passed in as a function");
  }
  const entries = WEATHER_EFFECT_IDS.map((id) => [id, weights[id] ?? 0]);
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  if (!(total > 0)) {
    throw new RangeError("weather: weights must have a positive total");
  }
  const roll = rng();
  if (typeof roll !== "number" || !Number.isFinite(roll) || roll < 0 || roll >= 1) {
    throw new RangeError(
      `weather: rng returned ${JSON.stringify(roll)}; expected [0, 1)`,
    );
  }
  let threshold = roll * total;
  for (const [id, weight] of entries) {
    if (threshold < weight) return id;
    threshold -= weight;
  }
  return entries[entries.length - 1][0];
}

/**
 * Begin a new weather round: choose a 4-entry forecast with the active effect
 * first (the next three are the forecast), using the supplied PRNG and the
 * map's weights.
 */
export function beginWeatherRound({ mapId, rng, round = 1 }) {
  if (typeof rng !== "function") {
    throw new TypeError("weather: rng must be passed in as a function");
  }
  const weights = weatherWeightsForMap(mapId);
  const forecast = [];
  for (let i = 0; i < WEATHER_RULES.forecastLength; i += 1) {
    forecast.push(chooseWeightedEffect(weights, rng));
  }
  const frozenForecast = Object.freeze(forecast);
  const active = frozenForecast[0];
  return Object.freeze({
    mapId,
    round,
    turnInRound: 0,
    roundLengthTurns: WEATHER_RULES.roundLengthTurns,
    forecast: frozenForecast,
    active,
    upcoming: Object.freeze(frozenForecast.slice(1)),
    activeEffects: Object.freeze([active]),
  });
}

/**
 * Advance the weather by one turn: after a full 2-turn round a new round
 * begins. The forecast is a promise: the effect that was forecast second
 * (`forecast[1]`) becomes the new active effect, and one fresh effect is
 * drawn from the map's weights to keep the forecast at FORECAST_LENGTH
 * entries — so the effect is named before it arrives.
 */
export function advanceWeatherTurn(state, rng) {
  if (!state || typeof state !== "object") {
    throw new TypeError("weather: state must be a round state");
  }
  if (typeof rng !== "function") {
    throw new TypeError("weather: rng must be passed in as a function");
  }
  const nextTurn = state.turnInRound + 1;
  // B112: an effect may carry its own duration in `roundLengthTurns` (the
  // Warden's effect lasts the player count at the start of the game,
  // spec.md §8.5). Every other effect uses the default ROUND_LENGTH_TURNS.
  const roundLength =
    Number.isInteger(state.roundLengthTurns) && state.roundLengthTurns > 0
      ? state.roundLengthTurns
      : WEATHER_RULES.roundLengthTurns;
  if (nextTurn >= roundLength) {
    const weights = weatherWeightsForMap(state.mapId);
    const forecast = [];
    for (let i = 1; i < WEATHER_RULES.forecastLength; i += 1) {
      forecast.push(state.forecast[i] ?? "beacon");
    }
    forecast.push(chooseWeightedEffect(weights, rng));
    const frozenForecast = Object.freeze(forecast);
    const active = frozenForecast[0];
    return Object.freeze({
      mapId: state.mapId,
      round: state.round + 1,
      turnInRound: 0,
      roundLengthTurns: WEATHER_RULES.roundLengthTurns,
      forecast: frozenForecast,
      active,
      upcoming: Object.freeze(frozenForecast.slice(1)),
      activeEffects: Object.freeze([active]),
    });
  }
  return Object.freeze({
    ...state,
    turnInRound: nextTurn,
  });
}

/**
 * Activate an effect by id (or ourName): exactly one effect is active, so
 * the previous effect is deactivated — a new type wipes the others.
 */
export function activateWeatherEffect(state, effectIdOrName) {
  if (!state || typeof state !== "object" || !Array.isArray(state.forecast)) {
    throw new TypeError("weather: state must be a round state");
  }
  const effect = weatherEffect(effectIdOrName);
  const forecast = Object.freeze([
    effect.id,
    ...state.forecast.slice(1),
  ]);
  return Object.freeze({
    ...state,
    forecast,
    active: effect.id,
    upcoming: Object.freeze(forecast.slice(1)),
    activeEffects: Object.freeze([effect.id]),
  });
}
