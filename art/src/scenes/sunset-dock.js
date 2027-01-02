// art/src/scenes/sunset-dock.js — the Sunset dock level scene (B118, revised by B151).
//
// The design of record is docs/design/mockups/2027-01-01-level-mockups.html
// level #2 — the fourth version of the mock-up, which revised the harbour:
// "varied boats, a lighthouse, cargo on a real crane jib" (object L[0] with
// the V2 Harbour Town override and the -55 px hero lift). The v1 reference
// (20-level-scenes-reference.js) is superseded. This module is the scene's
// own home: its shapes, positions, colours and timings live HERE, and the
// renderer only draws the commands these builders return. Colours are
// palette tokens or the map's generated theme colours (never a hex literal
// in the renderer). Nothing here is solid.
//
// The mock-up's four design notes for this level:
//   Setting:  Harbor at golden hour: two depths of cranes and moored boats.
//   Animation: The reflection shimmers, a cargo crate swings and gulls
//             cross.
//   Front frame: Ropes and a piling frame the view; lanterns sway from the
//             cables.
//   Lighting and risk: The warm gold drop shadow and the low sun make this
//             the clearest read. Use it as the baseline map.
//
// The far layer is the low ridge and three cranes (mast, jib and two guy
// cables, at the mock-up's 120/330/1050); the middle layer is the quay,
// the lighthouse with its lit lamp room, the three varied boats (one
// sailing boat and two working boats with booms) and the cargo crane (mast,
// jib, head block, stays and rungs); the live layer adds the 30-dash gold
// reflection shimmer, the cargo crate swinging on the jib and the five
// crossing gulls; the front frame is the two overhead cables, the piling
// mast with its rungs and the two swaying lanterns; the surface props are
// the mock-up's pilings-with-a-lamp (i%9 == 0) and short mooring posts
// (i%9 1..4). The lift puts the hero scenery 55 px higher, clear of the
// real terrain. Light is painted, not glowed (B58): the lantern light is
// three concentric discs, no radial gradient, no shadow blur.

import { resolve } from "../palette.js";
import { MOTION_TIMINGS } from "../ui/motion.js";
import { buildAirFor } from "./air.js";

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

/** The mock-up's line() for a 3-point quadratic [x0,y0, cx,cy, x1,y1]. */
function quadPath(p) {
  return `M${p[0]} ${p[1]} Q${p[2]} ${p[3]} ${p[4]} ${p[5]}`;
}

/** The seeded generator the recipe's shapes are drawn with — the same
 * LCG the mockup's R() runs, reseeded per build (seed 11+n far for L
 * index n = 0) so the ridge matches the reference frame. */
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** A painted halo for the mock-up's radial-gradient glow() (B58's rule:
 * light is painted, not glowed). `steps` concentric discs of the same
 * colour whose alphas solve the cumulative opacity to a linear falloff
 * A*(1 - r/R) — no radial gradient, no blur, no filter. */
function paintedGlow(cx, cy, radius, maxAlpha, fill, steps = 8) {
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
    sceneRole: "sun-halo",
    radius: r,
    path: dotPath(cx, cy, r),
    fill,
    alpha,
  }));
}

/** Shift a layer's command stream horizontally (the committed reference
 * frames were captured with the mock's eased camera pan at cam ≈ 0.17:
 * p(.15) ≈ -2 px, p(.4) ≈ -6 px, p(1.45) ≈ -22 px). */
function shifted(commands, dx) {
  return commands.map((cmd) => {
    const t = Array.isArray(cmd.translate) ? cmd.translate : [0, 0];
    return Object.freeze({ ...cmd, translate: [t[0] + dx, t[1]] });
  });
}

/** The far layer — the low ridge (y 560, amplitude 40, step 90, seeded 11)
 * and the two depths of cranes: three masts with crossarms and two guy
 * cables each at the mock-up's 120 / 330 / 1050 positions. */
