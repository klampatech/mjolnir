// art/src/ui/accentBudget.js — the scarce-accent rule, enforced at runtime.
//
// Style-bible §2: at most three fully-saturated things in frame at once.
// Requesting a fourth accent while three are active is demoted to the
// neutral accent token with granted: false (never silently allowed).

import { RULES, TOKENS } from "../palette.js";

export const ACCENT_CAP = RULES.scarceAccent.maxFullySaturatedInFrame;

export function createAccentBudget(cap = ACCENT_CAP) {
  if (!Number.isInteger(cap) || cap < 0 || cap > ACCENT_CAP) {
    throw new RangeError(`accent budget cap must be an integer in [0, ${ACCENT_CAP}]`);
  }

  let nextHandle = 0;
  const active = [];

  function activeTokens() {
    return Object.freeze(active.map((entry) => entry.token));
  }

  return {
    get cap() {
      return cap;
    },
    get activeCount() {
      return active.length;
    },
    activeTokens,
    request(token, owner = null) {
      if (!Object.hasOwn(TOKENS, token)) {
        throw new Error(`unknown palette token "${token}"`);
      }
      if (!token.startsWith("accent.")) {
        return Object.freeze({
          granted: true,
          token,
          demoted: false,
          counted: false,
          handle: null,
          activeCount: active.length,
        });
      }
      if (active.length < cap) {
        const handle = ++nextHandle;
        active.push({ handle, token, owner });
        return Object.freeze({
          granted: true,
          token,
          demoted: false,
          counted: true,
          handle,
          activeCount: active.length,
        });
      }
      return Object.freeze({
        granted: false,
        token: "accent.neutral",
        requestedToken: token,
        demoted: true,
        counted: false,
        handle: null,
        activeCount: active.length,
      });
    },
    release(handle) {
      const index = active.findIndex((entry) => entry.handle === handle);
      if (index < 0) return false;
      active.splice(index, 1);
      return true;
    },
    reset() {
      active.length = 0;
    },
  };
}
