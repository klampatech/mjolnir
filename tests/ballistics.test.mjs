// tests/ballistics.test.mjs
//
// B13 — the ballistics.
//
// Asserts the 20 Hz / 0.05 s step, 8-bit fixed point with truncation toward
// zero, the launch and acceleration expressions verbatim, wind in the same
// acceleration as gravity (wind angle 90 = up), per-mobile gravity/forceMax,
// the native power formula, the LUT shapes and errors, and determinism.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  ANGLE_LUT,
  FRACTIONAL_BITS,
  MOBILE_PHYSICS,
  SCALE,
  SINE_LUT,
  STEP,
  STEP_SECONDS,
  TICKS_PER_SECOND,
  acceleration,
  advanceProjectile,
  createProjectile,
  forceMaxFor,
  fromFixed,
  gravityFor,
  launchVelocity,
  nativePower,
  q,
  sinDeg,
  toFixed,
} from "../shared/ballistics.js";
import { mobiles } from "../shared/data.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const TABLES = join(ROOT, "docs", "thors-hammer-1to1", "tables");
const diskMobiles = JSON.parse(
  readFileSync(join(TABLES, "mobiles.json"), "utf8"),
).mobiles;

// ---------------------------------------------------------------- 1. 20 Hz
test("the simulation ticks at 20 Hz with a 0.05 s step", () => {
  assert.equal(STEP_SECONDS, 0.05);
  assert.equal(STEP, 0.05);
  assert.equal(TICKS_PER_SECOND, 20);
  assert.equal(0.05 * 20, 1);

  const projectile = createProjectile({
    typeId: 0,
    theta: 45,
    power: 100,
    wind: { force: 0, angle: 0 },
  });
  assert.equal(projectile.ticks, 0);
  assert.equal(projectile.timeSeconds, 0);
  advanceProjectile(projectile, 20);
  assert.equal(projectile.ticks, 20);
  assert.equal(projectile.timeSeconds, 1, "20 steps must advance exactly one second");
});

// ---------------------------------------------------------------- 2. fixed point
test("fixed point uses 8 fractional bits with truncation toward zero and integer state", () => {
  assert.equal(FRACTIONAL_BITS, 8);
  assert.equal(SCALE, 256);
  assert.equal(toFixed(1.0), 256);
  assert.equal(toFixed(0.5), 128);
  assert.equal(toFixed(-0.5), -128);
  assert.equal(fromFixed(256), 1);
  assert.equal(fromFixed(128), 0.5);

  // A half-way case truncates toward zero (not round).
  assert.equal(q(5, 2), 2);
  assert.equal(q(-5, 2), -2);
  assert.equal(q(1, 2), 0);
  assert.equal(q(-1, 2), 0);
  assert.equal(toFixed(0.5 / 256), 0);
  assert.equal(toFixed(-1.5 / 256), -1);
  assert.equal(toFixed(3 / 512), 1);

  // Launch velocity, acceleration and integrated state are integers on scale.
  const projectile = createProjectile({
    typeId: 0,
    theta: 45,
    power: 100,
    position: { x: 100.25, y: 200.75 },
    wind: { force: 12, angle: 30 },
  });
  for (const pair of [
    projectile.position,
    projectile.velocity,
    projectile.acceleration,
  ]) {
    assert.ok(Number.isInteger(pair.x), `x=${pair.x} is not an integer`);
    assert.ok(Number.isInteger(pair.y), `y=${pair.y} is not an integer`);
  }
  advanceProjectile(projectile, 30);
  for (const pair of [
    projectile.position,
    projectile.velocity,
    projectile.acceleration,
  ]) {
    assert.ok(Number.isInteger(pair.x), `after steps x=${pair.x} is not an integer`);
    assert.ok(Number.isInteger(pair.y), `after steps y=${pair.y} is not an integer`);
  }
});

