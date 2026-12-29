// shared/damage.js
//
// Owned by: B15 — damage, death and victory.
//
// HP, shield and shield regeneration are FACTS from characterdata.dat (the B10
// data module). The blast damage formula is the original's MEASURED rule (R2,
// spec.md §10 row 3): the measured radius, two components summed per slot —
// a flat component plus a projectile-dependent component — binary
// inside-radius hit test dx²+dy² < radius², flag scale (radius × 7) / 10 and
// radius bump radius / 5 + radius. The fall/drown rule is also MEASURED
// (spec.md §10 row 6): crossing the bottom bound is an instant dead state
// with no fall-damage number. The false-angle multiplier, the sudden death
// rule and the victory rule remain OURS (unknowns.md U1/U2), marked `ours`
// in spec.md §10. Everything tunable lives in ONE labelled constants block.
//
// The simulation is DETERMINISTIC and RENDERER-AGNOSTIC: it must stay
// importable in plain node, with no DOM, no canvas and no network. It takes a
// seeded PRNG; it never reads a clock or a random source.
// See tests/README.md, 'The layout rule'.

import { mobiles } from "./data.js";
import { mobileByTypeId } from "./protocol.js";
import { getTrueAngleBand, isFalseAngle } from "./aim.js";

/**
 * The single labelled constants block. Every tunable number for damage,
 * death, fall, false-angle, sudden death and victory lives here.
 *
 * `blast` (including the projectile field's normal/flagged values) is the
 * measured R2 rule in spec.md §10 row 3 (`captures/r2-mined-decompilation-
 * 2026-12-28.json`): its radius, its two components (one flat, one over
 * max(1, projectile+0xfe5)), flag scale (radius × 7) / 10, radius bump
 * radius / 5 + radius, hit test dx² + dy² < radius². `fall` is the measured
 * row 6 rule (instant death, no damage number). `falseAngleMultiplier`,
 * `suddenDeath` and `victoryRule` stay ours.
 */
