// tests/wind.test.mjs
//
// B16 — the wind.
//
// Asserts the single adaptation constants block, the oscillation cycle and
// its clamp, the independent half-skipped disturbance, both perturbations on
// the same turn, the three force ranges, wind angle 90 = up, and wind in the
// same acceleration accumulator as gravity.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  WIND_CONSTANTS,
  advanceWind,
  clampWireForce,
  eventForceFromRoll,
  initialWind,
  oscillationDelta,
  rollDisturbance,
  rollEventForce,
  validateEventForce,
  validateInitialForce,
  windVector,
} from "../shared/wind.js";
import { SCALE, acceleration, q } from "../shared/ballistics.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

/** A deterministic sequence of rng values for the roll fixtures. */
function sequenceRng(values) {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

// ---------------------------------------------------------------- 1. constants block
test("the wind's numbers live in one adaptation constants block with one source comment", () => {
  assert.ok(Object.isFrozen(WIND_CONSTANTS));
  assert.equal(WIND_CONSTANTS.provenance, "adaptation");

  // One named object holds all the ranges, the cycle and the disturbance.
  assert.deepEqual({ ...WIND_CONSTANTS.initialForce }, { min: 0, max: 25 });
  assert.deepEqual({ ...WIND_CONSTANTS.eventForceRange }, { min: 0, max: 26 });
  assert.deepEqual({ ...WIND_CONSTANTS.wireForceRange }, { min: 0, max: 34 });
  assert.deepEqual([...WIND_CONSTANTS.oscillation.cycle], [-1, 0, 1, 0, 1, 0, -1, 0]);
  assert.deepEqual([...WIND_CONSTANTS.oscillation.clamp], [0, 26]);
  assert.deepEqual({ ...WIND_CONSTANTS.disturbance.forceDelta }, { min: -2, max: 1 });
  assert.deepEqual({ ...WIND_CONSTANTS.disturbance.angleDelta }, { min: -3, max: 2 });
  assert.equal(WIND_CONSTANTS.disturbance.skipChance, 0.5);

  // Exactly one comment block names the third-party remake as the source.
  const src = readFileSync(join(ROOT, "shared", "wind.js"), "utf8");
  const commentBlocks = [];
  let current = [];
  for (const line of src.split("\n")) {
    const match = /^\s*\/\/(.*)$/.exec(line);
    if (match) {
      current.push(match[1]);
    } else if (current.length) {
      commentBlocks.push(current.join("\n"));
      current = [];
    }
  }
  if (current.length) commentBlocks.push(current.join("\n"));
  const sourceBlocks = commentBlocks.filter((block) =>
    /OpenBound|third-party\s+(?:Season-2\s+)?remake/i.test(block),
  );
  assert.equal(
    sourceBlocks.length,
    1,
    `expected exactly one comment block naming the third-party remake, found ${sourceBlocks.length}`,
  );
  assert.match(sourceBlocks[0], /adaptation/i);
});

// ---------------------------------------------------------------- 2. oscillation
test("the oscillation cycle applies once per turn, repeats on turn 9, and clamps", () => {
  assert.deepEqual(
    Array.from({ length: 8 }, (_, i) => oscillationDelta(i)),
    [-1, 0, 1, 0, 1, 0, -1, 0],
  );
  assert.equal(oscillationDelta(8), -1, "the cycle repeats on the ninth turn");

  let state = { force: 13, angle: 45 };
  const deltas = [];
  for (let turn = 0; turn < 8; turn += 1) {
    const next = advanceWind(state, {
      turnIndex: turn,
      disturbance: { apply: false },
    });
    deltas.push(next.force - state.force);
    state = next;
  }
  assert.deepEqual(deltas, [-1, 0, 1, 0, 1, 0, -1, 0]);

  // Clamp: never below 0 or above 26, even driven at the edges.
  let low = { force: 0, angle: 0 };
  let high = { force: 26, angle: 0 };
  for (let turn = 0; turn < 32; turn += 1) {
    low = advanceWind(low, { turnIndex: turn, disturbance: { apply: false } });
    high = advanceWind(high, { turnIndex: turn, disturbance: { apply: false } });
    assert.ok(low.force >= 0 && low.force <= 26, `low force ${low.force}`);
    assert.ok(high.force >= 0 && high.force <= 26, `high force ${high.force}`);
  }
});

// ---------------------------------------------------------------- 3. disturbance
test("the disturbance is independent and skipped half the time", () => {
  const base = { force: 10, angle: 45 };

  // Forced skip: angle unchanged, oscillation still applies.
  const skipped = advanceWind(base, {
    turnIndex: 0,
    rng: sequenceRng([0.1]), // below skipChance 0.5 -> skip
  });
  assert.equal(skipped.appliedDisturbance, false);
  assert.equal(skipped.force, base.force + oscillationDelta(0));
  assert.equal(skipped.angle, base.angle);
  assert.equal(skipped.angleDelta, 0);

  // Forced apply: force moves within -2..+1 and angle within -3..+2.
  const applied = advanceWind(base, {
    turnIndex: 0,
    rng: sequenceRng([0.9, 0.99, 0.99]),
  });
  assert.equal(applied.appliedDisturbance, true);
  const disturbanceForce = applied.force - base.force - oscillationDelta(0);
  const disturbanceAngle = applied.angle - base.angle;
  assert.ok(disturbanceForce >= -2 && disturbanceForce <= 1, `force delta ${disturbanceForce}`);
  assert.ok(disturbanceAngle >= -3 && disturbanceAngle <= 2, `angle delta ${disturbanceAngle}`);
  assert.ok(applied.angle !== base.angle, "an applied angle disturbance changes the angle");

  const low = advanceWind(base, { turnIndex: 0, rng: sequenceRng([0.5, 0, 0]) });
  assert.equal(low.appliedDisturbance, true, "roll === skipChance applies");
  assert.equal(low.force - base.force - oscillationDelta(0), -2);
  assert.equal(low.angle - base.angle, -3);

  const high = advanceWind(base, { turnIndex: 0, rng: sequenceRng([0.99, 0.99, 0.99]) });
  assert.equal(high.force - base.force - oscillationDelta(0), 1);
  assert.equal(high.angle - base.angle, 2);

  // rollDisturbance itself returns skip/apply.
  assert.equal(rollDisturbance(() => 0.0).apply, false);
  assert.equal(rollDisturbance(() => 0.499).apply, false);
  assert.equal(rollDisturbance(() => 0.5).apply, true);
});

// ---------------------------------------------------------------- 4. both on one turn
test("both perturbations apply on the same turn when neither is skipped", () => {
  // Turn index 2 has oscillation +1. Force roll 0 -> -2, angle roll 0.99 -> +2.
  const state = { force: 10, angle: 90 };
  const next = advanceWind(state, {
    turnIndex: 2,
    rng: sequenceRng([0.9, 0, 0.99]),
  });
  assert.equal(oscillationDelta(2), 1);
  assert.equal(next.oscillationDelta, 1);
  assert.equal(next.appliedDisturbance, true);
  assert.equal(next.force, 10 + 1 - 2, "oscillation +1 and disturbance -2 net to -1");
  assert.equal(next.force, 9);
  assert.equal(next.angle, 92);

  // With the disturbance skipped, the angle is untouched; when applied, it moves.
  const skipped = advanceWind(state, {
    turnIndex: 2,
    rng: sequenceRng([0.2]),
  });
  assert.equal(skipped.angle, 90);
  assert.equal(skipped.force, 11);
  assert.equal(next.angle !== skipped.angle, true);
});

// ---------------------------------------------------------------- 5. ranges
test("initial 0..25, event re-roll 0..26 inclusive, wire accepts to 34 and clamps", () => {
  assert.equal(validateInitialForce(0), 0);
  assert.equal(validateInitialForce(25), 25);
  assert.equal(initialWind(25, 0).force, 25);
  assert.throws(() => validateInitialForce(26), RangeError);
  assert.throws(() => validateInitialForce(-1), RangeError);
  assert.throws(() => initialWind(26, 0), RangeError);

  // Event re-roll across 0..26 inclusive.
  assert.equal(eventForceFromRoll(0), 0);
  assert.equal(eventForceFromRoll(0.999999), 26);
  assert.equal(rollEventForce(() => 0), 0);
  assert.equal(rollEventForce(() => 0.999999), 26);
  assert.equal(validateEventForce(0), 0);
  assert.equal(validateEventForce(26), 26);
  assert.throws(() => validateEventForce(27), RangeError);
  for (let i = 0; i < 100; i += 1) {
    const f = rollEventForce(() => i / 100);
    assert.ok(f >= 0 && f <= 26, `event force ${f} outside 0..26`);
  }

  // Wire parameter accepts up to 34 and clamps above it.
  assert.equal(clampWireForce(0), 0);
  assert.equal(clampWireForce(34), 34);
  assert.equal(clampWireForce(35), 34);
  assert.equal(clampWireForce(100), 34);
  assert.equal(clampWireForce(-10), 0);
});

// ---------------------------------------------------------------- 6. angle convention
test("wind angle 90 degrees points straight up and angle 0 is purely horizontal", () => {
  const up = windVector({ force: 10, angle: 90 });
  assert.equal(up.x, 0, "angle 90 has no horizontal component");
  assert.ok(up.y < 0, "angle 90 points up (negative screen y)");

  const horizontal = windVector({ force: 10, angle: 0 });
  assert.equal(horizontal.y, 0, "angle 0 is purely horizontal");
  assert.ok(horizontal.x > 0, "angle 0 points along +x");

  const calm = windVector({ force: 0, angle: 90 });
  assert.deepEqual(calm, { x: 0, y: 0 });
});

// ---------------------------------------------------------------- 7. same accumulator
test("wind enters the same acceleration accumulator as gravity", () => {
  const gravity = 98;

  // Wind force 0: acceleration equals the gravity term alone.
  const gravityOnly = acceleration(gravity, 0, 90);
  assert.deepEqual(gravityOnly, { x: 0, y: q(gravity * SCALE, 100) });

  // Wind at angle 90 (straight up): the contribution appears in ay only.
  const withWind = acceleration(gravity, 10, 90);
  assert.equal(withWind.x, 0, "vertical wind has no ax component");
  assert.notEqual(withWind.y, gravityOnly.y, "vertical wind changes ay");
  assert.equal(withWind.y, q((gravity - 10) * SCALE, 100));

  // A horizontal wind (angle 0) enters ax, leaving gravity in ay.
  const sideways = acceleration(gravity, 10, 0);
  assert.notEqual(sideways.x, 0);
  assert.equal(sideways.y, gravityOnly.y);
});
