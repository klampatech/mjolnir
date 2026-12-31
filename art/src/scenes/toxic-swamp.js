// art/src/scenes/toxic-swamp.js — the Toxic swamp level scene (B122).
//
// The designer's recipe is docs/design/mockups/20-level-scenes-reference.js
// object L[4] (Toxic swamp); the rule is docs/design/2026-12-30-level-scenes.md.
// This module is the scene's own home: its shapes, positions and timings
// live HERE, and the renderer only draws the commands these builders
// return. Colours are palette tokens (the scene.* swamp tokens) or the
// map's generated theme colours (never a hex literal in the renderer).
// Nothing here is solid.
//
// The setting is drowned mangroves and a rusted outflow pipe under an
// acid-green sky. The far layer is the ridge (the theme's hills colour)
// and the drowned trunks standing in the water. The middle layer is the
// drowned mangroves with their roots and branches, the rusted outflow
// pipe on its trestles with the acid stream pouring from its mouth, and
// the canopy dots along the top. The live layer adds the pipe drips
// falling along the stream, the three fog bands drifting at three
// depths, the gas bubbles rising and the slow green air motes; the
// lantern pods bob on their cords and glow. The front frame is the
// twisted roots and reeds down both sides with the top centre left open.
// The surface props are reeds.
//
// B90's sky-sample line (x=400 at y 20/100/180/260) stays CLEAR SKY:
// the ridge sits below y=440, the drowned trunks below y=300, the
// mangroves' branches away from x=400, the canopy dots whose band
// contains x=400 are skipped, and every rolling/drifting band (fog,
// bubbles, motes, glows) sits below y=260 or away from x=400 — so B90's
// theme tests stay green untweaked. The fog stays BEHIND the terrain:
// its bands live in the middle layer, drawn before the playfield pass,
// so no mobile's pixels are ever covered by a fog pixel.

import { resolve } from "../palette.js";
import { MOTION_TIMINGS } from "../ui/motion.js";

const LEFT = -240;
const SAMPLE_X = 400;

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

/** The far layer — the ridge in the theme's hills colour (B90: the hills
 * silhouette is the theme's own hills colour) and the drowned trunks
 * standing in the water. Both sit below y=300, so B90's sky-sample line
 * (x=400, y 20/100/180/260) stays clear sky. */
export function buildFar({ theme }) {
  const rnd = seeded(130);
  const hills = colorOf("theme.hills", theme);
  const commands = [];
  // The recipe's ridge (y 500, amplitude 60, step 40) over the
  // 1760-wide layer — its crest never rises above y=440.
  const ridge = [[LEFT, 720]];
  for (let a = LEFT; a <= 1520; a += 40) {
    ridge.push([a, 500 - rnd() * 60]);
  }
  ridge.push([1520, 720]);
  commands.push({
    kind: "fill",
    sceneRole: "hills",
    path: polyPath(ridge),
    fill: hills,
  });
  // The drowned trunks (the recipe's every-110 stand, y 300 + R()*100
  // down 300) — below the sample line and away from x=400.
  for (let a = -180; a < 1500; a += 110) {
    commands.push({
      kind: "fill",
      sceneRole: "drowned-trunk",
      trunk: a,
      path: rectPath(a, 300 + rnd() * 100, 14, 300),
      fill: hills,
    });
  }
  return commands;
}

/** The middle layer's static part — the drowned mangroves with their
 * roots and branches, the rusted outflow pipe on its trestles with the
 * acid stream pouring from its mouth, and the canopy dots along the top
 * (baked at 1/2 by B104). The canopy dots whose band contains B90's
 * sample x (400) are skipped so the sample line stays clear sky. */
