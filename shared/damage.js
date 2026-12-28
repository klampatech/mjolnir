// shared/damage.js
//
// Owned by: B15 — damage, death and victory.
//
// HP, shield and shield regeneration are FACTS from characterdata.dat (the B10
// data module). Everything else here is OURS: the damage formula's constants,
// the false-angle multiplier, the fall rule, the death threshold, the sudden
// death rule and the victory rule are unrecovered (unknowns.md U1 and U2), so
// they live in ONE labelled constants block and are marked `ours` in
// spec.md §10. The damage function keeps the original's two-component shape
// (ApplyBlastDamage writes two components summed per slot) so the original's
// measured constants can drop straight into DAMAGE_CONSTANTS when U1 closes.
//
// The simulation is DETERMINISTIC and RENDERER-AGNOSTIC: it must stay
// importable in plain node, with no DOM, no canvas and no network. It takes a
// seeded PRNG; it never reads a clock or a random source.
// See tests/README.md, 'The layout rule'.

import { mobiles } from "./data.js";
import { mobileByTypeId } from "./protocol.js";
import { isFalseAngle } from "./aim.js";

/**
 * The single labelled constants block. Every tunable number for damage,
 * death, fall, false-angle, sudden death and victory lives here — swap the
 * U1-measured values in one place when the oracle closes the unknown.
 * Verdict: ours (spec.md §10).
 */
export const DAMAGE_CONSTANTS = Object.freeze({
  provenance: "ours",
  blast: Object.freeze({
    radius: 120,
    componentA: 85,
    componentB: 35,
  }),
  falseAngleMultiplier: 0.6,
  fall: Object.freeze({
    safeDistance: 110,
    damagePerUnit: 0.25,
  }),
  deathThreshold: 0,
  suddenDeath: Object.freeze({
    turnLimit: 28,
    damagePerTurn: 45,
  }),
  victoryRule: "last-standing",
});

/** The per-mobile defense facts, read from the B10 table. */
export const MOBILE_DEFENSES = Object.freeze(
  mobiles.map((mobile) =>
    Object.freeze({
      typeId: mobile.typeId,
      ourName: mobile.ourName,
      hp: mobile.hp,
      shield: mobile.shield,
      shieldRegen: mobile.shieldRegen,
    }),
  ),
);

/** The table's HP/shield/shieldRegen for one mobile. */
export function defenseFor(typeId) {
  const mobile = mobileByTypeId(typeId);
  return Object.freeze({
    hp: mobile.hp,
    shield: mobile.shield,
    shieldRegen: mobile.shieldRegen,
  });
}

/** Create a live combatant from the table's HP/shield/shieldRegen. */
export function createCombatant(typeId, options = {}) {
  const mobile = mobileByTypeId(typeId);
  const {
    id = `player-${typeId}`,
    side = "left",
    x = 0,
    y = 0,
  } = options;
  return {
    id,
    typeId,
    ourName: mobile.ourName,
    side,
    x,
    y,
    hp: mobile.hp,
    maxHp: mobile.hp,
    shield: mobile.shield,
    maxShield: mobile.shield,
    shieldRegen: mobile.shieldRegen,
    alive: true,
  };
}

/** Regenerate a living combatant's shield (a mobile with max shield 0 never does). */
export function regenerateShield(combatant, turns = 1) {
  if (!combatant.alive) return combatant.shield;
  if (!combatant.maxShield || combatant.maxShield <= 0) return combatant.shield;
  const amount = combatant.shieldRegen * turns;
  combatant.shield = Math.min(combatant.maxShield, combatant.shield + amount);
  return combatant.shield;
}

/** Is this combatant dead? HP <= deathThreshold (and dead is out of the match). */
export function isDead(combatant) {
  return !combatant.alive || combatant.hp <= DAMAGE_CONSTANTS.deathThreshold;
}

/** Is this combatant alive and in the match? */
export function isAlive(combatant) {
  return !isDead(combatant);
}

/** The living combatants, in their existing order. */
export function livingCombatants(combatants) {
  return combatants.filter(isAlive);
}

/**
 * The two blast-damage components at a distance from the blast centre.
 * component A is the centre term and component B is the linear falloff bonus;
 * the original sums two components per slot (U1's drop-in shape).
 * Beyond the blast radius both components and the total are exactly zero.
 */
export function blastDamageComponents(distance, options = {}) {
  const { falseAngle = false } = options;
  if (typeof distance !== "number" || !Number.isFinite(distance)) {
    throw new TypeError(
      `damage: distance must be a finite number (got ${JSON.stringify(distance)})`,
    );
  }
  if (distance < 0) {
    throw new RangeError(`damage: distance must not be negative (got ${distance})`);
  }
  const { radius, componentA, componentB } = DAMAGE_CONSTANTS.blast;
  if (distance > radius) {
    return Object.freeze({ componentA: 0, componentB: 0, total: 0 });
  }
  const falloff = 1 - distance / radius;
  const a = componentA;
  const b = componentB * falloff;
  let total = a + b;
  if (falseAngle) total *= DAMAGE_CONSTANTS.falseAngleMultiplier;
  return Object.freeze({ componentA: a, componentB: b, total });
}

