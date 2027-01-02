// art/src/scenes/moonlit-jungle.js — the Moonlit jungle level scene (B119, revised by B150).
//
// The design of record is docs/design/mockups/2027-01-01-level-mockups.html
// level #1 — the fourth version of the mock-up, which revised the jungle:
// "rooted trees and a carved head seated on temple steps" (object L[1]
// with the V2 Hollow override). The v1 reference
// (20-level-scenes-reference.js) is superseded. This module is the scene's
// own home: its shapes, positions and timings live HERE, and the renderer
// only draws the commands these builders return. Colours are palette
// tokens (the scene.* jungle tokens, fill.near, theme.hills) or the map's
// generated theme colours (never a hex literal in the renderer). Nothing
// here is solid.
//
// The mock-up's four design notes for this level:
//   Setting:  Moonlit canopy with a half-buried stone idol.
//   Animation: The idol's eyes wake and dim, vines sway, fireflies pulse
//             and a pair of eyes blinks in the brush.
//   Front frame: Oversized fern fronds in all four corners give the
//             deepest sense of looking through the jungle.
//   Lighting and risk: Cyan drop shadow against deep teal. Fireflies stay
//             above the ground line and well below shot brightness.
//
// The far layer is the deep teal ridge and the low bushes (the theme's own
// far band, scene.jungleFar); the middle layer is three rooted trees (flared
// trunks with two branches each), the canopy leaf band, the three-band
// temple stair and the carved head seated on it with vines down its cheeks
// and moss flecks; the live layer adds the idol's waking eyes (painted
// concentric cyan discs and the bright eye bars), the swaying vines, the
// blinking pair of eyes in the brush and the 34 pulsing fireflies; the
// front frame is the oversized fern fronds in all four corners (fill.near);
// the surface props are the mock-up's five-blade grass tufts, one on every
// third column. The sun is the mock-up's own [330, 190, 70] (B144's theme
// sunDisc).
//
// The mock-up's y values are adapted to the game's real heightmap (the
// B119 rule): the idol eyes sit above the Hollow surface at their columns
// (y 432 over ground rows 450/480), the blinking pair sits above the ground
// at x 200/218 (y 420), and the fireflies' band (90..339) stays above the
// 350-pixel minimum surface row. The mock-up's sun halo is not painted: the
// game's B90 sky disc stands and B141 keeps the sample line pure gradient.
// Light is painted, not glowed (B58): concentric discs and flat fills, no
// radial gradient, no shadow blur.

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
 * LCG the mockup's R() runs, reseeded per build (seed 11+n far, 23+n mid
 * for level n = 1) so the baked layers match the reference frame. */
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

/** The far layer — the deep teal ridge (y 500, amplitude 130, step 70) and
 * the low bushes / crown band (a = -200..<1500 step 85; y 470 + rnd*50,
 * r 40 + rnd*40) in the mock-up's far colour. */
export function buildFar({ theme }) {
  const rnd = seeded(12);
  const far = colorOf("theme.hills", theme);
  const sun = colorOf("theme.sun", theme);
  const commands = [];
  // The level's deep-teal backdrop under the global amber haze bands: the
  // renderer washes everything below the horizon anchor y 340 with the
  // four style-bible haze bands, which turns the mock-up's night sky warm.
  // The scene paints its own deep-teal sky backdrop on the far layer (drawn
  // before the ridge, with the ridge/crowns/mid shapes on top) so the
  // moonlit jungle stays cyan against deep teal at runtime (the mock's
  // lighting and risk note).
  commands.push({
    kind: "fill",
    sceneRole: "jungle-backdrop",
    path: rectPath(LEFT, 340, FULL_W, 380),
    fill: colorOf("scene.jungleBackdrop", theme),
  });
  // The mock-up's sky glow around the sun (the frame's glow(sun, r*4, .5)),
  // painted as concentric discs behind the far ridge (B58).
  for (const cmd of paintedGlow(330, 190, 280, 0.5, sun, 10)) {
    commands.push(cmd);
  }
  const ridge = [[LEFT, 720]];
  for (let a = -240; a <= 1520; a += 70) ridge.push([a, 500 - rnd() * 130]);
  ridge.push([1520, 720]);
  commands.push({
    kind: "fill",
    sceneRole: "hills",
    path: polyPath(ridge),
    fill: far,
  });
  for (let a = -200; a < 1500; a += 85) {
    const y = 470 + rnd() * 50;
    const r = 40 + rnd() * 40;
    commands.push({
      kind: "fill",
      sceneRole: "tree-crowns",
      crown: a,
      path: dotPath(a, y, r),
      fill: far,
    });
  }
  return commands;
}

