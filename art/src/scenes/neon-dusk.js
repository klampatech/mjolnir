// art/src/scenes/neon-dusk.js — the Neon dusk level scene (B123, revised by B153).
//
// The design of record is docs/design/mockups/2027-01-01-level-mockups.html
// level #4 — the fourth version of the mock-up, which revised the skyline:
// "the floating ring is now a rooftop billboard" (object L[5] with the V3
// Skyline live wrapper; v1 20-level-scenes-reference.js is superseded).
// This module is the scene's own home: its shapes, positions and timings
// live HERE, and the renderer only draws the commands these builders
// return. Colours are palette tokens or the map's generated theme colours
// (never a hex literal in the renderer). Nothing here is solid.
//
// The mock-up's four design notes for this level:
//   Setting:  Rooftops against a striped retro sun.
//   Animation: Windows switch on and off, a monorail crosses, a billboard
//             sign stutters and a star falls.
//   Front frame: Sagging cables, a fire-escape mast and a street lamp.
//   Lighting and risk: Magenta shadow. Pink and cyan scenery competes with
//             Sable, Vesper and Zephyr, so dim the windows if playtests
//             confuse them.
//
// The far layer is the 28-tower skyline with 13 aerials (seeded 16 =
// bake(11+n) for L index 5) and the mock-up's sun halo painted as
// concentric discs (B58: light is painted, not glowed). The middle layer
// is the 14 nearer rooftop blocks with their steps (seeded 28 = bake(23+n)).
// The live layer carries the billboard (the ring's mast/glow behind a
// 150×105 sign, two posts, a stuttering pink circle and a cyan zigzag),
// the five horizontal skyline washes, the 110 switching windows (dimmed to
// 55% per the risk note), the four-car monorail, the ring mast/posts and
// the falling star. The front frame is the four sagging cables, the right
// mast/street lamp and its base (the v3 mock draws no left fire-escape
// mass; its note names the mast). The surface props are the mock's
// i%6 == 0 aerials on their own columns. The reference frame's camera-pan
// offsets are applied per layer (far −4, mid/live −11, front −40).

import { resolve } from "../palette.js";
import { MOTION_TIMINGS } from "../ui/motion.js";
import { buildAirFor } from "./air.js";

const LEFT = -240;
const WINDOW_ALPHA = 0.55;
const MONORAIL_SPAN = 2600;

function colorOf(token, theme) {
  if (token === "theme.hills") return theme.hills;
  if (token === "theme.sun") return theme.sun;
  if (token === "theme.shadow") return theme.shadow;
  return resolve(token);
}

function skyColor(theme, offset) {
  const stop = (theme.sky || []).find((s) => Math.abs(s.offset - offset) < 1e-6);
  return stop ? stop.color : theme.sun;
}

/** Shift a layer's command stream horizontally (the committed reference
 * frames were captured with the mock's eased camera pan at cam ≈ 0.31:
 * p(.15) ≈ -4 px, p(.4) ≈ -11 px, p(1.45) ≈ -40 px). */
