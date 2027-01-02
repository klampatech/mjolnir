// art/src/scenes/lava-cavern.js — the Lava cavern level scene (B121, revised
// by B156 to the 2027-01-01 mock-up's level #7, object L[3] with the V2
// Wyrmspire override and the V3 live pass).
//
// The design of record is docs/design/mockups/2027-01-01-level-mockups.html
// level #7 (its own #level-7 hash, object L[3]): the theme is lava-cavern
// and the map is Wyrmspire. This module is the scene's own home: its shapes,
// positions, colours and timings live HERE, and the renderer only draws the
// commands these builders return. Colours are palette tokens or the map's
// generated theme colours (never a hex literal in the renderer). Nothing
// here is solid.
//
// The mock-up's four design notes for this level:
//   Setting:  Ruined forge hall inside a volcano, lit from below.
//   Animation: Two lava sheets pour from rock spouts into a lake, a hanging cage swings and embers rise.
//   Front frame: Heavy stalactites and boulders make this the tightest, most enclosed frame.
//   Lighting and risk: Orange under-light and drop shadow. The cavern ceiling is scenery only, so high-angle shots must pass through it freely.
//
// The revised (fourth) art pass: "Lava: a coiled spire, flowing falls into
// a lake, cage hung from rock." The far layer is the ridge (y 450,
// amplitude 150, step 60, seeded 14 = bake(11+n) for L index 3) and the
// coiled spire behind it, plus the mock's sun halo (r×4 = 360, α .5)
// painted as concentric discs (B58: light is painted, not glowed). The
// middle layer is the ceiling stalactites (seeded 26 = bake(23+n)), the
// hanging rock, the four jagged rock spires, and the two dark rock maws
// (250 / 990) the lava pours from. The live layer is the lake band, the
// two sheets of lava pouring from the spouts into the lake (painted
// washes for the mock's gradient, falling bright streaks), the maw lips,
// the pool glows, the lake shimmer and the hanging cage swinging from the
// rock — all in the middle layer BEHIND the terrain, so no lava pixel ever
// covers a mobile. The front frame is the heavy stalactites and boulders
// (the tightest, most enclosed frame of the set). The surface props are
// the mock's rock spikes on every fifth column. The committed reference
// frame's camera pan is 0 (the reference frame is captured with the mock's
// reduced-motion still frame at cam 0).
//
// B90's sky-sample line (x=400 at y 20/100/180/260) stays clear sky: the
// ridge sits below y=300, the stalactite whose band contains x=400 covers
// x=400 only at its apex (y≈0), and every live band sits below y=260 or
// away from x=400. The cavern ceiling is SCENERY ONLY: no command here is
// solid or gameplay, so a high-angle shot passes through the ceiling band
// freely.

import { resolve } from "../palette.js";
import { MOTION_TIMINGS } from "../ui/motion.js";
import { buildAirFor } from "./air.js";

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

/** The V3 lava sheet's left edge: the mock's cubic bezier
 * M(c-24) 178 C(c-18) 230 (c-26) 420 (c-48) 600 — evaluated at parameter
 * t and inverted for y, so the sheet's painted washes follow its curve. */
