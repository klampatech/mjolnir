// client/render/parallax.js
//
// Owned by B24 — the five parallax layers (style-bible §4). B104 adds the
// layer geometry (1760×720, 240 px left offset), the per-layer bake roles
// (far 1/3, middle static 1/2, front 1/3), the backlight haze behind the
// terrain and the front frame's fade rule.
//
// Parallax is DECORATION, NEVER INFORMATION (B24 criterion 3). The layer
// stack takes the camera offset and the palette and nothing else — no
// terrain grid, no mobile positions, no projectile positions, and no
// import from `shared/` that carries game state. The vector elements are
// B04's static art; the camera offset only shifts WHERE each layer is
// drawn, never what it contains. Layer 3 is the playfield: terrain,
// mobiles and projectiles live there (the only layer with crisp edges)
// and are drawn by canvas2d's pass 3 — this module only asserts the
// playfield's slot (scroll 1.00×, index 3).
//
// Style-bible §4's two hard rules:
//   - the fight happens on layer 3;
//   - layer 4 may occlude, but never a mobile in flight — any foreground
//     element that would cross the playfield fades to 25 % alpha while a
//     shot is high or near the sides, or the Warden is firing.

import { LAYER_BY_INDEX } from "../../art/src/parallax/index.js";
import {
  LAYER_WIDTH,
  LAYER_HEIGHT,
  LAYER_LEFT_OFFSET,
  WORLD_WIDTH,
  WORLD_HEIGHT,
  BAKE_DIVISORS,
  BAKE_DIMENSIONS,
  BAKE_ROLE_BY_INDEX,
} from "./bake.js";

export {
  LAYER_WIDTH,
  LAYER_HEIGHT,
  LAYER_LEFT_OFFSET,
  WORLD_WIDTH,
  WORLD_HEIGHT,
  BAKE_DIVISORS,
  BAKE_DIMENSIONS,
};

/** The five scroll factors, back to front (style-bible §4's table). B139:
 * the front frame moves to the mockup's 1.45 so the depth separation is
 * exactly the mockup's (p = f => -cam * 90 * f). */
export const SCROLL_FACTORS = Object.freeze([0.0, 0.15, 0.4, 1.0, 1.45]);
export const LAYER_COUNT = SCROLL_FACTORS.length; // exactly five
export const PLAYFIELD_INDEX = 3;
export const NEAR_INDEX = 4;

/** Style-bible §4: a foreground element fades to 25 % alpha while a
 * projectile is in the air, so layer 4 can never hide a mobile in flight. */
export const NEAR_FADE_ALPHA = 0.25;

/** B104: the front frame fades to 25 % while a shot is high (above the
 * frame's mid-height), near the sides (x < 180 or x > 1100), or the Warden
 * is firing; otherwise it is fully opaque. */
export const FRONT_FRAME_MID_HEIGHT = WORLD_HEIGHT / 2; // 360
export const FRONT_FRAME_NEAR_LEFT = 180;
export const FRONT_FRAME_NEAR_RIGHT = 1100;

/** Four haze bands, between every pair of layers, stronger toward the
 * back (style-bible §4): opacities non-increasing 0–1 → 3–4. */
/** B139: the mockup's pointer-driven camera (20-level-scenes-reference.js
 * `c.onpointermove` / `frame`):
 *
 *   aim = pointerX / 640 - 1 || .01
 *   cam += ((aim || (still ? 0 : Math.sin(t * .25) * .6)) - cam) * .05
 *   p(f) = -cam * 90 * f
 *
 * The camera is render decoration: its offset only shifts WHERE a layer is
 * drawn, never what it contains (style-bible §4, B24 criterion 3). */
export const CAMERA_PAN_PX = 90;
export const CAMERA_EASE = 0.05;
export const CAMERA_IDLE_AMPLITUDE = 0.6;
export const CAMERA_IDLE_RATE = 0.25;
export const CAMERA_POINTER_CENTER_EPSILON = 0.01;

/** The mockup's pointer-to-aim mapping: design x 0..1280 → -1..1, with the
 * centre (0) nudged to 0.01 so a centre pointer is never mistaken for the
 * no-pointer idle drift. */
