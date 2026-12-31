// art/src/scenes/lava-cavern.js — the Lava cavern level scene (B121).
//
// The designer's recipe is docs/design/mockups/20-level-scenes-reference.js
// object L[3] (Lava cavern); the rule is docs/design/2026-12-30-level-scenes.md.
// This module is the scene's own home: its shapes, positions and timings
// live HERE, and the renderer only draws the commands these builders
// return. Colours are palette tokens (the scene.* lava tokens) or the
// map's generated theme colours (never a hex literal in the renderer).
// Nothing here is solid.
//
// The setting is a ruined forge hall inside a volcano, lit from below.
// The far layer is the ridge (the theme's hills colour) and the two
// glowing lava columns. The middle layer is the stalactites from the
// cavern ceiling, the furnace structures and their beam, and the dark
// cave mouths the lavafalls pour from. The live layer adds the two
// lavafalls pouring (rising bright streaks), the bubbles swelling and
// rising, the hanging cage swinging and the embers rising; the orange
// under-glow breathes at the floor. The front frame is the heavy
// stalactites across the top and the boulders closing the bottom
// corners — the tightest, most enclosed frame of the six. The surface
// props are small rocks.
//
// B90's sky-sample line (x=400 at y 20/100/180/260) stays CLEAR SKY:
// the ridge is clamped below y=270, the ceiling stalactite whose band
// contains x=400 is skipped, and every rolling/breathing band (embers,
// bubbles, under-glow) sits below y=260 or away from x=400 — so B90's
// theme tests stay green untweaked. The cavern ceiling is SCENERY ONLY:
// no command here is solid or gameplay, so a high-angle shot passes
// through the ceiling band freely.

import { resolve } from "../palette.js";
import { MOTION_TIMINGS } from "../ui/motion.js";

const LEFT = -240;
const FULL_W = 1760;
const SAMPLE_Y = [20, 100, 180, 260];
const SAMPLE_X = 400;

function colorOf(token, theme) {
  if (token === "theme.hills") return theme.hills;
  if (token === "theme.sun") return theme.sun;
  if (token === "theme.shadow") return theme.shadow;
  return resolve(token);
}

function rectPath(x, y, w, h) {
  return `M${x} ${y} H${x + w} V${y + h} H${x} Z`;
}

