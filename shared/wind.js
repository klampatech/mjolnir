// shared/wind.js
//
// Owned by: B16 — the wind.
//
// Two perturbations, not one (spec.md §8.3):
//   1. a deterministic per-turn oscillation cycle, clamped to the gameplay
//      force range;
//   2. a per-turn disturbance of force and angle, rolled once per turn and
//      skipped half the time.
//
// Wind angle 90 degrees means straight up, and wind enters the same
// acceleration accumulator as gravity (shared/ballistics.js). The wind's
// shape is B13's; its values and schedule are this bead's.
//
// The module takes the seeded PRNG as an argument; it owns no random source
// and reads no clock. See the one adaptation block below for the numbers.
//
// The simulation is DETERMINISTIC and RENDERER-AGNOSTIC: it must stay
// importable in plain node, with no DOM, no canvas and no network.
// See tests/README.md, 'The layout rule'.

import { SCALE, q, sinDeg } from "./ballistics.js";

// ══════════════════════════════════════════════════════════════════════
// WIND_CONSTANTS — ALL ADAPTATIONS
//
// Every number in this block is an adaptation: it comes from OpenBound, a
// third-party Season-2 remake, via the sibling faithful rewrite's weather
// source, because the original's wind rule is unrecovered (unknowns.md U8's
// route: R2 static / R4 dynamic). Replace this ONE block when the oracle
// closes the question.
// ══════════════════════════════════════════════════════════════════════
export const WIND_CONSTANTS = Object.freeze({
  provenance: "adaptation",
  initialForce: Object.freeze({ min: 0, max: 25 }),
  initialAngleDegrees: Object.freeze({ min: 0, max: 359 }),
  eventForceRange: Object.freeze({ min: 0, max: 26 }),
  wireForceRange: Object.freeze({ min: 0, max: 34 }),
  oscillation: Object.freeze({
    cycle: Object.freeze([-1, 0, 1, 0, 1, 0, -1, 0]),
    clamp: Object.freeze([0, 26]),
  }),
  disturbance: Object.freeze({
    forceDelta: Object.freeze({ min: -2, max: 1 }),
    angleDelta: Object.freeze({ min: -3, max: 2 }),
    skipChance: 0.5,
  }),
});

function assertNumber(value, name) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(
      `wind: ${name} must be a finite number (got ${JSON.stringify(value)})`,
    );
  }
}

function assertRng(rng) {
  if (typeof rng !== "function") {
    throw new TypeError("wind: rng must be a function");
  }
}

function wrapAngle(angle) {
  return ((angle % 360) + 360) % 360;
}

function intInRange(roll, min, max) {
  assertNumber(roll, "rng roll");
  const span = max - min + 1;
  const value = min + Math.floor(roll * span);
  return Math.min(max, Math.max(min, value));
}

/** Validate an initial gameplay force: an integer in the initial range. */
export function validateInitialForce(force) {
  const { min, max } = WIND_CONSTANTS.initialForce;
  if (!Number.isInteger(force) || force < min || force > max) {
    throw new RangeError(
      `wind: initial force must be an integer ${min}..${max} (got ${JSON.stringify(force)})`,
    );
  }
  return force;
}

/** Validate an event-rerolled force: an integer in the event range. */
export function validateEventForce(force) {
  const { min, max } = WIND_CONSTANTS.eventForceRange;
  if (!Number.isInteger(force) || force < min || force > max) {
    throw new RangeError(
      `wind: event force must be an integer ${min}..${max} (got ${JSON.stringify(force)})`,
    );
  }
  return force;
}

/** Create a validated initial wind state `{ force, angle }`. */
export function initialWind(force, angle = 0) {
  validateInitialForce(force);
  const { min, max } = WIND_CONSTANTS.initialAngleDegrees;
  if (!Number.isInteger(angle) || angle < min || angle > max) {
    throw new RangeError(
      `wind: initial angle must be an integer ${min}..${max} (got ${JSON.stringify(angle)})`,
    );
  }
  return Object.freeze({ force, angle });
}

/** Convert a 0..1 roll into an event force across the event range inclusive. */
export function eventForceFromRoll(roll) {
  const { min, max } = WIND_CONSTANTS.eventForceRange;
  return intInRange(roll, min, max);
}

/** Roll a weather-event force across 0..26 inclusive with the supplied rng. */
export function rollEventForce(rng) {
  assertRng(rng);
  return eventForceFromRoll(rng());
}

/** Clamp a wire force parameter into the wire range (0..34). */
export function clampWireForce(force) {
  assertNumber(force, "wire force");
  const { min, max } = WIND_CONSTANTS.wireForceRange;
  return Math.min(max, Math.max(min, Math.trunc(force)));
}

