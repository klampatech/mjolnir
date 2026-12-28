// art/src/terrain/generator.js — our own deterministic terrain generator.
//
// Every map layout is redrawn from scratch from a seed and our parameters
// (legal-stance §4.3). No external data and no Math.random: the same seed
// and parameters always produce the exact same profile, byte for byte.

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Generate a terrain profile from a seed and parameters.
 * @returns {{ samples: [number, number][], path: string }}
 */
export function generateTerrain(seed, params) {
  const {
    width = 1280,
    height = 720,
    points = 33,
    baseY = 520,
    amplitude = 80,
    frequency = 3,
    roughness = 18,
  } = params || {};

  if (!Number.isInteger(seed)) throw new TypeError("terrain seed must be an integer");
  if (!Number.isInteger(points) || points < 2) {
    throw new RangeError("terrain points must be an integer >= 2");
  }

  const rand = mulberry32(seed);
  const phase = (seed % 6283) / 1000;
  const samples = [];
  let noise = 0;

  for (let i = 0; i < points; i++) {
    const t = i / (points - 1);
    const x = i === points - 1 ? width : Math.round(t * width);
    const wave = Math.sin(t * Math.PI * 2 * frequency + phase) * amplitude * 0.5;
    noise = noise * 0.45 + (rand() * 2 - 1) * roughness;
    const y = Math.round(clamp(baseY - wave - noise, 120, height - 40));
    samples.push([x, y]);
  }

  return { samples, path: buildTerrainPath(samples, width, height) };
}

/** Close a ridge profile into a filled terrain silhouette path. */
export function buildTerrainPath(samples, width, height) {
  const [first, ...rest] = samples;
  const ridge = rest.map(([x, y]) => `L${x} ${y}`).join(" ");
  return `M0 ${height} L${first[0]} ${first[1]} ${ridge} L${width} ${height} Z`;
}

/** Canonical byte string of a generated profile (the stored profile format). */
export function profileString(profile) {
  return JSON.stringify(profile.samples);
}