export function buildFar({ theme }) {
  const rnd = seeded(11);
  const far = colorOf("theme.hills", theme);
  const ink = colorOf("fill.near", theme);
  const commands = [];
  // The level's golden-hour backdrop under the global amber haze bands:
  // the haze clips below y=340 and washes the warm sky toward yellow, so
  // the far layer repaints the mock's lower-sky band in a pre-compensated
  // palette token (the ridge and cranes are drawn on top of it).
  commands.push({
    kind: "fill",
    sceneRole: "dock-backdrop",
    path: rectPath(LEFT, 340, FULL_W, 380),
    fill: colorOf("scene.dockSky", theme),
  });
  const ridge = [[LEFT, 720]];
  for (let a = -240; a <= 1520; a += 90) ridge.push([a, 560 - rnd() * 40]);
  ridge.push([1520, 720]);
  commands.push({
    kind: "fill",
    sceneRole: "hills",
    path: polyPath(ridge),
    fill: far,
  });
  for (const a of [120, 330, 1050]) {
    commands.push({
      kind: "fill",
      sceneRole: "far-crane",
      crane: "mast",
      stand: a,
      path: rectPath(a, 330, 14, 240),
      fill: far,
    });
    commands.push({
      kind: "fill",
      sceneRole: "far-crane",
      crane: "jib",
      stand: a,
      path: rectPath(a - 40, 330, 190, 12),
      fill: far,
    });
    commands.push({
      kind: "stroke",
      sceneRole: "far-crane",
      crane: "cable",
      stand: a,
      side: 0,
      path: quadPath([a + 7, 270, a + 60, 300, a + 150, 336]),
      stroke: far,
      width: 4,
    });
    commands.push({
      kind: "stroke",
      sceneRole: "far-crane",
      crane: "cable",
      stand: a,
      side: 1,
      path: quadPath([a + 7, 270, a - 20, 300, a - 40, 336]),
      stroke: far,
      width: 4,
    });
  }
  return shifted(commands, -2);
}

/** One of the mock-up's boats (hull, mast, two sails when `sail`, or two
 * booms on the working boats) drawn at (a, y) scaled by s. */
function boatCommands(a, y, s, sail, ink, lowInk) {
  const commands = [];
  commands.push({
    kind: "fill",
    sceneRole: "dock-boat",
    boat: "hull",
    scale: s,
    path: polyPath([
      [a - 80 * s, y - 22 * s],
      [a + 95 * s, y - 30 * s],
      [a + 62 * s, y + 8 * s],
      [a - 58 * s, y + 8 * s],
    ]),
    fill: lowInk,
  });
  commands.push({
    kind: "fill",
    sceneRole: "dock-boat",
    boat: "mast",
    scale: s,
    path: rectPath(a, y - 190 * s, 5 * s, 170 * s),
    fill: ink,
  });
  if (sail) {
    commands.push({
      kind: "fill",
      sceneRole: "dock-boat",
      boat: "sail",
      side: 0,
      scale: s,
      path: polyPath([
        [a + 9 * s, y - 182 * s],
        [a + 78 * s, y - 48 * s],
        [a + 9 * s, y - 48 * s],
      ]),
      fill: ink,
    });
    commands.push({
      kind: "fill",
      sceneRole: "dock-boat",
      boat: "sail",
      side: 1,
      scale: s,
      path: polyPath([
        [a - 5 * s, y - 165 * s],
        [a - 62 * s, y - 42 * s],
        [a - 5 * s, y - 42 * s],
      ]),
      fill: ink,
    });
  } else {
    for (const v of [150, 105]) {
      commands.push({
        kind: "fill",
        sceneRole: "dock-boat",
        boat: "boom",
        boom: v,
        scale: s,
        path: rectPath(a - 40 * s, y - v * s, 85 * s, 9 * s),
        fill: v === 150 && s > 1 ? ink : lowInk,
      });
    }
  }
  return commands;
}

/** The middle layer's static part — the quay, the lighthouse with its lit
 * lamp room, three varied boats and the cargo crane (mast, jib, head block,
 * stays and rungs), all lifted 55 px clear of the real terrain (the mock's
 * V2 lift), with the lower quay band restored underneath (baked at 1/2 by
 * B104, seeded 23 as the mock's bake(23+n) for n=0). */
