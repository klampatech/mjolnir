// art/src/scenes/air.js — the per-level air particles (B149).
//
// Every level in the mock-up has its own `air` function. This is the ONE
// home for those particles: `buildAir({ theme, motionTime })` returns the
// level's particle commands, and the scene modules re-export their own
// buildAir hook. The recipes come from the mock-up's `motes()` helper
// (docs/design/mockups/2027-01-01-level-mockups.html): count, size range
// (0.4..1.4 x base radius), drift velocity and alpha, seeded with the same
// LCG (seed 99 + n) so the same time gives the same particles every run.
//
// Particles are decoration only: no shared/ import, no game state, no
// clock, no random source. The renderer draws the command kind "particle"
// between the live scene and the front frame; Reduce motion passes
// motionTime 0 so every particle stops in place.

import { resolve } from "../palette.js";
import { MOTION_TIMINGS } from "../ui/motion.js";

const TAU = Math.PI * 2;
const WRAP_W = 1400;
const WRAP_H = 760;

function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function dotPath(cx, cy, r) {
  return `M${cx - r} ${cy} A${r} ${r} 0 1 0 ${cx + r} ${cy} A${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
}

const wrap = (v, span) => ((v % span) + span) % span;

/** The mock-up's `motes(t, n, col, vx, vy, r, al)` helper, expressed as
 * particle commands for one level. `motionTime` is the mock-up's `t`. */
function motesCommands({ motionTime, n, vx, vy, radius, alpha, fill, role, loop, seed, parallax = 0 }) {
  const rnd = seeded(seed ?? 99 + n);
  const commands = [];
  for (let i = 0; i < n; i += 1) {
    const s = 0.4 + rnd();
    const a = wrap(rnd() * WRAP_W + motionTime * vx * s, WRAP_W) - 60;
    const b = wrap(rnd() * WRAP_H + motionTime * vy * s, WRAP_H) - 20;
    const x = a + Math.sin(motionTime + i) * 9;
    const r = radius * s;
    commands.push({
      kind: "particle",
      sceneRole: role,
      particle: i,
      particleRole: role,
      x,
      y: b,
      r,
      path: dotPath(x, b, r),
      fill,
      alpha,
      air: true,
      live: true,
      parallax,
      motion: { loop, duration: MOTION_TIMINGS[loop] },
    });
  }
  return commands;
}

/** Recipes read from the mock-up's per-level `air` functions. `runs` is
 * the list of motes() calls for the level (most levels have one; Glacier
 * has two depths); Moonlit jungle keeps its custom pulsing fireflies. */
export const AIR_RECIPES = Object.freeze({
  "sunset-dock": Object.freeze({
    role: "air-mote",
    loop: "dockMotes",
    parallax: 0,
    color: "design.sand",
    runs: Object.freeze([
      Object.freeze({ n: 40, vx: 12, vy: -6, radius: 1.6, alpha: 0.6 }),
    ]),
  }),
  "moonlit-jungle": Object.freeze({
    role: "firefly",
    loop: "fireflyPulse",
    parallax: 0,
    custom: "fireflies",
    runs: Object.freeze([]),
  }),
  glacier: Object.freeze({
    role: "snow",
    loop: "snowFine",
    parallax: 0,
    color: "scene.snow",
    runs: Object.freeze([
      Object.freeze({ n: 90, vx: 20, vy: 35, radius: 1.4, alpha: 0.8, role: "snow-fine", loop: "snowFine" }),
      Object.freeze({ n: 25, vx: 45, vy: 80, radius: 3.2, alpha: 0.7, role: "snow-fast", loop: "snowFast" }),
    ]),
  }),
  "lava-cavern": Object.freeze({
    role: "ember",
    loop: "emberRise",
    parallax: 0,
    color: "theme.sun",
    runs: Object.freeze([
      Object.freeze({ n: 70, vx: 8, vy: -55, radius: 2, alpha: 0.9 }),
    ]),
  }),
  "toxic-swamp": Object.freeze({
    role: "mote",
    loop: "moteDrift",
    parallax: 0,
    color: "theme.shadow",
    runs: Object.freeze([
      Object.freeze({ n: 30, vx: 5, vy: -22, radius: 2.6, alpha: 0.45 }),
    ]),
  }),
  "neon-dusk": Object.freeze({
    role: "mote",
    loop: "neonMotes",
    parallax: 0,
    color: "theme.sun",
    runs: Object.freeze([
      Object.freeze({ n: 28, vx: -18, vy: 9, radius: 1.5, alpha: 0.7 }),
    ]),
  }),
  "rosewreck-shore": Object.freeze({
    role: "air-mote",
    loop: "moteDrift",
    parallax: 0,
    color: "theme.sun",
    runs: Object.freeze([
      Object.freeze({ n: 25, vx: 14, vy: -5, radius: 1.5, alpha: 0.6 }),
    ]),
  }),
  "terracotta-noon": Object.freeze({
    role: "air-mote",
    loop: "moteDrift",
    parallax: 0,
    // B157: the mock-up's air is motes(t, 45, scene.terracottaMote, 50, 3,
    // 1.4, .6) — warm cream motes over the adobe town, not the theme sun.
    color: "scene.terracottaMote",
    runs: Object.freeze([
      Object.freeze({ n: 45, vx: 50, vy: 3, radius: 1.4, alpha: 0.6 }),
    ]),
  }),
  "windmill-meadow": Object.freeze({
    role: "air-mote",
    loop: "moteDrift",
    parallax: 0,
    color: "theme.sun",
    runs: Object.freeze([
      Object.freeze({ n: 45, vx: 22, vy: -9, radius: 1.8, alpha: 0.85 }),
    ]),
  }),
  "starfall-crater": Object.freeze({
    role: "air-mote",
    loop: "moteDrift",
    parallax: 0,
    color: "theme.shadow",
    runs: Object.freeze([
      Object.freeze({ n: 30, vx: -10, vy: 14, radius: 1.3, alpha: 0.7 }),
    ]),
  }),
  "iron-headframe": Object.freeze({
    role: "air-mote",
    loop: "moteDrift",
    parallax: 0,
    color: "theme.sun",
    runs: Object.freeze([
      Object.freeze({ n: 40, vx: 12, vy: 28, radius: 1.3, alpha: 0.5 }),
    ]),
  }),
});

function fillFor(color, theme) {
  if (color === "theme.sun") return theme.sun;
  if (color === "theme.shadow") return theme.shadow;
  return resolve(color);
}

function fireflyCommands({ motionTime, theme, parallax }) {
  const glow = resolve("scene.fireflyGlow");
  const core = resolve("scene.fireflyCore");
  const driftXOmega = TAU / MOTION_TIMINGS.fireflyDriftX;
  const driftYOmega = TAU / MOTION_TIMINGS.fireflyDriftY;
  const pulseOmega = TAU / MOTION_TIMINGS.fireflyPulse;
  const commands = [];
  for (let i = 0; i < 34; i += 1) {
    const x =
      (((i * 197 + Math.sin(driftXOmega * motionTime + i) * 70) % 1280) + 1280) % 1280;
    const y = 120 + ((i * 53) % 190) + Math.cos(driftYOmega * motionTime + i) * 30;
    const o = Math.max(0, Math.sin(pulseOmega * motionTime + i * 2));
    for (const [part, radius, fill, alpha] of [
      ["glow", 14, glow, o * 0.2],
      ["core", 1.6, core, 0.2],
    ]) {
      commands.push({
        kind: "particle",
        sceneRole: "firefly",
        fly: i,
        part,
        particle: i,
        x,
        y,
        r: radius,
        path: dotPath(x, y, radius),
        fill,
        alpha,
        air: true,
        live: true,
        parallax,
        motion: { loop: "fireflyPulse", duration: MOTION_TIMINGS.fireflyPulse },
      });
    }
  }
  return commands;
}

/** Build one level's air particles from its theme id. */
export function buildAirFor(theme, motionTime = 0) {
  if (!theme || typeof theme.id !== "string") {
    throw new TypeError("buildAir: theme with an id is required");
  }
  const recipe = AIR_RECIPES[theme.id];
  // A custom/unknown theme (a fixture, not a level) carries no air.
  if (!recipe) return [];
  const t = Number.isFinite(motionTime) ? motionTime : 0;
  if (recipe.custom === "fireflies") {
    return fireflyCommands({ motionTime: t, theme, parallax: recipe.parallax });
  }
  const fill = fillFor(recipe.color, theme);
  const commands = [];
  for (const run of recipe.runs) {
    commands.push(
      ...motesCommands({
        motionTime: t,
        n: run.n,
        vx: run.vx,
        vy: run.vy,
        radius: run.radius,
        alpha: run.alpha,
        fill,
        role: run.role ?? recipe.role,
        loop: run.loop ?? recipe.loop,
        parallax: recipe.parallax,
      }),
    );
  }
  return commands;
}

/** The scene contract's air hook: `buildAir({ theme, motionTime })`. */
export function buildAir({ theme, motionTime = 0 } = {}) {
  return buildAirFor(theme, motionTime);
}

export default buildAir;
