// shared/movement.js
//
// Owned by: B71 — you can move.
//
// The spec has no recovered walking rules: no stamina budget or cost is in
// the original's decoded data tables or the measured spec rows. They are
// therefore an explicit ADAPTATION (spec.md §11, Prov ours, Verdict
// adaptation): a walk step is 20 px (two terrain cells), costs 10 stamina,
// every mobile carries a 100-stamina budget, a mobile may step down or up
// at most one terrain cell (10 px) and never leaves the map.
//
// Movement costs STAMINA, never delay: these helpers mutate nothing and
// never touch the delay economy. The simulation stays deterministic and
// renderer-agnostic; no clock or random source.

import { mobileByTypeId } from "./protocol.js";

export const MOVEMENT_CONSTANTS = Object.freeze({
  provenance: "adaptation",
  stepPixels: 20,
  staminaCostPerMove: 10,
  staminaBudget: 100,
  maxClimbPixels: 10,
});

export const MOVE_DIRECTIONS = Object.freeze(["left", "right"]);

/** Validate the direction string; returns it or throws a named error. */
export function validateDirection(direction) {
  if (typeof direction !== "string" || !MOVE_DIRECTIONS.includes(direction)) {
    throw new RangeError(
      `movement: direction must be "left" or "right" (got ${JSON.stringify(direction)})`,
    );
  }
  return direction;
}

/** Signed horizontal step in pixels for a direction. */
export function moveDelta(direction) {
  validateDirection(direction);
  return direction === "left"
    ? -MOVEMENT_CONSTANTS.stepPixels
    : MOVEMENT_CONSTANTS.stepPixels;
}

/** The per-mobile stamina budget (adaptation: uniform 100, validated typeId). */
export function staminaBudgetFor(typeId) {
  mobileByTypeId(typeId);
  return MOVEMENT_CONSTANTS.staminaBudget;
}

export default MOVEMENT_CONSTANTS;
