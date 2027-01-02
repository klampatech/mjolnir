// art/src/scenes/glacier.js — the Glacier level scene (B120, revised by B152).
//
// The design of record is docs/design/mockups/2027-01-01-level-mockups.html
// level #3 — the fourth version of the mock-up, which revised the glacier:
// "whale sits inside the ice; icicles hang only from overhangs" (object
// L[2] with the V2 Serenity override and the -105 px hero lift). The v1
// reference (20-level-scenes-reference.js) is superseded. This module is the
// scene's own home: its shapes, positions, colours and timings live HERE,
// and the renderer only draws the commands these builders return. Colours
// are palette tokens or the map's generated theme colours (never a hex
// literal in the renderer). Nothing here is solid.
//
// The mock-up's four design notes for this level:
//   Setting:  Ice shelf with a whale frozen inside the middle-distance
//             glacier.
//   Animation: Aurora ribbons roll, a glint sweeps across the ice over the
//             whale, and snow falls at two depths.
//   Front frame: Icicles hang from the top, longest at the edges.
//   Lighting and risk: White drop shadow on a pale sky is the weakest
//             contrast of the set. Keep mobiles below the horizon line and
//             darken the sky behind them if testing shows loss.
//
// The far layer is the pale ridge (theme.hills, seeded 13 as the mock's
// bake(11+n) for n=2). The middle layer is the ice-shelf ridge, the berg
// with the whale frozen INSIDE it (drawn over the ice at alpha 0.5, so it
// reads through the ice, not behind it — its eye, two white highlights and
// two white crack lines) and the dark ice spikes; the whole layer rides the
// mock's -105 px hero lift with the lower ice band restored underneath.
// The live layer adds the three aurora ribbons rolling and the glint
// sweeping across the ice over the whale; the snow at two depths is the
// level's air (B149). The front frame is the two corner overhangs with the
// icicles hanging only from them (longest at the edges) and the broken
// corner walls. The surface props are the mock-up's ice shards (i%7 == 0).
//
// Light is painted, not glowed (B58): the mock-up's gradients are ported as
// flat translucent washes and the aurora as wavy bands, no radial gradient.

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

/** A painted halo for the mock-up's radial-gradient glow() (B58's rule:
 * light is painted, not glowed): concentric discs whose cumulative
 * opacity solves a linear falloff A*(1 - r/R) — no radial gradient. */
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
 * frames were captured with the mock's eased camera pan at cam ≈ 0.28:
 * p(.15) ≈ -4 px, p(.4) ≈ -10 px, p(.05) ≈ -1 px, p(1.45) ≈ -37 px). */
function shifted(commands, dx) {
  return commands.map((cmd) => {
    const t = Array.isArray(cmd.translate) ? cmd.translate : [0, 0];
    return Object.freeze({ ...cmd, translate: [t[0] + dx, t[1]] });
  });
}

/** The far layer — the pale ridge in the theme's hills colour (B90: the
 * hills silhouette is the theme's own hills colour), seeded 13 as the
 * mock's bake(11+n) for n=2. */
export function buildFar({ theme }) {
  const rnd = seeded(13);
  const hills = colorOf("theme.hills", theme);
  const sun = colorOf("theme.sun", theme);
  const commands = [];
  // The mock-up's sun halo (sky glow r*4 = 168, alpha 0.5) ported as
  // painted concentric discs (B58), behind the ridge.
  const disc = theme.sunDisc;
  if (disc) {
    commands.push(...paintedGlow(disc.x, disc.y, disc.r * 4, 0.5, sun));
  }
  // The recipe's ridge (y 520, amplitude 250, step 110) over the
  // 1760-wide layer.
  const ridge = [[-240, 720]];
  for (let a = -240; a <= 1520; a += 110) ridge.push([a, 520 - rnd() * 250]);
  ridge.push([1520, 720]);
  commands.push({
    kind: "fill",
    sceneRole: "hills",
    path: polyPath(ridge),
    fill: hills,
  });
  return shifted(commands, -4);
}

/** The middle layer's static part — the ice-shelf ridge, the berg with
 * the whale frozen INSIDE it (its eye, two highlights and two crack
 * lines) and the dark ice spikes, all lifted 105 px clear of the real
 * terrain (the mock's V2 hero lift) with the lower ice band restored
 * underneath; seeded 25 as the mock's bake(23+n) for n=2. */