export const DAMAGE_CONSTANTS = Object.freeze({
  provenance: "mixed: blast measured (spec.md §10 row 3); the rest ours",
  blast: Object.freeze({
    radius: 25,
    componentA: 20,
    componentB: 20,
    flagScaleNumerator: 7,
    flagScaleDenominator: 10,
    radiusBumpDivisor: 5,
    // Mobile.cpp passes `m_pad908[0x5c14] == 1 ? 100 : 80` into
    // SpawnPrimaryShot/SpawnSuperShot, which store it at projectile +0xfe5.
    projectileFieldDefault: 80,
    projectileFieldFlagged: 100,
  }),
  falseAngleMultiplier: 0.6,
  // B84: spec.md §10 row 6 (asm, measured) — a mobile at/under the world's
  // bottom bound resolves as an instant dead state; there is NO fall-damage
  // number (`SimulateMobileFrame.c:321-336`).
  fall: Object.freeze({
    instantDeath: true,
    damageNumber: 0,
  }),
  deathThreshold: 0,
  // B85: spec.md §6 row 3 (port, adaptation; unknowns.md U7) — after the
  // super shot is fired it is locked for the shooter's next 4 own turns.
  superShotLock: Object.freeze({
    ownTurns: 4,
  }),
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
 * The per-shot projectile field at +0xfe5 for a mobile × shot type.
 *
 * Measured from the original's shot spawners (R2): SpawnPrimaryShot and
 * SpawnSuperShot store their per-shot argument at projectile+0xfe5, and
 * Mobile.cpp passes `m_pad908[0x5c14] == 1 ? 100 : 80`. Our server has no
 * corresponding mobile flag byte, so the normal-path value (80) applies to
 * every mobile and every shot type.
 */
export function projectileFieldFor(typeId, shot) {
  const mobile = mobileByTypeId(typeId);
  if (typeof shot !== "string" || !mobile.aim[shot]) {
    throw new RangeError(
      `damage: unknown shot type ${JSON.stringify(shot)} (expected S1, S2 or SS)`,
    );
  }
  const { projectileFieldDefault } = DAMAGE_CONSTANTS.blast;
  return projectileFieldDefault;
}

/** The effective hit radius: radius, or radius/5 + radius when the guarded bool is set. */
export function blastHitRadius(options = {}) {
  const { radiusBump = false } = options;
  const { radius, radiusBumpDivisor } = DAMAGE_CONSTANTS.blast;
  return radiusBump ? Math.trunc(radius / radiusBumpDivisor) + radius : radius;
}

/** The flagged blast scale: (radius × 7) / 10 (spec.md §10 row 3). */
export function blastFlagScale(radius = DAMAGE_CONSTANTS.blast.radius) {
  const { flagScaleNumerator, flagScaleDenominator } = DAMAGE_CONSTANTS.blast;
  return Math.trunc((radius * flagScaleNumerator) / flagScaleDenominator);
}

/**
 * The two measured blast-damage components at a distance from the blast
 * centre: component A is the component divided by max(1, projectile+0xfe5)
 * (integer division, as the original's `iVar5 / local_ae8`), component B is
 * the flat component; the original sums the two per target slot. The hit
 * test is the original's strict `dx² + dy² < radius²` — the boundary and
 * everything beyond it are 0. The radius is radius/5 + radius when the
 * radius-bump flag is set. The false-angle multiplier is ours (spec.md §10
 * row 5).
 */
export function blastDamageComponents(distance, options = {}) {
  const {
    falseAngle = false,
    projectileField = DAMAGE_CONSTANTS.blast.projectileFieldDefault,
    radiusBump = false,
  } = options;
  if (typeof distance !== "number" || !Number.isFinite(distance)) {
    throw new TypeError(
      `damage: distance must be a finite number (got ${JSON.stringify(distance)})`,
    );
  }
  if (distance < 0) {
    throw new RangeError(`damage: distance must not be negative (got ${distance})`);
  }
  if (
    typeof projectileField !== "number" ||
    !Number.isFinite(projectileField) ||
    projectileField < 0
  ) {
    throw new RangeError(
      `damage: projectileField must be a finite non-negative number (got ${JSON.stringify(projectileField)})`,
    );
  }
  const { componentA, componentB } = DAMAGE_CONSTANTS.blast;
  const radius = blastHitRadius({ radiusBump });
  if (distance * distance >= radius * radius) {
    return Object.freeze({ componentA: 0, componentB: 0, total: 0 });
  }
  const a = Math.trunc(componentA / Math.max(1, projectileField));
  const b = componentB;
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
 * A shot's damage from the shooter's mobile x shot at an angle and distance,
 * computed by the measured formula. The true-angle band is a fact from
 * shared/aim.js; the multiplier applied outside it is ours
 * (DAMAGE_CONSTANTS.falseAngleMultiplier).
 */
export function shotDamage(shooterTypeId, shot, angle, distance, options = {}) {
  const falseAngle = isFalseAngle(shooterTypeId, shot, angle);
  const projectileField =
    options.projectileField ?? projectileFieldFor(shooterTypeId, shot);
  return blastDamageAt(distance, {
    falseAngle,
    projectileField,
    radiusBump: options.radiusBump ?? false,
  });
}

/**
 * The direct-hit damage for a mobile × shot type: the measured formula at
 * the blast centre (distance 0) with an angle inside the true-angle band.
 */
export function directHitDamage(typeId, shot) {
  const band = getTrueAngleBand(typeId, shot);
  const angle = Math.floor((band.min + band.max) / 2);
  return shotDamage(typeId, shot, angle, 0);
}

/**
 * The spec's fall/drown rule has NO fall-damage number (spec.md §10 row 6,
 * `SimulateMobileFrame.c:321-336`: crossing the bottom bound resolves the
 * mobile as an instant dead state). Kept as a pure predicate-shaped helper so
 * callers that asked the old linear rule still get the measured answer: 0.
 */
export function fallDamage(fallDistance) {
  if (typeof fallDistance !== "number" || !Number.isFinite(fallDistance) || fallDistance < 0) {
    throw new RangeError(
      `damage: fallDistance must be a finite non-negative number (got ${JSON.stringify(fallDistance)})`,
    );
  }
  return DAMAGE_CONSTANTS.fall.damageNumber;
}

/**
 * Has the mobile fallen out of the world (the water / below the bottom
 * bound)? The measured condition is `mobile Y >= g_nCameraBoundY`.
 */
export function isOutOfWorld(y, worldHeight = 720) {
  if (typeof y !== "number" || !Number.isFinite(y)) {
    throw new TypeError(`damage: y must be a finite number (got ${JSON.stringify(y)})`);
  }
  if (typeof worldHeight !== "number" || !Number.isFinite(worldHeight)) {
    throw new TypeError(
      `damage: worldHeight must be a finite number (got ${JSON.stringify(worldHeight)})`,
    );
  }
  return y >= worldHeight;
}

/**
 * Apply the spec's instant fall/drown death: the mobile is DEAD outright
 * (the instant dead state), with no HP damage number and no damage dealt.
 * Returns true when this kills the combatant.
 */
export function killByFall(combatant) {
  if (!isAlive(combatant)) return false;
  combatant.alive = false;
  return true;
}

/** Alias of killByFall for callers of the old fall entry point. */
export function applyFallDamage(combatant) {
  return killByFall(combatant);
}

// ── B85: the super-shot lock (spec.md §6 row 3, port/adaptation) ──────────

/** How many of the shooter's own turns the super shot stays locked. */
export const SUPER_SHOT_LOCK_OWN_TURNS = DAMAGE_CONSTANTS.superShotLock.ownTurns;

/** The locked shot type: the super shot. */
export const SUPER_SHOT_LOCK_SHOT = "SS";

function assertLockRemaining(remaining) {
  if (
    typeof remaining !== "number" ||
    !Number.isInteger(remaining) ||
    remaining < 0
  ) {
    throw new RangeError(
      `damage: super-shot lock remaining turns must be a non-negative integer (got ${JSON.stringify(remaining)})`,
    );
  }
}

/** The remaining own-turn lock after firing an SS: the spec's four turns. */
export function superShotLockAfterFiring() {
  return SUPER_SHOT_LOCK_OWN_TURNS;
}

/** Is the super shot locked at this remaining-own-turn count? */
export function isSuperShotLocked(remaining = 0) {
  assertLockRemaining(remaining);
  return remaining > 0;
}

/** One of the shooter's OWN turns has passed; count the lock down by one. */
export function spendOwnTurnForSuperShotLock(remaining = 0) {
  assertLockRemaining(remaining);
  return Math.max(0, remaining - 1);
}

/**
 * May this shot be fired while the super shot is locked?
 * Only the super shot is locked; S1 and S2 remain available, so the locked
 * player can still fire normally (and use an item, move and be hit).
 */
export function canFireShotWithSuperShotLock(remaining = 0, shot) {
  assertLockRemaining(remaining);
  if (shot === SUPER_SHOT_LOCK_SHOT) return !isSuperShotLocked(remaining);
  return true;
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
