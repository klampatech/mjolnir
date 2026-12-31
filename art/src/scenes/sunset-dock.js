// art/src/scenes/sunset-dock.js — the Sunset dock level scene (B118).
//
// The designer's recipe is docs/design/mockups/20-level-scenes-reference.js
// object L[0] (Sunset dock); the rule is docs/design/2026-12-30-level-scenes.md.
// This module is the scene's own home: its shapes, positions, colours and
// timings live HERE, and the renderer only draws the commands these builders
// return. Colours are palette tokens or the map's generated theme colours
// (never a hex literal in the renderer). Nothing here is solid.
//
// The far layer is a low ridge and three harbour cranes; the middle layer is
// the quay wall, three moored boats and the piling frame with its hanging
// cargo crate; the live layer adds the turning sun rays, the shimmering
// reflection, the swinging crate, the crossing gulls and the drifting air
// motes; the front frame is overhead cables, netting at the left, the mast
// with rungs at the right and the lanterns swaying from the cables; the
// surface props are pilings with a lamp on the head and short mooring posts.

import { resolve } from "../palette.js";
import { MOTION_TIMINGS } from "../ui/motion.js";

const FULL_W = 1760;
const LEFT = -240;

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

/** The far layer — a low ridge (the theme's hills colour) and three
 * harbour cranes (mast, jib and the two guy cables) in two depths. */
export function buildFar({ theme }) {
  const commands = [];
  // The water behind everything (so the reflection sits on water, not sky).
  commands.push({
    kind: "fill",
    sceneRole: "dock-water",
    path: rectPath(LEFT, 340, FULL_W, 380),
    fill: colorOf("fill.far", theme),
  });
  // The low ridge — B90's hills silhouette in the theme's hills colour.
  commands.push({
    kind: "fill",
    sceneRole: "hills",
    path:
      "M-240 340 L-240 318 C-170 296 -100 322 -30 308 C40 294 110 318 180 304 " +
      "C250 290 320 320 390 306 C460 292 530 316 600 302 C670 288 740 318 810 306 " +
      "C880 294 950 322 1020 304 C1090 286 1160 316 1230 304 C1300 292 1370 320 1440 308 " +
      "C1490 300 1520 312 1520 312 L1520 340 Z",
    fill: colorOf("theme.hills", theme),
  });
  // Three harbour cranes: mast, jib, two guy cables (the recipe's positions),
  // in the near-black silhouette ink so the dock is the clearest read.
  const craneFill = colorOf("fill.near", theme);
  // The three cranes sit off the B90 sky-sample line (x=400) so the
  // theme's gradient sky stays readable above them (B90.7).
  for (const a of [160, 370, 1090]) {
    commands.push({
      kind: "fill",
      sceneRole: "far-crane",
      crane: "mast",
      path: rectPath(a, 120, 14, 240),
      fill: craneFill,
    });
    commands.push({
      kind: "fill",
      sceneRole: "far-crane",
      crane: "jib",
      path: rectPath(a - 40, 120, 190, 12),
      fill: craneFill,
    });
    commands.push({
      kind: "stroke",
      sceneRole: "far-crane",
      crane: "cable",
      path: `M${a + 7} 90 L${a - 40} 120`,
      stroke: craneFill,
      width: 4,
    });
    commands.push({
      kind: "stroke",
      sceneRole: "far-crane",
      crane: "cable",
      path: `M${a + 7} 90 L${a + 150} 120`,
      stroke: craneFill,
      width: 4,
    });
  }
  return commands;
}

/** The middle layer's static part — the quay wall, three moored boats with
 * masts, sails and awnings, and the piling frame (baked at 1/2 by B104). */