/**
 * The deterministic oscillation delta for a turn: one step of the cycle per
 * turn (turnIndex is 0-based; the cycle repeats every 8 turns).
 */
export function oscillationDelta(turnIndex) {
  if (!Number.isInteger(turnIndex) || turnIndex < 0) {
    throw new RangeError(
      `wind: turnIndex must be a non-negative integer (got ${JSON.stringify(turnIndex)})`,
    );
  }
  const cycle = WIND_CONSTANTS.oscillation.cycle;
  return cycle[turnIndex % cycle.length];
}

/**
 * Roll the per-turn disturbance. It is skipped when the skip roll is below
 * skipChance (half the time); otherwise forceDelta is an integer in
 * [-2, +1] and angleDelta an integer in [-3, +2] degrees.
 */
export function rollDisturbance(rng) {
  assertRng(rng);
  const { forceDelta: f, angleDelta: a, skipChance } =
    WIND_CONSTANTS.disturbance;
  if (rng() < skipChance) {
    return Object.freeze({ apply: false, forceDelta: 0, angleDelta: 0 });
  }
  const forceDelta = intInRange(rng(), f.min, f.max);
  const angleDelta = intInRange(rng(), a.min, a.max);
  return Object.freeze({ apply: true, forceDelta, angleDelta });
}

function normalizeDisturbance(disturbance) {
  if (disturbance.apply === false) {
    return Object.freeze({ apply: false, forceDelta: 0, angleDelta: 0 });
  }
  const { forceDelta: f, angleDelta: a } = WIND_CONSTANTS.disturbance;
  const forceDelta = disturbance.forceDelta;
  const angleDelta = disturbance.angleDelta;
  if (
    !Number.isInteger(forceDelta) ||
    forceDelta < f.min ||
    forceDelta > f.max ||
    !Number.isInteger(angleDelta) ||
    angleDelta < a.min ||
    angleDelta > a.max
  ) {
    throw new RangeError(
      `wind: disturbance deltas must be force ${f.min}..${f.max}, angle ${a.min}..${a.max}`,
    );
  }
  return Object.freeze({ apply: true, forceDelta, angleDelta });
}

/**
 * Advance the wind by one turn: apply the oscillation and, if neither
 * skipped nor omitted, the independent disturbance; clamp the gameplay
 * force to the oscillation clamp and wrap the angle.
 *
 * @param {{force:number, angle:number}} wind
 * @param {{turnIndex?:number, rng?:Function, disturbance?:object}} [options]
 * @returns frozen `{ force, angle, oscillationDelta, forceDelta, angleDelta, appliedDisturbance }`
 */
export function advanceWind(wind, options = {}) {
  if (!wind || typeof wind !== "object") {
    throw new TypeError("wind: wind state must be { force, angle }");
  }
  assertNumber(wind.force, "wind.force");
  assertNumber(wind.angle, "wind.angle");
  const { turnIndex = 0, rng = null, disturbance = null } = options;

  const osc = oscillationDelta(turnIndex);
  let dist;
  if (disturbance !== null && disturbance !== undefined) {
    dist = normalizeDisturbance(disturbance);
  } else if (rng !== null && rng !== undefined) {
    dist = rollDisturbance(rng);
  } else {
    dist = Object.freeze({ apply: false, forceDelta: 0, angleDelta: 0 });
  }

  const [clampMin, clampMax] = WIND_CONSTANTS.oscillation.clamp;
  const totalForceDelta = osc + (dist.apply ? dist.forceDelta : 0);
  const force = Math.min(clampMax, Math.max(clampMin, wind.force + totalForceDelta));
  const angle = dist.apply ? wrapAngle(wind.angle + dist.angleDelta) : wind.angle;

  return Object.freeze({
    force,
    angle,
    oscillationDelta: osc,
    forceDelta: totalForceDelta,
    angleDelta: dist.apply ? dist.angleDelta : 0,
    appliedDisturbance: dist.apply,
  });
}

/**
 * The wind's acceleration contribution in 8-bit fixed point (the same
 * accumulator shape as B13's acceleration):
 *   x = q(trunc(W * sin(angle + 90)) << 8, 100)
 *   y = -q(trunc(W * sin(angle)) << 8, 100)
 * Angle 90 degrees means straight up (x = 0, negative y).
 */
export function windVector(wind) {
  if (!wind || typeof wind !== "object") {
    throw new TypeError("wind: wind must be { force, angle }");
  }
  assertNumber(wind.force, "wind.force");
  assertNumber(wind.angle, "wind.angle");
  const x = q(
    Math.trunc(wind.force * sinDeg(wind.angle + 90)) * SCALE,
    100,
  );
  const wy = q(Math.trunc(wind.force * sinDeg(wind.angle)) * SCALE, 100);
  return Object.freeze({ x, y: wy === 0 ? 0 : -wy });
}
