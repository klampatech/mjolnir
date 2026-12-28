// tests/aim.test.mjs
//
// B12 — aiming: the clamp and the true-angle band.
//
// All 48 mobile x shot band pairs are asserted against tables/mobiles.json,
// the true band inside the clamp 48/48, no false-angle penalty where the two
// bands are equal, the two rear-facing mobiles pinned by typeId, the 3-degree
// quantiser pinned by value, and aim validation before a shot.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  AIM_CLAMPS,
  FALSE_ANGLE_MULTIPLIER_HOOK,
  PENALTY_FALSE_ANGLE,
  PENALTY_NONE,
  REAR_FACING_TYPE_IDS,
  SHOTS,
  TRUE_ANGLE_BANDS,
  falseAngleMultiplier,
  getAimClamp,
  getTrueAngleBand,
  hasNoFalseAnglePenalty,
  isFalseAngle,
  isRearFacing,
  penaltyFor,
  quantiseAngle,
  quantizeAngle,
  resolveAim,
  validateAim,
} from "../shared/aim.js";
import { mobiles } from "../shared/data.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const TABLES = join(ROOT, "docs", "thors-hammer-1to1", "tables");
const diskMobiles = JSON.parse(
  readFileSync(join(TABLES, "mobiles.json"), "utf8"),
).mobiles;

const COMBOS = [];
for (const mobile of diskMobiles) {
  for (const shot of SHOTS) COMBOS.push({ mobile, shot });
}

// ---------------------------------------------------------------- 1. 48 bands
test("all 48 aim clamps and true-angle bands are present and equal the table", () => {
  assert.equal(COMBOS.length, 48);
  assert.equal(AIM_CLAMPS.length, 48, "expected exactly 48 aim clamps");
  assert.equal(TRUE_ANGLE_BANDS.length, 48, "expected exactly 48 true bands");

  const keys = new Set();
  for (const mobile of diskMobiles) {
    for (const shot of SHOTS) {
      const key = `${mobile.typeId}:${shot}`;
      keys.add(key);
      const clamp = getAimClamp(mobile.typeId, shot);
      const band = getTrueAngleBand(mobile.typeId, shot);
      assert.deepEqual(
        { min: clamp.min, max: clamp.max },
        mobile.aim[shot],
        `typeId ${mobile.typeId} ${shot}: clamp differs from the table`,
      );
      assert.deepEqual(
        { min: band.min, max: band.max },
        mobile.trueAngle[shot],
        `typeId ${mobile.typeId} ${shot}: true band differs from the table`,
      );
      assert.deepEqual(
        getAimClamp(mobile.typeId, shot),
        mobile.aim[shot],
      );
      assert.deepEqual(
        getTrueAngleBand(mobile.typeId, shot),
        mobile.trueAngle[shot],
      );
    }
  }
  assert.equal(keys.size, 48);

  // The exported enumerable lists match the table entries too.
  for (const row of AIM_CLAMPS) {
    const table = diskMobiles.find((m) => m.typeId === row.typeId);
    assert.deepEqual(
      { min: row.min, max: row.max },
      table.aim[row.shot],
      `AIM_CLAMPS ${row.typeId}:${row.shot}`,
    );
  }
  for (const row of TRUE_ANGLE_BANDS) {
    const table = diskMobiles.find((m) => m.typeId === row.typeId);
    assert.deepEqual(
      { min: row.min, max: row.max },
      table.trueAngle[row.shot],
      `TRUE_ANGLE_BANDS ${row.typeId}:${row.shot}`,
    );
  }
});

// ---------------------------------------------------------------- 2. band inside clamp
test("the true band lies inside the clamp on all 48 combinations", () => {
  for (const { mobile, shot } of COMBOS) {
    const clamp = getAimClamp(mobile.typeId, shot);
    const band = getTrueAngleBand(mobile.typeId, shot);
    assert.ok(
      clamp.min <= band.min,
      `typeId ${mobile.typeId} ${shot}: clamp.min ${clamp.min} > band.min ${band.min}`,
    );
    assert.ok(
      band.max <= clamp.max,
      `typeId ${mobile.typeId} ${shot}: band.max ${band.max} > clamp.max ${clamp.max}`,
    );
  }
  // No combination is excluded: 16 x 3 = 48, each with both bands.
  assert.equal(AIM_CLAMPS.length * TRUE_ANGLE_BANDS.length, 48 * 48);
  for (const typeId of diskMobiles.map((m) => m.typeId)) {
    for (const shot of SHOTS) {
      assert.ok(getAimClamp(typeId, shot), `missing clamp for ${typeId} ${shot}`);
      assert.ok(getTrueAngleBand(typeId, shot), `missing true band for ${typeId} ${shot}`);
    }
  }
});

