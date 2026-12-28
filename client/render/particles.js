// client/render/particles.js
//
// Owned by B25 — the particle system (style-bible §5, §8).
//
// Decoration only, and it stays that way: the engine reads an explicit
// effect frame — wind force + vector, the active weather effect, the
// shot's damage and blast radius, and the seeded PRNG — and never reads
// game state back, never imports shared/, and never writes to its
// inputs (style-bible §8: "the art never feeds back into the rules").
// Every random draw comes from the passed-in PRNG — the engine owns no
// random source and reads no clock.
//
// Screen shake is scaled by DAMAGE DEALT, not by blast radius (style-
// bible §5): `shakeFor(damage)` takes the damage and nothing else, so
// two hits with the same damage shake the same whatever the radius, and
// a bigger hit shakes harder.

import {
  PARTICLE_BANDS,
  LIFETIMES,
  WEATHER_PARTICLES,
  PARTICLE_ALPHA_MAX,
} from "../../art/src/particles/index.js";

/** The sim clock: 20 ticks per second (B13/B20). */
const TICKS_PER_SECOND = 20;

/** Screen shake (style-bible §5): scaled by damage dealt. */
export const SHAKE_MAX = 12; // px, at the cap
export const SHAKE_PER_DAMAGE = 0.1; // strictly increasing below the cap

/** The shake magnitude for a hit of `damage` — damage only; the blast
 * radius is deliberately not an input (style-bible §5). */
export function shakeFor(damage) {
  return Math.min(SHAKE_MAX, damage * SHAKE_PER_DAMAGE);
}

function band(name) {
  const b = PARTICLE_BANDS[name];
  if (!b) throw new RangeError(`particles: unknown emitter "${name}"`);
  return b;
}

function clampToBand(name, n) {
  const [lo, hi] = band(name);
  return Math.max(lo, Math.min(n, hi));
}

function lifeTicks(seconds) {
  return Math.round(seconds * TICKS_PER_SECOND);
}

/**
 * Create the particle engine. `rng` is the simulation's seeded PRNG (a
 * function returning [0, 1)) — the server passes it in (PLAN.md §2);
 * the engine owns no random source of its own. `width`/`height` are
 * the canvas extents the ambient layer drifts within — screen space,
 * so the ambient layer is independent of the camera.
 */