// ---------------------------------------------------------------- 3. launch
test("launch velocity equals vx = q(sin(theta+90)*P << 8, 10), vy = -q(sin(theta)*P << 8, 10)", () => {
  const expected = (theta, power) => {
    const vy = q(
      Math.trunc(Math.sin((theta * Math.PI) / 180) * power) * SCALE,
      10,
    );
    return {
      x: q(Math.trunc(Math.sin(((theta + 90) * Math.PI) / 180) * power) * SCALE, 10),
      y: vy === 0 ? 0 : -vy,
    };
  };

  const fixtures = [
    [0, 100],
    [45, 100],
    [90, 100],
    [30, 250],
    [135, 460],
    [60, 1],
    [180, 250],
  ];
  for (const [theta, power] of fixtures) {
    const got = launchVelocity(theta, power);
    const want = expected(theta, power);
    assert.deepEqual(got, want, `theta=${theta}, power=${power}`);
    assert.ok(Number.isInteger(got.x));
    assert.ok(Number.isInteger(got.y));
  }

  // theta = 90 is a vertical launch: no horizontal component, upward (negative y).
  const vertical = launchVelocity(90, 100);
  assert.equal(vertical.x, 0);
  assert.ok(vertical.y < 0);

  // theta = 0 is a horizontal launch: no vertical component, forward (positive x).
  const horizontal = launchVelocity(0, 100);
  assert.equal(horizontal.y, 0);
  assert.ok(horizontal.x > 0);
});

// ---------------------------------------------------------------- 4. acceleration
test("acceleration equals the original expressions with wind in the gravity accumulator", () => {
  const expected = (gravity, windForce, windAngle) => ({
    x: q(
      Math.trunc(windForce * Math.sin(((windAngle + 90) * Math.PI) / 180)) * SCALE,
      100,
    ),
    y: q(
      (gravity - Math.trunc(windForce * Math.sin((windAngle * Math.PI) / 180))) * SCALE,
      100,
    ),
  });

  for (const [gravity, force, angle] of [
    [98, 0, 0],
    [98, 10, 90],
    [90, 25, 30],
    [94, 7, 180],
    [97, 3, 90],
  ]) {
    assert.deepEqual(
      acceleration(gravity, force, angle),
      expected(gravity, force, angle),
      `gravity=${gravity}, wind=${force}@${angle}`,
    );
  }

  // With wind force 0 the acceleration is exactly the gravity term.
  assert.deepEqual(acceleration(98, 0, 0), { x: 0, y: q(98 * SCALE, 100) });
  assert.equal(acceleration(98, 0, 0).x, 0);
  assert.equal(acceleration(98, 0, 0).y, q(98 * SCALE, 100));

  // Wind angle 90 degrees means straight up: the wind contributes to ay only.
  const still = acceleration(98, 10, 90);
  assert.equal(still.x, 0, "wind at 90 degrees must not contribute to ax");
  assert.equal(still.y, q((98 - 10) * SCALE, 100));
  assert.notEqual(still.y, acceleration(98, 0, 90).y);

  // Wind at 0 degrees is horizontal: it contributes to ax and not ay.
  const sideways = acceleration(98, 10, 0);
  assert.notEqual(sideways.x, 0);
  assert.equal(sideways.y, q(98 * SCALE, 100));

  // The two terms are in ONE expression, not two competing forces.
  const src = readFileSync(join(ROOT, "shared", "ballistics.js"), "utf8");
  assert.match(
    src,
    /q\(\(gravity - Math\.trunc\(windForce \* sinDeg\(windAngle\)\)\) \* SCALE, 100\)/,
    "ay must compute gravity and wind in one expression",
  );
});

// ---------------------------------------------------------------- 5. per mobile
test("gravity and forceMax are per mobile and match the table", () => {
  assert.equal(MOBILE_PHYSICS.length, 16);
  const gravities = [];
  const forces = [];
  for (const mobile of diskMobiles) {
    const row = MOBILE_PHYSICS.find((p) => p.typeId === mobile.typeId);
    assert.ok(row, `MOBILE_PHYSICS missing typeId ${mobile.typeId}`);
    assert.equal(row.gravity, mobile.gravity, `typeId ${mobile.typeId} gravity`);
    assert.equal(row.forceMax, mobile.forceMax, `typeId ${mobile.typeId} forceMax`);
    assert.equal(gravityFor(mobile.typeId), mobile.gravity);
    assert.equal(forceMaxFor(mobile.typeId), mobile.forceMax);
    assert.equal(row.ourName, mobiles.find((m) => m.typeId === mobile.typeId).ourName);
    gravities.push(mobile.gravity);
    forces.push(mobile.forceMax);
  }
  assert.ok(Math.min(...gravities) >= 90 && Math.max(...gravities) <= 98);
  assert.ok(Math.min(...forces) >= 35 && Math.max(...forces) <= 50);
  assert.ok(Math.min(...gravities) < Math.max(...gravities));
  assert.ok(Math.min(...forces) < Math.max(...forces));

  // Two mobiles with different gravity produce different acceleration.
  const a = acceleration(gravityFor(1), 0, 0); // Mage: gravity 90
  const b = acceleration(gravityFor(0), 0, 0); // Armor: gravity 98
  assert.equal(gravityFor(1), 90);
  assert.equal(gravityFor(0), 98);
  assert.notDeepEqual(a, b);
});

