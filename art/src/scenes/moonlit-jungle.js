// art/src/scenes/moonlit-jungle.js — the Moonlit jungle level scene (B119).
//
// The designer's recipe is docs/design/mockups/20-level-scenes-reference.js
// object L[1] (Moonlit jungle); the rule is docs/design/2026-12-30-level-scenes.md.
// This module is the scene's own home: its shapes, positions and timings
// live HERE, and the renderer only draws the commands these builders
// return. Colours are palette tokens (the scene.* jungle tokens, fill.near)
// or the map's generated theme colours (never a hex literal in the
// renderer). Nothing here is solid.
//
// The far layer is the ridge and the band of tree crowns (the theme's
// hills colour, B90's rule); the middle layer is three great tree trunks
// with branches, the canopy leaf band, the half-buried stone idol with its
// moss and the undergrowth; the live layer adds the idol's waking eyes
// (a glow that pulses in the theme's shadow cyan), the swaying vines, the
// blinking pair of eyes in the brush and the 34 drifting, pulsing
// fireflies; the front frame is the oversized fern fronds in all four
// corners (fill.near); the surface props are grass tufts.
//
// The fireflies stay ABOVE the ground line (their band never dips below
// the real surface row) and BELOW shot brightness (every firefly pixel's
// effective luminance stays under the shot light's).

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

/** The far layer — the low ridge and the band of tree crowns, both in
 * the theme's hills colour (B90: the hills silhouette is the theme's own
 * hills colour, as B118's dock ridge). */
export function buildFar({ theme }) {
  const rnd = seeded(119);
  const hills = colorOf("theme.hills", theme);
  const commands = [];
  // The ridge: the mockup's profile (y 500, amplitude 130, step 70) over
  // the 1760-wide layer.
  const ridge = [[LEFT, 720]];
  for (let a = -240; a <= 1520; a += 70) ridge.push([a, 500 - rnd() * 130]);
  ridge.push([1520, 720]);
  commands.push({
    kind: "fill",
    sceneRole: "hills",
    path: polyPath(ridge),
    fill: hills,
  });
  // The band of tree crowns: round crowns along the ridge line.
  for (let a = -200; a < 1500; a += 85) {
    commands.push({
      kind: "fill",
      sceneRole: "tree-crowns",
      crown: a,
      path: dotPath(a, 470 + rnd() * 50, 40 + rnd() * 40),
      fill: hills,
    });
  }
  return commands;
}

/** The middle layer's static part — three great tree trunks with one
 * branch each, the canopy leaf band, the half-buried stone idol with its
 * moss and the undergrowth flecks (baked at 1/2 by B104). */
export function buildMidStatic({ theme }) {
  const rnd = seeded(120);
  const dark = colorOf("scene.jungleDark", theme);
  const moss = colorOf("scene.jungleMoss", theme);
  const fleck = colorOf("scene.jungleMossDot", theme);
  const commands = [];
  // The three great trunks (the recipe's positions: 90, 540, 1140) with
  // one branch each; their feet run down behind the playfield — scenery.
  for (const a of [90, 540, 1140]) {
    commands.push({
      kind: "fill",
      sceneRole: "jungle-trunk",
      trunk: "body",
      path: polyPath([
        [a - 70, 640],
        [a - 5, 520],
        [a + 5, 60],
        [a + 45, 60],
        [a + 55, 520],
        [a + 130, 640],
      ]),
      fill: dark,
    });
    commands.push({
      kind: "stroke",
      sceneRole: "jungle-trunk",
      trunk: "branch",
      path: `M${a + 20} 230 Q${a + 80} 180 ${a + 150} 150`,
      stroke: dark,
      width: 14,
    });
  }
  // The canopy leaf band along the top of the frame. B90's sky-sample
  // line (x=400 at y 20/100/180/260) stays clear — a crown that would
  // cover a sample point is skipped, as B118's cranes sit off the
  // sample line.
  const SAMPLE_Y = [20, 100, 180, 260];
  for (let a = -220; a < 1500; a += 46) {
    const y0 = rnd() * 70;
    const r = 45 + rnd() * 50;
    if (SAMPLE_Y.some((y) => (a - 400) ** 2 + (y0 - y) ** 2 <= r * r)) {
      continue;
    }
    commands.push({
      kind: "fill",
      sceneRole: "canopy-leaves",
      leaf: a,
      path: dotPath(a, y0, r),
      fill: dark,
    });
  }
  // The half-buried stone idol (the recipe's 13-point silhouette).
  commands.push({
    kind: "fill",
    sceneRole: "stone-idol",
    idol: "body",
    path: polyPath([
      [760, 650],
      [775, 400],
      [800, 385],
      [800, 330],
      [835, 345],
      [860, 300],
      [885, 335],
      [910, 300],
      [935, 345],
      [970, 330],
      [970, 385],
      [995, 400],
      [1010, 650],
    ]),
    fill: dark,
  });
  // The idol's moss: the lintel, the skirt, the shelf and the creeper.
  commands.push({
    kind: "fill",
    sceneRole: "undergrowth",
    under: "moss",
    path: rectPath(795, 392, 180, 16),
    fill: moss,
  });
  commands.push({
    kind: "fill",
    sceneRole: "undergrowth",
    under: "moss",
    path: polyPath([
      [872, 408],
      [898, 408],
      [912, 482],
      [858, 482],
    ]),
    fill: moss,
  });
  commands.push({
    kind: "fill",
    sceneRole: "undergrowth",
    under: "moss",
    path: rectPath(830, 505, 110, 13),
    fill: moss,
  });
  commands.push({
    kind: "stroke",
    sceneRole: "undergrowth",
    under: "moss",
    path: "M960 340 Q940 370 968 390",
    stroke: moss,
    width: 3,
  });
  // The undergrowth flecks around the idol's base.
  for (let i = 0; i < 14; i += 1) {
    commands.push({
      kind: "fill",
      sceneRole: "undergrowth",
      under: "fleck",
      fleck: i,
      path: dotPath(780 + rnd() * 220, 382 + rnd() * 10, 4 + rnd() * 7),
      fill: fleck,
    });
  }
  return commands;
}