function sheetX(t, c) {
  const mt = 1 - t;
  return (
    mt * mt * mt * (c - 24) +
    3 * mt * mt * t * (c - 18) +
    3 * mt * t * t * (c - 26) +
    t * t * t * (c - 48)
  );
}
function sheetY(t) {
  const mt = 1 - t;
  return mt * mt * mt * 178 + 3 * mt * mt * t * 230 + 3 * mt * t * t * 420 + t * t * t * 600;
}
function tForY(y) {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 48; i += 1) {
    const mid = (lo + hi) / 2;
    if (sheetY(mid) < y) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The far layer — the ridge (y 450, amplitude 150, step 60) and the
 * coiled spire behind it, seeded 14, plus the painted sun halo (r×4 =
 * 360, α .5) behind everything. */
export function buildFar({ theme }) {
  const rnd = seeded(14);
  const ridge = colorOf("scene.lavaRidge", theme);
  const spire = colorOf("scene.lavaSpire", theme);
  const sun = colorOf("theme.sun", theme);
  const commands = [];
  const disc = theme.sunDisc;
  const halo = disc
    ? paintedGlow(disc.x, disc.y, disc.r * 4, 0.5, sun, 10, "sun-halo")
    : [];
  const ridgePoints = [[LEFT, 720]];
  for (let a = LEFT; a <= 1520; a += 60) {
    ridgePoints.push([a, 450 - rnd() * 150]);
  }
  ridgePoints.push([1520, 720]);
  commands.push({
    kind: "fill",
    sceneRole: "hills",
    path: polyPath(ridgePoints),
    fill: ridge,
  });
  // The coiled spire: body, five coils and the crystal cap.
  commands.push({
    kind: "fill",
    sceneRole: "spire",
    spire: "body",
    path: polyPath([
      [540, 640],
      [625, 130],
      [655, 130],
      [740, 640],
    ]),
    fill: spire,
  });
  for (let i = 0; i < 5; i += 1) {
    commands.push({
      kind: "stroke",
      sceneRole: "spire-coil",
      spire: i,
      path: `M${590 - i * 14} ${230 + i * 75} Q640 ${290 + i * 75} ${690 + i * 14} ${220 + i * 75}`,
      stroke: spire,
      width: 20,
    });
  }
  commands.push({
    kind: "fill",
    sceneRole: "spire",
    spire: "cap",
    path: polyPath([
      [625, 140],
      [690, 105],
      [735, 125],
      [690, 135],
      [720, 160],
      [650, 165],
    ]),
    fill: spire,
  });
  return [...halo, ...commands];
}

/** The middle layer's static part — the ceiling stalactites (seeded 26),
 * the hanging rock, the four jagged rock spires and the two dark rock
 * maws the lava pours from. The V3 pass replaced the V1 furnace hall with
 * the coiled spire's cavern mouth. */
export function buildMidStatic({ theme }) {
  const rnd = seeded(26);
  const dark = colorOf("theme.hills", theme);
  const cage = colorOf("scene.lavaCage", theme);
  const commands = [];
  // The ceiling stalactites (the mock's every-150 hang, tip 80 + R()*150).
  for (let a = -200; a < 1480; a += 150) {
    const w = 50 + rnd() * 50;
    const tip = 80 + rnd() * 150;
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
  // The hanging rock between the stalactites.
  commands.push({
    kind: "fill",
    sceneRole: "hanging-rock",
    path: polyPath([
      [650, 0],
      [760, 0],
      [708, 140],
    ]),
    fill: dark,
  });
  // The four jagged rock spires of the forge hall.
  for (const a of [100, 460, 830, 1190]) {
    commands.push({
      kind: "fill",
      sceneRole: "rock-spire",
      rock: a,
      path: polyPath([
        [a - 20, 640],
        [a, 330],
        [a + 20, 345],
        [a + 45, 300],
        [a + 70, 335],
        [a + 90, 640],
      ]),
      fill: dark,
    });
  }
  // The two dark rock maws the lava sheets pour from.
  for (const a of [250, 990]) {
    commands.push({
      kind: "fill",
      sceneRole: "rock-maw",
      maw: a,
      path: polyPath([
        [a - 55, 0],
        [a + 95, 0],
        [a + 75, 150],
        [a + 50, 200],
        [a + 35, 175],
        [a + 5, 175],
        [a - 10, 200],
        [a - 35, 130],
      ]),
      fill: cage,
    });
  }
  return commands;
}

/** The live layer — the lake band, the two sheets of lava pouring from
 * the rock spouts into the lake (painted washes for the mock's linear
 * gradient, falling bright streaks), the maw lips, the pool glows, the
 * lake shimmer and the hanging cage swinging from the rock. All periods
 * are the named timings in motion.js. The lake and the falls sit in this
 * middle layer BEFORE the playfield, so no lava pixel ever covers a
 * mobile. */
export function buildLive({ motionTime = 0, theme }) {
  const t = motionTime;
  const lake = colorOf("scene.lavaLake", theme);
  const pour = colorOf("scene.lavaPour", theme);
  const sheetTop = colorOf("scene.lavaSheetTop", theme);
  const sheetMid = colorOf("scene.lavaSheetMid", theme);
  const sheetBase = colorOf("scene.lavaSheetBase", theme);
  const streak = colorOf("scene.lavaFallStreak", theme);
  const shimmer = colorOf("scene.lavaStreak", theme);
  const sun = colorOf("theme.sun", theme);
  const cage = colorOf("scene.lavaCage", theme);
  const lip = colorOf("scene.lavaMawLip", theme);
  const commands = [];

  // The lake the sheets pour into.
  commands.push({
    kind: "fill",
    sceneRole: "lake",
    path: rectPath(-60, 590, 1400, 130),
    fill: lake,
    live: true,
    motion: { loop: "lakeShimmer", duration: MOTION_TIMINGS.lakeShimmer },
  });

  // The two spouts: the mouth glow, the sheet (three painted washes
  // following the mock's bezier), the nine falling streaks, the maw with
  // its lit lip, and the pool glow at the foot of the pour.
  for (const a of [250, 990]) {
    const c = a + 20;
    for (const cmd of paintedGlow(c, 185, 110, 0.8, pour, 8, "spout-glow")) {
      commands.push({
        ...cmd,
        fall: a,
        live: true,
        motion: { loop: "lavafallPour", duration: MOTION_TIMINGS.lavafallPour },
      });
    }
    // The sheet: three horizontal washes following the bezier edges.
    const bands = [
      [178, 318.67, sheetTop],
      [318.67, 459.33, sheetMid],
      [459.33, 600, sheetBase],
    ];
    for (const [y0, y1, fill] of bands) {
      const x0 = sheetX(tForY(y0), c);
      const x1 = sheetX(tForY(y1), c);
      commands.push({
        kind: "fill",
        sceneRole: "lava-sheet",
        fall: a,
        path: polyPath([
          [x0, y0],
          [2 * c - x0, y0],
          [2 * c - x1, y1],
          [x1, y1],
        ]),
        fill,
        live: true,
        motion: { loop: "lavafallPour", duration: MOTION_TIMINGS.lavafallPour },
      });
    }
    // The nine streaks travelling DOWN the sheet.
    for (let i = 0; i < 9; i += 1) {
      const u = (t * 0.55 + i * 0.23) % 1;
      const y = 185 + u * u * 380;
      const dx = ((i * 37) % 30 - 15) * (1 + u);
      commands.push({
        kind: "stroke",
        sceneRole: "fall-streak",
        fall: a,
        streak: i,
        path: `M${c + dx} ${y} Q${c + dx * 1.04} ${y + 14} ${c + dx * 1.08} ${y + 22 + u * 30}`,
        stroke: streak,
        width: 4,
        live: true,
        motion: { loop: "lavaSheetPour", duration: MOTION_TIMINGS.lavaSheetPour },
      });
    }
    // The rock maw the sheet pours from, with its lit lip.
    commands.push({
      kind: "fill",
      sceneRole: "spout-maw",
      fall: a,
      path: `M${c - 75} 60 L${c + 75} 60 L${c + 58} 150 L${c + 38} 196 L${c + 26} 176 Q${c} 156 ${c - 26} 176 L${c - 38} 196 L${c - 58} 150 Z`,
      fill: cage,
      live: true,
      motion: { loop: "lavaSheetPour", duration: MOTION_TIMINGS.lavaSheetPour },
    });
    commands.push({
      kind: "stroke",
      sceneRole: "spout-lip",
      fall: a,
      path: `M${c - 38} 196 L${c - 26} 176 Q${c} 156 ${c + 26} 176 L${c + 38} 196`,
      stroke: lip,
      width: 4,
      live: true,
      motion: { loop: "lavaSheetPour", duration: MOTION_TIMINGS.lavaSheetPour },
    });
    for (const cmd of paintedGlow(c, 590, 140, 0.9, sun, 8, "pool-glow")) {
      commands.push({
        ...cmd,
        fall: a,
        live: true,
        motion: { loop: "lavafallPour", duration: MOTION_TIMINGS.lavafallPour },
      });
    }
  }

  // The lake shimmer: twelve bright bars drifting on the t*20 wrap 1400.
  for (let i = 0; i < 12; i += 1) {
    commands.push({
      kind: "fill",
      sceneRole: "lake-shimmer",
      shimmer: i,
      path: rectPath((i * 137 + t * 20) % 1400 - 60, 600 + (i % 4) * 18, 60, 4),
      fill: shimmer,
      live: true,
      motion: { loop: "lakeShimmer", duration: MOTION_TIMINGS.lakeShimmer },
    });
  }

  // The hanging cage: the chain, the five bars and the base, swaying
  // horizontally by sin(t*0.7)*12 (the named cageSwing 8.98 s period).
  const w = Math.sin((Math.PI * 2 / MOTION_TIMINGS.cageSwing) * t) * 12;
  const b = 700;
  commands.push({
    kind: "stroke",
    sceneRole: "cage",
    cage: "chain",
    path: `M${b} 135 Q${b} 180 ${b + w} 240`,
    stroke: cage,
    width: 4,
    live: true,
    motion: { loop: "cageSwing", duration: MOTION_TIMINGS.cageSwing },
  });
  for (const a of [-28, -14, 0, 14, 28]) {
    commands.push({
      kind: "stroke",
      sceneRole: "cage",
      cage: "bar",
      bar: a,
      path: `M${b + w} 240 Q${b + w + a * 1.5} 255 ${b + w + a} 315`,
      stroke: cage,
      width: 4,
      live: true,
      motion: { loop: "cageSwing", duration: MOTION_TIMINGS.cageSwing },
    });
  }
  commands.push({
    kind: "fill",
    sceneRole: "cage",
    cage: "base",
    path: rectPath(b + w - 34, 312, 68, 8),
    fill: cage,
    live: true,
    motion: { loop: "cageSwing", duration: MOTION_TIMINGS.cageSwing },
  });
  return commands;
}

/** The front frame's static part — the heavy stalactites across the top
 * (longest at the edges, the middle left open for B90's sample line)
 * and the boulders closing the bottom corners: the tightest, most
 * enclosed frame of the set. */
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

/** B149: the level's own air particles — the mock-up's 70 amber embers
 * rising out of the lake (motes(t, 70, the theme sun colour, 8, -55, 2,
 * .9)), seeded and deterministic, frozen under reduce motion. */
export function buildAir({ theme, motionTime = 0 } = {}) {
  return buildAirFor(theme, motionTime);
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
  buildAir,
  buildFrontStatic,
  buildFrontLive,
  // The mock-up's surface props: a rock spike on every fifth column
  // (i%5 == 0, i ≈ col against the mock-up's own grid), fill.near.
  props: Object.freeze(
    Array.from({ length: 26 }, (_, k) =>
      Object.freeze({
        id: `lava-cavern-prop-${k + 1}`,
        column: k * 5,
        shape: "lava-spike",
      }),
    ),
  ),
});

export default scene;