// ---------------------------------------------------------------- 6. power
test("power follows P = clamp(int(clamp(percent,0,100) * forceMax / 10), 1, 10*forceMax)", () => {
  for (const mobile of diskMobiles) {
    const forceMax = mobile.forceMax;
    assert.equal(nativePower(0, forceMax), 1, `typeId ${mobile.typeId} percent 0`);
    assert.equal(nativePower(-25, forceMax), 1, `typeId ${mobile.typeId} percent <0`);
    assert.equal(nativePower(100, forceMax), 10 * forceMax);
    assert.equal(nativePower(150, forceMax), 10 * forceMax);
    assert.equal(
      nativePower(50, forceMax),
      Math.trunc((50 * forceMax) / 10),
      `typeId ${mobile.typeId} percent 50`,
    );
    assert.equal(
      nativePower(67.5, forceMax),
      Math.min(
        10 * forceMax,
        Math.max(1, Math.trunc((Math.min(100, Math.max(0, 67.5)) * forceMax) / 10)),
      ),
    );
    assert.ok(Number.isInteger(nativePower(50, forceMax)));
  }
});

// ---------------------------------------------------------------- 7. LUTs
test("sine LUT has 360 entries under 0.001 error; angle LUT has 65 536 int16 entries", () => {
  assert.equal(SINE_LUT.length, 360);
  let worst = 0;
  for (let degrees = 0; degrees < 360; degrees += 1) {
    const err = Math.abs(
      SINE_LUT[degrees] - Math.sin((degrees * Math.PI) / 180),
    );
    if (err > worst) worst = err;
  }
  assert.ok(worst < 0.001, `sine LUT worst error ${worst} is not under 0.001`);
  assert.equal(sinDeg(90), SINE_LUT[90]);
  assert.equal(sinDeg(450), SINE_LUT[90]);

  assert.equal(ANGLE_LUT.length, 65536);
  for (let i = 0; i < ANGLE_LUT.length; i += 1) {
    const value = ANGLE_LUT[i];
    assert.ok(Number.isInteger(value), `angle LUT[${i}] is not an integer`);
    assert.ok(
      value >= -32768 && value <= 32767,
      `angle LUT[${i}] = ${value} is outside int16`,
    );
  }
});

// ---------------------------------------------------------------- 8. determinism
test("ballistics is deterministic: no clock/random source and same inputs give same state", () => {
  const src = readFileSync(join(ROOT, "shared", "ballistics.js"), "utf8");
  assert.ok(!/Date\s*\.\s*now\s*\(/.test(src), "ballistics.js must not call Date.now()");
  assert.ok(!/Math\s*\.\s*random\s*\(/.test(src), "ballistics.js must not call Math.random()");
  assert.ok(!/\bDate\s*\.\s*now\b/.test(src), "ballistics.js must not reference Date.now");
  assert.ok(!/\bMath\s*\.\s*random\b/.test(src), "ballistics.js must not reference Math.random");

  const options = {
    typeId: 3,
    theta: 47,
    power: 123,
    position: { x: 12.5, y: 240.25 },
    wind: { force: 8, angle: 120 },
  };
  const a = createProjectile(options);
  const b = createProjectile(options);
  advanceProjectile(a, 75);
  advanceProjectile(b, 75);
  assert.deepEqual(a, b);
  assert.equal(a.ticks, 75);
  assert.equal(a.timeSeconds, 75 / 20);
  assert.deepEqual(launchVelocity(47, 123), launchVelocity(47, 123));
  assert.deepEqual(acceleration(98, 8, 120), acceleration(98, 8, 120));
});
