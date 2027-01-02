// art/src/scenes/rosewreck-shore.js — the Rosewreck shore level scene (B154).
//
// The design of record is docs/design/mockups/2027-01-01-level-mockups.html
// level #5 (object L[6] — the fourth art pass added this level): the
// theme is rosewreck-shore and the map is Hero's Shore. This module is the
// scene's own home: its shapes, positions, colours and timings live HERE,
// and the renderer only draws the commands these builders return. Colours
// are palette tokens or the map's generated theme colours (never a hex
// literal in the renderer). Nothing here is solid.
//
// The mock-up's four design notes for this level:
//   Setting:  Dawn over a wrecked sailing ship and its bare ribs.
//   Animation: Foam lines roll in.
//   Front frame: Leaning palms frame both sides.
//   Lighting and risk: Rose and sea-teal, cool against the dock’s orange.
//
// The far layer is the rose hills ridge (y 530, amplitude 20, step 120,
// seeded 17 = bake(11+n) for L index 6), the sea-teal headland at
// 900..1300 and the sun halo (r×4 = 320, α .5) painted as concentric discs
// (B58: light is painted, not glowed). The middle layer is the sea-teal
// band (y 530..730), the wrecked hull with its bare ribs and leaning mast
// (seeded 29 = bake(23+n)). The live layer is the five rows of rolling
// foam lines (14 per row, quadratic crests, alpha 0x66). The front frame
// is the two leaning palms — trunk plus five leaves each — at both sides.
// The surface props are the mock's i%8 == 0 shards. The reference frame's
// camera-pan offsets are applied per layer (far −3, mid/live −9, front −32).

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

function skyColor(theme, offset) {
  const stop = (theme.sky || []).find((s) => Math.abs(s.offset - offset) < 1e-6);
  return stop ? stop.color : theme.sun;
}

/** Shift a layer's command stream horizontally (the committed reference
 * frame was captured with the mock's eased camera pan at cam ≈ 0.245:
 * p(.15) ≈ -3 px, p(.4) ≈ -9 px, p(1.45) ≈ -32 px). */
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

/** The far layer — the rose hills ridge (y 530, amplitude 20, step 120)
 * and the sea-teal headland at 900..1300, seeded 17, plus the painted sun
 * halo (r×4 = 320, α .5) behind them. */
export function buildFar({ theme }) {
  const rnd = seeded(17);
  const hills = colorOf("theme.hills", theme);
  const sun = colorOf("theme.sun", theme);
  const commands = [];
  const ridge = [[LEFT, 720]];
  for (let a = LEFT; a <= 1520; a += 120) {
    ridge.push([a, 530 - rnd() * 20]);
  }
  ridge.push([1520, 720]);
  commands.push({
    kind: "fill",
    sceneRole: "hills",
    path: polyPath(ridge),
    fill: hills,
  });
  commands.push({
    kind: "fill",
    sceneRole: "far-headland",
    path: polyPath([
      [900, 540],
      [990, 430],
      [1080, 455],
      [1170, 390],
      [1300, 540],
    ]),
    fill: hills,
  });
  const disc = theme.sunDisc;
  const halo = disc
    ? paintedGlow(disc.x, disc.y, disc.r * 4, 0.5, sun, 10, "sun-halo")
    : [];
  return [...shifted(halo, -1), ...shifted(commands, -3)];
}

/** The middle layer's static part — the sea-teal band, the wrecked hull
 * with its bare ribs and the leaning mast, seeded 29. */
export function buildMidStatic({ theme }) {
  const hull = colorOf("scene.rosewreckHull", theme);
  const sand = colorOf("theme.hills", theme);
  const teal = skyColor(theme, 0.8);
  const commands = [];
  commands.push({
    kind: "fill",
    sceneRole: "sea-band",
    path: rectPath(LEFT, 530, 1760, 200),
    fill: teal,
  });
  commands.push({
    kind: "fill",
    sceneRole: "wreck-hull",
    path: polyPath([
      [190, 590], [215, 440], [265, 420], [260, 250], [290, 240],
      [300, 370], [315, 190], [347, 190], [345, 370], [365, 215],
      [394, 222], [375, 385], [412, 270], [436, 285], [400, 440],
      [470, 380], [492, 400], [420, 500], [390, 590],
    ]),
    fill: hull,
  });
  commands.push({
    kind: "stroke",
    sceneRole: "wreck-line",
    path: "M262 455 Q320 470 380 450",
    stroke: sand,
    width: 5,
  });
  for (let i = 0; i < 7; i += 1) {
    const a = 830 + i * 50;
    commands.push({
      kind: "stroke",
      sceneRole: "wreck-rib",
      rib: i,
      path: `M${a} 600 Q${800 + i * 55} ${420 + i * 12} ${880 + i * 48} ${385 + i * 22}`,
      stroke: hull,
      width: 12,
    });
  }
  commands.push({
    kind: "stroke",
    sceneRole: "wreck-keel",
    path: "M820 600 Q1000 560 1200 590",
    stroke: hull,
    width: 26,
  });
  // The leaning mast at (1000, 560), rotated -0.22 rad.
  const mastRotate = { angle: -0.22, origin: [0, 0] };
  commands.push({
    kind: "fill",
    sceneRole: "wreck-mast",
    part: "pole",
    path: rectPath(-6, -330, 12, 340),
    fill: hull,
    translate: [1000, 560],
    rotate: mastRotate,
    live: true,
  });
  commands.push({
    kind: "fill",
    sceneRole: "wreck-mast",
    part: "yard",
    path: rectPath(-90, -270, 180, 9),
    fill: hull,
    translate: [1000, 560],
    rotate: mastRotate,
    live: true,
  });
  commands.push({
    kind: "fill",
    sceneRole: "wreck-mast",
    part: "sail",
    path: polyPath([
      [-80, -262],
      [70, -262],
      [40, -150],
      [10, -185],
      [-30, -130],
    ]),
    fill: hull,
    translate: [1000, 560],
    rotate: mastRotate,
    live: true,
  });
  return shifted(commands, -9);
}