/** The live layer — the idol's eyes wake and dim (a glow that pulses in
 * the theme's shadow cyan), the pair of eyes blinks in the brush, the
 * vines sway and the 34 fireflies drift and pulse. All periods are the
 * named timings in motion.js (no invented duration here). */
export function buildLive({ motionTime = 0, theme }) {
  const t = motionTime;
  const tau = Math.PI * 2;
  const dark = colorOf("scene.jungleDark", theme);
  const eye = colorOf("scene.jungleEye", theme);
  const glowColor = colorOf("theme.shadow", theme);
  const blink = colorOf("scene.jungleBlink", theme);
  const flyGlow = colorOf("scene.fireflyGlow", theme);
  const flyCore = colorOf("scene.fireflyCore", theme);
  const commands = [];

  // The idol's eyes: a soft cyan glow that pulses (wake and dim) over
  // each eye bar. The eyes sit on the idol's crown, above the ground
  // line, so they read against the sky.
  const glowOmega = tau / MOTION_TIMINGS.idolGlow;
  for (const [a, b] of [
    [840, 330],
    [930, 330],
  ]) {
    commands.push({
      kind: "fill",
      sceneRole: "idol-eyes",
      part: "glow",
      path: dotPath(a, b, 40),
      fill: glowColor,
      alpha: 0.45 + 0.3 * Math.sin(glowOmega * t),
      live: true,
      motion: { loop: "idolGlow", duration: MOTION_TIMINGS.idolGlow },
    });
    commands.push({
      kind: "fill",
      sceneRole: "idol-eyes",
      part: "bar",
      path: rectPath(a - 17, b - 5, 34, 9),
      fill: eye,
      live: true,
      motion: { loop: "idolGlow", duration: MOTION_TIMINGS.idolGlow },
    });
  }

  // The pair of eyes in the brush: they blink — open for the first
  // 5.5 s of the 7 s cycle, shut for the last 1.5 s. The commands always
  // exist (the alpha toggles), so the live layer never drops a role.
  const blinkOmega = tau / MOTION_TIMINGS.eyeBlink;
  const open = (t % MOTION_TIMINGS.eyeBlink) < MOTION_TIMINGS.eyeBlinkOpen;
  for (const a of [200, 218]) {
    commands.push({
      kind: "fill",
      sceneRole: "brush-eyes",
      eye: a,
      path: dotPath(a, 330, 3),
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

  // The fireflies: 34 soft glows that pulse, drifting on two named
  // periods. The band (y 90..339) stays above the ground line, and each
  // pixel's effective luminance stays well below the shot light's — the
  // design's risk note ("fireflies … well below shot brightness").
  const driftXOmega = tau / MOTION_TIMINGS.fireflyDriftX;
  const driftYOmega = tau / MOTION_TIMINGS.fireflyDriftY;
  const pulseOmega = tau / MOTION_TIMINGS.fireflyPulse;
  for (let i = 0; i < 34; i += 1) {
    const x =
      (((i * 197 + Math.sin(driftXOmega * t + i) * 70) % 1280) + 1280) % 1280;
    const y = 120 + ((i * 53) % 190) + Math.cos(driftYOmega * t + i) * 30;
    const o = Math.max(0, Math.sin(pulseOmega * t + i * 2));
    commands.push({
      kind: "fill",
      sceneRole: "firefly",
      fly: i,
      part: "glow",
      path: dotPath(x, y, 14),
      fill: flyGlow,
      alpha: o * 0.2,
      live: true,
      motion: { loop: "fireflyPulse", duration: MOTION_TIMINGS.fireflyPulse },
    });
    commands.push({
      kind: "fill",
      sceneRole: "firefly",
      fly: i,
      part: "core",
      path: dotPath(x, y, 1.6),
      fill: flyCore,
      alpha: 0.2,
      live: true,
      motion: { loop: "fireflyPulse", duration: MOTION_TIMINGS.fireflyPulse },
    });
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

export const scene = Object.freeze({
  id: "moonlit-jungle",
  name: "Moonlit jungle",
  theme: "moonlit-jungle",
  kind: "level",
  solid: false,
  buildFar,
  buildMidStatic,
  buildLive,
  buildFrontStatic,
  buildFrontLive,
  props: Object.freeze([
    Object.freeze({ id: "moonlit-jungle-prop-1", column: 26, shape: "tuft" }),
    Object.freeze({ id: "moonlit-jungle-prop-2", column: 41, shape: "tuft" }),
    Object.freeze({ id: "moonlit-jungle-prop-3", column: 55, shape: "tuft" }),
    Object.freeze({ id: "moonlit-jungle-prop-4", column: 70, shape: "tuft" }),
    Object.freeze({ id: "moonlit-jungle-prop-5", column: 85, shape: "tuft" }),
    Object.freeze({ id: "moonlit-jungle-prop-6", column: 100, shape: "tuft" }),
  ]),
});

export default scene;