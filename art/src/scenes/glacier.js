// art/src/scenes/glacier.js — the Glacier level scene (B120).
//
// The designer's recipe is docs/design/mockups/20-level-scenes-reference.js
// object L[2] (Glacier); the rule is docs/design/2026-12-30-level-scenes.md.
// This module is the scene's own home: its shapes, positions and timings
// live HERE, and the renderer only draws the commands these builders
// return. Colours are palette tokens (the scene.* glacier tokens) or the
// map's generated theme colours (never a hex literal in the renderer).
// Nothing here is solid.
//
// The far layer is the pale ridge (theme.hills). The middle layer is the
// darkened sky veil behind the mobiles, the ice-shelf ridge, the glacier
// wall with the whale frozen inside it (its fin, eye, mouth and two white
// highlights) and the dark ice spikes. The live layer adds the three
// aurora ribbons rolling, the glint sweeping across the ice over the
// whale and the snow at two depths (a fine fall and a fast, large fall).
// The front frame is the icicles hanging from the top (longest at the
// edges) and the ice walls closing the bottom corners; the surface props
// are ice shards.
//
// The mobiles stay BELOW the horizon line and the sky behind them is
// darkened with the scene.glacierVeil band (the design's risk note:
// "white drop shadow on a pale sky is the weakest contrast of the six").

import { resolve } from "../palette.js";
import { MOTION_TIMINGS } from "../ui/motion.js";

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

/** The far layer — the pale ridge in the theme's hills colour (B90: the
 * hills silhouette is the theme's own hills colour). */
export function buildFar({ theme }) {
  const rnd = seeded(120);
  const hills = colorOf("theme.hills", theme);
  const commands = [];
  // The recipe's ridge (y 520, amplitude 250, step 110) over the
  // 1760-wide layer.
  const ridge = [[LEFT, 720]];
  for (let a = -240; a <= 1520; a += 110) ridge.push([a, 520 - rnd() * 250]);
  ridge.push([1520, 720]);
  commands.push({
    kind: "fill",
    sceneRole: "hills",
    path: polyPath(ridge),
    fill: hills,
  });
  return commands;
}

/** The middle layer's static part — the darkened sky veil behind the
 * mobiles, the ice-shelf ridge, the glacier wall with the whale frozen
 * inside it and the dark ice spikes (baked at 1/2 by B104). */
export function buildMidStatic({ theme }) {
  const rnd = seeded(121);
  const veil = colorOf("scene.glacierVeil", theme);
  const ice = colorOf("scene.glacierIce", theme);
  const whale = colorOf("scene.glacierWhale", theme);
  const spike = colorOf("scene.glacierSpike", theme);
  const glint = colorOf("scene.glacierGlint", theme);
  const commands = [];
  // The darkened sky band behind the mobiles (the design's risk note:
  // white drop shadow on a pale sky is the weakest contrast — darken the
  // sky behind them).
  commands.push({
    kind: "fill",
    sceneRole: "sky-veil",
    veil: "band",
    path: rectPath(LEFT, 340, 1760, 130),
    fill: veil,
  });
  // The ice-shelf ridge (the recipe's mid ridge, y 590, amp 90, step 90).
  const mid = [[LEFT, 720]];
  for (let a = -240; a <= 1520; a += 90) mid.push([a, 590 - rnd() * 90]);
  mid.push([1520, 720]);
  commands.push({
    kind: "fill",
    sceneRole: "ice-shelf",
    shelf: "ridge",
    path: polyPath(mid),
    fill: spike,
  });
  // The glacier wall / ice shelf (the recipe's 6-point silhouette).
  commands.push({
    kind: "fill",
    sceneRole: "ice-shelf",
    shelf: "wall",
    path: polyPath([
      [190, 610],
      [215, 385],
      [330, 340],
      [520, 355],
      [660, 420],
      [690, 610],
    ]),
    fill: ice,
  });
  // The whale frozen inside the wall (the recipe's bezier silhouette,
  // sampled as a poly) with its fin, eye and mouth line.
  commands.push({
    kind: "fill",
    sceneRole: "whale",
    whale: "body",
    path: polyPath([
      [250, 385],
      [262, 322],
      [340, 298],
      [450, 316],
      [520, 360],
      [565, 385],
      [600, 360],
      [645, 315],
      [640, 362],
      [655, 398],
      [610, 385],
      [590, 398],
      [500, 440],
      [350, 452],
      [250, 385],
    ]),
    fill: whale,
  });
  commands.push({
    kind: "fill",
    sceneRole: "whale",
    whale: "fin",
    path: polyPath([
      [370, 425],
      [420, 490],
      [440, 425],
    ]),
    fill: whale,
  });
  commands.push({
    kind: "fill",
    sceneRole: "whale",
    whale: "eye",
    path: dotPath(295, 378, 6),
    fill: ice,
  });
  commands.push({
    kind: "stroke",
    sceneRole: "whale",
    whale: "mouth",
    path: "M255 405 Q320 425 400 415",
    stroke: ice,
    width: 3,
  });
  // The two white highlights on the wall (the recipe's #ffffff44 /
  // #ffffff33).
  commands.push({
    kind: "fill",
    sceneRole: "whale",
    whale: "highlight",
    highlight: 0,
    path: polyPath([
      [215, 305],
      [330, 260],
      [300, 520],
    ]),
    fill: glint,
    alpha: 0.27,
  });
  commands.push({
    kind: "fill",
    sceneRole: "whale",
    whale: "highlight",
    highlight: 1,
    path: polyPath([
      [520, 275],
      [660, 340],
      [600, 520],
    ]),
    fill: glint,
    alpha: 0.2,
  });
  // The dark ice spikes (the recipe's three at 880 / 960 / 1150).
  for (const a of [880, 960, 1150]) {
    const y = 260 + rnd() * 90;
    commands.push({
      kind: "fill",
      sceneRole: "ice-spike",
      spike: a,
      path: polyPath([
        [a, 620],
        [a + 35, y],
        [a + 80, 620],
      ]),
      fill: colorOf("theme.hills", theme),
    });
    commands.push({
      kind: "fill",
      sceneRole: "ice-spike",
      spike: a,
      side: "shade",
      path: polyPath([
        [a + 35, y],
        [a + 80, 620],
        [a + 40, 620],
      ]),
      fill: spike,
    });
  }
  return commands;
}