export function buildMidStatic({ theme }) {
  const rnd = seeded(131);
  const dark = colorOf("theme.hills", theme);
  const acid = colorOf("scene.swampAcid", theme);
  const commands = [];
  // The drowned mangroves (the recipe's 140 / 640 / 1100): the trunk,
  // the seven root legs and the five branches. None of their bands
  // contains x=400.
  for (const a of [140, 640, 1100]) {
    commands.push({
      kind: "fill",
      sceneRole: "mangrove",
      mangrove: a,
      path: polyPath([
        [a - 20, 520],
        [a, 200],
        [a + 22, 200],
        [a + 50, 520],
      ]),
      fill: dark,
    });
    for (let i = -3; i < 4; i += 1) {
      commands.push({
        kind: "stroke",
        sceneRole: "mangrove-root",
        mangrove: a,
        root: i,
        path: `M${a + 15} 470 Q${a + i * 40} 500 ${a + i * 55} 660`,
        stroke: dark,
        width: 12,
      });
    }
    for (let i = 0; i < 5; i += 1) {
      const side = i % 2 ? 90 : -90;
      const tipSide = i % 2 ? 150 : -140;
      commands.push({
        kind: "stroke",
        sceneRole: "mangrove-branch",
        mangrove: a,
        branch: i,
        path: `M${a + 10} ${230 + i * 30} Q${a + side} ${200 + i * 20} ${a + tipSide} ${110 + i * 40}`,
        stroke: dark,
        width: 8,
      });
    }
  }
  // The rusted outflow pipe on its trestles: the mouth mass at the right
  // end, the body, the three flanges and the two trestle legs. All away
  // from x=400.
  commands.push({
    kind: "fill",
    sceneRole: "pipe-mouth",
    path: polyPath([
      [1150, 640],
      [1170, 330],
      [1260, 300],
      [1500, 320],
      [1500, 640],
    ]),
    fill: dark,
  });
  commands.push({
    kind: "fill",
    sceneRole: "pipe-body",
    path: rectPath(850, 385, 330, 46),
    fill: dark,
  });
  for (const a of [850, 960, 1090]) {
    commands.push({
      kind: "fill",
      sceneRole: "pipe-flange",
      flange: a,
      path: rectPath(a, 378, 18, 60),
      fill: dark,
    });
  }
  for (const a of [965, 1095]) {
    commands.push({
      kind: "fill",
      sceneRole: "pipe-trestle",
      trestle: a,
      path: rectPath(a + 3, 430, 10, 220),
      fill: dark,
    });
  }
  // The acid stream pouring from the pipe mouth down to the pool — the
  // recipe's static alpha .7 pour body.
  commands.push({
    kind: "fill",
    sceneRole: "acid-stream",
    path: polyPath([
      [852, 398],
      [864, 398],
      [842, 610],
      [822, 610],
    ]),
    fill: acid,
    alpha: 0.7,
  });
  // The canopy dots along the top (the recipe's every-60 hang). The two
  // whose band contains x=400 are skipped so B90's sample line stays
  // clear sky.
  for (let a = -220; a < 1500; a += 60) {
    const y = rnd() * 30;
    const r = 30 + rnd() * 40;
    if (a - r <= SAMPLE_X && a + r >= SAMPLE_X) continue;
    commands.push({
      kind: "fill",
      sceneRole: "canopy",
      canopy: a,
      path: dotPath(a, y, r),
      fill: dark,
    });
  }
  return commands;
}

/** The live layer — the pipe drips fall along the acid stream, the fog
 * drifts in THREE bands at three depths, the gas bubbles rise and the
 * slow green air motes drift; the lantern pods bob on their cords and
 * glow. All periods are the named timings in motion.js (no invented
 * duration here). The fog bands sit in this middle layer BEFORE the
 * playfield, so the terrain and the mobiles are never covered by fog;
 * every band sits below y=260 or away from x=400, so B90's sample line
 * stays clear sky. */
