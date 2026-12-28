// art/src/terrain/spawn.js — the spawn-slot structure carried from spec.md §9.
//
// Each side has 8 spawn slots, each with x_min, x_max and y. There are four
// spawn-position modes, one of which is random, plus a small-mode variant
// below a player threshold. The structure is a mechanic; the terrain pixels
// are our generated layout.

export const SPAWN_MODES = Object.freeze([
  "ordered",
  "reversed",
  "mirrored",
  "random",
]);

export const SMALL_MODE = Object.freeze({
  variant: "compact",
  belowPlayers: 4,
});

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

/** Build the deterministic 16-slot spawn table (8 left, 8 right). */
export function generateSpawnTable(seed, width, height) {
  const rand = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  const halfWidth = width / 2;
  const band = halfWidth / 8;
  const slots = [];

  for (let sideIndex = 0; sideIndex < 2; sideIndex++) {
    const side = sideIndex === 0 ? "left" : "right";
    const sideMin = sideIndex * halfWidth;
    const sideMax = sideMin + halfWidth;
    for (let slotIndex = 0; slotIndex < 8; slotIndex++) {
      const centerBase = sideMin + (slotIndex + 0.5) * band;
      const jitter = Math.round((rand() * 2 - 1) * 8);
      const half = 18 + Math.round(rand() * 8);
      const x_min = clamp(
        Math.round(centerBase - half + jitter),
        Math.round(sideMin + 4),
        Math.round(sideMax - 20),
      );
      const x_max = clamp(
        Math.round(centerBase + half + jitter),
        x_min + 8,
        Math.round(sideMax - 4),
      );
      const y = clamp(
        Math.round(height * 0.62 + (rand() * 2 - 1) * 40),
        80,
        height - 80,
      );
      slots.push({ side, slotIndex, x_min, x_max, y });
    }
  }

  return {
    slotsPerSide: 8,
    modes: [...SPAWN_MODES],
    smallMode: { ...SMALL_MODE },
    slots,
  };
}