export function pointerAimFor(pointerX, width = WORLD_WIDTH) {
  const aim = pointerX / (width / 2) - 1;
  return aim || CAMERA_POINTER_CENTER_EPSILON;
}

/** The next aim the camera eases toward: the pointer's aim when one is
 * present, otherwise the mockup's slow idle drift (zero under Reduce
 * motion, which stops the camera drift). */
export function cameraTargetAim({ pointerAim = 0, time = 0, reduceMotion = false } = {}) {
  if (pointerAim) return pointerAim;
  if (reduceMotion) return 0;
  return Math.sin(time * CAMERA_IDLE_RATE) * CAMERA_IDLE_AMPLITUDE;
}

/** One frame of the mockup's 0.05 camera lerp. */
export function stepCamera(cam, targetAim) {
  return cam + (targetAim - cam) * CAMERA_EASE;
}

/** The camera's x offset in the game's world pixels: p(1) = -cam * 90.
 * buildLayerStack multiplies this by each layer's own scroll factor, so
 * every layer lands on the mockup's p(f) = -cam * 90 * f. */
export function cameraOffsetForCam(cam) {
  return Object.freeze({ x: -cam * CAMERA_PAN_PX, y: 0 });
}

/** B141: the haze must not stack over the sky. Every one of the five layers
 * is a full-frame decoration stacked over the sky, so the only "gap" a band
 * has is the terrain side of the shared horizon anchor (y 340): each band is
 * clipped to { y0: 340, y1: 720 }, the span between its pair's horizon anchor
 * and the frame's bottom. The sky — everything above y 340 — is washed by NO
 * band (the bead's rule is "at most one"; zero satisfies it with room), and
 * the mockup's single wash, the sun-coloured backlight haze (B104), is the
 * only wash the sky carries. The bands still sit between every pair of
 * layers (style-bible §4) and still tint the terrain stack behind them. */
export const HAZE_GAP_Y0 = 340; // the horizon / backlight-haze anchor (B104)
export const HAZE_GAP_Y1 = WORLD_HEIGHT; // 720 — the frame's bottom

export const HAZE_BANDS = Object.freeze([
  Object.freeze({ between: Object.freeze([0, 1]), opacity: 0.2, gap: Object.freeze({ y0: HAZE_GAP_Y0, y1: HAZE_GAP_Y1 }) }),
  Object.freeze({ between: Object.freeze([1, 2]), opacity: 0.16, gap: Object.freeze({ y0: HAZE_GAP_Y0, y1: HAZE_GAP_Y1 }) }),
  Object.freeze({ between: Object.freeze([2, 3]), opacity: 0.12, gap: Object.freeze({ y0: HAZE_GAP_Y0, y1: HAZE_GAP_Y1 }) }),
  Object.freeze({ between: Object.freeze([3, 4]), opacity: 0.08, gap: Object.freeze({ y0: HAZE_GAP_Y0, y1: HAZE_GAP_Y1 }) }),
]);

/** B104: the backlight haze behind the terrain — a vertical gradient in the
 * theme's sun colour from y 340 to y 620, alpha 0 → 0.28 (Glacier 0.13),
 * drawn between the middle layer (2) and the playfield (3). */
export const BACKLIGHT_HAZE = Object.freeze({
  role: "backlight-haze",
  between: Object.freeze([2, 3]),
  y0: 340,
  y1: 620,
  bottom: WORLD_HEIGHT,
  maxAlpha: 0.28,
  glacierThemeId: "glacier",
  glacierMaxAlpha: 0.13,
});

/** The backlight haze for one level theme: the theme's own sun colour and
 * its alpha ceiling (Glacier is the pale-sky exception at 0.13). */
export function backlightHazeFor(theme) {
  const themeId = theme && typeof theme.id === "string" ? theme.id : null;
  const color = theme && typeof theme.sun === "string" ? theme.sun : null;
  const maxAlpha =
    themeId === BACKLIGHT_HAZE.glacierThemeId
      ? BACKLIGHT_HAZE.glacierMaxAlpha
      : BACKLIGHT_HAZE.maxAlpha;
  return Object.freeze({
    role: BACKLIGHT_HAZE.role,
    between: BACKLIGHT_HAZE.between,
    theme: themeId,
    color,
    y0: BACKLIGHT_HAZE.y0,
    y1: BACKLIGHT_HAZE.y1,
    path: `M0 ${BACKLIGHT_HAZE.y0} H${WORLD_WIDTH} V${BACKLIGHT_HAZE.bottom} H0 Z`,
    stops: Object.freeze([
      Object.freeze({ offset: 0, alpha: 0 }),
      Object.freeze({ offset: 1, alpha: maxAlpha }),
    ]),
    maxAlpha,
  });
}