export function buildLive({ motionTime = 0, theme }) {
  const t = motionTime;
  const tau = Math.PI * 2;
  const acid = colorOf("scene.swampAcid", theme);
  const fog = colorOf("scene.swampFog", theme);
  const sun = colorOf("theme.sun", theme);
  const shadow = colorOf("theme.shadow", theme);
  const dark = colorOf("theme.hills", theme);
  const commands = [];

  // The pipe drips: five drops falling along the stream on the t*0.8
  // cycle (wrap 1 -> pipeDrip).
  const dripPeriod = MOTION_TIMINGS.pipeDrip;
  for (let i = 0; i < 5; i += 1) {
    const u = ((t % dripPeriod) / dripPeriod + i * 0.2) % 1;
    commands.push({
      kind: "fill",
      sceneRole: "acid-drip",
      drip: i,
      path: dotPath(852 - u * 24, 398 + u * 210, 4),
      fill: sun,
      live: true,
      motion: { loop: "pipeDrip", duration: dripPeriod },
    });
  }
  // The glow pool at the foot of the stream (the recipe's glow in the
  // theme's shadow colour) — below the sample line.
  commands.push({
    kind: "fill",
    sceneRole: "pool-glow",
    path: dotPath(832, 560, 70),
    fill: shadow,
    alpha: 0.6,
    live: true,
    motion: { loop: "pipeDrip", duration: dripPeriod },
  });

  // The lantern pods: the cord from the top edge, the pod bobbing on
  // the t*1 cycle (2 pi -> lanternBob), the glow breathing on the t*2
  // cycle (2 pi / 2 -> lanternGlow) and the bright core. The pods hang
  // at x 330 / 510 / 60 — away from B90's sample x.
  const bobOmega = tau / MOTION_TIMINGS.lanternBob;
  const glowOmega = tau / MOTION_TIMINGS.lanternGlow;
  for (const [a, b, n] of [
    [330, 330, 0],
    [510, 420, 2],
    [60, 390, 4],
  ]) {
    const y = b + Math.sin(bobOmega * t + n) * 12;
    commands.push({
      kind: "stroke",
      sceneRole: "lantern-cord",
      lantern: a,
      path: `M${a} 0 Q${a - 30} ${b / 2} ${a} ${y}`,
      stroke: dark,
      width: 3,
      live: true,
      motion: { loop: "lanternBob", duration: MOTION_TIMINGS.lanternBob },
    });
    commands.push({
      kind: "fill",
      sceneRole: "lantern-glow",
      lantern: a,
      path: dotPath(a, y + 18, 60),
      fill: shadow,
      alpha: 0.35 + 0.2 * Math.sin(glowOmega * t + n),
      live: true,
      motion: { loop: "lanternGlow", duration: MOTION_TIMINGS.lanternGlow },
    });
    commands.push({
      kind: "fill",
      sceneRole: "lantern",
      lantern: a,
      path: polyPath([
        [a - 14, y],
        [a + 14, y],
        [a + 8, y + 34],
        [a - 8, y + 34],
      ]),
      fill: dark,
      live: true,
      motion: { loop: "lanternBob", duration: MOTION_TIMINGS.lanternBob },
    });
    commands.push({
      kind: "fill",
      sceneRole: "lantern-core",
      lantern: a,
      path: dotPath(a, y + 15, 5),
      fill: sun,
      live: true,
      motion: { loop: "lanternBob", duration: MOTION_TIMINGS.lanternBob },
    });
  }

  // The fog: THREE bands at three depths (y 540 / 590 / 640) drifting
  // at the recipe's speeds (12 / 21 / 30, wrap 1700). Drawn in this
  // middle layer BEFORE the playfield, so the terrain and the mobiles
  // are never covered by a fog pixel.
  const fogLoops = ["fogDriftFar", "fogDriftMid", "fogDriftNear"];
  for (let j = 0; j < 3; j += 1) {
    const loop = fogLoops[j];
    const speed = 1700 / MOTION_TIMINGS[loop];
    for (let i = 0; i < 9; i += 1) {
      const x = ((i * 190 + t * speed) % 1700) - 200;
      commands.push({
        kind: "fill",
        sceneRole: "fog-band",
        fogBand: j,
        path: dotPath(x, 540 + j * 50, 90),
        fill: fog,
        alpha: 0.07,
        live: true,
        motion: { loop, duration: MOTION_TIMINGS[loop] },
      });
    }
  }

  // The gas bubbles rising from the swamp water on the t*0.25 cycle
  // (wrap 1 -> bubbleRise) — a band below the sample line.
  const bubblePeriod = MOTION_TIMINGS.bubbleRise;
  for (let i = 0; i < 8; i += 1) {
    const u = ((t % bubblePeriod) / bubblePeriod + i * 0.2) % 1;
    const x = (i * 167) % 1280;
    commands.push({
      kind: "fill",
      sceneRole: "bubble",
      bubble: i,
      path: dotPath(x, 660 - u * 220, 2 + 4 * u),
      fill: fog,
      alpha: 1 - u,
      live: true,
      motion: { loop: "bubbleRise", duration: bubblePeriod },
    });
  }

  // The air: thirty slow green motes rising on the t*22 cycle (wrap
  // 440 -> moteDrift), a band below the sample line.
  const rnd = seeded(132);
  const moteOmega = tau / MOTION_TIMINGS.moteDrift;
  for (let i = 0; i < 30; i += 1) {
    const s = 0.4 + rnd();
    const x = (((rnd() * 1400 + t * 5 * s) % 1400) + 1400) % 1400 - 60;
    const y = 300 + (((rnd() * 440 - t * 22 * s) % 440) + 440) % 440;
    commands.push({
      kind: "fill",
      sceneRole: "mote",
      mote: i,
      path: dotPath(x + Math.sin(t + i) * 9, y, 2.6 * s),
      fill: shadow,
      alpha: 0.45,
      live: true,
      motion: { loop: "moteDrift", duration: MOTION_TIMINGS.moteDrift },
    });
  }
  return commands;
}