export function buildMidStatic({ theme }) {
  const rnd = seeded(25);
  const ice = colorOf("scene.glacierIce", theme);
  const whale = colorOf("scene.glacierWhale", theme);
  const spike = colorOf("scene.glacierSpike", theme);
  const glint = colorOf("scene.glacierGlint", theme);
  const hills = colorOf("theme.hills", theme);
  const L = -105;
  const commands = [];
  // The ice-shelf ridge (the recipe's mid ridge, y 590, amp 90, step 90).
  const mid = [[LEFT, 720]];
  for (let a = -240; a <= 1520; a += 90) mid.push([a, 590 + L - rnd() * 90]);
  mid.push([1520, 720]);
  commands.push({
    kind: "fill",
    sceneRole: "ice-shelf",
    shelf: "ridge",
    path: polyPath(mid),
    fill: spike,
  });
  // The berg — the whale's ice (the recipe's 7-point silhouette).
  commands.push({
    kind: "fill",
    sceneRole: "ice-shelf",
    shelf: "berg",
    path: polyPath([
      [170, 640 + L],
      [200, 400 + L],
      [300, 320 + L],
      [420, 345 + L],
      [520, 300 + L],
      [650, 400 + L],
      [720, 640 + L],
    ]),
    fill: ice,
  });
  // The whale frozen INSIDE the berg: drawn OVER the ice at alpha 0.5,
  // so it reads through the ice rather than behind it (the recipe's
  // bezier silhouette, kept as bezier commands).
  commands.push({
    kind: "fill",
    sceneRole: "whale",
    whale: "body",
    alpha: 0.5,
    // The mock's bezier silhouette, lifted with the layer (-105).
    path:
      "M250 345 C260 280 420 280 530 335 L630 280 " +
      "Q605 335 645 375 L540 357 C450 420 270 415 250 345 Z",
    fill: whale,
  });
  commands.push({
    kind: "fill",
    sceneRole: "whale",
    whale: "eye",
    path: dotPath(295, 445 + L, 5),
    fill: ice,
  });
  // The two white highlights on the berg (#ffffff55 / #ffffff44).
  commands.push({
    kind: "fill",
    sceneRole: "whale",
    whale: "highlight",
    highlight: 0,
    path: polyPath([
      [200, 400 + L],
      [300, 320 + L],
      [330, 640 + L],
      [170, 640 + L],
    ]),
    fill: glint,
    alpha: 0.33,
  });
  commands.push({
    kind: "fill",
    sceneRole: "whale",
    whale: "highlight",
    highlight: 1,
    path: polyPath([
      [520, 300 + L],
      [650, 400 + L],
      [720, 640 + L],
      [590, 640 + L],
    ]),
    fill: glint,
    alpha: 0.27,
  });
  // The two white crack lines (width 2).
  commands.push({
    kind: "stroke",
    sceneRole: "whale",
    whale: "crack",
    crack: 0,
    path: "M420 240 Q390 315 440 415",
    stroke: glint,
    width: 2,
  });
  commands.push({
    kind: "stroke",
    sceneRole: "whale",
    whale: "crack",
    crack: 1,
    path: "M520 195 Q560 275 540 335",
    stroke: glint,
    width: 2,
  });
  // The dark ice spikes (the recipe's three at 880 / 960 / 1120).
  for (const [a, y] of [[880, 330], [960, 260], [1120, 300]]) {
    commands.push({
      kind: "fill",
      sceneRole: "ice-spike",
      spike: a,
      path: polyPath([
        [a, 640 + L],
        [a + 40, y + L],
        [a + 95, 640 + L],
      ]),
      fill: hills,
    });
    commands.push({
      kind: "fill",
      sceneRole: "ice-spike",
      spike: a,
      side: "shade",
      path: polyPath([
        [a + 40, y + L],
        [a + 95, 640 + L],
        [a + 45, 640 + L],
      ]),
      fill: spike,
    });
  }
  // The lift restores the lower ice band underneath (untranslated).
  commands.push({
    kind: "fill",
    sceneRole: "ice-shelf",
    shelf: "band",
    path: rectPath(LEFT, 525, FULL_W, 200),
    fill: spike,
  });
  return shifted(commands, -10);
}

/** The live layer — the three aurora ribbons roll and the glint sweeps
 * across the ice over the whale; the snow at two depths is the level's
 * air (B149). The ribbons are the mock-up's own 160x50 offscreen wash
 * scaled 9x/7.2x at y 30: each source column is a vertical gradient
 * (transparent → 0x66 at 25 % → transparent) whose height and wave follow
 * t*0.35 (B58: light is painted — layered washes, no radial gradient, no
 * glow). The glint rides the mock's 1.5 s window of its 6 s cycle with
 * '#ffffff77' at alpha sin(s·π)·0.7. All periods are the named timings
 * in motion.js (no invented duration). */