function polyPath(points, close = true) {
  return (
    points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x} ${y}`).join(" ") +
    (close ? " Z" : "")
  );
}

function dotPath(cx, cy, r) {
  return `M${cx - r} ${cy} A${r} ${r} 0 1 0 ${cx + r} ${cy} A${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
}

/** The seeded generator the recipe's shapes are drawn with — the same
 * LCG the mockup's R() runs, reseeded per build so the baked layers are
 * identical at every moment. */
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** The far layer — the ridge in the theme's hills colour (B90: the hills
 * silhouette is the theme's own hills colour) and the two glowing lava
 * columns the lavafalls pour from. The ridge is clamped below y=270 so
 * B90's sky-sample line (x=400, y 20/100/180/260) stays clear sky. */
export function buildFar({ theme }) {
  const rnd = seeded(125);
  const hills = colorOf("theme.hills", theme);
  const pour = colorOf("scene.lavaPour", theme);
  const commands = [];
  // The recipe's ridge (y 430, amplitude 200, step 60) over the
  // 1760-wide layer, clamped to >= 270 (B90's sample line at y=260).
  const ridge = [[LEFT, 720]];
  for (let a = LEFT; a <= 1520; a += 60) {
    ridge.push([a, Math.max(270, 430 - rnd() * 200)]);
  }
  ridge.push([1520, 720]);
  commands.push({
    kind: "fill",
    sceneRole: "hills",
    path: polyPath(ridge),
    fill: hills,
  });
  // The two glowing lava columns (the recipe's 260 / 990) — away from
  // B90's sample x (400), so the sample line stays clear sky.
  for (const a of [260, 990]) {
    commands.push({
      kind: "fill",
      sceneRole: "lava-column",
      column: a,
      path: rectPath(a, 180, 34, 420),
      fill: pour,
    });
  }
  return commands;
}

/** The middle layer's static part — the stalactites from the cavern
 * ceiling, the furnace structures and their beam and the dark cave
 * mouths (baked at 1/2 by B104). The stalactite whose band contains
 * B90's sample x (400) is skipped so the sample line stays clear sky;
 * the furnace bodies start below y=315 and the cave mouths sit away
 * from x=400. */
export function buildMidStatic({ theme }) {
  const rnd = seeded(126);
  const dark = colorOf("theme.hills", theme);
  const cage = colorOf("scene.lavaCage", theme);
  const commands = [];
  // The ceiling stalactites (the recipe's every-150 hang, tip 120 +
  // R()*200). The one whose band contains x=400 is skipped.
  for (let a = -200; a < 1480; a += 150) {
    const w = 50 + rnd() * 50;
    const tip = 120 + rnd() * 200;
    if (a <= SAMPLE_X && a + w >= SAMPLE_X) continue;
    commands.push({
      kind: "fill",
      sceneRole: "stalactite",
      stalactite: a,
      path: polyPath([
        [a, 0],
        [a + w, 0],
        [a + w / 2, tip],
      ]),
      fill: dark,
    });
  }
  // The furnace structures (the recipe's 100 / 460 / 830 / 1190): a
  // body and a cap, both below y=315 — clear of the sample line.
  for (const a of [100, 460, 830, 1190]) {
    commands.push({
      kind: "fill",
      sceneRole: "furnace",
      furnace: "body",
      at: a,
      path: rectPath(a, 330, 70, 300),
      fill: dark,
    });
    commands.push({
      kind: "fill",
      sceneRole: "furnace",
      furnace: "cap",
      at: a,
      path: rectPath(a - 15, 315, 100, 24),
      fill: dark,
    });
  }
  // The forge beam across the hall (the recipe's 100..900 at y 370).
  commands.push({
    kind: "fill",
    sceneRole: "forge-beam",
    path: rectPath(100, 370, 800, 16),
    fill: dark,
  });
  // The dark cave mouths the lavafalls pour from (the recipe's 260 /
  // 990) — away from x=400, so the sample line stays clear sky.
  for (const a of [260, 990]) {
    commands.push({
      kind: "fill",
      sceneRole: "cave-mouth",
      mouth: a,
      path: polyPath([
        [a - 45, 0],
        [a + 80, 0],
        [a + 62, 150],
        [a + 45, 190],
        [a - 8, 190],
        [a - 28, 130],
      ]),
      fill: cage,
    });
  }
  return commands;
}

/** The live layer — the two lavafalls pour (rising bright streaks),
 * the bubbles swell and rise, the hanging cage swings and the embers
 * rise; the orange under-glow breathes at the floor. All periods are
 * the named timings in motion.js (no invented duration here). Every
 * band sits below y=260 or away from x=400, so B90's sample line stays
 * clear sky. */
export function buildLive({ motionTime = 0, theme }) {
  const t = motionTime;
  const tau = Math.PI * 2;
  const pour = colorOf("scene.lavaPour", theme);
  const streak = colorOf("scene.lavaStreak", theme);
  const sun = colorOf("theme.sun", theme);
  const cage = colorOf("scene.lavaCage", theme);
  const glow = colorOf("theme.shadow", theme);
  const commands = [];

  // The two lavafalls pour: a static pour body plus fourteen bright
  // streaks rising on the t*140 cycle (wrap 370 -> lavafallPour).
  for (const a of [260, 990]) {
    commands.push({
      kind: "fill",
      sceneRole: "lavafall",
      fall: a,
      path: polyPath([
        [a + 2, 186],
        [a + 34, 186],
        [a + 44, 590],
        [a - 8, 590],
      ]),
      fill: pour,
      live: true,
      motion: { loop: "lavafallPour", duration: MOTION_TIMINGS.lavafallPour },
    });
    for (let i = 0; i < 14; i += 1) {
      commands.push({
        kind: "fill",
        sceneRole: "lavafall-streak",
        fall: a,
        streak: i,
        path: rectPath(
          a + 5 + ((i * 11) % 24),
          188 + ((t * 140 + i * 53) % 370),
          4,
          32,
        ),
        fill: streak,
        live: true,
        motion: { loop: "lavafallPour", duration: MOTION_TIMINGS.lavafallPour },
      });
    }
    // The glow at the mouth and at the pool (the recipe's two glows in
    // the theme's sun colour) — away from x=400 / below y=260.
    commands.push({
      kind: "fill",
      sceneRole: "lavafall-glow",
      fall: a,
      part: "mouth",
      path: dotPath(a + 17, 184, 45),
      fill: sun,
      alpha: 0.5,
      live: true,
      motion: { loop: "lavafallPour", duration: MOTION_TIMINGS.lavafallPour },
    });
    commands.push({
      kind: "fill",
      sceneRole: "lavafall-glow",
      fall: a,
      part: "pool",
      path: dotPath(a + 17, 570, 150),
      fill: sun,
      alpha: 0.85,
      live: true,
      motion: { loop: "lavafallPour", duration: MOTION_TIMINGS.lavafallPour },
    });
  }

  // The bubbles: ten that swell and rise on the t*0.35 cycle (wrap 1
  // -> bubbleSwell); the band (y 570..620) sits below B90's sample
  // line.
  for (let i = 0; i < 10; i += 1) {
    const u = ((t % MOTION_TIMINGS.bubbleSwell) / MOTION_TIMINGS.bubbleSwell + i * 0.37) % 1;
    const x = (i * 211) % 1280;
    commands.push({
      kind: "fill",
      sceneRole: "bubble",
      bubble: i,
      path: dotPath(x, 620 - u * 50, Math.sin(u * Math.PI) * 12),
      fill: sun,
      alpha: 1 - u,
      live: true,
      motion: { loop: "bubbleSwell", duration: MOTION_TIMINGS.bubbleSwell },
    });
  }

  // The hanging cage: the chain, the five bars and the base, swung by
  // the t*0.7 rotation (cageSwing) around the pivot at the top. The
  // cage hangs at x≈700 — away from B90's sample x.
  const swing = Math.sin((tau / MOTION_TIMINGS.cageSwing) * t) * 0.12;
  const cos = Math.cos(swing);
  const sin = Math.sin(swing);
  const pivot = 700;
  const rot = (lx, ly) => [
    pivot + lx * cos - ly * sin,
    lx * sin + ly * cos,
  ];
  for (let y = 0; y < 220; y += 16) {
    const wide = y % 32 ? 6 : 12;
    const off = y % 32 ? -3 : -6;
    commands.push({
      kind: "fill",
      sceneRole: "cage",
      cage: "chain",
      link: y,
      path: polyPath([
        rot(off, y),
        rot(off + wide, y),
        rot(off + wide, y + 13),
        rot(off, y + 13),
      ]),
      fill: cage,
      live: true,
      motion: { loop: "cageSwing", duration: MOTION_TIMINGS.cageSwing },
    });
  }
  for (const a of [-34, -17, 0, 17, 34]) {
    const [x0, y0] = rot(0, 220);
    const [cx, cy] = rot(a * 1.6, 240);
    const [x1, y1] = rot(a, 310);
    commands.push({
      kind: "stroke",
      sceneRole: "cage",
      cage: "bar",
      bar: a,
      path: `M${x0} ${y0} Q${cx} ${cy} ${x1} ${y1}`,
      stroke: cage,
      width: 5,
      live: true,
      motion: { loop: "cageSwing", duration: MOTION_TIMINGS.cageSwing },
    });
  }
  {
    const [x0, y0] = rot(-40, 306);
    const [x1, y1] = rot(40, 306);
    const [x2, y2] = rot(40, 315);
    const [x3, y3] = rot(-40, 315);
    commands.push({
      kind: "fill",
      sceneRole: "cage",
      cage: "base",
      path: polyPath([
        [x0, y0],
        [x1, y1],
        [x2, y2],
        [x3, y3],
      ]),
      fill: cage,
      live: true,
      motion: { loop: "cageSwing", duration: MOTION_TIMINGS.cageSwing },
    });
  }

  // The embers: seventy rising on the t*55 cycle (wrap 440 ->
  // emberRise); the band (y 300..740) sits below B90's sample line.
  const rnd = seeded(127);
  const emberOmega = tau / MOTION_TIMINGS.emberRise;
  for (let i = 0; i < 70; i += 1) {
    const s = 0.4 + rnd();
    const x = (((rnd() * 1400 + t * 8 * s) % 1400) + 1400) % 1400 - 60;
    const y = 300 + (((rnd() * 440 - t * 55 * s) % 440) + 440) % 440;
    commands.push({
      kind: "fill",
      sceneRole: "ember",
      ember: i,
      path: dotPath(x + Math.sin(t + i) * 9, y, 2 * s),
      fill: sun,
      alpha: 0.9,
      live: true,
      motion: { loop: "emberRise", duration: MOTION_TIMINGS.emberRise },
    });
  }

  // The orange under-glow breathing at the floor (the recipe's floor
  // glow in the theme's shadow colour) — a band below y=260 so the
  // sample line stays clear sky.
  const glowOmega = tau / MOTION_TIMINGS.underGlow;
  commands.push({
    kind: "fill",
    sceneRole: "under-glow",
    path: rectPath(LEFT, 560, FULL_W, 160),
    fill: glow,
    alpha: 0.18 + 0.07 * Math.sin(glowOmega * t),
    live: true,
    motion: { loop: "underGlow", duration: MOTION_TIMINGS.underGlow },
  });
  return commands;
}

/** The front frame's static part — the heavy stalactites across the top
 * (longest at the edges, the middle left open for B90's sample line)
 * and the boulders closing the bottom corners: the tightest, most
 * enclosed frame of the six. */
export function buildFrontStatic({ theme }) {
  const near = colorOf("fill.near", theme);
  const commands = [];
  for (const [a, l] of [
    [-180, 330],
    [-70, 200],
    [60, 100],
    [1190, 130],
    [1300, 260],
    [1400, 380],
  ]) {
    commands.push({
      kind: "fill",
      sceneRole: "front-stalactite",
      stalactite: a,
      path: polyPath([
        [a - 70, 0],
        [a + 80, 0],
        [a + 5, l],
      ]),
      fill: near,
    });
  }
  commands.push({
    kind: "fill",
    sceneRole: "boulder",
    boulder: "left",
    path: polyPath([
      [-200, 720],
      [-200, 500],
      [-90, 560],
      [10, 720],
    ]),
    fill: near,
  });
  commands.push({
    kind: "fill",
    sceneRole: "boulder",
    boulder: "right",
    path: polyPath([
      [1480, 720],
      [1480, 470],
      [1360, 590],
      [1270, 720],
    ]),
    fill: near,
  });
  return commands;
}

/** The front frame's live part — the Lava cavern's front frame is
 * entirely static (the heavy stalactites and the boulders); nothing
 * live hangs from it. */
export function buildFrontLive() {
  return [];
}

export const scene = Object.freeze({
  id: "lava-cavern",
  name: "Lava cavern",
  theme: "lava-cavern",
  kind: "level",
  solid: false,
  buildFar,
  buildMidStatic,
  buildLive,
  buildFrontStatic,
  buildFrontLive,
  props: Object.freeze([
    Object.freeze({ id: "lava-cavern-prop-1", column: 20, shape: "rock" }),
    Object.freeze({ id: "lava-cavern-prop-2", column: 35, shape: "rock" }),
    Object.freeze({ id: "lava-cavern-prop-3", column: 50, shape: "rock" }),
    Object.freeze({ id: "lava-cavern-prop-4", column: 65, shape: "rock" }),
    Object.freeze({ id: "lava-cavern-prop-5", column: 80, shape: "rock" }),
    Object.freeze({ id: "lava-cavern-prop-6", column: 95, shape: "rock" }),
  ]),
});

export default scene;