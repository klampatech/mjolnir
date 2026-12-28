// art/src/particles/index.js
//
// Owned by B25 — the particle effect definitions (style-bible §5).
//
// Pure data: every emitter's budget and lifetime, the sprite shapes and
// the alpha cap, and the weather registry keyed by OUR seven names
// (legal-stance.md §4.4). No hex literals, no rasters, no original
// effect names — the renderer (client/render/particles.js) consumes
// this and resolves alphas at draw time.
//
// The bright end is capped below the shot's own glow: style-bible §5 —
// the shot carries its own light and stays the brightest thing on a
// dark screen — so no particle may out-shine the shot it trails.
// PARTICLE_ALPHA_MAX is that cap.

/** Emitter budgets (style-bible §5): [min, max] particle counts. */
export const PARTICLE_BANDS = Object.freeze({
  ambient: Object.freeze([40, 120]), // drifting motes, screen-space
  wind: Object.freeze([0, 60]), // streaks, scaled by force
  muzzle: Object.freeze([12, 24]), // spark cone + puff, 0.4 s
  impact: Object.freeze([16, 48]), // debris + dust ring, by blast radius
  crater: Object.freeze([8, 16]), // slow plume, 2 s
});

/** Emitter lifetimes in seconds (style-bible §5). */
export const LIFETIMES = Object.freeze({
  muzzle: 0.4,
  crater: 2.0,
});

/** The bright end: no particle is drawn above this alpha — the shot's
 * own light stays the brightest thing on screen (style-bible §5). */
export const PARTICLE_ALPHA_MAX = 0.85;

/**
 * The weather registry, per event, keyed by OUR names (legal-stance
 * §4.4). The original names (Force, Tornado, Lightning, Wind, Thor,
 * Moon, Eclipse) never appear as keys — the scan in
 * tests/particles.test.mjs holds that line.
 *
 * Each entry: `shape` (the sprite id the renderer draws), `alpha`
 * (capped at PARTICLE_ALPHA_MAX at draw time), `count` (particles per
 * event) and `lifetime` (seconds).
 */
export const WEATHER_PARTICLES = Object.freeze({
  Beacon: Object.freeze({ shape: "beam-shimmer", alpha: 0.6, count: 6, lifetime: 0.5 }),
  Cyclone: Object.freeze({ shape: "debris", alpha: 0.7, count: 10, lifetime: 0.8 }),
  Arc: Object.freeze({ shape: "flash", alpha: 0.85, count: 1, lifetime: 0.3 }),
  Gale: Object.freeze({ shape: "gust", alpha: 0.5, count: 6, lifetime: 0.5 }),
  Warden: Object.freeze({ shape: "satellite-glint", alpha: 0.6, count: 4, lifetime: 0.5 }),
  Nightsong: Object.freeze({ shape: "heal-mote", alpha: 0.6, count: 6, lifetime: 0.5 }),
  Umbra: Object.freeze({ shape: "veil", alpha: 0.5, count: 6, lifetime: 0.5 }),
});

export const WEATHER_PARTICLE_NAMES = Object.freeze(
  Object.keys(WEATHER_PARTICLES),
);

export default WEATHER_PARTICLES;