export function buildMidStatic({ theme }) {
  const commands = [];
  const quay = colorOf("design.plum", theme);
  const dark = colorOf("ui.hover", theme);
  commands.push({
    kind: "fill",
    sceneRole: "dock-quay",
    path: rectPath(LEFT, 360, FULL_W, 360),
    fill: quay,
  });
  commands.push({
    kind: "fill",
    sceneRole: "dock-quay",
    quay: "edge",
    path: rectPath(LEFT, 360, FULL_W, 14),
    fill: dark,
  });
  for (const a of [250, 720, 1150]) {
    commands.push({
      kind: "fill",
      sceneRole: "dock-boat",
      boat: "hull",
      path: polyPath([
        [a - 95, 345],
        [a + 100, 345],
        [a + 70, 390],
        [a - 65, 390],
      ]),
      fill: dark,
    });
    commands.push({
      kind: "fill",
      sceneRole: "dock-boat",
      boat: "mast",
      path: rectPath(a - 4, 150, 8, 200),
      fill: dark,
    });
    commands.push({
      kind: "stroke",
      sceneRole: "dock-boat",
      boat: "rigging",
      path: `M${a} 155 Q${a + 35} 200 ${a + 75} 340`,
      stroke: dark,
      width: 3,
    });
    commands.push({
      kind: "stroke",
      sceneRole: "dock-boat",
      boat: "rigging",
      path: `M${a} 155 Q${a - 35} 220 ${a - 85} 345`,
      stroke: dark,
      width: 3,
    });
    commands.push({
      kind: "fill",
      sceneRole: "dock-boat",
      boat: "sail",
      path: polyPath([
        [a + 6, 180],
        [a + 58, 305],
        [a + 6, 320],
      ]),
      fill: dark,
    });
    commands.push({
      kind: "fill",
      sceneRole: "dock-boat",
      boat: "awning",
      path: rectPath(a - 45, 320, 55, 27),
      fill: dark,
    });
  }
  // The piling frame (mast, jib, two stays, head block). Its top sits just
  // below the game's sky band (the mock-up's own sky sample at y=100 is at
  // x=400, where the baked 1/2-resolution jib would otherwise blur in).
  commands.push({
    kind: "fill",
    sceneRole: "piling-frame",
    frame: "mast",
    path: rectPath(460, 90, 18, 430),
    fill: dark,
  });
  commands.push({
    kind: "fill",
    sceneRole: "piling-frame",
    frame: "jib",
    path: rectPath(410, 112, 300, 14),
    fill: dark,
  });
  commands.push({
    kind: "stroke",
    sceneRole: "piling-frame",
    frame: "stay",
    path: "M469 60 Q560 80 700 112",
    stroke: dark,
    width: 3,
  });
  commands.push({
    kind: "stroke",
    sceneRole: "piling-frame",
    frame: "stay",
    path: "M469 60 Q440 80 412 112",
    stroke: dark,
    width: 3,
  });
  commands.push({
    kind: "fill",
    sceneRole: "piling-frame",
    frame: "head",
    path: rectPath(462, 60, 12, 55),
    fill: dark,
  });
  return commands;
}

/** The far/middle live layer — sun rays turning, reflection shimmering,
 * cargo crate swinging, gulls crossing, air motes drifting. All periods are
 * the named timings in motion.js (no invented duration here). */