/** Total blast damage at a distance from the blast centre. */
export function blastDamageAt(distance, options = {}) {
  return blastDamageComponents(distance, options).total;
}

/**
 * Apply damage to a combatant: shield absorbs first (unless bypassed), then
 * HP; HP <= deathThreshold marks the combatant dead and out of the match.
 * Returns the amount applied (shield + HP).
 */
export function applyDamage(combatant, amount, options = {}) {
  const { bypassShield = false } = options;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
    throw new RangeError(
      `damage: amount must be a finite non-negative number (got ${JSON.stringify(amount)})`,
    );
  }
  if (!isAlive(combatant)) return 0;

  let remaining = amount;
  let applied = 0;

  if (!bypassShield && combatant.shield > 0) {
    const absorbed = Math.min(combatant.shield, remaining);
    combatant.shield -= absorbed;
    remaining -= absorbed;
    applied += absorbed;
  }

  if (remaining > 0 && combatant.hp > 0) {
    const hpLoss = Math.min(combatant.hp, remaining);
    combatant.hp -= hpLoss;
    applied += hpLoss;
  }

  if (combatant.hp <= DAMAGE_CONSTANTS.deathThreshold) {
    if (combatant.hp < DAMAGE_CONSTANTS.deathThreshold) {
      combatant.hp = DAMAGE_CONSTANTS.deathThreshold;
    }
    combatant.alive = false;
  }
  return applied;
}

/**
 * A shot's damage from the shooter's mobile x shot at an angle and distance.
 * The true-angle band is a fact from shared/aim.js; the multiplier applied
 * outside it is ours (DAMAGE_CONSTANTS.falseAngleMultiplier).
 */
export function shotDamage(shooterTypeId, shot, angle, distance) {
  const falseAngle = isFalseAngle(shooterTypeId, shot, angle);
  return blastDamageAt(distance, { falseAngle });
}

/** Fall damage for a fall distance: zero within the safe drop, then linear. */
export function fallDamage(fallDistance) {
  if (typeof fallDistance !== "number" || !Number.isFinite(fallDistance) || fallDistance < 0) {
    throw new RangeError(
      `damage: fallDistance must be a finite non-negative number (got ${JSON.stringify(fallDistance)})`,
    );
  }
  const { safeDistance, damagePerUnit } = DAMAGE_CONSTANTS.fall;
  if (fallDistance <= safeDistance) return 0;
  return (fallDistance - safeDistance) * damagePerUnit;
}

/** Apply fall damage (shield-bypassing) to a combatant; may kill it. */
export function applyFallDamage(combatant, fallDistance) {
  const damage = fallDamage(fallDistance);
  return applyDamage(combatant, damage, { bypassShield: true });
}

/** Does sudden death begin at this turn number with both sides still alive? */
export function isSuddenDeathDue(turnNumber, combatants) {
  if (!Number.isInteger(turnNumber) || turnNumber < 0) {
    throw new RangeError(
      `damage: turnNumber must be a non-negative integer (got ${JSON.stringify(turnNumber)})`,
    );
  }
  if (!Array.isArray(combatants)) {
    throw new TypeError("damage: combatants must be an array");
  }
  if (turnNumber < DAMAGE_CONSTANTS.suddenDeath.turnLimit) return false;
  const living = livingCombatants(combatants);
  if (living.length < 2) return false;
  const sides = new Set(living.map((c) => c.side));
  return sides.size >= 2;
}

/** Apply one sudden-death tick to every living combatant. */
export function applySuddenDeath(combatants) {
  if (!Array.isArray(combatants)) {
    throw new TypeError("damage: combatants must be an array");
  }
  const damagePerCombatant = DAMAGE_CONSTANTS.suddenDeath.damagePerTurn;
  let totalDamage = 0;
  const killed = [];
  for (const combatant of combatants) {
    if (!isAlive(combatant)) continue;
    totalDamage += applyDamage(combatant, damagePerCombatant, { bypassShield: true });
    if (isDead(combatant)) killed.push(combatant);
  }
  return Object.freeze({
    active: true,
    damagePerCombatant,
    totalDamage,
    killed: Object.freeze(killed),
  });
}

/** Check the turn limit and, if due, apply one sudden-death tick. */
export function suddenDeathTick(turnNumber, combatants) {
  if (!isSuddenDeathDue(turnNumber, combatants)) {
    return Object.freeze({
      active: false,
      damagePerCombatant: 0,
      totalDamage: 0,
      killed: Object.freeze([]),
    });
  }
  return applySuddenDeath(combatants);
}

/** The last mobile standing is the winner; null while the match is undecided. */
export function winnerOf(combatants) {
  if (!Array.isArray(combatants)) {
    throw new TypeError("damage: combatants must be an array");
  }
  const living = livingCombatants(combatants);
  return living.length === 1 ? living[0] : null;
}
