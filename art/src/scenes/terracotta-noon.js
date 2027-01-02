// art/src/scenes/terracotta-noon.js — the Terracotta noon level scene
// (B148 slot, filled by B157 to the 2027-01-01 mock-up's level #8, object
// L[7] with the V3 revision and the V4 far override + detail pass).
//
// The design of record is docs/design/mockups/2027-01-01-level-mockups.html
// level #8 (its own #level-8 hash, object L[7]): the theme is
// terracotta-noon and the map is Warmtower. This module is the scene's own
// home: its shapes, positions, colours and timings live HERE, and the
// renderer only draws the commands these builders return. Colours are
// palette tokens or the map's generated theme colours (never a hex literal
// in the renderer). Nothing here is solid.
//
// The mock-up's four design notes for this level (the current V3 text the
// mock displays):
//   Setting:  A domed beacon tower over a lamp-lit adobe town, before a banded sun and layered mesas.
//   Animation: The beacon burns, a hot-air balloon drifts and high cloud bars move.
//   Front frame: Slim adobe arch shoulders in the top corners with one hanging lamp. Sides and bottom stay open.
//   Lighting and risk: Turquoise and terracotta with cream highlights.
// The brief's earlier V2 wording of the same four notes:
//   Setting:  A furnace-crowned watchtower over an adobe town.
//   Animation: The beacon flickers and a cargo balloon drifts.
//   Front frame: Awning scallops in the corners.
//   Lighting and risk: Turquoise and terracotta, the only dry daylight scene.
//
// The far layer is the painted sun halo (r 260, α .7) as concentric discs
// (B58: light is painted, not glowed), the painted sun disc at 960,210,105
// (scene.terracottaSun) and the four layered mesas with their vertical
// gradient (theme.hills → scene.terracottaMesaLight, ported as horizontal
// washes) and four ochre
// strata bands each. The middle layer is three domed adobe buildings (the
// tall middle one is the beacon watchtower, crowned by the live flame at
// 640,140), and the sixteen-block adobe town row seeded 30 = bake(23+7),
// with its optional domes, roof trims and arched windows. The live layer is
// the flickering beacon glow and flame, the drifting cargo balloon with its
// seams and basket, seven high cloud bars, the nine painted sun rays, the
// five crossing birds, the nine drifting fog glows (y 455/473/491), the
// fourteen rising beacon sparks, the twelve town window glows and the
// swinging beacon flag. The front frame is the two slim adobe arch
// shoulders in the top corners (mirrored, with three trim curves each) and
// the one hanging lamp at the left — the sides and the bottom stay open.
// The surface props are the mock's adobe lamp posts on the i%11 == 0 grid.
// The committed reference frame's camera pan is applied per layer: the
// eased camera sits at cam ≈ -0.176, so far/rays +2, middle/live +6 and
// front +23 (p(0.15) ≈ +2, p(0.4) ≈ +6, p(1.45) ≈ +23).
//
// B90's sky-sample line (x=400 at y 20/100/180/260) stays clear sky: the
// mesas top out at y 270+, the sun halo starts at x 700 and the live cloud
// bars sit inside the right/left wings only. Nothing here is solid.

import { resolve } from "../palette.js";
import { MOTION_TIMINGS } from "../ui/motion.js";
import { buildAirFor } from "./air.js";

const LEFT = -240;
const TAU = Math.PI * 2;
// The committed reference frame's eased camera pan (cam ≈ -0.176):
// p(f) = -cam * 90 * f, so p(.15) ≈ 2, p(.4) ≈ 6, p(1.45) ≈ 23.
const FAR_PAN = 2;
const MID_PAN = 6;
const FRONT_PAN = 23;
const RAY_PAN = 2;
const CLOUD_PAN = 2;

function colorOf(token, theme) {
  if (token === "theme.hills") return theme.hills;
  if (token === "theme.sun") return theme.sun;
  if (token === "theme.shadow") return theme.shadow;
  return resolve(token);
}

/** Blend two `#rrggbb` colours (both resolved from palette tokens or the
 * map's own theme — no hex literal lives in this module). */
function mixHex(a, b, t) {
  const ai = parseInt(a.slice(1), 16);
  const bi = parseInt(b.slice(1), 16);
  const k = Math.max(0, Math.min(1, t));
  const ch = (shift) => {
    const av = (ai >> shift) & 0xff;
    const bv = (bi >> shift) & 0xff;
    return Math.round(av + (bv - av) * k);
  };
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`;
}

/** Shift a layer's command stream horizontally (the committed reference
 * frame's camera pan). */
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

function ellipsePath(cx, cy, rx, ry) {
  return `M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
}

