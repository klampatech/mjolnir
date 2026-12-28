// art/src/palette.js — THE one loader for the palette.
//
// Every colour token in the game resolves through this module. The data is
// art/palette.json (a transcription of docs/style-bible.md §3, with the
// terrain and scarce-accent rules from §2/§3 attached). A colour token is
// category-qualified — `sky.mid` and `fill.mid` are different colours, which
// a flat namespace could not say.
//
// The exported token map is frozen: a caller cannot reassign a player colour.
// Player colours are fixed and never reassigned (style-bible §4).

import paletteData from "../palette.json" with { type: "json" };

/** Deep-freeze a JSON-shaped value so no caller can mutate the palette. */
function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

const tokenEntries = [];
const alphaEntries = [];

for (const [category, group] of Object.entries(paletteData)) {
  if (category === "rules") continue;
  for (const [name, spec] of Object.entries(group)) {
    const token = `${category}.${name}`;
    tokenEntries.push([token, spec.hex]);
    if (spec.alpha) alphaEntries.push([token, { ...spec.alpha }]);
  }
}

/** Every token, resolved to its hex string. Frozen. */
export const TOKENS = Object.freeze(Object.fromEntries(tokenEntries));

/** The full token list, in declaration order. Frozen. */
export const TOKEN_NAMES = Object.freeze(Object.keys(TOKENS));

/** Alpha ranges for translucent tokens (currently `fill.haze`). Frozen. */
export const ALPHA = deepFreeze(Object.fromEntries(alphaEntries));

/** The terrain rule and the scarce-accent rule, as data. Frozen. */
export const RULES = deepFreeze(paletteData.rules);

/**
 * Resolve a colour token to its hex.
 *
 * Canonical tokens are category-qualified (`accent.playerA`, `sky.mid`).
 * An unqualified name is accepted only when it is unambiguous, so
 * `resolve("playerA")` works and `resolve("mid")` throws rather than guessing
 * between `sky.mid` and `fill.mid`.
 */
export function resolve(token) {
  if (typeof token !== "string" || token.length === 0) {
    throw new TypeError(`palette token must be a non-empty string, got ${typeof token}`);
  }
  if (Object.hasOwn(TOKENS, token)) return TOKENS[token];

  if (!token.includes(".")) {
    const matches = TOKEN_NAMES.filter((name) => name.endsWith(`.${token}`));
    if (matches.length === 1) return TOKENS[matches[0]];
    if (matches.length > 1) {
      throw new Error(
        `palette token "${token}" is ambiguous; qualify it as one of: ${matches.join(", ")}`,
      );
    }
  }

  throw new Error(
    `unknown palette token "${token}"; known tokens: ${TOKEN_NAMES.join(", ")}`,
  );
}

export default Object.freeze({
  TOKENS,
  TOKEN_NAMES,
  ALPHA,
  RULES,
  resolve,
});