// ---------------------------------------------------------------- 3. no penalty when equal
test("where band equals clamp the penalty is exactly 'none'; narrower bands define one", () => {
  let equalCount = 0;
  let narrowerCount = 0;
  for (const { mobile, shot } of COMBOS) {
    const clamp = getAimClamp(mobile.typeId, shot);
    const band = getTrueAngleBand(mobile.typeId, shot);
    const equal = clamp.min === band.min && clamp.max === band.max;
    assert.equal(hasNoFalseAnglePenalty(mobile.typeId, shot), equal);

    if (equal) {
      equalCount += 1;
      // The exported penalty is exactly "none".
      assert.equal(
        falseAngleMultiplier(mobile.typeId, shot),
        "none",
        `typeId ${mobile.typeId} ${shot}: equal bands must have multiplier "none"`,
      );
      assert.equal(falseAngleMultiplier(mobile.typeId, shot), PENALTY_NONE);
      assert.equal(PENALTY_NONE, "none");

      // An in-band shot and an out-of-clamp shot are treated identically.
      const inBand = penaltyFor(mobile.typeId, shot, band.min);
      const outOfClamp = penaltyFor(mobile.typeId, shot, -45);
      assert.equal(inBand, "none");
      assert.equal(outOfClamp, "none");
      assert.equal(inBand, outOfClamp);
      assert.equal(isFalseAngle(mobile.typeId, shot, band.min), false);
      assert.equal(isFalseAngle(mobile.typeId, shot, -45), false);
      assert.equal(penaltyFor(mobile.typeId, shot, 270), "none");
    } else {
      narrowerCount += 1;
      // A penalty is defined: the multiplier hook is not "none" and carries
      // the labelled B15/ours hook; an angle in the clamp but outside the
      // true band is false.
      const hook = falseAngleMultiplier(mobile.typeId, shot);
      assert.notEqual(hook, "none");
      assert.equal(hook, FALSE_ANGLE_MULTIPLIER_HOOK);
      assert.equal(hook.kind, PENALTY_FALSE_ANGLE);
      assert.equal(hook.provenance, "ours");
      assert.equal(hook.owner, "B15");

      // Pick an in-clamp angle that is outside the true band.
      const falseAngle =
        clamp.min < band.min ? clamp.min : clamp.max;
      assert.ok(
        falseAngle < band.min || falseAngle > band.max,
        `typeId ${mobile.typeId} ${shot}: no in-clamp angle outside the true band`,
      );
      assert.equal(isFalseAngle(mobile.typeId, shot, falseAngle), true);
      assert.equal(penaltyFor(mobile.typeId, shot, falseAngle), PENALTY_FALSE_ANGLE);

      // An in-band angle is not penalised.
      const trueAngle = band.min;
      assert.equal(isFalseAngle(mobile.typeId, shot, trueAngle), false);
      assert.equal(penaltyFor(mobile.typeId, shot, trueAngle), "none");
    }
  }
  assert.ok(equalCount > 0, "expected some band == clamp combinations");
  assert.ok(narrowerCount > 0, "expected some narrower-band combinations");
});

