// shared/aim.js
//
// Owned by: B12 — aiming: the clamp and the true-angle band.
//
// Every mobile x shot has two recovered bands (tables/mobiles.json, U4 CLOSED):
//   - the aim clamp: the angles the mobile may be aimed at;
//   - the true-angle band: the slice of the clamp that hits true.
// The true band lies inside the clamp on all 48 combinations, and where the
// two are equal there is NO false-angle penalty — not a smaller one, none.
// Two mobiles are rear-facing and aim 130..170 on all three shots:
// Antipode (typeId 2) and Backdraft (typeId 15).
//
// The false-angle penalty is exposed as a predicate plus a multiplier hook.
// The numeric multiplier is deliberately left undefined here — it belongs to
// B15 (unknowns.md U1) and is labelled `ours`. This module ships the band and
// the hook, not an invented constant.
//
// The 3-degree angle quantiser is an adaptation from the faithful port
// (`3 * int((raw + 1) / 3)`, weather.json ballistics.angleQuantisation); it
// operates on the velocity angle and does not constrain the UI, which still
// presents integer degrees.
//
// The simulation is DETERMINISTIC and RENDERER-AGNOSTIC: it must stay
// importable in plain node, with no DOM, no canvas and no network. It takes a
// seeded PRNG; it never reads a clock or a random source.
// See tests/README.md, 'The layout rule'.

import { mobiles } from "./data.js";
import { mobileByTypeId } from "./protocol.js";

export const SHOTS = Object.freeze(["S1", "S2", "SS"]);

/** The exact "no false-angle penalty" answer (band === clamp). */
export const PENALTY_NONE = "none";

/** The label for a defined false-angle penalty (angle outside the true band). */
export const PENALTY_FALSE_ANGLE = "false-angle";

/**
 * The multiplier hook's answer when the band is narrower than the clamp.
 * The numeric multiplier is B15's (unknowns.md U1, labelled ours).
 */
export const FALSE_ANGLE_MULTIPLIER_HOOK = Object.freeze({
  kind: PENALTY_FALSE_ANGLE,
  multiplier: null,
  provenance: "ours",
  owner: "B15",
});

function resolveMobile(mobile) {
  if (typeof mobile === "number") return mobileByTypeId(mobile);
  if (mobile && typeof mobile === "object" && Number.isInteger(mobile.typeId)) {
    // Always resolve through the loaded table so a forged row cannot change
    // the recovered bands.
    return mobileByTypeId(mobile.typeId);
  }
  throw new TypeError(
    "aim: mobile must be a typeId or a mobile row with an integer typeId",
  );
}

function assertShot(shot) {
  if (!SHOTS.includes(shot)) {
    throw new RangeError(
      `aim: unknown shot type ${JSON.stringify(shot)} (expected S1, S2 or SS)`,
    );
  }
}

/** The aim clamp { min, max } for a mobile x shot. */
export function getAimClamp(mobile, shot) {
  const row = resolveMobile(mobile);
  assertShot(shot);
  return row.aim[shot];
}

/** The true-angle band { min, max } for a mobile x shot. */
export function getTrueAngleBand(mobile, shot) {
  const row = resolveMobile(mobile);
  assertShot(shot);
  return row.trueAngle[shot];
}

/** All 48 aim clamps, in mobile x shot order. */
export const AIM_CLAMPS = Object.freeze(
  mobiles.flatMap((row) =>
    SHOTS.map((shot) =>
      Object.freeze({
        typeId: row.typeId,
        shot,
        min: row.aim[shot].min,
        max: row.aim[shot].max,
      }),
    ),
  ),
);

/** All 48 true-angle bands, in mobile x shot order. */
export const TRUE_ANGLE_BANDS = Object.freeze(
  mobiles.flatMap((row) =>
    SHOTS.map((shot) =>
      Object.freeze({
        typeId: row.typeId,
        shot,
        min: row.trueAngle[shot].min,
        max: row.trueAngle[shot].max,
      }),
    ),
  ),
);

/** The two rear-facing mobiles, derived from the table (2 and 15). */
export const REAR_FACING_TYPE_IDS = Object.freeze(
  mobiles.filter((row) => row.rearFacing).map((row) => row.typeId),
);

/** Whether the mobile is rear-facing (aims backwards, 130..170). */
export function isRearFacing(mobile) {
  return resolveMobile(mobile).rearFacing;
}

