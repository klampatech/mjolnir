// shared/ballistics.js
//
// Owned by: B13 — the 20 Hz fixed-point ballistics integrator.
//
// Provenance: these formulas are the faithful rewrite's `classic_ballistics.gd`
// (port), cross-checked against the study — not a data-file read. They are
// re-expressed here in our own implementation (spec.md §5, Prov port, fact).
//
//   step        0.05 s (20 Hz)
//   fixed point 8 fractional bits (scale 256)
//   sine LUT    360 entries (degrees 0..359)
//   angle LUT   65 536 int16 entries (256 x 256 direction grid)
//
//   launch:       vx = q(trunc(sin(theta + 90) * P) << 8, 10)
//                 vy = -q(trunc(sin(theta) * P) << 8, 10)
//   acceleration: ax = q(trunc(W * sin(phi + 90)) << 8, 100)
//                 ay = q((G - trunc(W * sin(phi))) << 8, 100)
//
// Wind enters the SAME accumulator as gravity: one expression, two terms.
// Wind angle 90 degrees means straight up. Gravity (90..98) and forceMax
// (35..50) are per mobile, read from the B10 table. The wind is a parameter
// `{ force, angle }` supplied by the caller (B16 owns its values).
//
// The simulation is DETERMINISTIC and RENDERER-AGNOSTIC: it must stay
// importable in plain node, with no DOM, no canvas and no network. It takes a
// seeded PRNG; it never reads a clock or a random source.
// See tests/README.md, 'The layout rule'.

import { mobiles } from "./data.js";
import { mobileByTypeId } from "./protocol.js";

/** One simulation tick: 0.05 s (20 Hz). */
export const STEP_SECONDS = 0.05;
/** Alias for the step constant. */
export const STEP = STEP_SECONDS;
export const TICKS_PER_SECOND = 20;
export const FRACTIONAL_BITS = 8;
export const SCALE = 1 << FRACTIONAL_BITS;

function requireFiniteNumber(value, name) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(
      `ballistics: ${name} must be a finite number (got ${JSON.stringify(value)})`,
    );
  }
}

/**
 * Signed integer division with truncation toward zero (x86 idiv).
 * The original's `q(n, d)`.
 */
export function q(n, d) {
  requireFiniteNumber(n, "q numerator");
  requireFiniteNumber(d, "q denominator");
  if (d === 0) throw new RangeError("ballistics: q denominator must not be 0");
  const result = Math.trunc(n / d);
  return result === 0 ? 0 : result;
}

/** Convert a real value to 8-fractional-bit fixed point, truncating toward zero. */
export function toFixed(value) {
  requireFiniteNumber(value, "toFixed value");
  const result = Math.trunc(value * SCALE);
  return result === 0 ? 0 : result;
}

/** Convert a fixed-point integer back to a real value. */
export function fromFixed(value) {
  requireFiniteNumber(value, "fromFixed value");
  return value / SCALE;
}

/** Doubled modulo helper for the 360-entry sine LUT. */
function posmod360(angle) {
  // B102: the LUT is integer-indexed; sinDeg takes ANY degree — the angle
  // floors to its LUT cell, so the server's launch angle and the client's
  // are the same number (one rounding, both ends). Integer angles unchanged.
  const deg = Math.floor(angle);
  return ((deg % 360) + 360) % 360;
}

/** The 360-entry sine LUT (degrees 0..359). */
export const SINE_LUT = Object.freeze(
  Array.from({ length: 360 }, (_, degrees) =>
    Math.sin((degrees * Math.PI) / 180),
  ),
);

/** Look up sin(degrees) in the 360-entry LUT (angle wrapped to 0..359). */
export function sinDeg(degrees) {
  requireFiniteNumber(degrees, "angle");
  return SINE_LUT[posmod360(degrees)];
}

/**
 * The 65 536-entry int16 angle LUT, indexed
 *   (x + 127) + 256 * (y + 127)
 * for x, y in -127..128. Values are raw degrees in the int16 range; the
 * 3-degree quantisation happens in velocityAngle(), as in the original.
 */
export const ANGLE_LUT = (() => {
  const lut = new Array(65536);
  for (let y = -127; y <= 128; y += 1) {
    for (let x = -127; x <= 128; x += 1) {
      const index = x + 127 + 256 * (y + 127);
      let degrees = (Math.atan2(-y, x) * 180) / Math.PI;
      if (degrees < 0) degrees += 360;
      const rounded = Math.round(degrees);
      lut[index] = rounded === 0 ? 0 : rounded;
    }
  }
  return Object.freeze(lut);
})();

/** Convert a direction index pair (x, y in -127..128) to its LUT index. */
export function angleLutIndex(x, y) {
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    x < -127 ||
    x > 128 ||
    y < -127 ||
    y > 128
  ) {
    throw new RangeError(
      `ballistics: direction (${x}, ${y}) is outside -127..128`,
    );
  }
  return x + 127 + 256 * (y + 127);
}

/**
 * Resolve a fixed-point velocity to the quantised velocity angle using the
 * angle LUT and the original's 3-degree quantisation:
 *   3 * int((raw + 1) / 3)
 */