/** The middle layer's static part — three rooted trees (flared trunk, two
 * branches each), the canopy leaf band (step 40), the three temple steps
 * and the carved head seated on them: head body, moss brow, moss nose,
 * mouth, creeper, two cheek vines and twenty moss flecks (baked at 1/2 by
 * B104, seeded 24 as the mock-up's bake(23+n) for level n=1). */
export function buildMidStatic({ theme }) {
  const rnd = seeded(24);
  const dark = colorOf("scene.jungleDark", theme);
  const moss = colorOf("scene.jungleMoss", theme);
  const fleck = colorOf("scene.jungleMossDot", theme);
  const stair = colorOf("theme.hills", theme);
  const commands = [];

  // The three rooted trees (the mock-up's positions: 90, 520, 1190):
  // flared root-trunk body and two branches (width 18 and 14).
  for (const a of [90, 520, 1190]) {
    commands.push({
      kind: "fill",
      sceneRole: "jungle-trunk",
      trunk: "body",
      tree: a,
      path: polyPath([
        [a - 75, 660],
        [a - 8, 520],
        [a, 40],
        [a + 44, 40],
        [a + 56, 520],
        [a + 125, 660],
      ]),
      fill: dark,
    });
    commands.push({
      kind: "stroke",
      sceneRole: "jungle-trunk",
      trunk: "branch",
      tree: a,
      branch: 1,
      path: quadPath([a + 20, 240, a + 90, 170, a + 170, 165]),
      stroke: dark,
      width: 18,
    });
    commands.push({
      kind: "stroke",
      sceneRole: "jungle-trunk",
      trunk: "branch",
      tree: a,
      branch: 2,
      path: quadPath([a + 15, 170, a - 50, 110, a - 130, 115]),
      stroke: dark,
      width: 14,
    });
  }

  // The canopy leaf band: 43 round crowns (a -220..<1500 step 40, rnd y 0..55,
  // r 40..95) in the scene's dark silhouette.
  for (let a = -220; a < 1500; a += 40) {
    const y = rnd() * 55;
    const r = 40 + rnd() * 55;
    commands.push({
      kind: "fill",
      sceneRole: "canopy-leaves",
      leaf: a,
      path: dotPath(a, y, r),
      fill: dark,
    });
  }

  // The temple stair: three wide bands stepping down toward the viewer
  // (i%2 alternates dark and the theme's hills teal).
  for (let i = 0; i < 3; i += 1) {
    commands.push({
      kind: "fill",
      sceneRole: "temple-step",
      step: i,
      path: rectPath(740 - i * 30, 515 + i * 40, 290 + i * 60, 45),
      fill: i % 2 ? dark : stair,
    });
  }

  // The carved head seated on the stair.
  commands.push({
    kind: "fill",
    sceneRole: "stone-idol",
    idol: "body",
    path: polyPath([
      [800, 520],
      [780, 380],
      [815, 305],
      [885, 285],
      [955, 305],
      [990, 380],
      [970, 520],
    ]),
    fill: dark,
  });
  // The moss brow, the nose and the mouth.
  commands.push({
    kind: "fill",
    sceneRole: "undergrowth",
    under: "moss",
    part: "brow",
    path: polyPath([
      [802, 372],
      [885, 358],
      [968, 372],
      [962, 392],
      [885, 380],
      [808, 392],
    ]),
    fill: moss,
  });
  commands.push({
    kind: "fill",
    sceneRole: "undergrowth",
    under: "moss",
    part: "nose",
    path: polyPath([
      [870, 385],
      [900, 385],
      [912, 455],
      [858, 455],
    ]),
    fill: moss,
  });
  commands.push({
    kind: "stroke",
    sceneRole: "undergrowth",
    under: "moss",
    part: "mouth",
    path: quadPath([835, 482, 885, 470, 935, 482]),
    stroke: moss,
    width: 9,
  });
  commands.push({
    kind: "stroke",
    sceneRole: "undergrowth",
    under: "moss",
    part: "creeper",
    path: quadPath([915, 290, 900, 330, 935, 365]),
    stroke: moss,
    width: 3,
  });
  // The two vines down the cheek (the moss-dot green).
  commands.push({
    kind: "stroke",
    sceneRole: "undergrowth",
    under: "vine",
    vine: 0,
    path: quadPath([800, 340, 830, 300, 880, 300]),
    stroke: fleck,
    width: 7,
  });
  commands.push({
    kind: "stroke",
    sceneRole: "undergrowth",
    under: "vine",
    vine: 1,
    path: quadPath([830, 300, 815, 350, 825, 440]),
    stroke: fleck,
    width: 5,
  });
  // The twenty moss flecks around the crown.
  for (let i = 0; i < 20; i += 1) {
    const x = 800 + rnd() * 110;
    const y = 300 + rnd() * 30;
    const r = 4 + rnd() * 7;
    commands.push({
      kind: "fill",
      sceneRole: "undergrowth",
      under: "fleck",
      fleck: i,
      path: dotPath(x, y, r),
      fill: fleck,
    });
  }
  return commands;
}