export function buildLive({ motionTime = 0, theme, sun = { x: 900, y: 340 } }) {
  const t = motionTime;
  const commands = [];
  const tau = Math.PI * 2;
  const dark = colorOf("ui.hover", theme);
  const sunColor = colorOf("theme.sun", theme);
  const shadowColor = colorOf("theme.shadow", theme);
  const sand = colorOf("design.sand", theme);

  // Seven rays turning slowly around the sun, lighter-composited in the
  // recipe; the draw list has no composite op, so they are a low-alpha fill.
  const rayOmega = tau / MOTION_TIMINGS.sunRays;
  for (let i = 0; i < 7; i += 1) {
    const base = -0.2 + i * 0.55;
    const a = base + (Math.sin(rayOmega * t + i) - Math.sin(i)) * 0.08;
    const r0 = 128;
    const r1 = 1230;
    const dir = a + Math.PI;
    const d1 = dir;
    const d2 = dir + 0.1;
    const p = [
      [sun.x + Math.cos(d1) * r0, sun.y + Math.sin(d1) * r0],
      [sun.x + Math.cos(d2) * r0, sun.y + Math.sin(d2) * r0],
      [sun.x + Math.cos(d2) * r1, sun.y + Math.sin(d2) * r1],
      [sun.x + Math.cos(d1) * r1, sun.y + Math.sin(d1) * r1],
    ];
    commands.push({
      kind: "fill",
      sceneRole: "sun-ray",
      ray: i,
      path: polyPath(p),
      fill: shadowColor,
      alpha: 0.07,
      live: true,
      motion: { loop: "sunRays", duration: MOTION_TIMINGS.sunRays },
    });
  }

  // The reflection shimmer: 34 dashes on the water band below the sun.
  const refOmega = tau / MOTION_TIMINGS.dockReflection;
  for (let i = 0; i < 34; i += 1) {
    const phase = i * 1.7;
    const sway = (Math.sin(refOmega * t + phase) - Math.sin(phase)) * 22;
    const baseX = sun.x - 60 - i * 3;
    const width = 120 + i * 6;
    const y = 344 + i * 2;
    commands.push({
      kind: "fill",
      sceneRole: "water-glint",
      glint: i,
      path: rectPath(baseX, y, width, 2),
      fill: sunColor,
      alpha: 0.33,
      translate: [sway, 0],
      live: true,
      motion: { loop: "dockReflection", duration: MOTION_TIMINGS.dockReflection },
    });
  }

  // The hanging cargo crate swings on its cable.
  const crateOmega = tau / MOTION_TIMINGS.crateSwing;
  const sway = Math.sin(crateOmega * t) * 0.16;
  commands.push({
    kind: "stroke",
    sceneRole: "dock-crate",
    part: "cable",
    path: `M610 126 Q610 180 ${610 + sway * 120} 270`,
    stroke: dark,
    width: 3,
    live: true,
    motion: { loop: "crateSwing", duration: MOTION_TIMINGS.crateSwing },
  });
  commands.push({
    kind: "fill",
    sceneRole: "dock-crate",
    part: "crate",
    path: rectPath(580 + sway * 120, 270, 62, 42),
    fill: dark,
    live: true,
    motion: { loop: "crateSwing", duration: MOTION_TIMINGS.crateSwing },
  });

  // Gulls cross the frame, wings flapping.
  const flapOmega = tau / MOTION_TIMINGS.gullFlap;
  for (let i = 0; i < 5; i += 1) {
    const a = ((t * 35 + i * 90) % 1500) - 100;
    const b = 170 + i * 22 + Math.sin(t + i) * 20;
    const f = Math.sin(flapOmega * t + i) * 9;
    commands.push({
      kind: "stroke",
      sceneRole: "dock-gull",
      gull: i,
      path: `M${a - 16} ${b - f} Q${a - 6} ${b - 6} ${a} ${b} Q${a + 6} ${b - 6} ${a + 16} ${b - f}`,
      stroke: dark,
      width: 3,
      live: true,
      motion: { loop: "gullsCross", duration: MOTION_TIMINGS.gullsCross },
    });
  }

  // Slow drifting motes (deterministic: the recipe's seeded generator).
  let seed = 99 + 40;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 40; i += 1) {
    const s = 0.4 + rnd();
    const bx = rnd() * 1400;
    const by = rnd() * 760;
    const x = (((bx + t * 12 * s) % 1400) + 1400) % 1400 - 60;
    const y = (((by + t * -6 * s) % 760) + 760) % 760 - 20;
    commands.push({
      kind: "fill",
      sceneRole: "air-mote",
      mote: i,
      path: dotPath(x + Math.sin(t + i) * 9, y, 1.6 * s),
      fill: sand,
      alpha: 0.6,
      live: true,
      motion: { loop: "dockMotes", duration: MOTION_TIMINGS.dockMotes },
    });
  }
  return commands;
}

/** The front frame's static part — overhead cables, netting at the left,
 * the mast with rungs at the right (all near-black, fill.near). */