export function buildMidStatic({ theme }) {
  const quay = colorOf("design.plum", theme);
  const ink = colorOf("ui.hover", theme);
  const lowInk = colorOf("scene.dockInkLow", theme);
  const lowQuay = colorOf("scene.dockQuayLow", theme);
  const lamp = colorOf("theme.sun", theme);
  const commands = [];
  const L = -55;
  // The mock-up's sky glow around the low sun (glow(sun, r*4 = 300, .5)),
  // painted as concentric discs (B58) at the back of the middle layer so
  // it sits behind the harbour shape and is not washed by the far haze.
  for (const cmd of paintedGlow(900, 520, 300, 0.5, lamp, 10)) {
    commands.push(cmd);
  }

  // The quay band behind the harbour (y 515 -> 460 after the lift).
  commands.push({
    kind: "fill",
    sceneRole: "dock-quay",
    path: rectPath(LEFT, 515 + L, FULL_W, 210),
    fill: lowQuay,
  });
  // The near bank mound at the left.
  commands.push({
    kind: "fill",
    sceneRole: "dock-quay",
    quay: "bank",
    path: polyPath([
      [LEFT, 540 + L],
      [LEFT, 480 + L],
      [200, 495 + L],
      [250, 540 + L],
    ]),
    fill: lowInk,
  });

  // The lighthouse: tower, lamp room, roof and the lit lamp window.
  commands.push({
    kind: "fill",
    sceneRole: "lighthouse",
    part: "tower",
    path: polyPath([
      [55, 490 + L],
      [72, 270 + L],
      [108, 270 + L],
      [125, 492 + L],
    ]),
    fill: ink,
  });
  commands.push({
    kind: "fill",
    sceneRole: "lighthouse",
    part: "lamp-room",
    path: rectPath(62, 245 + L, 56, 28),
    fill: ink,
  });
  commands.push({
    kind: "fill",
    sceneRole: "lighthouse",
    part: "roof",
    path: polyPath([
      [60, 245 + L],
      [90, 215 + L],
      [120, 245 + L],
    ]),
    fill: ink,
  });
  commands.push({
    kind: "fill",
    sceneRole: "lighthouse",
    part: "light",
    path: rectPath(78, 251 + L, 24, 16),
    fill: lamp,
  });

  // The three varied boats: a sailing boat and two working boats.
  for (const cmd of boatCommands(360, 528 + L, 1.1, 1, ink, lowInk)) commands.push(cmd);
  for (const cmd of boatCommands(800, 515 + L, 0.65, 0, ink, lowInk)) commands.push(cmd);
  for (const cmd of boatCommands(1180, 540 + L, 1.3, 0, ink, lowInk)) commands.push(cmd);

  // The cargo crane: mast, jib, head block, two stays, the head and rungs.
  commands.push({
    kind: "fill",
    sceneRole: "piling-frame",
    frame: "mast",
    path: rectPath(560, 140 + L, 16, 400),
    fill: ink,
  });
  commands.push({
    kind: "fill",
    sceneRole: "piling-frame",
    frame: "jib",
    path: rectPath(470, 150 + L, 330, 12),
    fill: ink,
  });
  commands.push({
    kind: "fill",
    sceneRole: "piling-frame",
    frame: "head-block",
    path: rectPath(478, 162 + L, 46, 30),
    fill: ink,
  });
  commands.push({
    kind: "stroke",
    sceneRole: "piling-frame",
    frame: "stay",
    side: 0,
    path: quadPath([568, 90 + L, 640, 110 + L, 795, 150 + L]),
    stroke: ink,
    width: 3,
  });
  commands.push({
    kind: "stroke",
    sceneRole: "piling-frame",
    frame: "stay",
    side: 1,
    path: quadPath([568, 90 + L, 530, 110 + L, 478, 150 + L]),
    stroke: ink,
    width: 3,
  });
  commands.push({
    kind: "fill",
    sceneRole: "piling-frame",
    frame: "head",
    path: rectPath(565, 90 + L, 6, 55),
    fill: ink,
  });
  for (let y = 170; y < 500; y += 34) {
    commands.push({
      kind: "stroke",
      sceneRole: "piling-frame",
      frame: "rung",
      rung: y,
      path: quadPath([560, y + L, 568, y + 17 + L, 576, y + 34 + L]),
      stroke: ink,
      width: 2,
    });
  }

  // The lift restores the lower quay band underneath (untranslated).
  commands.push({
    kind: "fill",
    sceneRole: "dock-quay",
    quay: "lower",
    path: rectPath(LEFT, 560, FULL_W, 170),
    fill: lowQuay,
  });
  return shifted(commands, -6);
}

/** The live layer — the 30-dash gold reflection shimmering on the water,
 * the cargo crate swinging on the jib and the five gulls crossing the sky.
 * Everything rides the mock's -55 px lift. All periods are the named
 * timings in motion.js (no invented duration here). */