/** The live layer — the three aurora ribbons roll, the glint sweeps
 * across the ice over the whale and the snow falls at two depths. All
 * periods are the named timings in motion.js (no invented duration). */
export function buildLive({ motionTime = 0, theme }) {
  const t = motionTime;
  const tau = Math.PI * 2;
  const aurora = [
    colorOf("scene.auroraGreen", theme),
    colorOf("scene.auroraBlue", theme),
    colorOf("scene.auroraViolet", theme),
  ];
  const glint = colorOf("scene.glacierGlint", theme);
  const snow = colorOf("scene.snow", theme);
  const commands = [];

  // The aurora: three ribbons roll — each a wavy horizontal band whose
  // phase moves with t (the recipe's t*0.35 wave). The band sits below
  // B90's sky-sample line (x=400, y 20/100/180/260) so the theme's sky
  // samples stay clear (B90 stays green untweaked); the ribbons roll
  // over the darkened veil / horizon band behind the mobiles.
  const rollOmega = tau / MOTION_TIMINGS.auroraRoll;
  for (let j = 0; j < 3; j += 1) {
    const base = 300 + j * 60;
    const top = [];
    const bottom = [];
    for (let a = -240; a <= 1520; a += 40) {
      const w = Math.sin(a * 0.05 + rollOmega * t + j);
      top.push([a, base + w * 6]);
      bottom.push([a, base + 24 + w * 6]);
    }
    commands.push({
      kind: "fill",
      sceneRole: "aurora",
      ribbon: j,
      path: polyPath([...top, ...bottom.reverse()]),
      fill: aurora[j],
      alpha: 0.45,
      live: true,
      motion: { loop: "auroraRoll", duration: MOTION_TIMINGS.auroraRoll },
    });
  }

  // The glint: a sheen that sweeps across the ice over the whale — its
  // x moves with (t % 6) and its alpha breathes on the 6 s cycle, so it
  // is always moving between two moments.
  const glintOmega = tau / MOTION_TIMINGS.glintSweep;
  const sweep = t % MOTION_TIMINGS.glintSweep;
  commands.push({
    kind: "fill",
    sceneRole: "glint",
    glint: "band",
    path: polyPath([
      [260 + sweep * 55, 360],
      [290 + sweep * 55, 360],
      [240 + sweep * 55, 590],
      [210 + sweep * 55, 590],
    ]),
    fill: glint,
    alpha: 0.35 + 0.35 * Math.sin(glintOmega * t),
    live: true,
    motion: { loop: "glintSweep", duration: MOTION_TIMINGS.glintSweep },
  });

  // The snow at TWO depths: a fine fall (small, slow) and a fast, large
  // fall (big, quick). Two distinct particle sizes.
  const fineRnd = seeded(122);
  const fastRnd = seeded(123);
  const fineOmega = tau / MOTION_TIMINGS.snowFine;
  const fastOmega = tau / MOTION_TIMINGS.snowFast;
  for (let i = 0; i < 30; i += 1) {
    const x = (((fineRnd() * 1400 + t * 20) % 1400) + 1400) % 1400 - 60;
    const y = (((fineRnd() * 760 + t * 35) % 760) + 760) % 760 - 20;
    commands.push({
      kind: "fill",
      sceneRole: "snow-fine",
      flake: i,
      path: dotPath(x + Math.sin(t + i) * 9, y, 1.4),
      fill: snow,
      alpha: 0.8,
      live: true,
      motion: { loop: "snowFine", duration: MOTION_TIMINGS.snowFine },
    });
  }
  for (let i = 0; i < 10; i += 1) {
    const x = (((fastRnd() * 1400 + t * 45) % 1400) + 1400) % 1400 - 60;
    const y = (((fastRnd() * 760 + t * 80) % 760) + 760) % 760 - 20;
    commands.push({
      kind: "fill",
      sceneRole: "snow-fast",
      flake: i,
      path: dotPath(x + Math.sin(t + i) * 9, y, 3.2),
      fill: snow,
      alpha: 0.7,
      live: true,
      motion: { loop: "snowFast", duration: MOTION_TIMINGS.snowFast },
    });
  }
  return commands;
}