function shifted(commands, dx) {
  return commands.map((cmd) => {
    const t = Array.isArray(cmd.translate) ? cmd.translate : [0, 0];
    return Object.freeze({ ...cmd, translate: [t[0] + dx, t[1]] });
  });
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

function circlePath(cx, cy, r) {
  return `M${cx - r} ${cy} A${r} ${r} 0 1 0 ${cx + r} ${cy} A${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
}

/** A painted halo for the mock-up's radial-gradient glow() (B58's rule:
 * light is painted, not glowed): concentric discs whose cumulative
 * opacity solves a linear falloff A*(1 - r/R) — no radial gradient. */
function paintedGlow(cx, cy, radius, maxAlpha, fill, steps = 10, sceneRole = "sun-halo") {
  let nextProduct = 1;
  const layers = [];
  for (let m = steps; m >= 1; m -= 1) {
    const cumulative = (maxAlpha * (steps - m + 1)) / steps;
    const product = 1 - cumulative;
    const alpha = 1 - product / nextProduct;
    nextProduct = product;
    layers.push([radius * (m / steps), alpha]);
  }
  layers.reverse();
  return layers.map(([r, alpha]) => ({
    kind: "fill",
    sceneRole,
    radius: r,
    path: dotPath(cx, cy, r),
    fill,
    alpha,
  }));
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

/** The far layer — the 28-tower skyline (54 px wide, tops y 300..500,
 * four in ten with a 4 px aerial) seeded 16, and the mock's sun halo
 * (r×4 = 520, α 0.5) painted as concentric discs behind it. */
export function buildFar({ theme }) {
  const rnd = seeded(16);
  const ridgeRnd = seeded(17);
  const towerFill = colorOf("scene.neonTower", theme);
  const hills = colorOf("theme.hills", theme);
  const sun = colorOf("theme.sun", theme);
  const commands = [];
  // The low horizon ridge in the theme's hills colour (crest y 320..330,
  // above the haze gap so the theme's hills silhouette reads, behind the
  // 28 towers).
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
  const disc = theme.sunDisc;
  const halo = disc
    ? paintedGlow(disc.x, disc.y, disc.r * 4, 0.5, sun, 10, "sun-halo")
    : [];
  return [...shifted(halo, -1), ...shifted(commands, -4)];
}

/** The middle layer's static part — the 14 nearer rooftop blocks with
 * their 60×28 roof steps (seeded 28 = bake(23+n)), the monorail track,
 * the mast under the billboard and the street-level posts. */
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
  // The monorail track (the mock draws it without the q pan: net zero).
  commands.push({
    kind: "fill",
    sceneRole: "monorail-track",
    path: rectPath(-60, 505, 1400, 9),
    fill: night,
    translate: [11, 0],
  });
  // The ring mast under the billboard and the street-level posts.
  commands.push({
    kind: "fill",
    sceneRole: "ring-mast",
    path: rectPath(205, 412, 10, 240),
    fill: night,
  });
  for (let a = 80; a < 1400; a += 260) {
    commands.push({
      kind: "fill",
      sceneRole: "street-post",
      post: a,
      path: rectPath(a, 510, 14, 150),
      fill: night,
    });
  }
  return shifted(commands, -11);
}

/** The live layer — the billboard (replacing the v1 floating ring), the
 * five skyline washes, the 110 switching windows, the four-car monorail,
 * the painted billboard glow and the falling star. All periods are the
 * named timings in motion.js (no invented duration here). */
export function buildLive({ motionTime = 0, theme }) {
  const t = motionTime;
  const tau = Math.PI * 2;
  const shadow = colorOf("theme.shadow", theme);
  const night = colorOf("scene.neonNight", theme);
  const railLight = colorOf("scene.neonMonorailLight", theme);
  const starColor = colorOf("scene.neonStar", theme);
  const pink = colorOf("scene.neonWindowPink", theme);
  const cyan = colorOf("scene.neonWindowCyan", theme);
  const stripeLow = skyColor(theme, 0.55);
  const stripeHigh = skyColor(theme, 0.8);
  const Q = -11;
  const commands = [];

  // The five skyline washes at x 500 (p(.05) ≈ -1), stepping down 22 px.
  for (let i = 0; i < 5; i += 1) {
    commands.push({
      kind: "fill",
      sceneRole: "sky-stripe",
      stripe: i,
      path: rectPath(500 - 1, 440 + i * 22 + ((t * 4) % 22), 300, 3 + i),
      fill: stripeLow,
      live: true,
      motion: { loop: "neonRing", duration: MOTION_TIMINGS.neonRing },
    });
  }

  // The windows: 110 seeded lights (seed 5) at x -100..1400 shifted by
  // q, y 560..660; on when sin(t*0.4 + phase) > -0.3. Dimmed to 55% so
  // the scenery never competes with the players' accents.
  const rnd = seeded(5);
  const windowOmega = tau / MOTION_TIMINGS.windowSwitch;
  for (let i = 0; i < 110; i += 1) {
    const x = rnd() * 1500 - 100 + Q;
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

  // The monorail: four cars crossing the frame on the rail band at the
  // mock's 190 px/s wrap 2600, shifted by q.
  const m = ((t * 190) % MONORAIL_SPAN) - 500 + Q;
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

  // The old floating ring's glow stays behind the new rooftop billboard
  // (the mock mutes only the old ring arc); painted as concentric discs.
  commands.push(
    ...paintedGlow(210 + Q, 360, 120, 0.3, shadow, 8, "billboard-glow").map(
      (cmd) => ({
        ...cmd,
        live: true,
        motion: { loop: "neonRing", duration: MOTION_TIMINGS.neonRing },
      }),
    ),
  );

  // The rooftop billboard at a = 150 + q: two posts, a 150×105 board, a
  // pink circle and a cyan zigzag that stutter (alpha .3 for the first
  // 0.12 s of each 5 s cycle, else 1).
  const a = 150 + Q;
  const stutter = t % MOTION_TIMINGS.neonRing < MOTION_TIMINGS.neonRingStutter;
  const boardAlpha = stutter ? 0.3 : 1;
  commands.push({
    kind: "fill",
    sceneRole: "billboard",
    part: "post",
    side: 0,
    path: rectPath(a + 20, 400, 8, 120),
    fill: night,
    live: true,
    motion: { loop: "neonRing", duration: MOTION_TIMINGS.neonRing },
  });
  commands.push({
    kind: "fill",
    sceneRole: "billboard",
    part: "post",
    side: 1,
    path: rectPath(a + 120, 400, 8, 120),
    fill: night,
    live: true,
    motion: { loop: "neonRing", duration: MOTION_TIMINGS.neonRing },
  });
  commands.push({
    kind: "fill",
    sceneRole: "billboard",
    part: "board",
    path: rectPath(a, 300, 150, 105),
    fill: night,
    live: true,
    motion: { loop: "neonRing", duration: MOTION_TIMINGS.neonRing },
  });
  commands.push({
    kind: "stroke",
    sceneRole: "billboard-sign",
    part: "ring",
    path: circlePath(a + 55, 352, 28),
    stroke: shadow,
    width: 5,
    alpha: boardAlpha,
    live: true,
    motion: { loop: "neonRing", duration: MOTION_TIMINGS.neonRing },
  });
  commands.push({
    kind: "stroke",
    sceneRole: "billboard-sign",
    part: "zigzag",
    path: `M${a + 95} 380 Q${a + 115} 310 ${a + 135} 380`,
    stroke: cyan,
    width: 5,
    alpha: boardAlpha,
    live: true,
    motion: { loop: "neonRing", duration: MOTION_TIMINGS.neonRing },
  });

  // The wrapper's five horizontal washes over the skyline at x 505
  // (p(.05) ≈ -1), y 450 + i*18, 270 wide.
  for (let i = 0; i < 5; i += 1) {
    commands.push({
      kind: "fill",
      sceneRole: "sky-wash",
      wash: i,
      path: rectPath(505 - 1, 450 + i * 18, 270, 3 + i),
      fill: stripeHigh,
      live: true,
      motion: { loop: "neonRing", duration: MOTION_TIMINGS.neonRing },
    });
  }

  // The falling star: visible for the first 0.7 s of each 4 s cycle.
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

  return commands;
}

/** The front frame's static part — four sagging cables across the top,
 * the right mast/street lamp (pole, curved arm, head, base) in near-black
 * fill.near. (The v3 mock draws no left fire-escape mass.) */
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
  return shifted(commands, -40);
}

/** The front frame's live part — the Neon dusk's front frame is entirely
 * static (cables, mast and lamp); nothing live hangs from it. */
export function buildFrontLive() {
  return [];
}

/** B149: the level's own air particles (moved out of the live layer) —
 * the mock-up's motes() recipe, seeded and deterministic. */
export function buildAir({ theme, motionTime = 0 } = {}) {
  return buildAirFor(theme, motionTime);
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
  buildAir,
  buildFrontStatic,
  buildFrontLive,
  // The mock-up's surface props: the aerial on every sixth column
  // (i%6 == 0, i ≈ col+16 against the mock-up's own grid), fill.near.
  props: Object.freeze(
    Array.from({ length: 21 }, (_, k) =>
      Object.freeze({
        id: `neon-dusk-prop-${k + 1}`,
        column: 2 + k * 6,
        shape: "aerial",
      }),
    ),
  ),
});

export default scene;
