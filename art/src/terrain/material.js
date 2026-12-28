// art/src/terrain/material.js — terrain and crater share one treatment.
//
// Style-bible §3: terrain is `near` silhouette fill with a 1–2 px rim in the
// closest player's accent on the lit side and a soft `haze` bounce along the
// top edge. Craters are cut INTO the terrain and inherit the same treatment;
// they are never a different substance.

import { resolve } from "../palette.js";

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

function makeMaterial(kind) {
  return deepFreeze({
    kind,
    fill: "fill.near",
    rim: {
      side: "lit",
      widthPx: { min: 1, max: 2 },
      tokens: {
        playerA: "accent.playerA",
        playerB: "accent.playerB",
      },
    },
    topBounce: {
      token: "fill.haze",
      alpha: { min: 0.12, max: 0.2 },
    },
  });
}

export const TERRAIN_MATERIAL = makeMaterial("terrain");
export const CRATER_MATERIAL = makeMaterial("crater");

/** Resolve the terrain rim colour for a player seat. Never swapped. */
export function terrainRimFor(player) {
  return resolve(TERRAIN_MATERIAL.rim.tokens[player]);
}

/** Resolve the crater rim colour for a player seat (same treatment). */
export function craterRimFor(player) {
  return resolve(CRATER_MATERIAL.rim.tokens[player]);
}