export function createParticleSystem({ rng, width, height }) {
  if (typeof rng !== "function") {
    throw new TypeError("particles: rng must be a function (the seeded PRNG)");
  }
  if (!(width > 0) || !(height > 0)) {
    throw new RangeError("particles: width/height must be positive");
  }

  const pools = {
    ambient: [],
    wind: [],
    muzzle: [],
    impact: [],
    crater: [],
    weather: [],
  };

  // --- ambient: screen-space motes, persistent, never decays ---------
  // The band has a FLOOR (style-bible §5: 40–120) — an ambient layer
  // that decays to zero reads as a bug, so the pool is seeded once and
  // persists; motes drift and wrap at the screen edges.
  function spawnAmbient() {
    const [lo, hi] = band("ambient");
    const n = lo + Math.floor(rng() * (hi - lo + 1)); // [40, 120]
    pools.ambient = Array.from({ length: n }, () => ({
      x: rng() * width,
      y: rng() * height,
      vx: (rng() - 0.5) * 6, // px/s — a slow drift, not a flicker
      vy: (rng() - 0.5) * 6,
      ageTicks: 0,
      lifeTicks: Infinity, // persistent: the floor never decays
    }));
  }

  // --- wind: streaks along the wind vector ---------------------------
  // The count scales with the force (0 at force 0, never above 60);
  // every streak's velocity is ALIGNED to the wind vector — the vector
  // is what the player is reading (style-bible §5).
  function spawnWind({ force, vector }) {
    const [lo, hi] = band("wind");
    const n = Math.max(lo, Math.min(Math.floor(force * 2), hi));
    const len = Math.hypot(vector.x, vector.y);
    const dirX = len > 0 ? vector.x / len : 0;
    const dirY = len > 0 ? vector.y / len : 0;
    const speed = 40 + force * 2; // px/s along the vector
    pools.wind = Array.from({ length: n }, () => ({
      x: rng() * width,
      y: rng() * height,
      vx: dirX * speed,
      vy: dirY * speed,
      ageTicks: 0,
      lifeTicks: Infinity,
    }));
  }

  // --- muzzle: a short cone of sparks + a puff, 0.4 s -----------------
  function spawnMuzzle() {
    const [lo, hi] = band("muzzle");
    const n = lo + Math.floor(rng() * (hi - lo + 1)); // [12, 24]
    const life = lifeTicks(LIFETIMES.muzzle); // 8 ticks = 0.4 s
    pools.muzzle = Array.from({ length: n }, () => ({
      x: rng() * 8,
      y: rng() * 8,
      vx: (rng() - 0.5) * 60,
      vy: -(40 + rng() * 40), // sparks cone up-and-out, the puff follows
      ageTicks: 0,
      lifeTicks: life,
    }));
  }

  // --- impact: debris + dust ring, scaled by blast radius -------------
  // The legal radius domain is [30, 120] (120 is the sim's blast
  // constant); the count maps it onto [16, 48] — the smallest legal
  // radius still yields the floor of 16, a larger radius yields more.
  // A burst request is clamped to the band, so the budget is a hard cap
  // a pathological spawn cannot exceed (criterion 11).
  const IMPACT_RADIUS_MIN = 30;
  const IMPACT_RADIUS_MAX = 120;
  function impactCount(radius) {
    const [lo, hi] = band("impact");
    const t = Math.max(
      0,
      Math.min(1, (radius - IMPACT_RADIUS_MIN) / (IMPACT_RADIUS_MAX - IMPACT_RADIUS_MIN)),
    );
    return lo + Math.floor(t * (hi - lo)); // [16, 48]
  }
  function spawnImpact({ radius, damage, burst }) {
    const n =
      burst === undefined
        ? impactCount(radius)
        : clampToBand("impact", burst);
    pools.impact = Array.from({ length: n }, () => ({
      x: rng() * 10,
      y: rng() * 10,
      vx: (rng() - 0.5) * 80,
      vy: (rng() - 0.5) * 80,
      ageTicks: 0,
      lifeTicks: Infinity, // debris persists until the next impact
    }));
    return { count: n, shake: shakeFor(damage) };
  }

  // --- crater: a slow, long-lived plume, 2 s --------------------------
  function spawnCrater() {
    const [lo, hi] = band("crater");
    const n = lo + Math.floor(rng() * (hi - lo + 1)); // [8, 16]
    const life = lifeTicks(LIFETIMES.crater); // 40 ticks = 2.0 s
    pools.crater = Array.from({ length: n }, () => ({
      x: rng() * 6,
      y: rng() * 6,
      vx: (rng() - 0.5) * 8,
      vy: -(6 + rng() * 6), // slow rise
      ageTicks: 0,
      lifeTicks: life,
    }));
  }

  // --- weather: per event, our seven names ----------------------------
  function spawnWeather(name) {
    const effect = WEATHER_PARTICLES[name];
    if (!effect) {
      throw new RangeError(`particles: unknown weather effect "${name}"`);
    }
    pools.weather = Array.from({ length: effect.count }, () => ({
      x: rng() * width,
      y: rng() * height,
      vx: (rng() - 0.5) * 20,
      vy: (rng() - 0.5) * 20,
      ageTicks: 0,
      lifeTicks: lifeTicks(effect.lifetime),
      alpha: Math.min(effect.alpha, PARTICLE_ALPHA_MAX),
      shape: effect.shape,
    }));
  }

  // --- step: age, reap, snapshot ------------------------------------
  // Inputs are read, never mutated: the engine copies what it needs and
  // writes nothing back (style-bible §8). Lifetimes are integer ticks,
  // so "dead by 0.4 s ± one tick" is exact arithmetic, not float luck.
  function step(ticks = 1) {
    const dt = ticks / TICKS_PER_SECOND;
    for (const name of Object.keys(pools)) {
      for (const p of pools[name]) {
        p.ageTicks += ticks;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (name === "ambient") {
          // screen space: wrap at the edges so motes stay on screen
          p.x = ((p.x % width) + width) % width;
          p.y = ((p.y % height) + height) % height;
        }
      }
      pools[name] = pools[name].filter((p) => p.ageTicks < p.lifeTicks);
    }
    return snapshot();
  }

  function snapshot() {
    const out = {};
    for (const name of Object.keys(pools)) {
      out[name] = pools[name].map((p) => ({ ...p }));
    }
    out.counts = Object.fromEntries(
      Object.keys(pools).map((name) => [name, pools[name].length]),
    );
    return out;
  }

  return {
    spawnAmbient,
    spawnWind,
    spawnMuzzle,
    spawnImpact,
    spawnCrater,
    spawnWeather,
    step,
    snapshot,
  };
}