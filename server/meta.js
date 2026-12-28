// owned by B22 — cosmetics, per-mobile stats and gold
//
// The meta layer is deliberately thin and cuttable: the simulation in
// shared/ never imports this module, and deleting this module plus the
// account screen leaves the game playable (PLAN.md §10).
//
// Gold is earned from matches only and has no real-world value; there is
// no other way to obtain it (legal-stance.md §1). The award values below
// are OUR rule, not a reconstruction — unknowns.md U2 leaves open whether
// gold existed in the original at all.

import {
  DEFAULT_AVATAR,
  STAT_MOBILE_NAMES,
  emptyStats,
} from "./db.js";

/** The three cosmetic categories; an avatar carries exactly one of each. */
export const COSMETIC_CATEGORIES = Object.freeze([
  "banner",
  "palette",
  "silhouetteFrame",
]);

/**
 * The cosmetic catalogue. Ids and display names are ours (legal-stance §4).
 * The art itself belongs to the art lane; this is the data and plumbing.
 */
export const COSMETICS = Object.freeze([
  Object.freeze({ id: "banner-dawn-ridge", name: "Dawn Ridge", category: "banner" }),
  Object.freeze({ id: "banner-tidal-pines", name: "Tidal Pines", category: "banner" }),
  Object.freeze({ id: "banner-ember-pass", name: "Ember Pass", category: "banner" }),
  Object.freeze({ id: "palette-basalt-dusk", name: "Basalt Dusk", category: "palette" }),
  Object.freeze({ id: "palette-sunlit-ash", name: "Sunlit Ash", category: "palette" }),
  Object.freeze({ id: "palette-cold-current", name: "Cold Current", category: "palette" }),
  Object.freeze({ id: "frame-iron-crest", name: "Iron Crest", category: "silhouetteFrame" }),
  Object.freeze({ id: "frame-woven-reed", name: "Woven Reed", category: "silhouetteFrame" }),
  Object.freeze({ id: "frame-thorn-ring", name: "Thorn Ring", category: "silhouetteFrame" }),
]);

/** Our gold award rule: a win pays more than a loss; a draw pays nothing. */
export const GOLD_AWARD = Object.freeze({
  win: 25,
  loss: 8,
  draw: 0,
});

/** Our stat keys are exactly the 16 OUR mobile names. */
export const STAT_KEYS = STAT_MOBILE_NAMES;

export class MetaError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "MetaError";
    this.code = code;
  }
}

/** Look up a cosmetic by its stable id, or null. */
export function getCosmetic(id) {
  return COSMETICS.find((cosmetic) => cosmetic.id === id) || null;
}

/** Validate that an avatar is exactly one known cosmetic of each category. */
export function validateAvatar(avatar) {
  if (!avatar || typeof avatar !== "object" || Array.isArray(avatar)) {
    throw new MetaError(
      "invalid_avatar",
      "avatar must be an object with banner, palette and silhouetteFrame",
    );
  }
  const keys = Object.keys(avatar);
  const wanted = [...COSMETIC_CATEGORIES].sort();
  if (keys.length !== wanted.length || [...keys].sort().join(",") !== wanted.join(",")) {
    throw new MetaError(
      "invalid_avatar",
      "avatar must have exactly banner, palette and silhouetteFrame",
    );
  }

  const out = {};
  for (const category of COSMETIC_CATEGORIES) {
    const id = avatar[category];
    if (typeof id !== "string" || id.length === 0) {
      throw new MetaError("invalid_avatar", `${category} must be a cosmetic id`);
    }
    const cosmetic = getCosmetic(id);
    if (!cosmetic) {
      throw new MetaError("unknown_cosmetic", `unknown cosmetic id: ${id}`);
    }
    if (cosmetic.category !== category) {
      throw new MetaError(
        "wrong_cosmetic_category",
        `${id} is a ${cosmetic.category}, not a ${category}`,
      );
    }
    out[category] = id;
  }
  return Object.freeze(out);
}

/**
 * Set the account's avatar selection. Validation happens before any write,
 * so an unknown id leaves the previously stored avatar untouched.
 */
export function setAvatar(store, accountId, avatar) {
  const normalized = validateAvatar(avatar);
  const updated = store.setAvatar(accountId, normalized);
  if (!updated) throw new MetaError("account_not_found", "unknown account");
  return normalized;
}

function clone(value) {
  return structuredClone(value);
}

function nonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

function snapshotStats(raw) {
  const out = {};
  for (const name of STAT_MOBILE_NAMES) {
    const row = raw && typeof raw === "object" ? raw[name] : null;
    out[name] = {
      shotsFired: nonNegativeInteger(row && row.shotsFired),
      damageDealt: nonNegativeInteger(row && row.damageDealt),
      wins: nonNegativeInteger(row && row.wins),
    };
  }
  return out;
}

/**
 * The server payload for the account screen: the avatar, the three owned
 * cosmetics with their display names, the 16 per-mobile stat rows and the
 * gold balance as a plain integer.
 */
export function getMeta(store, accountId) {
  const account = store.findById(accountId);
  if (!account) return null;

  let avatar;
  try {
    avatar = validateAvatar(account.avatarCosmetic);
  } catch {
    avatar = Object.freeze(clone(DEFAULT_AVATAR));
  }

  const ownedCosmetics = COSMETIC_CATEGORIES.map((category) => {
    const cosmetic = getCosmetic(avatar[category]);
    return {
      id: cosmetic.id,
      name: cosmetic.name,
      category: cosmetic.category,
    };
  });

  return {
    avatar: { ...avatar },
    ownedCosmetics,
    stats: snapshotStats(account.stats),
    gold: nonNegativeInteger(account.gold),
  };
}

/** Pure: the gold award for a match outcome. */
export function goldAwardFor(outcome) {
  if (!Object.prototype.hasOwnProperty.call(GOLD_AWARD, outcome)) {
    throw new MetaError("invalid_outcome", `unknown outcome: ${outcome}`);
  }
  return GOLD_AWARD[outcome];
}

/**
 * Apply one match result to an account's row for the played mobile.
 *
 * The ONLY exported function that changes a gold balance. The only writer
 * path to gold: a match result adds its award; nothing else credits it.
 */
export function applyMatchResult(store, accountId, result = {}) {
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw new MetaError("invalid_result", "match result must be an object");
  }
  const { mobile, outcome } = result;
  if (typeof mobile !== "string" || !STAT_MOBILE_NAMES.includes(mobile)) {
    throw new MetaError(
      "unknown_mobile",
      `mobile must be one of our 16 mobile names, got ${JSON.stringify(mobile)}`,
    );
  }
  const shotsFired = result.shotsFired === undefined ? 0 : result.shotsFired;
  const damageDealt = result.damageDealt === undefined ? 0 : result.damageDealt;
  if (!Number.isInteger(shotsFired) || shotsFired < 0) {
    throw new MetaError("invalid_result", "shotsFired must be a non-negative integer");
  }
  if (!Number.isInteger(damageDealt) || damageDealt < 0) {
    throw new MetaError("invalid_result", "damageDealt must be a non-negative integer");
  }
  const goldDelta = goldAwardFor(outcome);
  const win = outcome === "win";

  const updated = store.recordMatchResult(accountId, {
    mobileName: mobile,
    shotsFired,
    damageDealt,
    win,
    goldDelta,
  });
  if (!updated) throw new MetaError("account_not_found", "unknown account");
  return getMeta(store, accountId);
}

// Re-exported so callers and tests can assert the 16 keys against the store.
export { STAT_MOBILE_NAMES, emptyStats };