export function buildLive({ motionTime = 0, theme }) {
  const t = motionTime;
  const aurora = [
    colorOf("scene.auroraGreen", theme),
    colorOf("scene.auroraBlue", theme),
    colorOf("scene.auroraViolet", theme),
  ];
  const glint = colorOf("scene.glacierGlint", theme);
  const commands = [];
  const yScale = 7.2;

  // The aurora: 160 source columns per ribbon, drawn at the mock's
  // 160x50 → 1440x360 scale (x -80..1360, y 30..390).
  for (let j = 0; j < 3; j += 1) {
    for (let a = 0; a < 160; a += 1) {
      const top = 4 + j * 6 + Math.sin(a * 0.05 + t * 0.35 + j) * 6;
      const yTop = 30 + top * yScale;
      const x = -80 + a * 9;
      const height = 24 * yScale;
      commands.push({
        kind: "gradient",
        sceneRole: "aurora",
        ribbon: j,
        stripe: a,
        path: rectPath(x, yTop, 9.05, height),
        stops: [
          { offset: 0, color: `${aurora[j]}00` },
          { offset: 0.25, color: `${aurora[j]}66` },
          { offset: 1, color: `${aurora[j]}00` },
        ],
        y0: yTop,
        y1: yTop + height,
        live: true,
        motion: { loop: "auroraRoll", duration: MOTION_TIMINGS.auroraRoll },
      });
    }
  }
  const auroraCommands = shifted(commands, -1);

  // The glint: the mock-up's own sweep — a sheen across the ice over the
  // whale that is visible only inside the 1.5 s window of the 6 s cycle
  // (s < 1), with globalAlpha sin(s*pi)*0.7 and the fill's own 0x77
  // (0.467) alpha, at x offset s*330. Outside the window it is at alpha 0
  // (invisible), exactly as the mock-up's frame is at rest.
  const sweep = (t % MOTION_TIMINGS.glintSweep) / 1.5;
  const glintX = sweep < 1 ? sweep * 330 : 0;
  const glintCmd = {
    kind: "fill",
    sceneRole: "glint",
    glint: "band",
    path: polyPath([
      [260 + glintX, 360],
      [290 + glintX, 360],
      [240 + glintX, 590],
      [210 + glintX, 590],
    ]),
    fill: glint,
    alpha: sweep < 1 ? Math.sin(sweep * Math.PI) * 0.7 * (0x77 / 0xff) : 0,
    live: true,
    motion: { loop: "glintSweep", duration: MOTION_TIMINGS.glintSweep },
  };
  return [...auroraCommands, ...shifted([glintCmd], -10)];
}

/** The front frame's static part — the two corner overhangs with the
 * icicles hanging ONLY from them (longest at the edges) and the broken
 * corner walls, all fill.near (the mock's V2 front frame). */
export function buildFrontStatic({ theme }) {
  const rnd = seeded(39);
  const near = colorOf("fill.near", theme);
  const commands = [];
  // The two corner groups: the overhang wedge and its icicles. The right
  // group is the mock's mirrored side (translate 1280, scale -1): its
  // local x maps to 1280 - x, and it consumes the next 13 draws of the
  // seeded sequence exactly as the mock's R() does.
  for (const side of ["left", "right"]) {
    const mirror = side === "right";
    const mx = (x) => (mirror ? 1280 - x : x);
    commands.push({
      kind: "fill",
      sceneRole: "overhang",
      part: side,
      path: polyPath(
        [
          [-240, 0],
          [330, 0],
          [250, 34],
          [120, 55],
          [40, 120],
          [-240, 170],
        ].map(([x, y]) => [mx(x), y]),
      ),
      fill: near,
    });
    for (let a = -20; a < 270; a += 24) {
      // The icicle under the overhang: deepest (longest) at the corner
      // edge (a < 50), shorter towards the middle (a < 130), shortest
      // at the far end.
      const y = a < 50 ? 105 : a < 130 ? 50 : 28;
      commands.push({
        kind: "fill",
        sceneRole: "icicle",
        icicle: a,
        side,
        path: polyPath(
          [
            [a, y - 12],
            [a + 18, y - 12],
            [a + 8, y + 25 + rnd() * 55],
          ].map(([x, yy]) => [mx(x), yy]),
        ),
        fill: near,
      });
    }
  }
  // The broken corner walls closing the bottom corners.
  commands.push({
    kind: "fill",
    sceneRole: "ice-wall",
    part: "left",
    path: polyPath([
      [-200, 720],
      [-200, 450],
      [-20, 520],
      [60, 610],
      [95, 720],
    ]),
    fill: near,
  });
  commands.push({
    kind: "fill",
    sceneRole: "ice-wall",
    part: "right",
    path: polyPath([
      [1480, 720],
      [1480, 400],
      [1300, 500],
      [1220, 610],
      [1190, 720],
    ]),
    fill: near,
  });
  return shifted(commands, -37);
}

/** The front frame's live part — the Glacier's front frame is entirely
 * static (overhangs, icicles and walls); nothing live hangs from it. */
export function buildFrontLive() {
  return [];
}

/** B149: the level's own air particles (moved out of the live layer) —
 * the mock-up's snow at two depths (90 fine + 25 fast white motes),
 * seeded and deterministic. */
export function buildAir({ theme, motionTime = 0 } = {}) {
  return buildAirFor(theme, motionTime);
}

export const scene = Object.freeze({
  id: "glacier",
  name: "Glacier",
  theme: "glacier",
  kind: "level",
  solid: false,
  buildFar,
  buildMidStatic,
  buildLive,
  buildAir,
  buildFrontStatic,
  buildFrontLive,
  // The mock-up's surface props: ice shards on every seventh column
  // (i%7 == 0, i ≈ col+16 against the mock-up's own grid), fill.near.
  props: Object.freeze(
    Array.from({ length: 18 }, (_, k) =>
      Object.freeze({
        id: `glacier-prop-${k + 1}`,
        column: 5 + k * 7,
        shape: "shard",
      }),
    ),
  ),
});

export default scene;