/** A painted halo for the mock-up's radial-gradient glow() (B58's rule:
 * light is painted, not glowed): concentric discs whose cumulative
 * opacity solves a linear falloff A*(1 - r/R) — no radial gradient. */
function paintedGlow(cx, cy, radius, maxAlpha, fill, steps, sceneRole = "scene-glow") {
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

/** The mock's scaled fog glow (`scale(3.2, .55)` around a radius-80 glow):
 * concentric ELLIPSES, still painted, never a radial gradient. */
function paintedEllipseGlow(cx, cy, rx, ry, maxAlpha, fill, steps, sceneRole) {
  let nextProduct = 1;
  const layers = [];
  for (let m = steps; m >= 1; m -= 1) {
    const cumulative = (maxAlpha * (steps - m + 1)) / steps;
    const product = 1 - cumulative;
    const alpha = 1 - product / nextProduct;
    nextProduct = product;
    layers.push([m / steps, alpha]);
  }
  layers.reverse();
  return layers.map(([scale, alpha]) => ({
    kind: "fill",
    sceneRole,
    radius: rx * scale,
    path: ellipsePath(cx, cy, rx * scale, ry * scale),
    fill,
    alpha,
  }));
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

/** The mock-up's line helper (a quadratic stroke through three points, or
 * a bezier through four). */
function linePath(points) {
  if (points.length === 6) {
    return `M${points[0]} ${points[1]} Q${points[2]} ${points[3]} ${points[4]} ${points[5]}`;
  }
  return `M${points[0]} ${points[1]} C${points[2]} ${points[3]} ${points[4]} ${points[5]} ${points[6]} ${points[7]}`;
}

/** The far layer — the painted sun halo, the painted sun disc and the
 * four layered mesas with their vertical gradient washes and ochre
 * strata bands. The V4 mock pot the far layer as `glow(x,960,210,260,
 * scene.terracottaHalo, .7); dot(x,960,210,105, scene.terracottaSun)`
 * followed by the mesas. */
export function buildFar({ theme }) {
  const haloColor = colorOf("scene.terracottaHalo", theme);
  const sunColor = colorOf("scene.terracottaSun", theme);
  const stripe = colorOf("scene.terracottaStripe", theme);
  const base = colorOf("theme.hills", theme);
  const light = colorOf("scene.terracottaMesaLight", theme);
  const commands = [];
  for (const cmd of paintedGlow(960, 210, 260, 0.7, haloColor, 10, "sun-halo")) {
    commands.push(cmd);
  }
  commands.push({
    kind: "fill",
    sceneRole: "far-sun",
    path: dotPath(960, 210, 105),
    fill: sunColor,
  });
  const mesas = [
    [-160, 300, 260],
    [150, 355, 170],
    [700, 340, 150],
    [1200, 270, 280],
  ];
  for (const [a, y, w] of mesas) {
    const leftX = (yy) =>
      yy <= y + 60
        ? a + 18 - 0.3 * (yy - y)
        : a - (60 * (yy - y - 60)) / (580 - y);
    const rightX = (yy) =>
      yy <= y + 70
        ? a + w - 18 + (18 / 70) * (yy - y)
        : a + w + (60 * (yy - y - 70)) / (570 - y);
    // The vertical gradient runs from the mesa's top y to y=560; below
    // 560 the mock clamps to the sunlit foot colour. Ported as horizontal
    // washes (B58: no gradient command in a scene module).
    const steps = 12;
    const marks = new Set([y, y + 60, y + 70, 560, 640]);
    for (let i = 0; i <= steps; i += 1) {
      marks.add(y + ((560 - y) * i) / steps);
    }
    const bounds = [...marks]
      .filter((v) => v >= y && v <= 640)
      .sort((p, q) => p - q);
    for (let i = 0; i < bounds.length - 1; i += 1) {
      const ya = bounds[i];
      const yb = bounds[i + 1];
      if (yb - ya < 1e-6) continue;
      const t = Math.max(0, Math.min(1, (ya - y) / (560 - y)));
      commands.push({
        kind: "fill",
        sceneRole: "mesa",
        mesa: a,
        band: i,
        path: polyPath([
          [leftX(ya), ya],
          [rightX(ya), ya],
          [rightX(yb), yb],
          [leftX(yb), yb],
        ]),
        fill: mixHex(base, light, t),
      });
    }
    for (let i = 1; i < 5; i += 1) {
      commands.push({
        kind: "fill",
        sceneRole: "mesa-stripe",
        mesa: a,
        stripe: i,
        path: rectPath(a + 5, y + i * 24, w - 10, 3),
        fill: stripe,
        alpha: 0x66 / 0xff,
      });
    }
  }
  return shifted(commands, FAR_PAN);
}

/** The middle layer's static part — three domed adobe buildings (the tall
 * middle one the furnace-crowned watchtower), the sixteen-block adobe town
 * row with its optional domes and arched windows, seeded 30 = bake(23+7). */
export function buildMidStatic({ theme }) {
  const rnd = seeded(30);
  const adobe = colorOf("scene.terracottaAdobe", theme);
  const hi = colorOf("scene.terracottaHighlight", theme);
  const win = colorOf("scene.terracottaWindow", theme);
  const commands = [];
  for (const [a, y, w] of [
    [170, 330, 66],
    [590, 190, 100],
    [930, 345, 70],
  ]) {
    commands.push({
      kind: "fill",
      sceneRole: "dome",
      part: "body",
      dome: a,
      path: `M${a - 14} 640 L${a} ${y} H${a + w} L${a + w + 14} 640 Z`,
      fill: adobe,
    });
    commands.push({
      kind: "fill",
      sceneRole: "dome",
      part: "roof",
      dome: a,
      path: rectPath(a - 10, y - 8, w + 20, 14),
      fill: adobe,
    });
    commands.push({
      kind: "fill",
      sceneRole: "dome-highlight",
      part: "roof",
      dome: a,
      path: rectPath(a - 10, y - 8, w + 20, 3),
      fill: hi,
    });
    commands.push({
      kind: "fill",
      sceneRole: "dome",
      part: "dome",
      dome: a,
      path: `M${a} ${y - 8} Q${a + w / 2} ${y - w * 0.9} ${a + w} ${y - 8} Z`,
      fill: adobe,
    });
    commands.push({
      kind: "stroke",
      sceneRole: "dome",
      part: "spire",
      dome: a,
      path: linePath([
        a + w / 2,
        y - w * 0.45,
        a + w / 2,
        y - w * 0.6,
        a + w / 2,
        y - w * 0.75,
      ]),
      stroke: adobe,
      width: 3,
    });
    commands.push({
      kind: "stroke",
      sceneRole: "dome-highlight",
      part: "edge",
      dome: a,
      path: linePath([a + 2, y + 8, a - 2, y + 150, a - 10, y + 300]),
      stroke: hi,
      width: 3,
    });
    for (let j = 0; j < 3; j += 1) {
      const cx = a + w / 2;
      const wy = y + 60 + j * 55;
      commands.push({
        kind: "fill",
        sceneRole: "adobe-window",
        dome: a,
        window: j,
        path: `M${cx - 8} ${wy} v-22 a8 8 0 0 1 16 0 v22 z`,
        fill: win,
      });
    }
  }
  for (let a = -200; a < 1480; a += 105) {
    const y = 440 + rnd() * 55;
    const w = 75 + rnd() * 40;
    commands.push({
      kind: "fill",
      sceneRole: "town-block",
      block: a,
      path: rectPath(a, y, w, 260),
      fill: adobe,
    });
    commands.push({
      kind: "fill",
      sceneRole: "town-trim",
      block: a,
      path: rectPath(a, y, w, 3),
      fill: hi,
    });
    if (rnd() < 0.5) {
      commands.push({
        kind: "fill",
        sceneRole: "town-dome",
        block: a,
        path: `M${a + 10} ${y} a${w / 2 - 10} ${w / 2 - 16} 0 0 1 ${w - 20} 0 z`,
        fill: adobe,
      });
    }
    for (let i = a + 14; i < a + w - 14; i += 24) {
      commands.push({
        kind: "fill",
        sceneRole: "adobe-window",
        block: a,
        windowX: i,
        path: `M${i} ${y + 38} v-14 a5 5 0 0 1 10 0 v14 z`,
        fill: win,
      });
    }
  }
  return shifted(commands, MID_PAN);
}

/** The live layer — the flickering beacon glow and flame, the drifting
 * cargo balloon, the seven high cloud bars, the nine painted sun rays, the
 * five crossing birds, the nine fog glows, the fourteen rising sparks, the
 * twelve town window glows and the swinging beacon flag. All periods are
 * the named timings in motion.js. Everything sits in the middle layer
 * BEFORE the playfield, so no live pixel ever covers a mobile. */
export function buildLive({ motionTime = 0, theme }) {
  const t = motionTime;
  const beacon = colorOf("scene.terracottaBeacon", theme);
  const flame = colorOf("scene.terracottaFlame", theme);
  const balloon = colorOf("scene.terracottaBalloon", theme);
  const cloud = colorOf("scene.terracottaCloud", theme);
  const ray = colorOf("scene.terracottaRay", theme);
  const adobe = colorOf("scene.terracottaAdobe", theme);
  const halo = colorOf("scene.terracottaHalo", theme);
  const spark = colorOf("scene.terracottaSpark", theme);
  const win = colorOf("scene.terracottaWindow", theme);
  const hi = colorOf("scene.terracottaHighlight", theme);
  const commands = [];

  // The beacon glow (r 80, α .8 + .2 sin(t*5)) and its flame.
  for (const cmd of paintedGlow(
    640 + MID_PAN,
    140,
    80,
    0.8 + 0.2 * Math.sin(t * 5),
    beacon,
    8,
    "beacon-glow",
  )) {
    commands.push({
      ...cmd,
      live: true,
      motion: { loop: "beaconFlicker", duration: MOTION_TIMINGS.beaconFlicker },
    });
  }
  commands.push({
    kind: "fill",
    sceneRole: "beacon-flame",
    path: `M${620 + MID_PAN} 152 Q${614 + MID_PAN} 118 ${642 + MID_PAN} ${
      92 + Math.sin(t * 9) * 7
    } Q${668 + MID_PAN} 125 ${660 + MID_PAN} 152 Z`,
    fill: flame,
    live: true,
    motion: { loop: "beaconTongue", duration: MOTION_TIMINGS.beaconTongue },
  });

  // The drifting cargo balloon: envelope, three seams and the basket.
  const b = ((t * 9 + 330) % 1500) - 100;
  const by = 150 + Math.sin(t * 0.5) * 12;
  const balloonMotion = {
    loop: "balloonDrift",
    duration: MOTION_TIMINGS.balloonDrift,
  };
  commands.push({
    kind: "fill",
    sceneRole: "balloon",
    part: "envelope",
    path: `M${b - 42} ${by} C${b - 44} ${by - 62} ${b + 44} ${by - 62} ${
      b + 42
    } ${by} Q${b + 25} ${by + 28} ${b + 10} ${by + 46} H${b - 10} Q${
      b - 25
    } ${by + 28} ${b - 42} ${by} Z`,
    fill: balloon,
    live: true,
    motion: balloonMotion,
  });
  for (const d of [-22, 0, 22]) {
    commands.push({
      kind: "stroke",
      sceneRole: "balloon",
      part: "seam",
      seam: d,
      path: linePath([b + d * 0.4, by - 46, b + d * 1.4, by, b + d * 0.3, by + 45]),
      stroke: hi,
      width: 4,
      live: true,
      motion: balloonMotion,
    });
  }
  commands.push({
    kind: "fill",
    sceneRole: "balloon",
    part: "basket",
    path: rectPath(b - 11, by + 54, 22, 14),
    fill: adobe,
    live: true,
    motion: balloonMotion,
  });

  // The seven high cloud bars (each four soft bars; top two α 0x22, lower
  // two α 0x33). The mock's V3 call leaves the animated `a` unused, so the
  // bars sit at the mock's static positions.
  const bars = [
    [45, -30, 70],
    [20, -15, 140],
    [-25, 0, 230],
    [15, 15, 160],
  ];
  for (let i = 0; i < 7; i += 1) {
    const cx = ((i * 263) % 1500) - 100 + CLOUD_PAN;
    const cy = 80 + ((i * 47) % 120);
    const s = 0.35;
    for (let j = 0; j < bars.length; j += 1) {
      const [dx, dy, w] = bars[j];
      const bx = cx + dx * s;
      const byy = cy + dy * s;
      const bw = w * s;
      commands.push({
        kind: "stroke",
        sceneRole: "cloud-bar",
        cloud: i,
        bar: j,
        path: `M${bx} ${byy} Q${bx + bw / 2} ${byy} ${bx + bw} ${byy}`,
        stroke: cloud,
        width: 13 * s,
        alpha: j < 2 ? 0x22 / 0xff : 0x33 / 0xff,
        live: true,
      });
    }
  }

  // The painted sun rays (9 wedges, length 900, half-width 45 + (i%3)*18,
  // α .13 fading to nothing), ported as radial wash slices.
  for (let i = 0; i < 9; i += 1) {
    const angle = (i * TAU) / 9 + t * 0.03 + (i % 2) * 0.2;
    const half = 45 + (i % 3) * 18;
    const slices = 6;
    for (let j = 0; j < slices; j += 1) {
      const r0 = (900 * j) / slices;
      const r1 = (900 * (j + 1)) / slices;
      const mid = (r0 + r1) / 2;
      commands.push({
        kind: "fill",
        sceneRole: "sun-ray",
        ray: i,
        slice: j,
        path: polyPath([
          [r0, (-half * r0) / 900],
          [r1, (-half * r1) / 900],
          [r1, (half * r1) / 900],
          [r0, (half * r0) / 900],
        ]),
        fill: ray,
        alpha: 0.13 * (1 - mid / 900),
        translate: [960 + RAY_PAN, 210],
        rotate: { angle, origin: [0, 0] },
        live: true,
        motion: { loop: "sunRayTurn", duration: MOTION_TIMINGS.sunRayTurn },
      });
    }
  }

  // The five crossing birds (two 2.5 px strokes each).
  for (let i = 0; i < 5; i += 1) {
    const a = ((t * 22 + i * 37 + (i % 3) * 11) % 1700) - 200;
    const bb = 245 + (i % 4) * 13 + Math.sin(t + i) * 6;
    const w = Math.sin(t * 6 + i) * 6;
    commands.push({
      kind: "stroke",
      sceneRole: "bird",
      bird: i,
      part: "left",
      path: linePath([a - 10, bb - w, a - 4, bb - 4, a, bb]),
      stroke: adobe,
      width: 2.5,
      live: true,
      motion: { loop: "terracottaBirds", duration: MOTION_TIMINGS.terracottaBirds },
    });
    commands.push({
      kind: "stroke",
      sceneRole: "bird",
      bird: i,
      part: "right",
      path: linePath([a, bb, a + 4, bb - 4, a + 10, bb - w]),
      stroke: adobe,
      width: 2.5,
      live: true,
      motion: { loop: "terracottaBirds", duration: MOTION_TIMINGS.terracottaBirds },
    });
  }

  // The nine fog glows (the mock's fog(t, 455, scene.terracottaHalo,
  // .35, 26)).
  const fogLoops = ["terracottaFogFar", "terracottaFogMid", "terracottaFogNear"];
  for (let i = 0; i < 9; i += 1) {
    const speed = 26 * (1 + (i % 3) * 0.4);
    const x = (((i * 230 + t * speed) % 1900) + 1900) % 1900 - 300;
    const y = 455 + (i % 3) * 18;
    const loop = fogLoops[i % 3];
    for (const cmd of paintedEllipseGlow(
      x,
      y,
      80 * 3.2,
      80 * 0.55,
      0.35,
      halo,
      6,
      "fog-glow",
    )) {
      commands.push({
        ...cmd,
        fog: i,
        fogRow: i % 3,
        live: true,
        motion: { loop, duration: MOTION_TIMINGS[loop] },
      });
    }
  }

  // The fourteen beacon sparks rising and shrinking.
  for (let i = 0; i < 14; i += 1) {
    const u = (t * 0.4 + i / 14) % 1;
    const x = 640 + MID_PAN + Math.sin(i * 9 + t) * 22 * u;
    const y = 115 - u * 90;
    const r = 2.5 * (1 - u);
    commands.push({
      kind: "fill",
      sceneRole: "beacon-spark",
      spark: i,
      path: dotPath(x, y, Math.max(0.01, r)),
      fill: spark,
      live: true,
      motion: { loop: "beaconSparks", duration: MOTION_TIMINGS.beaconSparks },
    });
  }

  // The twelve town window glows (r 16, α .5 + .4 sin(t*3 + i*2)).
  for (let i = 0; i < 12; i += 1) {
    const cx = 185 + i * 97 + MID_PAN;
    const cy = 505 + ((i * 31) % 45);
    const alpha = 0.5 + 0.4 * Math.sin(t * 3 + i * 2);
    for (const cmd of paintedGlow(cx, cy, 16, alpha, win, 4, "town-glow")) {
      commands.push({
        ...cmd,
        glow: i,
        live: true,
        motion: { loop: "terracottaGlow", duration: MOTION_TIMINGS.terracottaGlow },
      });
    }
  }

  // The swinging beacon flag.
  const fs = Math.sin(t * 3) * 6;
  const fx = 640 + MID_PAN;
  commands.push({
    kind: "fill",
    sceneRole: "beacon-flag",
    path: polyPath([
      [fx, 190],
      [fx + 60, 198 + fs],
      [fx + 48, 208],
      [fx + 60, 220 - fs],
      [fx, 214],
    ]),
    fill: balloon,
    live: true,
    motion: { loop: "terracottaGlow", duration: MOTION_TIMINGS.terracottaGlow },
  });
  return commands;
}

/** The front frame's static part — the two slim adobe arch shoulders in
 * the top corners (mirrored, three trim curves each) and the one hanging
 * lamp at the left. The sides and the bottom stay open. */
export function buildFrontStatic({ theme }) {
  const near = colorOf("fill.near", theme);
  const adobe = colorOf("scene.terracottaAdobe", theme);
  const win = colorOf("scene.terracottaWindow", theme);
  const commands = [];
  for (const d of [1, -1]) {
    const mx = (x) => (d > 0 ? x : 1280 - x);
    const side = d > 0 ? "left" : "right";
    commands.push({
      kind: "fill",
      sceneRole: "arch-shoulder",
      side,
      path:
        `M${mx(-240)} -10 H${mx(210)} ` +
        `C${mx(110)} 0 ${mx(48)} 32 ${mx(24)} 95 ` +
        `C${mx(12)} 135 ${mx(8)} 180 ${mx(-4)} 230 ` +
        `L${mx(-240)} 300 Z`,
      fill: near,
    });
    for (let i = 0; i < 3; i += 1) {
      commands.push({
        kind: "stroke",
        sceneRole: "arch-trim",
        side,
        trim: i,
        path: linePath([
          mx(-10 + i * 24),
          66 - i * 24,
          mx(30 + i * 38),
          40 - i * 14,
          mx(80 + i * 50),
          26 - i * 8,
        ]),
        stroke: adobe,
        width: 2.5,
      });
    }
  }
  commands.push({
    kind: "stroke",
    sceneRole: "hanging-lamp",
    part: "cord",
    path: linePath([112, 8, 112, 36, 112, 66]),
    stroke: near,
    width: 2.5,
  });
  commands.push({
    kind: "fill",
    sceneRole: "hanging-lamp",
    part: "shade",
    path: "M96 68 H128 L137 92 Q112 118 87 92 Z",
    fill: near,
  });
  commands.push({
    kind: "fill",
    sceneRole: "hanging-lamp",
    part: "bulb",
    path: rectPath(107, 82, 10, 16),
    fill: win,
  });
  return shifted(commands, FRONT_PAN);
}

/** The front frame's live part — the Warmtower's front frame is entirely
 * static (the arch shoulders and the one hanging lamp). */
export function buildFrontLive() {
  return [];
}

/** B149: the level's own air particles — the mock-up's 45 warm motes over
 * the town (motes(t, 45, scene.terracottaMote, 50, 3, 1.4, .6)), seeded and
 * deterministic, frozen under reduce motion. */
export function buildAir({ theme, motionTime = 0 } = {}) {
  return buildAirFor(theme, motionTime);
}

export const scene = Object.freeze({
  id: "terracotta-noon",
  name: "Terracotta noon",
  theme: "terracotta-noon",
  kind: "level",
  solid: false,
  buildFar,
  buildMidStatic,
  buildLive,
  buildAir,
  buildFrontStatic,
  buildFrontLive,
  // The mock-up's surface props: an adobe lamp post on every eleventh
  // column (i%11 == 0, i ≈ col+16 against the mock-up's own grid).
  props: Object.freeze(
    Array.from({ length: 12 }, (_, k) =>
      Object.freeze({
        id: `terracotta-noon-prop-${k + 1}`,
        column: 6 + k * 11,
        shape: "terracotta-post",
      }),
    ),
  ),
});

export default scene;
