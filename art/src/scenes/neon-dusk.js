// art/src/scenes/neon-dusk.js — the Neon dusk level scene (B123).
//
// The designer's recipe is docs/design/mockups/20-level-scenes-reference.js
// object L[5] (Neon dusk); the rule is docs/design/2026-12-30-level-scenes.md.
// This module is the scene's own home: its shapes, positions and timings
// live HERE, and the renderer only draws the commands these builders
// return. Colours are palette tokens (the scene.* neon tokens) or the map's
// generated theme colours (never a hex literal in the renderer). Nothing
// here is solid.
//
// The setting is rooftops against a striped retro sun. The far layer is the
// low horizon ridge in the theme's hills colour and the skyline of towers
// with aerials (the designer's far row in scene.neonTower). The middle static layer is the
// nearer rooftops with their roof steps, the monorail track, the ring mast
// and the street posts. The live layer switches the windows on and off,
// carries the four-car monorail across the frame, stutters the neon ring
// with its painted glow, drops the falling star and drifts the 28 pink air
// motes. The front frame is the four sagging cables, the fire-escape
// landings at the left and the street lamp at the right. The surface props
// are aerials and short rails.
//
// B90's sky-sample line (x=400 at y 20/100/180/260) stays CLEAR SKY: the
// far towers start at y>=300, the mid rooftops at y>=362, every live band
// sits below y=300 or away from x=400 (the star spans x 600..1180 and
// y 8..240), and the front frame's only commands near the sample column are
// the four 4 px sagging cables, which pass between the sample ys. The ring,
// far towers and live sky are all below the sample line, and the front
// frame's solid masses stay at the frame's edges — so B90's theme tests stay
// green untweaked.
//
// Windows are drawn at 55% alpha: the designer's risk note says pink and
// cyan scenery competes with Sable, Vesper and Zephyr, so the windows are
// dimmed (the palette keeps the designer's colours; the scene dims them).

import { resolve } from "../palette.js";
import { MOTION_TIMINGS } from "../ui/motion.js";

const LEFT = -240;
const SAMPLE_X = 400;
const WINDOW_ALPHA = 0.55;
const MONORAIL_SPAN = 2600;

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