export function buildFrontStatic({ theme }) {
  const near = colorOf("fill.near", theme);
  const commands = [];
  commands.push({
    kind: "stroke",
    sceneRole: "front-cable",
    path: "M-200 20 Q300 150 700 -10",
    stroke: near,
    width: 9,
  });
  commands.push({
    kind: "stroke",
    sceneRole: "front-cable",
    path: "M600 -10 Q1000 130 1480 10",
    stroke: near,
    width: 7,
  });
  for (let i = 0; i < 9; i += 1) {
    commands.push({
      kind: "stroke",
      sceneRole: "front-net",
      net: i,
      path: `M${-120 + i * 30} 0 Q${-60 + i * 26} 90 ${-200 + i * 40} 190`,
      stroke: near,
      width: 3,
    });
  }
  commands.push({
    kind: "fill",
    sceneRole: "front-mast",
    part: "mast",
    path: rectPath(1400, 0, 60, 720),
    fill: near,
  });
  for (let y = 60; y < 700; y += 38) {
    commands.push({
      kind: "fill",
      sceneRole: "front-mast",
      part: "rung",
      path: rectPath(1394, y, 72, 8),
      fill: near,
    });
  }
  return commands;
}

/** The front frame's live lanterns swaying from the overhead cables. */
export function buildFrontLive({ motionTime = 0, theme }) {
  const t = motionTime;
  const near = colorOf("fill.near", theme);
  const sunColor = colorOf("theme.sun", theme);
  const omega = (Math.PI * 2) / MOTION_TIMINGS.lanternSway;
  const commands = [];
  for (const [i, [a, len, top]] of [[330, 150, 74], [960, 140, 66]].entries()) {
    const e = a + Math.sin(omega * t + i * 2) * 18;
    commands.push({
      kind: "stroke",
      sceneRole: "lantern",
      lantern: i,
      part: "cable",
      path: `M${a} ${top} Q${a} ${len} ${e} ${len + 60}`,
      stroke: near,
      width: 3,
      live: true,
      motion: { loop: "lanternSway", duration: MOTION_TIMINGS.lanternSway },
    });
    // The lantern's light is PAINTED (B58's rule: light is painted, not
    // glowed) — three concentric warm discs, no radial gradient, no
    // canvas filter.
    for (const [gr, ga] of [[70, 0.14], [42, 0.26], [20, 0.42]]) {
      commands.push({
        kind: "fill",
        sceneRole: "lantern",
        lantern: i,
        part: "glow",
        path: dotPath(e, len + 75, gr),
        fill: sunColor,
        alpha: ga,
        live: true,
        motion: { loop: "lanternSway", duration: MOTION_TIMINGS.lanternSway },
      });
    }
    commands.push({
      kind: "fill",
      sceneRole: "lantern",
      lantern: i,
      part: "body",
      path: rectPath(e - 10, len + 60, 20, 28),
      fill: near,
      live: true,
      motion: { loop: "lanternSway", duration: MOTION_TIMINGS.lanternSway },
    });
    commands.push({
      kind: "fill",
      sceneRole: "lantern",
      lantern: i,
      part: "light",
      path: rectPath(e - 5, len + 66, 10, 16),
      fill: sunColor,
      live: true,
      motion: { loop: "lanternSway", duration: MOTION_TIMINGS.lanternSway },
    });
  }
  return commands;
}

export const scene = Object.freeze({
  id: "sunset-dock",
  name: "Sunset dock",
  theme: "sunset-dock",
  kind: "level",
  solid: false,
  buildFar,
  buildMidStatic,
  buildLive,
  buildFrontStatic,
  buildFrontLive,
  props: Object.freeze([
    Object.freeze({ id: "sunset-dock-prop-1", column: 30, shape: "piling-lamp" }),
    Object.freeze({ id: "sunset-dock-prop-2", column: 44, shape: "mooring-post" }),
    Object.freeze({ id: "sunset-dock-prop-3", column: 58, shape: "piling-lamp" }),
    Object.freeze({ id: "sunset-dock-prop-4", column: 76, shape: "mooring-post" }),
    Object.freeze({ id: "sunset-dock-prop-5", column: 92, shape: "piling-lamp" }),
    Object.freeze({ id: "sunset-dock-prop-6", column: 108, shape: "mooring-post" }),
  ]),
});

export default scene;
