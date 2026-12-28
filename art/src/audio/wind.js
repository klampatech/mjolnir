// art/src/audio/wind.js — the wind bed's intensity and continuous update.
//
// The wind cue's gain and playback rate are monotonic non-decreasing in the
// force over 0–26; force 0 is silent. The bed is updated every tick with a
// smoothed force, so both perturbations (the per-turn oscillation cycle and
// the force −2..+1 disturbance, skipped half the time) are audible as motion
// rather than steps.

export const WIND_FORCE_MIN = 0;
export const WIND_FORCE_MAX = 26;
export const WIND_OSCILLATION_CYCLE = Object.freeze([-1, 0, 1, 0, 1, 0, -1, 0]);

export function clampMagnitude(force) {
  if (typeof force !== "number" || !Number.isFinite(force)) {
    throw new TypeError("wind force must be a finite number");
  }
  return Math.max(WIND_FORCE_MIN, Math.min(WIND_FORCE_MAX, force));
}

/** Gain and playback rate as monotonic non-decreasing functions of force. */
export function windIntensity(strength) {
  const f = clampMagnitude(strength);
  const norm = f / WIND_FORCE_MAX;
  const gain = f === 0 ? 0 : 0.1 + 0.9 * norm;
  const playbackRate = 0.7 + 0.6 * norm;
  return Object.freeze({ force: f, gain, playbackRate });
}

function hash32(value) {
  let x = (value | 0) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

/**
 * Deterministic per-turn disturbance: force −2..+1 and angle −3..+2 degrees,
 * skipped half the time (spec.md §8.3).
 */
export function windDisturbance(turnIndex, seed = 0) {
  const h = hash32((Math.trunc(turnIndex) + 1) * 0x9e3779b1 ^ Math.trunc(seed));
  const applied = (((Math.trunc(turnIndex) + Math.trunc(seed)) & 1) === 1);
  const force = -2 + ((h >>> 1) % 4);
  const angle = -3 + ((h >>> 3) % 6);
  return Object.freeze({ applied, force, angle });
}

/** Per-tick continuous wind bed with smoothed force. */
export function createBreezeBed({ baseStrength = 0, smoothing = 0.25 } = {}) {
  if (typeof smoothing !== "number" || !(smoothing > 0 && smoothing <= 1)) {
    throw new RangeError("wind smoothing must be in (0, 1]");
  }
  let currentBase = clampMagnitude(baseStrength);
  let smoothed = currentBase;

  return {
    get baseStrength() {
      return currentBase;
    },
    get smoothedStrength() {
      return smoothed;
    },
    setBaseStrength(force) {
      currentBase = clampMagnitude(force);
    },
    /** Advance one simulation tick. Pass `disturbance` to pin a perturbation. */
    update(tick, { turnIndex = 0, seed = 0, disturbance } = {}) {
      const oscillation = WIND_OSCILLATION_CYCLE[((tick % 8) + 8) % 8];
      const dist = disturbance ?? windDisturbance(turnIndex, seed);
      const perturb = dist.applied ? dist.force : 0;
      const target = clampMagnitude(currentBase + oscillation + perturb);
      smoothed = smoothed + smoothing * (target - smoothed);
      const intensity = windIntensity(smoothed);
      return Object.freeze({
        tick,
        target,
        smoothedStrength: smoothed,
        oscillation,
        disturbance: dist,
        gain: intensity.gain,
        playbackRate: intensity.playbackRate,
      });
    },
  };
}
