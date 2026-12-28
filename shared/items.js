// shared/items.js
//
// Owned by: B18 — the item set.
//
// Twelve items, our names from legal-stance.md §4.2: Volley, Displace,
// Salvo, Toll, Windfall, Surge, Relay, Veer, Empower, Sparkfall, Undertow,
// Cipher. The delay and iconId are FACTS from tables/items.json (loaded via
// the B10 data module); the effect numbers come from the original's own item
// text where it states them (25% for Surge, 33% for Empower, 8% energy for
// Toll, 33% damage for Toll, 25% for Undertow, 5% healing for Windfall/Surge).
//
// Items affect DELAY, not shot power (spec.md §2, Prov asm, Verdict fact):
// the item's delay value enters shared/delay.js as itemTerm, and the power
// the mobile can fire with (nativePower in shared/ballistics.js) is untouched.
// U3 (the exact itemTerm arithmetic) and U5 (quantity modulation) stay OPEN;
// the quantity - 3 * attribute folding is deliberately not implemented.
//
// Effect kinds are OURS — the original's item vocabulary was not recovered —
// and are declared on each item so B15/B20 consume them by kind, not by name.
// Cipher (the original's literal "1") has no recovered behaviour: it is a
// no-op with the TODO below pointing at unknowns.md.
//
// The simulation is DETERMINISTIC and RENDERER-AGNOSTIC: it must stay
// importable in plain node, with no DOM, no canvas and no network. It takes a
// seeded PRNG; it never reads a clock or a random source.
// See tests/README.md, 'The layout rule'.

import { items as tableItems } from "./data.js";

/** The declared effect kinds — ours (the original's vocabulary is unrecovered). */
export const EFFECT_KINDS = Object.freeze([
  "shotTwice",
  "teleport",
  "teamSwap",
  "damageBonus",
  "energyUp",
  "windReverse",
  "powerForTurn",
  "lightningOnLand",
  "buriedBonus",
]);

// Record index -> effect kind + numbers. The delay/iconId stay on the table
// row; this map adds the structured effect vocabulary.
const EFFECT_BY_RECORD = Object.freeze({
  0: Object.freeze({
    effectKind: "shotTwice",
    params: Object.freeze({
      shots: 2,
      secondDelaySeconds: 1,
      differentWeapons: false,
    }),
  }),
  1: Object.freeze({
    effectKind: "teleport",
    params: Object.freeze({ toMarker: true }),
  }),
  2: Object.freeze({
    effectKind: "shotTwice",
    params: Object.freeze({
      shots: 2,
      secondDelaySeconds: 0,
      differentWeapons: true,
    }),
  }),
  4: Object.freeze({
    effectKind: "damageBonus",
    params: Object.freeze({
      energyCostFraction: 0.08,
      damageBonusFraction: 0.33,
    }),
  }),
  5: Object.freeze({
    effectKind: "energyUp",
    params: Object.freeze({
      energyFraction: null, // the original's text gives no number
      healingFraction: 0.05,
    }),
  }),
  6: Object.freeze({
    effectKind: "energyUp",
    params: Object.freeze({
      energyFraction: 0.25,
      healingFraction: 0.05,
    }),
  }),
  7: Object.freeze({
    effectKind: "teamSwap",
    params: Object.freeze({ target: "weakest-teammate" }),
  }),
  8: Object.freeze({
    effectKind: "windReverse",
    params: Object.freeze({ sameForce: true }),
  }),
  9: Object.freeze({
    effectKind: "powerForTurn",
    params: Object.freeze({ powerBonusFraction: 0.33 }),
  }),
  10: Object.freeze({
    effectKind: "lightningOnLand",
    params: Object.freeze({ everyProjectile: true }),
  }),
  11: Object.freeze({
    effectKind: "buriedBonus",
    params: Object.freeze({ damageBonusFraction: 0.25 }),
  }),
  // Cipher — no effect text was recovered in this asset set.
  // TODO: Cipher (recordIndex 12) has no recovered behaviour; see
  // docs/thors-hammer-1to1/unknowns.md until the original's item effect is
  // measured.
  12: Object.freeze({
    effectKind: null,
    params: Object.freeze({}),
  }),
});

