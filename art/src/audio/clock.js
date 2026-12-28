// art/src/audio/clock.js — the turn-warning clock, driven by simulation ticks.
//
// Spec.md §1: the turn window is 400 ticks at 20 Hz; the time warning fires
// at exactly the 400-tick mark (not at 399). No wall-clock time is read.

export const TURN_WINDOW_TICKS = 400;

export function createTurnClock({ onWarning = null } = {}) {
  let tick = 0;
  let fired = false;

  return {
    get tick() {
      return tick;
    },
    get fired() {
      return fired;
    },
    reset() {
      tick = 0;
      fired = false;
    },
    advance(ticks = 1) {
      if (!Number.isInteger(ticks) || ticks < 0) {
        throw new RangeError("ticks must be a non-negative integer");
      }
      for (let i = 0; i < ticks; i++) {
        tick += 1;
        if (tick === TURN_WINDOW_TICKS && !fired) {
          fired = true;
          if (typeof onWarning === "function") {
            onWarning(Object.freeze({ tick, cue: "turnWarning" }));
          }
        }
      }
      return tick;
    },
  };
}