/** The live layer — the idol's eyes wake and dim (painted concentric cyan
 * discs plus the bright eye bars), the vines sway, the pair of eyes blinks
 * in the brush and the 34 fireflies pulse. All periods are the named
 * timings in motion.js (no invented duration here). */
export function buildLive({ motionTime = 0, theme }) {
  const t = motionTime;
  const tau = Math.PI * 2;
  const dark = colorOf("scene.jungleDark", theme);
  const eye = colorOf("scene.jungleEye", theme);
  const glowColor = colorOf("theme.shadow", theme);
  const blink = colorOf("scene.jungleBlink", theme);
  const commands = [];

  // The idol's eyes (at 840/930, y 432 — above the real surface row):
  // three concentric painted discs (no radial gradient, B58) and the eye
  // bar. The glow pulses (wake and dim) on the idolGlow timing.
  const glowOmega = tau / MOTION_TIMINGS.idolGlow;
  const glowBase = 0.45 + 0.3 * Math.sin(glowOmega * t);
  for (const [a, b] of [
    [840, 432],
    [930, 432],
  ]) {
    for (const [radius, weight] of [
      [40, 0.1],
      [28, 0.3],
      [16, 0.6],
    ]) {
      commands.push({
        kind: "fill",
        sceneRole: "idol-eyes",
        part: "glow",
        eye: a,
        glow: radius,
        path: dotPath(a, b, radius),
        fill: glowColor,
        alpha: glowBase * weight,
        live: true,
        motion: { loop: "idolGlow", duration: MOTION_TIMINGS.idolGlow },
      });
    }
    commands.push({
      kind: "fill",
      sceneRole: "idol-eyes",
      part: "bar",
      eye: a,
      path: rectPath(a - 17, b - 5, 34, 9),
      fill: eye,
      live: true,
      motion: { loop: "idolGlow", duration: MOTION_TIMINGS.idolGlow },
    });
  }

  // The pair of eyes in the brush (x 200/218, above the ground line at
  // those columns): open for the first 5.5 s of the 7 s cycle, shut for
  // the last 1.5 s. The commands always exist (the alpha toggles), so the
  // live layer never drops a role.
  const open = (t % MOTION_TIMINGS.eyeBlink) < MOTION_TIMINGS.eyeBlinkOpen;
  for (const a of [200, 218]) {
    commands.push({
      kind: "fill",
      sceneRole: "brush-eyes",
      eye: a,
      path: dotPath(a, 420, 3),
      fill: blink,
      alpha: open ? 0.9 : 0,
      live: true,
      motion: { loop: "eyeBlink", duration: MOTION_TIMINGS.eyeBlink },
    });
  }

  // The vines: eleven of them hang from the canopy and sway.
  const vineOmega = tau / MOTION_TIMINGS.vineSway;
  for (let i = 0; i < 11; i += 1) {
    const a = 60 + i * 125;
    const l = 140 + ((i * 67) % 200);
    const s = Math.sin(vineOmega * t + i) * 30;
    commands.push({
      kind: "stroke",
      sceneRole: "vine",
      vine: i,
      path: `M${a} 0 Q${a + s * 0.3} ${l * 0.6} ${a + s} ${l}`,
      stroke: dark,
      width: 3,
      live: true,
      motion: { loop: "vineSway", duration: MOTION_TIMINGS.vineSway },
    });
  }

  // The mock-up's live sun halo (glow 330,190,r 220, alpha .25), painted
  // as concentric discs over the middle layer (B58; static like the recipe).
  const sun = colorOf("theme.sun", theme);
  for (const cmd of paintedGlow(330, 190, 220, 0.25, sun, 8)) {
    commands.push({ ...cmd, live: true });
  }

  return commands;
}

