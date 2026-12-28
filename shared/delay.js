// shared/delay.js
//
// Owned by: B11 — the delay economy.
//
// delay = baseDelay + seconds * perSecond + shotCost + itemTerm
//   (spec.md §2, Prov asm, Verdict fact)
//
// The turn order is re-sorted ascending by accumulated delay, every tick,
// by a selection/exchange sort that swaps ORDER entries only, never the
// delay cells, using a strictly less-than comparison. Equal delays do not
// swap. A consumed turn writes 0xffffffff into that player's delay cell;
// the sort treats that sentinel as last.
//   (spec.md §1/§2, Prov asm, Verdict fact; unknowns.md U8 closed)
//
// itemTerm is an explicit argument, not a hidden constant: the exact
// itemTerm arithmetic (U3) and item-quantity modulation (U5) are still open,
// and the client's quantity - 3 * attribute folding is deliberately NOT
// implemented here. Drop the measured expression into the caller when U3
// closes.
//
// The local player's pending-shot preview (add ComputeTurnDelay before the
// sort, subtract after) belongs to B20's room object, not to this pure sort.
//
// The simulation is DETERMINISTIC and RENDERER-AGNOSTIC: it must stay
// importable in plain node, with no DOM, no canvas and no network. It takes a
// seeded PRNG; it never reads a clock or a random source.
// See tests/README.md, 'The layout rule'.

import { mobileByTypeId } from "./protocol.js";

const SHOTS = new Set(["S1", "S2", "SS"]);

/** The delay cell value written when a turn is consumed (spec.md §2). */
export const CONSUMED_DELAY = 0xffffffff;

/**
 * Compute a mobile's turn delay:
 *   baseDelay + seconds * perSecond + shotCost + itemTerm
 *
 * @param {number} typeId - the mobile's data-file record index (0..15)
 * @param {"S1"|"S2"|"SS"} shot - the shot type
 * @param {number} [seconds=0] - time spent on the turn, in seconds
 * @param {number} [itemTerm=0] - explicit item contribution (U3 seam)
 * @returns {number}
 */
export function delay(typeId, shot, seconds = 0, itemTerm = 0) {
  const mobile = mobileByTypeId(typeId);
  if (!SHOTS.has(shot)) {
    throw new RangeError(
      `delay: unknown shot type ${JSON.stringify(shot)} (expected S1, S2 or SS)`,
    );
  }
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    throw new RangeError(
      `delay: seconds must be a finite non-negative number (got ${JSON.stringify(seconds)})`,
    );
  }
  if (typeof itemTerm !== "number" || !Number.isFinite(itemTerm)) {
    throw new RangeError(
      `delay: itemTerm must be a finite number (got ${JSON.stringify(itemTerm)})`,
    );
  }
  return (
    mobile.baseDelay +
    seconds * mobile.perSecond +
    mobile.shotCost[shot] +
    itemTerm
  );
}

/**
 * Write the consumed-turn sentinel into a player's delay cell.
 * The cell is mutated in place, as the original does.
 *
 * @param {number[]} delays - per-player accumulated delay cells
 * @param {number} player - the player's slot index
 * @returns {number} the sentinel value written
 */
export function consumeTurn(delays, player) {
  if (!Array.isArray(delays)) {
    throw new TypeError("consumeTurn: delays must be an array");
  }
  if (!Number.isInteger(player) || player < 0 || player >= delays.length) {
    throw new RangeError(
      `consumeTurn: invalid player slot ${JSON.stringify(player)}`,
    );
  }
  delays[player] = CONSUMED_DELAY;
  return CONSUMED_DELAY;
}

function sortKey(delays, slot) {
  const value = delays[slot];
  if (value === CONSUMED_DELAY) return Number.POSITIVE_INFINITY;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new RangeError(
      `sortTurnOrder: player slot ${JSON.stringify(slot)} has a non-finite delay ${JSON.stringify(value)}`,
    );
  }
  return value;
}

/**
 * Re-sort the turn order in place, ascending by accumulated delay.
 *
 * This is the original's selection/exchange sort (SortTurnOrderByDelay):
 * it reads two ORDER entries, indexes the DELAY array with them, and swaps
 * the two ORDER entries — never the delay cells — when the inner entry's
 * delay is strictly less than the outer entry's. A tie therefore does not
 * swap. CONSUMED_DELAY (0xffffffff) sorts behind every finite delay.
 *
 * Call it every tick; the sort itself has no turn-boundary state.
 *
 * @param {number[]} order - player slot numbers, permuted in place
 * @param {number[]} delays - per-player delay cells, read only
 * @returns {number[]} the same order array, now sorted
 */
export function sortTurnOrder(order, delays) {
  if (!Array.isArray(order)) {
    throw new TypeError("sortTurnOrder: order must be an array");
  }
  if (!Array.isArray(delays)) {
    throw new TypeError("sortTurnOrder: delays must be an array");
  }
  for (let i = 0; i < order.length - 1; i += 1) {
    for (let j = i + 1; j < order.length; j += 1) {
      if (sortKey(delays, order[j]) < sortKey(delays, order[i])) {
        const tmp = order[i];
        order[i] = order[j];
        order[j] = tmp;
      }
    }
  }
  return order;
}

/** Alias using the original's recovered function name. */
export const sortTurnOrderByDelay = sortTurnOrder;
