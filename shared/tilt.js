// shared/tilt.js — B102: the ground tilts the shot.
//
// The ORIGINAL's rule (reference §2.3 [BINARY]; spec.md §5, Prov: asm):
// terrain incline is folded into the native launch angle — θ = aim +
// slope, or 180 − (aim + slope) facing the other way — recomputed every
// physics tick, so it follows a walk, a crater and a fall with no special
// case (AlignMobileToTerrain, 0x0045ba50). The mock-up formula is that
// rule in screen coordinates: s = atan2(surfaceY(x+25) − surfaceY(x−25),
// 50); worldTheta = (facingRight ? aim : 180 − aim) − degrees(s).
//
// The MEASUREMENT is ours (the designer's picks, labelled adaptations):
// the surface sampled 25 units either side of x, INTERPOLATED (the tilt
// does not jump cell to cell), capped at ±0.8 rad. Radians here; degrees
// only at the one boundary where the world angle is built. The tilt is
// subtracted from the WORLD angle, never from the aim — the aim clamp and
// the true-angle band are the player's own frame and never see the ground.
//
// Pure and deterministic: heightmap + x in, tilt rad out. No clock, no
// random source, no renderer import.

import { CELL_SIZE } from "./terrain.js";
import { worldAngleFor } from "./aim.js";

/** The designer's sample distance either side (adaptation, not recovered). */
export const TILT_SAMPLE_UNITS = 25;
/** The designer's cap (adaptation, not recovered). */
export const TILT_CAP_RAD = 0.8;

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

/** The interpolated surface Y (screen px, y down) at an arbitrary x. */
function surfaceYAtPx(heights, px) {
  const col = px / CELL_SIZE;
  const c0 = Math.max(0, Math.min(heights.length - 1, Math.floor(col)));
  const c1 = Math.max(0, Math.min(heights.length - 1, c0 + 1));
  const frac = clamp01(col - c0);
  const h = heights[c0] + (heights[c1] - heights[c0]) * frac;
  return h * CELL_SIZE;
}

/**
 * The ground tilt at x, radians: the surface 25 units either side,
 * interpolated, capped to ±0.8. Screen coords (y down): ground rising
 * toward +x makes the tilt negative.
 */
export function groundTiltRadians(heights, x) {
  const yLeft = surfaceYAtPx(heights, x - TILT_SAMPLE_UNITS);
  const yRight = surfaceYAtPx(heights, x + TILT_SAMPLE_UNITS);
  const s = Math.atan2(yRight - yLeft, 2 * TILT_SAMPLE_UNITS);
  return Math.max(-TILT_CAP_RAD, Math.min(TILT_CAP_RAD, s));
}

/**
 * The world angle of a shot on tilted ground: the B101 mapping minus the
 * tilt in degrees. Uphill toward the facing raises it, downhill lowers
 * it, both facings; it may leave 0..180 (sinDeg takes any degree). The
 * AIM (clamp, band, quantiser) never sees this.
 */
export function worldThetaWithTilt(aim, facingRight, tiltRad) {
  return worldAngleFor(aim, facingRight) - (tiltRad * 180) / Math.PI;
}

/** Rotate a muzzle offset by the tilt (screen coords, y down). */
export function rotateOffset(dx, dy, rad) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

/**
 * The launch a tilted mobile makes: the world angle carries the tilt and
 * the upright muzzle offset is rotated by the same tilt before the anchor
 * is added (the shell leaves the tilted barrel, not the hull). Server and
 * client both call this with the same heightmap and mobile anchor, so the
 * launch point and angle are the same numbers on both ends of the wire.
 */
export function tiltedLaunch({
  anchor,
  muzzle,
  aim,
  facingRight,
  tiltRad,
}) {
  const off = rotateOffset(
    muzzle.x - anchor.x,
    muzzle.y - anchor.y,
    tiltRad,
  );
  return {
    launch: { x: anchor.x + off.x, y: anchor.y + off.y },
    worldTheta: worldThetaWithTilt(aim, facingRight, tiltRad),
    tiltRad,
  };
}