export function buildLive({ motionTime = 0, theme, sun = { x: 900, y: 520 } }) {
  const t = motionTime;
  const tau = Math.PI * 2;
  const commands = [];
  const ink = colorOf("ui.hover", theme);
  const gold = colorOf("theme.sun", theme);
  const L = -55;

  // The reflection shimmer: 30 gold dashes (x = 840 - i*3 + sin(t*2+i)*20,
  // y = 522 + i*4 after the -55 lift, width 120 + i*6, alpha 0x55).
  const refOmega = tau / MOTION_TIMINGS.dockReflection;
  for (let i = 0; i < 30; i += 1) {
    const sway = (Math.sin(refOmega * t + i) - Math.sin(i)) * 20;
    commands.push({
      kind: "fill",
      sceneRole: "water-glint",
      glint: i,
      path: rectPath(840 - i * 3, 522 + i * 4 + L, 120 + i * 6, 2),
      fill: gold,
      alpha: 0.333,
      translate: [sway, 0],
      live: true,
      motion: { loop: "dockReflection", duration: MOTION_TIMINGS.dockReflection },
    });
  }

  // The cargo crate swings on its cable from the jib end.
  const crateOmega = tau / MOTION_TIMINGS.crateSwing;
  const swing = Math.sin(crateOmega * t) * 14;
  commands.push({
    kind: "stroke",
    sceneRole: "dock-crate",
    part: "cable",
    path: quadPath([770, 162 + L, 770, 220 + L, 770 + swing, 285 + L]),
    stroke: ink,
    width: 3,
    live: true,
    motion: { loop: "crateSwing", duration: MOTION_TIMINGS.crateSwing },
  });
  commands.push({
    kind: "fill",
    sceneRole: "dock-crate",
    part: "crate",
    path: rectPath(740 + swing, 285 + L, 60, 40),
    fill: ink,
    live: true,
    motion: { loop: "crateSwing", duration: MOTION_TIMINGS.crateSwing },
  });

  // The five gulls cross the sky, wings flapping.
  const flapOmega = tau / MOTION_TIMINGS.gullFlap;
  for (let i = 0; i < 5; i += 1) {
    const a = ((t * 35 + i * 90) % 1500) - 100;
    const b = 190 + i * 22 + Math.sin(t + i) * 20 + L;
    const f = Math.sin(flapOmega * t + i) * 9;
    commands.push({
      kind: "stroke",
      sceneRole: "dock-gull",
      gull: i,
      path:
        `M${a - 16} ${b - f} Q${a - 6} ${b - 6} ${a} ${b} ` +
        `M${a} ${b} Q${a + 6} ${b - 6} ${a + 16} ${b - f}`,
      stroke: ink,
      width: 3,
      live: true,
      motion: { loop: "gullsCross", duration: MOTION_TIMINGS.gullsCross },
    });
  }
  return shifted(commands, -6);
}

/** The front frame's static part — the two overhead ropes and the piling
 * mast with its rungs (all near-black, fill.near). */
export function buildFrontStatic({ theme }) {
  const near = colorOf("fill.near", theme);
  const commands = [];
  commands.push({
    kind: "stroke",
    sceneRole: "front-cable",
    cable: 0,
    path: quadPath([-200, 20, 300, 150, 700, -10]),
    stroke: near,
    width: 9,
  });
  commands.push({
    kind: "stroke",
    sceneRole: "front-cable",
    cable: 1,
    path: quadPath([600, -10, 1000, 130, 1480, 10]),
    stroke: near,
    width: 7,
  });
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
      rung: y,
      path: rectPath(1394, y, 72, 8),
      fill: near,
    });
  }
  return shifted(commands, -22);
}

/** The front frame's live lanterns swinging from the overhead ropes. */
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
      path: quadPath([a, top, a, len, e, len + 60]),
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
        glow: gr,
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
  return shifted(commands, -22);
}

/** B149: the level's own air particles (moved out of the live layer) —
 * the mock-up's warm gold motes, seeded and deterministic. */
export function buildAir({ theme, motionTime = 0 } = {}) {
  return buildAirFor(theme, motionTime);
}

/** B151: the mock-up's props — a piling with a lamp on columns ≡2 mod 9
 * (i%9 == 0) and a short mooring post on columns ≡3..6 mod 9 (i%9 1..4),
 * matching the mock's a = -155 + i*10 grid (column i-16). Each belongs to
 * its column and vanishes when that column is carved. */
function propList() {
  const props = [];
  let n = 0;
  for (let col = 0; col < 128; col += 1) {
    const mod = (col + 16) % 9;
    if (mod === 0) {
      n += 1;
      props.push(Object.freeze({ id: `sunset-dock-prop-${n}`, column: col, shape: "piling-lamp" }));
    } else if (mod >= 1 && mod <= 4) {
      n += 1;
      props.push(Object.freeze({ id: `sunset-dock-prop-${n}`, column: col, shape: "mooring-post" }));
    }
  }
  return props;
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
  buildAir,
  buildFrontStatic,
  buildFrontLive,
  props: Object.freeze(propList()),
});

export default scene;