function ringPath(cx, cy, r) {
  return `M${cx - r} ${cy} A${r} ${r} 0 1 0 ${cx + r} ${cy} A${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
}

/** The seeded generator the recipe's shapes are drawn with — the same LCG
 * the mockup's R() runs, reseeded per build so the baked layers are
 * identical at every moment. */
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** The far layer — the low horizon ridge in the theme's hills colour (B90's
 * hills silhouette on the far layer), then the skyline of towers with
 * aerials in the designer's scene.neonTower (baked at 1/3 by B104). The
 * ridge crest sits at y 320..330 and every tower's top at y>=300, so B90's
 * sky-sample line (x=400, y 20/100/180/260) stays clear sky. */
export function buildFar({ theme }) {
  const rnd = seeded(16);
  const ridgeRnd = seeded(17);
  const towerFill = colorOf("scene.neonTower", theme);
  const hills = colorOf("theme.hills", theme);
  const commands = [];
  // The far horizon ridge (y 330, amplitude 10, step 80) over the 1760-wide
  // layer — its crest never rises above y=320.
  const ridge = [[LEFT, 720]];
  for (let a = LEFT; a <= 1520; a += 80) {
    ridge.push([a, 330 - ridgeRnd() * 10]);
  }
  ridge.push([1520, 720]);
  commands.push({
    kind: "fill",
    sceneRole: "hills",
    path: polyPath(ridge),
    fill: hills,
  });
  let index = 0;
  for (let a = -220; a < 1500; a += 62, index += 1) {
    const y = 300 + rnd() * 200;
    const aerial = rnd() < 0.4;
    commands.push({
      kind: "fill",
      sceneRole: "tower",
      tower: index,
      path: rectPath(a, y, 54, 720 - y),
      fill: towerFill,
    });
    if (aerial) {
      commands.push({
        kind: "fill",
        sceneRole: "tower-aerial",
        tower: index,
        path: rectPath(a + 25, y - 50, 4, 50),
        fill: towerFill,
      });
    }
  }
  return commands;
}

/** The middle layer's static part (baked at 1/2 by B104) — the nearer
 * rooftops with their roof steps, the monorail track band, the mast under
 * the neon ring and the street-level posts. All below y=362, so B90's
 * sky-sample line stays clear. */
export function buildMidStatic({ theme }) {
  const rnd = seeded(28);
  const roof = colorOf("theme.hills", theme);
  const night = colorOf("scene.neonNight", theme);
  const commands = [];
  for (let a = -200; a < 1500; a += 130) {
    const y = 390 + rnd() * 160;
    commands.push({
      kind: "fill",
      sceneRole: "rooftop",
      rooftop: a,
      path: rectPath(a, y, 100, 720 - y),
      fill: roof,
    });
    commands.push({
      kind: "fill",
      sceneRole: "rooftop-step",
      rooftop: a,
      path: rectPath(a + 20, y - 28, 60, 28),
      fill: roof,
    });
  }
  // The monorail track — the rail band the live cars ride on.
  commands.push({
    kind: "fill",
    sceneRole: "monorail-track",
    path: rectPath(-60, 505, 1400, 9),
    fill: night,
  });
  // The ring mast under the neon ring.
  commands.push({
    kind: "fill",
    sceneRole: "ring-mast",
    path: rectPath(205, 412, 10, 240),
    fill: night,
  });
  // The street-level posts between the rooftops.
  for (let a = 80; a < 1400; a += 260) {
    commands.push({
      kind: "fill",
      sceneRole: "street-post",
      post: a,
      path: rectPath(a, 510, 14, 150),
      fill: night,
    });
  }
  return commands;
}

/** The live layer — the windows switch on and off, the monorail crosses
 * the frame, the neon ring stutters (painted glow + ring), the star falls
 * and the 28 pink air motes drift. All periods are the named timings in
 * motion.js (no invented duration here). */
export function buildLive({ motionTime = 0, theme }) {
  const t = motionTime;
  const tau = Math.PI * 2;
  const shadow = colorOf("theme.shadow", theme);
  const sun = colorOf("theme.sun", theme);
  const night = colorOf("scene.neonNight", theme);
  const railLight = colorOf("scene.neonMonorailLight", theme);
  const starColor = colorOf("scene.neonStar", theme);
  const pink = colorOf("scene.neonWindowPink", theme);
  const cyan = colorOf("scene.neonWindowCyan", theme);
  const commands = [];

  // The windows: 110 seeded lights (seed 5) at x -100..1400, y 560..660,
  // each with its own phase; on when sin(t*0.4 + phase) > -0.3. Dimmed to
  // 55% alpha so the scenery never competes with the players' accents.
  const rnd = seeded(5);
  const windowOmega = tau / MOTION_TIMINGS.windowSwitch;
  for (let i = 0; i < 110; i += 1) {
    const x = rnd() * 1500 - 100;
    const y = 560 + rnd() * 100;
    const phase = rnd() * 9;
    if (Math.sin(windowOmega * t + phase) > -0.3) {
      commands.push({
        kind: "fill",
        sceneRole: "window",
        window: i,
        path: rectPath(x, y, 6, 9),
        fill: i % 5 ? pink : cyan,
        alpha: WINDOW_ALPHA,
        live: true,
        motion: { loop: "windowSwitch", duration: MOTION_TIMINGS.windowSwitch },
      });
    }
  }

  // The monorail: four cars crossing the frame on the rail band, at the
  // recipe's t*190 speed with a 2600 px wrap (period monorailCross).
  const speed = MONORAIL_SPAN / MOTION_TIMINGS.monorailCross;
  const m = ((t * speed) % MONORAIL_SPAN) - 500;
  for (let i = 0; i < 4; i += 1) {
    commands.push({
      kind: "fill",
      sceneRole: "monorail-car",
      car: i,
      path: rectPath(m + i * 96, 478, 90, 27),
      fill: night,
      live: true,
      motion: { loop: "monorailCross", duration: MOTION_TIMINGS.monorailCross },
    });
    commands.push({
      kind: "fill",
      sceneRole: "monorail-light",
      car: i,
      path: rectPath(m + i * 96 + 10, 485, 68, 6),
      fill: railLight,
      live: true,
      motion: { loop: "monorailCross", duration: MOTION_TIMINGS.monorailCross },
    });
  }

  // The neon ring at (210, 360), r 55, in the theme's magenta shadow. Its
  // light is PAINTED (B58's rule: light is painted, not glowed) — three
  // concentric discs, no radial gradient, no canvas filter. The ring's
  // stroke stutters: alpha 0.2 for the first 0.12 s of each 5 s cycle,
  // 0.75 otherwise.
  for (const [r, alpha] of [
    [120, 0.08],
    [80, 0.1],
    [40, 0.12],
  ]) {
    commands.push({
      kind: "fill",
      sceneRole: "ring-glow",
      glow: r,
      path: dotPath(210, 360, r),
      fill: shadow,
      alpha,
      live: true,
      motion: { loop: "neonRing", duration: MOTION_TIMINGS.neonRing },
    });
  }
  const stutter =
    t % MOTION_TIMINGS.neonRing < MOTION_TIMINGS.neonRingStutter;
  commands.push({
    kind: "stroke",
    sceneRole: "neon-ring",
    path: ringPath(210, 360, 55),
    stroke: shadow,
    width: 5,
    alpha: stutter ? 0.2 : 0.75,
    live: true,
    motion: { loop: "neonRing", duration: MOTION_TIMINGS.neonRing },
  });

  // The falling star: visible for the first 0.7 s of each 4 s cycle,
  // falling down-left along the sky above the far skyline (y 8..240).
  const s = (t % MOTION_TIMINGS.starFall) / MOTION_TIMINGS.starFallSpan;
  if (s < 1) {
    commands.push({
      kind: "stroke",
      sceneRole: "falling-star",
      path: `M${1100 - s * 500} ${40 + s * 200} Q${1140 - s * 500} ${24 + s * 200} ${1180 - s * 500} ${8 + s * 200}`,
      stroke: starColor,
      width: 3,
      live: true,
      motion: { loop: "starFall", duration: MOTION_TIMINGS.starFall },
    });
  }

  // The air: 28 slow pink motes drifting left and down on the recipe's
  // linear wrap (seed 99 + 28), in the theme's sun colour.
  const mrnd = seeded(127);
  const wrap = (v, span) => ((v % span) + span) % span;
  for (let i = 0; i < 28; i += 1) {
    const size = 0.4 + mrnd();
    const bx = mrnd() * 1400;
    const by = mrnd() * 760;
    const x = wrap(bx + t * -18 * size, 1400) - 60;
    const y = wrap(by + t * 9 * size, 760) - 20;
    commands.push({
      kind: "fill",
      sceneRole: "mote",
      mote: i,
      path: dotPath(x + Math.sin(t + i) * 9, y, 1.5 * size),
      fill: sun,
      alpha: 0.7,
      live: true,
      motion: { loop: "neonMotes", duration: MOTION_TIMINGS.neonMotes },
    });
  }
  return commands;
}

/** The front frame's static part — four sagging cables across the top,
 * the fire-escape landings at the left edge (the recipe's left mass and
 * five bars), and the street lamp at the right (pole, arm, head, base),
 * all near-black fill.near. The top-centre is open except for the four
 * thin cables, which pass between B90's sky-sample ys at x=400. */
export function buildFrontStatic({ theme }) {
  const near = colorOf("fill.near", theme);
  const commands = [];
  for (let i = 0; i < 4; i += 1) {
    commands.push({
      kind: "stroke",
      sceneRole: "front-cable",
      cable: i,
      path: `M-200 ${20 + i * 38} Q500 ${150 + i * 42} 1480 ${-10 + i * 30}`,
      stroke: near,
      width: 4,
    });
  }
  commands.push({
    kind: "fill",
    sceneRole: "fire-escape",
    part: "mass",
    path: rectPath(-200, 0, 90, 720),
    fill: near,
  });
  for (let y = 80; y < 600; y += 110) {
    commands.push({
      kind: "fill",
      sceneRole: "fire-escape",
      part: "landing",
      landing: y,
      path: rectPath(-200, y, 230, 12),
      fill: near,
    });
  }
  commands.push({
    kind: "fill",
    sceneRole: "street-lamp",
    part: "pole",
    path: rectPath(1244, 200, 16, 520),
    fill: near,
  });
  commands.push({
    kind: "stroke",
    sceneRole: "street-lamp",
    part: "arm",
    path: "M1252 215 Q1240 165 1175 180",
    stroke: near,
    width: 11,
  });
  commands.push({
    kind: "fill",
    sceneRole: "street-lamp",
    part: "head",
    path: polyPath([
      [1150, 180],
      [1200, 180],
      [1188, 205],
      [1162, 205],
    ]),
    fill: near,
  });
  commands.push({
    kind: "fill",
    sceneRole: "street-lamp",
    part: "base",
    path: polyPath([
      [1228, 720],
      [1238, 650],
      [1266, 650],
      [1280, 720],
    ]),
    fill: near,
  });
  return commands;
}

/** The front frame's live part — the Neon dusk's front frame is entirely
 * static (cables, fire escape, street lamp); nothing live hangs from it. */
export function buildFrontLive() {
  return [];
}

export const scene = Object.freeze({
  id: "neon-dusk",
  name: "Neon dusk",
  theme: "neon-dusk",
  kind: "level",
  solid: false,
  buildFar,
  buildMidStatic,
  buildLive,
  buildFrontStatic,
  buildFrontLive,
  props: Object.freeze(
    [12, 22, 32, 42, 52, 62, 72, 82, 92, 102, 112, 122].map((column, i) =>
      Object.freeze({
        id: `neon-dusk-prop-${i + 1}`,
        column,
        shape: i % 6 === 0 ? "aerial" : "rail",
      }),
    ),
  ),
});

export default scene;