/** The exported flag marking items with no known effect. */
export const UNKNOWN_EFFECT_ITEMS = Object.freeze(["cipher"]);

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function itemIdFromName(ourName) {
  return ourName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

/** The twelve-item catalogue, loaded from the B10 data module. */
export const ITEMS = deepFreeze(
  tableItems.map((row) => {
    const effect = EFFECT_BY_RECORD[row.recordIndex];
    if (!effect) {
      throw new Error(`items: no effect kind for recordIndex ${row.recordIndex}`);
    }
    const id = itemIdFromName(row.ourName);
    return {
      recordIndex: row.recordIndex,
      id,
      ourName: row.ourName,
      originalName: row.originalName, // trace/join key only, never displayed
      delay: row.delay,
      iconId: row.iconId,
      effectKind: effect.effectKind,
      params: effect.params,
      knownEffect: effect.effectKind !== null,
      noKnownEffect: UNKNOWN_EFFECT_ITEMS.includes(id),
    };
  }),
);

export const ITEM_NAMES = Object.freeze(ITEMS.map((item) => item.ourName));
export const ITEM_IDS = Object.freeze(ITEMS.map((item) => item.id));

/** Look up an item by id, ourName, or recordIndex. */
export function getItem(idOrNameOrRecordIndex) {
  const ref = idOrNameOrRecordIndex;
  const item = ITEMS.find(
    (row) =>
      row === ref ||
      row.id === ref ||
      row.ourName === ref ||
      row.recordIndex === ref,
  );
  if (!item) {
    throw new RangeError(
      `items: unknown item ${JSON.stringify(idOrNameOrRecordIndex)}`,
    );
  }
  return item;
}

/** The item's delay contribution (the fact from tables/items.json). */
export function itemDelayTerm(itemOrId) {
  return getItem(itemOrId).delay;
}

/** A fresh turn/item-effect state. */
export function createItemState(overrides = {}) {
  return {
    delayTerm: 0,
    shotsPerTurn: 1,
    secondShotDelaySeconds: 0,
    differentWeapons: false,
    teleportToMarker: false,
    teamSwapWeakest: false,
    energyFractionDelta: 0,
    healingBonusFraction: 0,
    damageBonusFraction: 0,
    energyCostFraction: 0,
    reverseWind: false,
    powerBonusFraction: 0,
    lightningOnLand: false,
    buriedDamageBonusFraction: 0,
    appliedEffects: [],
    ...overrides,
  };
}

function cloneState(state) {
  return {
    ...state,
    appliedEffects: Array.isArray(state.appliedEffects)
      ? state.appliedEffects.map((entry) => ({ ...entry }))
      : [],
  };
}

/**
 * Apply an item's structured effect to a state, returning the new state.
 * Cipher is a no-op: it changes nothing in the state it is given.
 * The effect is applied by its declared kind, not by the item's name.
 */
export function applyItem(itemOrId, state = createItemState()) {
  const item = getItem(itemOrId);
  if (!item.knownEffect) {
    // Cipher: no recovered behaviour — leave the state byte-for-byte equal.
    return cloneState(state);
  }
  if (!state || typeof state !== "object") {
    throw new TypeError("items: state must be an object");
  }
  const next = cloneState(state);
  const { params } = item;

  switch (item.effectKind) {
    case "shotTwice":
      next.shotsPerTurn = (next.shotsPerTurn ?? 1) + params.shots - 1;
      next.secondShotDelaySeconds = params.secondDelaySeconds;
      next.differentWeapons = params.differentWeapons;
      break;
    case "teleport":
      next.teleportToMarker = params.toMarker === true;
      break;
    case "teamSwap":
      next.teamSwapWeakest = true;
      break;
    case "damageBonus":
      next.damageBonusFraction += params.damageBonusFraction;
      next.energyCostFraction += params.energyCostFraction;
      break;
    case "energyUp":
      next.energyFractionDelta += params.energyFraction ?? 0;
      next.healingBonusFraction += params.healingFraction ?? 0;
      break;
    case "windReverse":
      next.reverseWind = !next.reverseWind;
      break;
    case "powerForTurn":
      next.powerBonusFraction += params.powerBonusFraction;
      break;
    case "lightningOnLand":
      next.lightningOnLand = params.everyProjectile === true;
      break;
    case "buriedBonus":
      next.buriedDamageBonusFraction += params.damageBonusFraction;
      break;
    default:
      throw new Error(`items: unknown effect kind ${JSON.stringify(item.effectKind)}`);
  }

  next.appliedEffects.push({
    itemId: item.id,
    effectKind: item.effectKind,
    params: item.params,
  });
  return next;
}