/** B104: the ground's rim line constants — the theme's shadow colour,
 * 2 px wide, alpha 0.4, along the heightmap's surface. */
export const GROUND_RIM = Object.freeze({
  sceneRole: "ground-rim",
  width: 2,
  alpha: 0.4,
});

/**
 * Build the five-layer stack. Inputs: the camera offset, the palette and
 * (B90) the level theme the match's map names — nothing else. Layer 3
 * (the playfield) carries no decorative elements; its gameplay content is
 * drawn by canvas2d's pass 3. Layers 0/1/2/4 take their static vector
 * elements from B04's art, and canvas2d paints their sky/sun/hills/shadow
 * from the theme. B104: every decorative layer is non-solid and carries
 * the 1760×720 layer geometry; far/middle/front carry their bake role.
 */
export function buildLayerStack({ camera, palette, theme = null }) {
  const geometry = Object.freeze({
    width: LAYER_WIDTH,
    height: LAYER_HEIGHT,
    leftOffset: LAYER_LEFT_OFFSET,
    worldWidth: WORLD_WIDTH,
    worldHeight: WORLD_HEIGHT,
  });
  const layers = SCROLL_FACTORS.map((scroll, index) => {
    const art = LAYER_BY_INDEX[index];
    const offset = [camera.x * scroll, camera.y * scroll];
    if (index === PLAYFIELD_INDEX) {
      return Object.freeze({
        index,
        scroll,
        role: "playfield",
        gameplay: true,
        solid: false,
        elements: Object.freeze([]),
        geometry,
        bake: null,
        offset,
      });
    }
    const bakeRole = BAKE_ROLE_BY_INDEX[index] ?? null;
    return Object.freeze({
      index,
      scroll,
      role: art.role,
      gameplay: false,
      solid: false,
      elements: art.elements,
      geometry,
      bake: bakeRole
        ? Object.freeze({
            role: bakeRole,
            divisor: BAKE_DIVISORS[bakeRole],
            width: BAKE_DIMENSIONS[bakeRole].width,
            height: BAKE_DIMENSIONS[bakeRole].height,
          })
        : null,
      offset,
    });
  });
  return Object.freeze({ camera, palette, theme, layers, haze: HAZE_BANDS, geometry });
}

/** Whether the front frame fades for this frame (B104): a shot is high
 * (above the frame's mid-height), near the sides (x < 180 or x > 1100), or
 * the Warden is firing. */
export function frontFrameShouldFade({ projectiles = [], wardenFiring = false } = {}) {
  if (wardenFiring) return true;
  if (!Array.isArray(projectiles)) return false;
  return projectiles.some((p) => {
    const x = Number.isFinite(p?.x) ? p.x : 0;
    const y = Number.isFinite(p?.y) ? p.y : 0;
    return (
      y < FRONT_FRAME_MID_HEIGHT ||
      x < FRONT_FRAME_NEAR_LEFT ||
      x > FRONT_FRAME_NEAR_RIGHT
    );
  });
}

/** Layer 4's alpha: 0.25 while a shot is high or near the sides, or the
 * Warden is firing; 1.0 otherwise. The legacy `projectileInFlight` flag
 * keeps the B24 single-flag contract: true → 0.25, false → 1.0. */
export function nearLayerAlpha({ projectileInFlight, projectiles, wardenFiring = false } = {}) {
  if (wardenFiring) return NEAR_FADE_ALPHA;
  if (Array.isArray(projectiles)) {
    return frontFrameShouldFade({ projectiles, wardenFiring }) ? NEAR_FADE_ALPHA : 1.0;
  }
  return projectileInFlight ? NEAR_FADE_ALPHA : 1.0;
}