// ---------------------------------------------------------------- 4. rear-facing
test("Antipode (2) and Backdraft (15) are rear-facing with 130-170 on all shots", () => {
  assert.deepEqual([...REAR_FACING_TYPE_IDS], [2, 15]);
  const rearNames = REAR_FACING_TYPE_IDS.map(
    (id) => mobiles.find((m) => m.typeId === id).ourName,
  );
  assert.deepEqual(rearNames, ["Antipode", "Backdraft"]);

  // The 130-170 rear-facing band is the aim clamp on all three shots; the
  // true-angle band comes from the table (Antipode's S1/S2 are narrower:
  // 135-165, so those two shots do carry a false-angle penalty).
  const table = (id) => diskMobiles.find((m) => m.typeId === id);
  for (const id of [2, 15]) {
    assert.equal(isRearFacing(id), true);
    for (const shot of SHOTS) {
      const clamp = getAimClamp(id, shot);
      const band = getTrueAngleBand(id, shot);
      assert.equal(clamp.min, 130, `typeId ${id} ${shot} clamp.min`);
      assert.equal(clamp.max, 170, `typeId ${id} ${shot} clamp.max`);
      assert.deepEqual(
        { min: band.min, max: band.max },
        table(id).trueAngle[shot],
        `typeId ${id} ${shot} true band differs from the table`,
      );
    }
  }
  assert.deepEqual(
    SHOTS.map((shot) => ({ ...getTrueAngleBand(2, shot) })),
    [
      { min: 135, max: 165 },
      { min: 135, max: 165 },
      { min: 130, max: 170 },
    ],
  );
  for (const shot of SHOTS) {
    assert.deepEqual({ ...getTrueAngleBand(15, shot) }, { min: 130, max: 170 });
  }
  for (const shot of SHOTS) {
    assert.deepEqual({ ...getAimClamp(2, shot) }, { min: 130, max: 170 });
    assert.deepEqual({ ...getAimClamp(15, shot) }, { min: 130, max: 170 });
  }

  // rearFacing is set on exactly those two.
  const flagged = diskMobiles.filter((m) => m.rearFacing).map((m) => m.typeId);
  assert.deepEqual(flagged.sort((a, b) => a - b), [2, 15]);
  for (const mobile of diskMobiles) {
    if (![2, 15].includes(mobile.typeId)) {
      assert.equal(isRearFacing(mobile.typeId), false);
    }
  }

  // No other mobile carries a band outside 0..180 (and the bands are ordered).
  for (const { mobile, shot } of COMBOS) {
    const clamp = getAimClamp(mobile.typeId, shot);
    const band = getTrueAngleBand(mobile.typeId, shot);
    for (const b of [clamp, band]) {
      assert.ok(b.min >= 0 && b.max <= 180, `typeId ${mobile.typeId} ${shot} out of 0..180`);
      assert.ok(b.min <= b.max, `typeId ${mobile.typeId} ${shot} band reversed`);
    }
  }
});

// ---------------------------------------------------------------- 5. quantiser
test("the native angle LUT quantiser returns multiples of 3 and pins the values", () => {
  assert.equal(quantizeAngle, quantiseAngle);
  for (let angle = 0; angle <= 179; angle += 1) {
    const q = quantiseAngle(angle);
    assert.ok(Number.isInteger(q), `quantised ${angle} is not an integer`);
    assert.equal(q % 3, 0, `quantised ${angle} = ${q} is not a multiple of 3`);
  }
  assert.equal(quantiseAngle(0), 0);
  assert.equal(quantiseAngle(2), 3);
  assert.equal(quantiseAngle(44), 45);
  assert.equal(quantiseAngle(46), 45);
  assert.equal(quantiseAngle(45), 45);
});

// ---------------------------------------------------------------- 6. aim validation
test("aim is an integer 0..180 checked against the clamp before firing", () => {
  // typeId 0, S1: clamp 10..55, true band 25..40.
  const mobile = diskMobiles.find((m) => m.typeId === 0);
  assert.deepEqual(mobile.aim.S1, { min: 10, max: 55 });
  assert.deepEqual(mobile.trueAngle.S1, { min: 25, max: 40 });

  // Out-of-range (non-integer, <0, >180, outside the clamp) is rejected.
  assert.throws(() => validateAim(0, "S1", -1), RangeError);
  assert.throws(() => validateAim(0, "S1", 181), RangeError);
  assert.throws(() => validateAim(0, "S1", 9), RangeError); // outside clamp
  assert.throws(() => validateAim(0, "S1", 56), RangeError); // outside clamp
  assert.throws(() => validateAim(0, "S1", 25.5), RangeError); // not an integer
  assert.throws(() => validateAim(0, "S1", "30"), RangeError);
  assert.throws(() => resolveAim(0, "S1", 9), RangeError);

  // In-clamp but out-of-true is accepted, with the penalty applied.
  const penalised = resolveAim(0, "S1", 10);
  assert.equal(penalised.angle, 10);
  assert.ok(Number.isInteger(penalised.angle));
  assert.equal(validateAim(0, "S1", 10), 10);
  assert.equal(penalised.falseAngle, true);
  assert.equal(penalised.penalty, "false-angle");

  // In-clamp and in-true is accepted with no penalty; the shot value is an integer.
  const trueShot = resolveAim(0, "S1", 30);
  assert.equal(trueShot.angle, 30);
  assert.ok(Number.isInteger(trueShot.angle));
  assert.equal(trueShot.falseAngle, false);
  assert.equal(trueShot.penalty, "none");

  // A mobile whose band equals its clamp accepts every in-clamp integer with
  // no penalty (typeId 1, S1: 15..50 for both).
  assert.deepEqual(
    { clamp: getAimClamp(1, "S1"), band: getTrueAngleBand(1, "S1") },
    { clamp: { min: 15, max: 50 }, band: { min: 15, max: 50 } },
  );
  const clean = resolveAim(1, "S1", 15);
  assert.equal(clean.angle, 15);
  assert.equal(clean.penalty, "none");
  assert.equal(clean.falseAngle, false);
});