export function velocityAngle(velocity) {
  let x = q(velocity.x, 100);
  let y = q(velocity.y, 100);
  while (x < -127 || x > 128 || y < -127 || y > 128) {
    x = q(x, 2);
    y = q(y, 2);
  }
  const raw = ANGLE_LUT[angleLutIndex(x, y)];
  return 3 * q(raw + 1, 3);
}

/** The per-mobile physics fields, read from the table: gravity and forceMax. */
export const MOBILE_PHYSICS = Object.freeze(
  mobiles.map((mobile) =>
    Object.freeze({
      typeId: mobile.typeId,
      ourName: mobile.ourName,
      gravity: mobile.gravity,
      forceMax: mobile.forceMax,
    }),
  ),
);

/** A mobile's gravity (90..98), from the table. */
export function gravityFor(typeId) {
  return mobileByTypeId(typeId).gravity;
}

/** A mobile's forceMax (35..50), from the table. */
export function forceMaxFor(typeId) {
  return mobileByTypeId(typeId).forceMax;
}

/**
 * Native power:
 *   P = clamp(int(clamp(percent, 0, 100) * forceMax / 10), 1, 10 * forceMax)
 * P (integer) is the unit of the rule; percent is the UI adapter.
 */
export function nativePower(percent, forceMax) {
  requireFiniteNumber(percent, "percent");
  if (!Number.isInteger(forceMax) || forceMax <= 0) {
    throw new RangeError(
      `ballistics: forceMax must be a positive integer (got ${JSON.stringify(forceMax)})`,
    );
  }
  const clamped = Math.min(100, Math.max(0, percent));
  const power = Math.trunc((clamped * forceMax) / 10);
  return Math.min(10 * forceMax, Math.max(1, power));
}

/** The inverse adapter: power -> percent (for display). */
export function powerPercent(power, forceMax) {
  requireFiniteNumber(power, "power");
  if (!Number.isInteger(forceMax) || forceMax <= 0) {
    throw new RangeError(
      `ballistics: forceMax must be a positive integer (got ${JSON.stringify(forceMax)})`,
    );
  }
  return (power * 10) / forceMax;
}

/**
 * Launch velocity in 8-bit fixed point:
 *   vx = q(trunc(sin(theta + 90) * P) << 8, 10)
 *   vy = -q(trunc(sin(theta) * P) << 8, 10)
 */
export function launchVelocity(theta, power) {
  requireFiniteNumber(theta, "theta");
  requireFiniteNumber(power, "power");
  const sx = Math.trunc(sinDeg(theta + 90) * power) || 0;
  const sy = Math.trunc(sinDeg(theta) * power) || 0;
  const vy = q(sy * SCALE, 10);
  return {
    x: q(sx * SCALE, 10),
    y: vy === 0 ? 0 : -vy,
  };
}

/**
 * Acceleration in 8-bit fixed point, with wind in the SAME accumulator as
 * gravity:
 *   ax = q(trunc(W * sin(phi + 90)) << 8, 100)
 *   ay = q((G - trunc(W * sin(phi))) << 8, 100)
 * Wind angle 90 degrees means straight up.
 */
export function acceleration(gravity, windForce, windAngle) {
  requireFiniteNumber(gravity, "gravity");
  requireFiniteNumber(windForce, "windForce");
  requireFiniteNumber(windAngle, "windAngle");
  const ax = q(Math.trunc(windForce * sinDeg(windAngle + 90)) * SCALE, 100);
  const ay = q((gravity - Math.trunc(windForce * sinDeg(windAngle))) * SCALE, 100);
  return { x: ax, y: ay };
}

/**
 * Create a deterministic projectile state. `power` is the native integer P;
 * use nativePower(percent, forceMaxFor(typeId)) to get it from the UI percent.
 * `wind` is `{ force, angle }` (default zero wind).
 */
export function createProjectile({
  typeId,
  theta,
  power,
  position = { x: 0, y: 0 },
  wind = { force: 0, angle: 0 },
}) {
  const gravity = gravityFor(typeId);
  const velocity = launchVelocity(theta, power);
  const accel = acceleration(gravity, wind.force, wind.angle);
  return {
    typeId,
    gravity,
    theta,
    power,
    position: { x: toFixed(position.x), y: toFixed(position.y) },
    velocity: { x: velocity.x, y: velocity.y },
    acceleration: { x: accel.x, y: accel.y },
    ticks: 0,
    timeSeconds: 0,
  };
}

/**
 * Advance a projectile one 0.05 s tick: position += velocity, then
 * velocity += acceleration. All state is integer 8-bit fixed point.
 */
export function stepProjectile(projectile) {
  projectile.position.x += projectile.velocity.x;
  projectile.position.y += projectile.velocity.y;
  projectile.velocity.x += projectile.acceleration.x;
  projectile.velocity.y += projectile.acceleration.y;
  projectile.ticks += 1;
  projectile.timeSeconds = projectile.ticks / TICKS_PER_SECOND;
  return projectile;
}

/** Advance a projectile by `ticks` steps (default 1). */
export function advanceProjectile(projectile, ticks = 1) {
  if (!Number.isInteger(ticks) || ticks < 0) {
    throw new RangeError(
      `ballistics: ticks must be a non-negative integer (got ${JSON.stringify(ticks)})`,
    );
  }
  for (let i = 0; i < ticks; i += 1) stepProjectile(projectile);
  return projectile;
}
