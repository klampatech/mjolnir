// shared/turn.js
//
// Owned by: B20 — the pure parts of the room and turn loop.
//
// The turn window is 400 ticks = 20 s at 20 Hz (spec.md §1, asm/fact). A time
// warning fires exactly at tick 400 (asm/fact). The client raises a notice
// 10 turns before the limit (asm/fact); the limit itself is our match limit
// (28, matching B15's sudden-death turn limit, labelled ours).
//
// The turn order is re-sorted by accumulated delay EVERY TICK via B11's
// sortTurnOrder: order entries only, strict <, equal delays keep order. The
// local-player pending-shot PREVIEW (spec.md §1, U8 closed) adds the pending
// delay before sorting and removes it after, and only when the room object
// exists and two guarded flags are set.
//
// unknowns.md U6 is CLOSED (asm/fact): the timeout pass writes the consumed
// sentinel 0xffffffff into the retiring head's delay cell (sorts last) and
// adds no delay penalty. This module implements the window and the warning;
// Room.expireTurn()/GameServer.tick() apply that pass.
//
// The simulation is DETERMINISTIC and RENDERER-AGNOSTIC: it must stay
// importable in plain node, with no DOM, no canvas and no network. It takes a
// seeded PRNG; it never reads a clock or a random source.
// See tests/README.md, 'The layout rule'.

import { MAX_DELAY_CELL, sortTurnOrder } from "./delay.js";

export const TICK_HZ = 20;
export const TICKS_PER_SECOND = TICK_HZ;
export const TURN_WINDOW_TICKS = 400;
export const TURN_WINDOW_SECONDS = TURN_WINDOW_TICKS / TICK_HZ;
export const TURN_NOTICE_TURNS = 10;
/** Our match turn limit; matches DAMAGE_CONSTANTS.suddenDeath.turnLimit. */
export const MATCH_TURN_LIMIT = 28;

/** Duration of the turn window in seconds. */
export function turnWindowSeconds(ticks = TURN_WINDOW_TICKS) {
  if (!Number.isInteger(ticks) || ticks < 0) {
    throw new RangeError(
      `turn: ticks must be a non-negative integer (got ${JSON.stringify(ticks)})`,
    );
  }
  return ticks / TICK_HZ;
}

/** Does the time warning fire on this tick? Exactly tick 400. */
export function isTimeWarningTick(tick) {
  if (!Number.isInteger(tick) || tick < 0) {
    throw new RangeError(
      `turn: tick must be a non-negative integer (got ${JSON.stringify(tick)})`,
    );
  }
  return tick === TURN_WINDOW_TICKS;
}

/** Turns remaining from a server-owned turn counter. */
export function turnsRemaining(turnNumber, limit = MATCH_TURN_LIMIT) {
  if (!Number.isInteger(turnNumber) || turnNumber < 0) {
    throw new RangeError(
      `turn: turnNumber must be a non-negative integer (got ${JSON.stringify(turnNumber)})`,
    );
  }
  return limit - turnNumber;
}

/**
 * The client's "turns remaining" notice: raised exactly when the turn
 * counter reaches the limit minus 10, and not at limit minus 9.
 */
export function isTurnsRemainingNotice(turnNumber, limit = MATCH_TURN_LIMIT) {
  turnsRemaining(turnNumber, limit);
  return turnNumber === limit - TURN_NOTICE_TURNS;
}

/**
 * Re-sort the turn order with the local-player pending-shot preview:
 * add the pending delay to the local player's delay cell, sort, then remove
 * it — and only when the room exists and BOTH guarded flags are set.
 * The caller's delay array is left with its original values.
 */
export function sortTurnOrderWithPreview(order, delays, options = {}) {
  const {
    roomExists = false,
    guardA = false,
    guardB = false,
    localSlot = -1,
    pendingDelay = 0,
  } = options;

  const preview =
    roomExists &&
    guardA === true &&
    guardB === true &&
    Number.isInteger(localSlot) &&
    localSlot >= 0 &&
    localSlot < delays.length &&
    typeof pendingDelay === "number" &&
    Number.isFinite(pendingDelay);

  if (!preview) {
    return sortTurnOrder(order, delays);
  }

  const original = delays[localSlot];
  // The preview is still a delay cell: keep it a non-negative integer below
  // 2^32 so a provisional subtraction cannot underflow or wrap (B44).
  delays[localSlot] = Math.max(
    0,
    Math.min(MAX_DELAY_CELL, Math.trunc(original + pendingDelay)),
  );
  try {
    return sortTurnOrder(order, delays);
  } finally {
    delays[localSlot] = original;
  }
}

/**
 * One turn-loop tick: re-sort the order (with the guarded preview if
 * enabled) and return the sort. The tick budget/warning lives in Room.tick().
 */
export function tickTurnOrder(order, delays, previewOptions = {}) {
  return sortTurnOrderWithPreview(order, delays, previewOptions);
}