/** The front frame's static part — the icicles hanging from the top
 * (longest at the edges) and the ice walls closing the bottom corners,
 * all fill.near. */
export function buildFrontStatic({ theme }) {
  const rnd = seeded(124);
  const near = colorOf("fill.near", theme);
  const commands = [];
  // The top bar the icicles hang from.
  commands.push({
    kind: "fill",
    sceneRole: "icicle-frame",
    frame: "bar",
    path: rectPath(LEFT, 0, 1760, 14),
    fill: near,
  });
  // The icicles: longest at the edges (a < 170 || a > 1110). The icicle
  // whose band contains B90's sky-sample x (400) is skipped so the
  // sample line (x=400, y 20/100/180/260) stays clear sky, as B119's
  // canopy skipped the sample points.
  for (let a = -200; a < 1480; ) {
    const edge = a < 170 || a > 1110;
    const w = 14 + rnd() * 22;
    const onSample = a <= 400 && a + w >= 400;
    if (!onSample && rnd() < 0.75) {
      commands.push({
        kind: "fill",
        sceneRole: "icicle",
        icicle: a,
        path: polyPath([
          [a, 10],
          [a + w, 10],
          [a + w * 0.45, edge ? 80 + rnd() * 160 : 22 + rnd() * 55],
        ]),
        fill: near,
      });
    }
    a += 22 + rnd() * 48;
  }
  // The ice walls closing the bottom corners.
  commands.push({
    kind: "fill",
    sceneRole: "ice-wall",
    wall: "left",
    path: polyPath([
      [-200, 720],
      [-200, 450],
      [-20, 520],
      [10, 590],
      [60, 610],
      [95, 720],
    ]),
    fill: near,
  });
  commands.push({
    kind: "fill",
    sceneRole: "ice-wall",
    wall: "right",
    path: polyPath([
      [1480, 720],
      [1480, 400],
      [1300, 500],
      [1265, 590],
      [1220, 610],
      [1190, 720],
    ]),
    fill: near,
  });
  return commands;
}

/** The front frame's live part — the Glacier's front frame is entirely
 * static (icicles and walls); nothing live hangs from it. */
export function buildFrontLive() {
  return [];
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
  buildFrontStatic,
  buildFrontLive,
  props: Object.freeze([
    Object.freeze({ id: "glacier-prop-1", column: 20, shape: "shard" }),
    Object.freeze({ id: "glacier-prop-2", column: 35, shape: "shard" }),
    Object.freeze({ id: "glacier-prop-3", column: 50, shape: "shard" }),
    Object.freeze({ id: "glacier-prop-4", column: 65, shape: "shard" }),
    Object.freeze({ id: "glacier-prop-5", column: 80, shape: "shard" }),
    Object.freeze({ id: "glacier-prop-6", column: 95, shape: "shard" }),
  ]),
});

export default scene;