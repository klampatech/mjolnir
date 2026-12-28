// tests/particles.test.mjs
//
// B25 — the particle system (style-bible §5, §8).
//
// Asserts every emitter's budget band and lifetime, the wind streaks'
// alignment to the wind vector, the damage-scaled screen shake, the
// weather registry under our seven names, determinism by seed, the
// no-feedback rule, the decoration-only surface, and the hard cap.
// Criterion 12 is MANUAL — this box has no GPU; the render is not seen
// and is not claimed.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createParticleSystem,
  shakeFor,
} from "../client/render/particles.js";
import * as particlesModule from "../client/render/particles.js";
import {
  PARTICLE_BANDS,
  WEATHER_PARTICLES,
  PARTICLE_ALPHA_MAX,
} from "../art/src/particles/index.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const src = (f) => readFileSync(join(ROOT, f), "utf8");

const WIDTH = 960;
const HEIGHT = 540;

/** A deterministic seeded PRNG (mulberry32) — the test's stand-in for
 * the server-passed simulation PRNG. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function system(seed = 7) {
  return createParticleSystem({
    rng: mulberry32(seed),
    width: WIDTH,
    height: HEIGHT,
  });
}

// ------------------ 1. ambient: 40–120, screen-space ------------------
test("ambient: count inside [40,120] at every tick, positions in screen space", () => {
  const sys = system(11);
  sys.spawnAmbient();
  const [lo, hi] = PARTICLE_BANDS.ambient;
  for (let tick = 0; tick < 25; tick++) {
    const s = sys.step(1);
    assert.ok(
      s.counts.ambient >= lo && s.counts.ambient <= hi,
      `tick ${tick}: ambient count ${s.counts.ambient} outside [${lo},${hi}]`,
    );
    for (const p of s.ambient) {
      assert.ok(p.x >= 0 && p.x <= WIDTH, `ambient x ${p.x} outside screen space`);
      assert.ok(p.y >= 0 && p.y <= HEIGHT, `ambient y ${p.y} outside screen space`);
    }
  }
});

// ------------------ 2. wind: 0–60, force-scaled, vector-aligned ------
test("wind: count 0 at force 0, monotonic with force, never above 60, aligned to the wind vector", () => {
  const vector = { x: 3, y: 4 };
  const forces = [0, 1, 5, 10, 15, 20, 26, 30, 34];
  let prev = -1;
  for (const force of forces) {
    const sys = system(13);
    sys.spawnWind({ force, vector });
    const s = sys.step(1);
    const n = s.counts.wind;
    assert.ok(n <= 60, `force ${force}: wind count ${n} above 60`);
    assert.ok(n >= prev, `force ${force}: wind count ${n} below previous ${prev}`);
    prev = n;
    if (force === 0) assert.equal(n, 0, "wind count not 0 at force 0");
    if (force > 0) {
      for (const p of s.wind) {
        const cross = p.vx * vector.y - p.vy * vector.x;
        const dot = p.vx * vector.x + p.vy * vector.y;
        assert.ok(Math.abs(cross) < 1e-6, `force ${force}: streak cross ${cross} — not aligned`);
        assert.ok(dot > 0, `force ${force}: streak dot ${dot} — not aligned`);
      }
    }
  }
});

// ------------------ 3. muzzle: 12–24, 0.4 s ---------------------------
test("muzzle: 12–24 particles, all dead by 0.4 s, none past 0.5 s", () => {
  const sys = system(17);
  sys.spawnMuzzle();
  const [lo, hi] = PARTICLE_BANDS.muzzle;
  let s = sys.step(1);
  assert.ok(s.counts.muzzle >= lo && s.counts.muzzle <= hi, `muzzle count ${s.counts.muzzle}`);
  // 0.4 s = 8 ticks: every particle dead (± one tick)
  s = sys.step(7);
  assert.equal(s.counts.muzzle, 0, "muzzle particle alive at 0.4 s");
  // 0.5 s = 10 ticks: none survives
  s = sys.step(2);
  assert.equal(s.counts.muzzle, 0, "muzzle particle alive past 0.5 s");
});

// ------------------ 4. impact: 16–48, scaled by blast radius ----------
test("impact: 16–48 particles, monotonic with blast radius, floor at the smallest legal radius", () => {
  const radii = [30, 55, 80, 105, 120];
  let prev = -1;
  for (const radius of radii) {
    const sys = system(19);
    const r = sys.spawnImpact({ radius, damage: 60 });
    assert.ok(r.count >= 16 && r.count <= 48, `radius ${radius}: impact count ${r.count}`);
    assert.ok(r.count >= prev, `radius ${radius}: impact count ${r.count} below previous ${prev}`);
    prev = r.count;
  }
  // the smallest legal radius still yields the floor of 16
  const sys = system(19);
  assert.equal(sys.spawnImpact({ radius: 30, damage: 60 }).count, 16);
});

// ------------------ 5. crater: 8–16, 2 s ------------------------------
test("crater: 8–16 particles, 2 s lifetime", () => {
  const sys = system(23);
  sys.spawnCrater();
  const [lo, hi] = PARTICLE_BANDS.crater;
  let s = sys.step(1);
  assert.ok(s.counts.crater >= lo && s.counts.crater <= hi, `crater count ${s.counts.crater}`);
  // 1.95 s = 39 ticks: still alive (± one tick)
  s = sys.step(38);
  assert.ok(s.counts.crater > 0, "crater dead before 2 s");
  // 2.0 s = 40 ticks: dead
  s = sys.step(1);
  assert.equal(s.counts.crater, 0, "crater alive past 2 s");
});

// ------------------ 6. shake: damage, not radius ----------------------
test("screen shake is scaled by damage dealt, not by blast radius", () => {
  // monotonic in damage
  const damages = [10, 40, 70, 100];
  let prev = -1;
  for (const d of damages) {
    const m = shakeFor(d);
    assert.ok(m > prev, `damage ${d}: shake ${m} not above previous ${prev}`);
    prev = m;
  }
  // same damage, different radius -> the same shake
  const a = system(29);
  const b = system(29);
  const ra = a.spawnImpact({ radius: 60, damage: 100 });
  const rb = b.spawnImpact({ radius: 200, damage: 100 });
  assert.equal(ra.shake, rb.shake, "same damage, different radius produced different shake");
  // same radius, different damage -> different shake
  const c = system(29);
  const rc = c.spawnImpact({ radius: 60, damage: 120 });
  assert.notEqual(ra.shake, rc.shake, "same radius, different damage produced the same shake");
});

// ------------------ 7. weather: our seven names ----------------------
test("weather particle registry is keyed by our seven names only", () => {
  const ours = ["Beacon", "Cyclone", "Arc", "Gale", "Warden", "Nightsong", "Umbra"];
  const originals = ["Force", "Tornado", "Lightning", "Wind", "Thor", "Moon", "Eclipse"];
  const keys = Object.keys(WEATHER_PARTICLES);
  assert.deepEqual([...keys].sort(), [...ours].sort(), "weather registry keys are not exactly our names");
  for (const name of originals) {
    assert.ok(!keys.includes(name), `original weather name ${name} appears as a registry key`);
  }
  // each effect exists per event, alpha capped below the shot's glow
  for (const name of ours) {
    const sys = system(31);
    sys.spawnWeather(name);
    const s = sys.step(1);
    assert.equal(s.counts.weather, WEATHER_PARTICLES[name].count, `${name} particle count`);
    for (const p of s.weather) {
      assert.ok(p.alpha <= PARTICLE_ALPHA_MAX, `${name} alpha ${p.alpha} above cap`);
      assert.equal(p.shape, WEATHER_PARTICLES[name].shape);
    }
  }
});

// ------------------ 8. deterministic by seed --------------------------
test("deterministic by seed: same seed identical, different seeds differ, no clock/random source", () => {
  const run = (seed) => {
    const sys = system(seed);
    sys.spawnAmbient();
    sys.spawnWind({ force: 12, vector: { x: 3, y: 4 } });
    sys.spawnMuzzle();
    sys.spawnImpact({ radius: 90, damage: 80 });
    sys.spawnCrater();
    sys.spawnWeather("Arc");
    let s;
    for (let t = 0; t < 12; t++) s = sys.step(1);
    return JSON.stringify(s);
  };
  const a = run(7);
  const b = run(7);
  assert.equal(a, b, "same seed produced different particle state");
  const c = run(8);
  assert.notEqual(a, c, "different seeds produced identical particle state");
  for (const f of ["client/render/particles.js", "art/src/particles/index.js"]) {
    const s = src(f);
    assert.ok(!/Math\.random/.test(s), `${f} uses Math.random`);
    assert.ok(!/Date\.now/.test(s), `${f} uses Date.now`);
    assert.ok(!/performance\.now/.test(s), `${f} uses performance.now`);
  }
});

// ------------------ 9. no feedback into the sim -----------------------
test("a particle never feeds back: no shared/ imports, inputs deep-equal after stepping", () => {
  for (const f of ["client/render/particles.js", "art/src/particles/index.js"]) {
    const s = src(f);
    assert.ok(!/from\s+["'][^"']*shared\//.test(s), `${f} imports from shared/ — a mutator could leak in`);
  }
  const wind = { force: 12, vector: { x: 3, y: 4 } };
  const shot = { damage: 84, radius: 120 };
  const before = JSON.stringify({ wind, shot });
  const sys = system(37);
  sys.spawnWind(wind);
  sys.spawnImpact(shot);
  sys.spawnWeather("Beacon");
  for (let t = 0; t < 5; t++) sys.step(1);
  assert.equal(JSON.stringify({ wind, shot }), before, "the particle system mutated its inputs");
});

// ------------------ 10. decoration only -------------------------------
test("particles are decoration: public surface exposes no gameplay read", () => {
  assert.deepEqual(
    Object.keys(particlesModule).sort(),
    ["SHAKE_MAX", "SHAKE_PER_DAMAGE", "createParticleSystem", "shakeFor"],
    "the particle module's public surface changed",
  );
  for (const f of ["client/render/particles.js", "art/src/particles/index.js"]) {
    const s = src(f);
    for (const token of ["mobiles", "terrain", "projectile", "hp", "delay", "shield"]) {
      assert.ok(!s.includes(token), `${f} mentions ${token} — a gameplay value could leak through`);
    }
  }
});

// ------------------ 11. hard cap, not target --------------------------
test("the particle budget is a hard cap: a 10 000-particle flood stays inside the band", () => {
  const sys = system(41);
  const r = sys.spawnImpact({ radius: 120, damage: 100, burst: 10000 });
  assert.ok(r.count >= 16 && r.count <= 48, `flood count ${r.count} outside [16,48]`);
  const s = sys.step(1);
  assert.ok(s.counts.impact >= 16 && s.counts.impact <= 48, `flood live count ${s.counts.impact}`);
});