/** Whether the true-angle band equals the aim clamp for this mobile x shot. */
export function hasNoFalseAnglePenalty(mobile, shot) {
  const clamp = getAimClamp(mobile, shot);
  const band = getTrueAngleBand(mobile, shot);
  return band.min === clamp.min && band.max === clamp.max;
}

/**
 * Is this angle outside the true-angle band?
 *
 * When the band equals the clamp there is no false-angle penalty at all, so
 * every angle — in-band or out-of-clamp — is treated identically (false).
 * Otherwise an angle outside the true band is a false angle.
 */
export function isFalseAngle(mobile, shot, angle) {
  if (hasNoFalseAnglePenalty(mobile, shot)) return false;
  const band = getTrueAngleBand(mobile, shot);
  return angle < band.min || angle > band.max;
}

/** The penalty label for an angle: "none" or "false-angle". */
export function penaltyFor(mobile, shot, angle) {
  return isFalseAngle(mobile, shot, angle) ? PENALTY_FALSE_ANGLE : PENALTY_NONE;
}

/**
 * The multiplier hook: "none" when the band equals the clamp; otherwise a
 * labelled hook whose numeric multiplier is B15's, not invented here.
 */
export function falseAngleMultiplier(mobile, shot) {
  if (hasNoFalseAnglePenalty(mobile, shot)) return PENALTY_NONE;
  return FALSE_ANGLE_MULTIPLIER_HOOK;
}

/**
 * Validate an aim angle the game accepts:
 * an integer in 0..180 and inside the mobile's clamp for this shot.
 * Returns the integer angle; throws RangeError otherwise.
 */
export function validateAim(mobile, shot, angle) {
  const row = resolveMobile(mobile);
  assertShot(shot);
  if (!Number.isInteger(angle)) {
    throw new RangeError(
      `aim: angle must be an integer (got ${JSON.stringify(angle)})`,
    );
  }
  if (angle < 0 || angle > 180) {
    throw new RangeError(`aim: angle ${angle} is outside 0..180`);
  }
  const clamp = row.aim[shot];
  if (angle < clamp.min || angle > clamp.max) {
    throw new RangeError(
      `aim: angle ${angle} is outside the ${shot} clamp ${clamp.min}..${clamp.max} for typeId ${row.typeId}`,
    );
  }
  return angle;
}

/**
 * Validate an aim and hand it to the shot, with its false-angle penalty
 * applied as a label/predicate (no numeric multiplier yet — B15 owns it).
 */
export function resolveAim(mobile, shot, angle) {
  const row = resolveMobile(mobile);
  const accepted = validateAim(row, shot, angle);
  const penalty = penaltyFor(row, shot, accepted);
  return Object.freeze({
    typeId: row.typeId,
    shot,
    angle: accepted,
    falseAngle: penalty !== PENALTY_NONE,
    penalty,
  });
}

/**
 * B101 — the world angle of a shot, from the aim and the facing.
 *
 * The aim a player sends is in the player's own frame: 0° is straight
 * ahead along the mobile's facing, 90° is straight up, 180° is straight
 * back. The ballistics read the world frame: 0° flies +x (right), 90° up,
 * 180° flies −x (left). This is the ONE place the two frames are mapped:
 *   worldAngleFor(aim, facingRight) = facingRight ? aim : 180 - aim
 *
 * The aim clamp, the true-angle band and the 3° quantiser apply to the
 * aim, never to the world angle. The renderer draws the barrel in the
 * player's own frame and the server launches with this world angle.
 */
export function worldAngleFor(aim, facingRight) {
  if (typeof aim !== "number" || !Number.isFinite(aim)) {
    throw new TypeError(
      `aim: worldAngleFor expects a finite aim angle (got ${JSON.stringify(aim)})`,
    );
  }
  return facingRight ? aim : 180 - aim;
}

/**
 * The native angle LUT quantiser (adaptation, faithful port):
 *   3 * int((raw + 1) / 3)
 * Pinned: 0->0, 2->3, 44->45, 46->45, 45->45.
 */
export function quantiseAngle(angle) {
  if (typeof angle !== "number" || !Number.isFinite(angle)) {
    throw new TypeError(
      `aim: quantiseAngle expects a finite number (got ${JSON.stringify(angle)})`,
    );
  }
  return 3 * Math.trunc((angle + 1) / 3);
}

/** American-spelling alias for the quantiser. */
export const quantizeAngle = quantiseAngle;