/** The front frame's static part — the twisted roots and reeds down both
 * sides (the recipe's mirrored side masses, branches, root hooks and
 * surface reeds) with the top centre left OPEN (B90's sample line stays
 * clear sky). */
export function buildFrontStatic({ theme }) {
  const rnd = seeded(133);
  const near = colorOf("fill.near", theme);
  const commands = [];
  for (const d of [1, -1]) {
    const mx = (x) => (d > 0 ? x : 1280 - x);
    // The side mass closing the corner from the top edge down.
    commands.push({
      kind: "fill",
      sceneRole: "front-mass",
      side: d,
      path: polyPath([
        [mx(-240), 0],
        [mx(60), 0],
        [mx(35), 130],
        [mx(55), 330],
        [mx(30), 520],
        [mx(75), 640],
        [mx(170), 720],
        [mx(-240), 720],
      ]),
      fill: near,
    });
    // The twisted branch hooking up towards the open top centre.
    commands.push({
      kind: "stroke",
      sceneRole: "front-branch",
      side: d,
      path: `M${mx(30)} 190 C${mx(110)} 150 ${mx(150)} 90 ${mx(240)} 75`,
      stroke: near,
      width: 16,
    });
    commands.push({
      kind: "stroke",
      sceneRole: "front-branch",
      side: d,
      path: `M${mx(45)} 420 Q${mx(100)} 400 ${mx(125)} 350`,
      stroke: near,
      width: 9,
    });
    // The root hooks along the side.
    for (const a of [90, 200, 260]) {
      commands.push({
        kind: "stroke",
        sceneRole: "front-root",
        side: d,
        root: a,
        path: `M${mx(a)} 75 Q${mx(a - 8)} 130 ${mx(a + 4)} ${150 + a * 0.3}`,
        stroke: near,
        width: 3,
      });
    }
    // The reeds standing up from the bottom edge.
    for (let a = 60; a < 230; a += 17) {
      const tip = a + rnd() * 50 - 25;
      const top = 590 + rnd() * 70;
      commands.push({
        kind: "stroke",
        sceneRole: "front-reed",
        side: d,
        reed: a,
        path: `M${mx(a)} 720 Q${mx(a + 6)} 660 ${mx(tip)} ${top}`,
        stroke: near,
        width: 6,
      });
    }
  }
  return commands;
}

/** The front frame's live part — the Toxic swamp's front frame is
 * entirely static (the twisted roots and reeds); nothing live hangs from
 * it. */
export function buildFrontLive() {
  return [];
}

export const scene = Object.freeze({
  id: "toxic-swamp",
  name: "Toxic swamp",
  theme: "toxic-swamp",
  kind: "level",
  solid: false,
  buildFar,
  buildMidStatic,
  buildLive,
  buildFrontStatic,
  buildFrontLive,
  props: Object.freeze([
    Object.freeze({ id: "toxic-swamp-prop-1", column: 10, shape: "reed" }),
    Object.freeze({ id: "toxic-swamp-prop-2", column: 20, shape: "reed" }),
    Object.freeze({ id: "toxic-swamp-prop-3", column: 30, shape: "reed" }),
    Object.freeze({ id: "toxic-swamp-prop-4", column: 40, shape: "reed" }),
    Object.freeze({ id: "toxic-swamp-prop-5", column: 50, shape: "reed" }),
    Object.freeze({ id: "toxic-swamp-prop-6", column: 60, shape: "reed" }),
    Object.freeze({ id: "toxic-swamp-prop-7", column: 70, shape: "reed" }),
    Object.freeze({ id: "toxic-swamp-prop-8", column: 80, shape: "reed" }),
  ]),
});

export default scene;