/** One fern frond: the curved stem plus its leaflets, rotated into
 * place — the recipe's leaf() shape, drawn as painted commands (no
 * gradient, no filter). */
function fernFrond(originX, originY, len, angle, fern) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const near = resolve("fill.near");
  const place = (px, py) => [
    originX + px * cos - py * sin,
    originY + px * sin + py * cos,
  ];
  const commands = [];
  const [x0, y0] = place(0, 0);
  const [cx, cy] = place(len * 0.5, -len * 0.28);
  const [x1, y1] = place(len, len * 0.1);
  commands.push({
    kind: "stroke",
    sceneRole: "fern-frond",
    fern,
    part: "stem",
    path: `M${x0} ${y0} Q${cx} ${cy} ${x1} ${y1}`,
    stroke: near,
    width: 9,
  });
  for (let i = 1; i < 18; i += 1) {
    const u = i / 18;
    const px = u * len;
    const py = -len * 0.56 * u * (1 - u) + len * 0.1 * u * u;
    const z = Math.sin(u * 2.8 + 0.3) * len * 0.2;
    for (const d of [-1, 1]) {
      commands.push({
        kind: "fill",
        sceneRole: "fern-frond",
        fern,
        part: "leaflet",
        leaflet: i,
        side: d,
        path: polyPath([
          place(px - 14, py),
          place(px + z * 0.5, py + d * z * 0.7),
          place(px + z, py + d * z),
          place(px + 16, py),
        ]),
        fill: near,
      });
    }
  }
  return commands;
}

/** The front frame's static part — the oversized fern fronds in all four
 * corners (the recipe's six leaf positions), all fill.near. */
export function buildFrontStatic({ theme }) {
  const commands = [];
  const ferns = [
    [-30, 690, 330, -1.05],
    [-30, 720, 300, -0.35],
    [1310, 690, 350, -2.1],
    [1310, 720, 290, -2.85],
    [-20, 0, 270, 0.55],
    [1300, 0, 300, 2.55],
  ];
  for (const [i, [a, b, len, ang]] of ferns.entries()) {
    for (const cmd of fernFrond(a, b, len, ang, i)) {
      commands.push(cmd);
    }
  }
  return commands;
}

/** The front frame's live part — the jungle's front frame is entirely
 * static (the ferns); nothing live hangs from it. */
export function buildFrontLive() {
  return [];
}

/** B149: the level's own air particles (moved out of the live layer) —
 * the mock-up's 34 pulsing fireflies, seeded and deterministic. */
export function buildAir({ theme, motionTime = 0 } = {}) {
  return buildAirFor(theme, motionTime);
}

/** B150: the mock-up's prop is a five-blade grass tuft on every third
 * terrain column, at the mock-up's own x positions (x = col*10 + 5 ≡ 25
 * mod 30, i.e. columns 2, 5, 8, ... 125). Each prop belongs to its column
 * and vanishes when that column is carved. */
function propColumns() {
  const columns = [];
  for (let col = 2; col < 128; col += 3) columns.push(col);
  return columns;
}

export const scene = Object.freeze({
  id: "moonlit-jungle",
  name: "Moonlit jungle",
  theme: "moonlit-jungle",
  kind: "level",
  solid: false,
  buildFar,
  buildMidStatic,
  buildLive,
  buildAir,
  buildFrontStatic,
  buildFrontLive,
  props: Object.freeze(
    propColumns().map((column, i) =>
      Object.freeze({
        id: `moonlit-jungle-prop-${i + 1}`,
        column,
        shape: "jungle-tuft",
      }),
    ),
  ),
});

export default scene;