/** The live layer — five rows of rolling foam lines (14 per row), each a
 * quadratic crest 50 px wide, shifted by the middle layer's pan. */
export function buildLive({ motionTime = 0, theme }) {
  const t = motionTime;
  const foam = colorOf("theme.sun", theme);
  const commands = [];
  for (let j = 0; j < 5; j += 1) {
    for (let i = 0; i < 14; i += 1) {
      const a = i * 110 + Math.sin(t + j) * 30 - 60 - 9;
      const y = 545 + j * 24;
      commands.push({
        kind: "stroke",
        sceneRole: "foam",
        row: j,
        crest: i,
        path: `M${a} ${y} Q${a + 25} ${y - 7} ${a + 50} ${y}`,
        stroke: foam,
        width: 3,
        alpha: 0x66 / 0xff,
        live: true,
      });
    }
  }
  return commands;
}

/** One mock-up palm frond as path data: the 9 px midrib curve and the 17
 * paired leaflets along it, in local coordinates (translated/rotated by
 * the command). */
function palmFrondCommands(a, b, len, angle, near, side) {
  const midrib = `M0 0 Q${len * 0.5} ${-len * 0.28} ${len} ${len * 0.1}`;
  let leaflets = "";
  for (let i = 1; i < 18; i += 1) {
    const u = i / 18;
    const px = u * len;
    const py = -len * 0.56 * u * (1 - u) + len * 0.1 * u * u;
    const z = Math.sin(u * 2.8 + 0.3) * len * 0.2;
    for (const d of [-1, 1]) {
      leaflets += `M${px - 14} ${py} L${px + z * 0.5} ${py + d * z * 0.7} L${px + z} ${py + d * z} L${px + 16} ${py} Z `;
    }
  }
  const transform = {
    translate: [a, b],
    rotate: { angle, origin: [0, 0] },
  };
  return [
    {
      kind: "stroke",
      sceneRole: "palm-frond",
      part: `${side}-midrib`,
      path: midrib,
      stroke: near,
      width: 9,
      ...transform,
    },
    {
      kind: "fill",
      sceneRole: "palm-frond",
      part: `${side}-leaflets`,
      path: leaflets.trim(),
      fill: near,
      ...transform,
    },
  ];
}

/** The front frame's static part — the two leaning palms at both sides,
 * each a 30 px leaning trunk and five fronds (midrib + leaflets), in
 * near-black fill.near. */
export function buildFrontStatic({ theme }) {
  const near = colorOf("fill.near", theme);
  const commands = [];
  for (const a of [-30, 1310]) {
    const d = a < 0 ? 1 : -1;
    const side = a < 0 ? "left" : "right";
    commands.push({
      kind: "stroke",
      sceneRole: "palm-trunk",
      side,
      path: `M${a} 720 Q${a + 30 * d} 300 ${a + 90 * d} 90`,
      stroke: near,
      width: 30,
    });
    for (const r of [-0.5, 0.2, 0.9, 1.9, 2.7]) {
      commands.push(
        ...palmFrondCommands(a + 90 * d, 90, 230, r, near, side),
      );
    }
  }
  return shifted(commands, -32);
}

/** The front frame's live part — the Rosewreck's front frame is entirely
 * static (the two leaning palms). */
export function buildFrontLive() {
  return [];
}

/** B149: the level's own air particles — the mock-up's 25 pale rose motes
 * (25 pale-rose motes at the theme sun colour, vx 14 / vy −5), seeded
 * and deterministic. */
export function buildAir({ theme, motionTime = 0 } = {}) {
  return buildAirFor(theme, motionTime);
}

export const scene = Object.freeze({
  id: "rosewreck-shore",
  name: "Rosewreck shore",
  theme: "rosewreck-shore",
  kind: "level",
  solid: false,
  buildFar,
  buildMidStatic,
  buildLive,
  buildAir,
  buildFrontStatic,
  buildFrontLive,
  // The mock-up's surface props: a shard on every eighth column
  // (i%8 == 0, i ≈ col+16 against the mock-up's own grid), fill.near.
  props: Object.freeze(
    Array.from({ length: 16 }, (_, k) =>
      Object.freeze({
        id: `rosewreck-prop-${k + 1}`,
        column: k * 8,
        shape: "wreck-shard",
      }),
    ),
  ),
});

export default scene;
