// client/render/lighting.js
//
// Owned by B24 — the key light with a weak fill (style-bible §5).
//
// "One dominant key light per map, from the sun's position, plus a weak
// fill from the opposite side. Shadows fall consistently." (style-bible
// §5). The key is the dominant light (intensity 1.0); the fill is
// strictly weaker (0.35 < 1.0) — a fill, not a second key (B24
// criterion 6). Every shadow direction is derived from the key light's
// vector ALONE (one source of truth), so changing the sun moves every
// shadow together and a map can look like three different times of day
// without redrawing the terrain (B24 criterion 7).
//
// Pure: no clock, no random, no game state. `weather` (a mask) is
// carried so canvas2d can re-light the key's colour when the weather
// changes (overcast, storm, eclipse) without a redraw.

import { resolve } from "../../art/src/palette.js";

/** The key is the dominant light; the fill is strictly weaker. */
export const KEY_INTENSITY = 1.0;
export const FILL_INTENSITY = 0.35;

/** The key light's colour: warm neutral in clear weather, cool under
 * active weather (overcast, storm, eclipse). THE RIM CARRIES THE LIGHT,
 * NEVER A SEAT COLOUR (style-bible §3.3). Both resolve from the palette —
 * the scene keeps one colour home (B58). */
export const KEY_COLOR_CLEAR = resolve("accent.neutral");
export const KEY_COLOR_WEATHERED = resolve("scene.weatheredLight");

/** True when the weather mask/name means the scene is re-lit (overcast,
 * storm, eclipse). The renderer receives the protocol weather mask as a
 * number (0 = clear); plain names are accepted for callers/tests. */
export function isWeatherActive(weather) {
  if (typeof weather === "string") {
    const name = weather.trim().toLowerCase();
    return name !== "" && name !== "clear" && name !== "none";
  }
  return Boolean(weather);
}

/** The key light's colour for a weather state. */
export function keyColorFor(weather = 0) {
  return isWeatherActive(weather) ? KEY_COLOR_WEATHERED : KEY_COLOR_CLEAR;
}

/** The scene anchor the key light points at: the world's centre
 * (1280×720 — the fixed playfield of shared/terrain.js). */
const ANCHOR = Object.freeze([640, 360]);
/** Default sun: where the art layer's sun sits (layer0). */
const DEFAULT_SUN = Object.freeze({ x: 880, y: 500 });

function normalize(v) {
  const m = Math.hypot(v[0], v[1]);
  return m === 0 ? [0, -1] : [v[0] / m, v[1] / m];
}

/**
 * The light model: one dominant key from the sun's position, one weaker
 * fill from the opposite side. The key vector points from the sun toward
 * the scene anchor; the fill vector is its negation (the opposite side).
 */
export function createLighting({ sun = DEFAULT_SUN, weather = 0 } = {}) {
  const keyVector = normalize([ANCHOR[0] - sun.x, ANCHOR[1] - sun.y]);
  const side = keyVector[0] >= 0 ? "right" : "left";
  return Object.freeze({
    key: Object.freeze({
      vector: keyVector,
      intensity: KEY_INTENSITY,
      color: keyColorFor(weather),
    }),
    fill: Object.freeze({
      vector: [-keyVector[0], -keyVector[1]],
      intensity: FILL_INTENSITY,
    }),
    side,
    weather,
  });
}

/** Shadow direction: derived from the key light's vector alone — the one
 * source of truth. Changing the sun moves every shadow together. */
export function shadowVectorFor(keyLight) {
  return keyLight.vector;
}