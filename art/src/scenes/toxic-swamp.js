// art/src/scenes/toxic-swamp.js — the Toxic swamp level scene (B122, revised
// by B155 to the 2027-01-01 mock-up's level #6, object L[4] with the V2
// Deeproot override).
//
// The design of record is docs/design/mockups/2027-01-01-level-mockups.html
// level #6 (its own #level-6 hash, object L[4]): the theme is toxic-swamp
// and the map is Deeproot. This module is the scene's own home: its shapes,
// positions, colours and timings live HERE, and the renderer only draws the
// commands these builders return. Colours are palette tokens or the map's
// generated theme colours (never a hex literal in the renderer). Nothing
// here is solid.
//
// The mock-up's four design notes for this level:
//   Setting:  Drowned mangroves and a rusted outflow pipe.
//   Animation: Lantern pods bob and glow, the pipe pours and fog drifts.
//   Front frame: Twisted roots and reeds frame the sides and leave the top center open.
//   Lighting and risk: Acid-green shadow. Keep fog behind the terrain so it never hides a mobile. Ironshaft could push the pipework further.
//
// The revised (fourth) art pass: "Swamp: lanterns hang from boughs; the
// pipe drains a tank." The far layer is the ridge (y 500, amplitude 60,
// step 40, seeded 15 = bake(11+n) for L index 4) and the drowned trunks
// standing in the water, plus the mock's sun halo (r×4 = 240, α .5) painted
// as concentric discs (B58: light is painted, not glowed). The middle layer
// is two drowned mangroves whose boughs carry the hanging lantern pods (at
// 140 and 640, seeded 27 = bake(23+n)), the rusted outflow pipe draining a
// stilted tank at 1040..1260 on three legs with two moss bands, the pipe
// body and two supports, and the canopy dots across the top. The live layer
// is the acid stream pouring from the pipe into the pool glow, three lantern
// pods bobbing on their cords from the boughs and glowing (painted discs),
// and the twenty-seven fog glows drifting at three depths (540/590/640) in
// the middle layer — BEFORE the playfield, so no fog pixel ever covers a
// mobile. The front frame is the twisted roots and reeds down both sides
// with the top centre left open. The surface props are the mock's bent
// reeds (a seed head on every eighth column). The committed reference
// frame's camera pan is applied per layer (far −2, mid/live −4, front −15).
//
// B90's sky-sample line (x=400 at y 100/180/260) stays clear sky; the
// revised mock's canopy dots fill the very top row (y=20), so that row is
// the level's own canopy art, exactly as Moonlit jungle's canopy is.

import { resolve } from "../palette.js";
import { MOTION_TIMINGS } from "../ui/motion.js";
import { buildAirFor } from "./air.js";

const LEFT = -240;
// The committed reference frame was captured with the mock's eased camera
// pan at cam ≈ 0.12: p(.15) ≈ −2 px, p(.4) ≈ −4 px, p(1.45) ≈ −15 px.
const FAR_PAN = -2;
const MID_PAN = -4;
const FRONT_PAN = -15;
const HALO_PAN = -1;

function colorOf(token, theme) {
  if (token === "theme.hills") return theme.hills;
  if (token === "theme.sun") return theme.sun;
  if (token === "theme.shadow") return theme.shadow;
  return resolve(token);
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

/** The far layer — the ridge (y 500, amplitude 60, step 40) and the
 * drowned trunks standing in the water, seeded 15, in the mock's moss
 * green, plus the painted sun halo (r×4 = 240, α .5) behind them. */
export function buildFar({ theme }) {
  const rnd = seeded(15);
  const moss = colorOf("scene.swampMoss", theme);
  const sun = colorOf("theme.sun", theme);
  const commands = [];
  const ridge = [[LEFT, 720]];
  for (let a = LEFT; a <= 1520; a += 40) {
    ridge.push([a, 500 - rnd() * 60]);
  }
  ridge.push([1520, 720]);
  commands.push({
    kind: "fill",
    sceneRole: "hills",
    path: polyPath(ridge),
    fill: moss,
  });
  for (let a = -180; a < 1500; a += 110) {
    commands.push({
      kind: "fill",
      sceneRole: "drowned-trunk",
      trunk: a,
      path: rectPath(a, 300 + rnd() * 100, 14, 300),
      fill: moss,
    });
  }
  const disc = theme.sunDisc;
  const halo = disc
    ? paintedGlow(disc.x, disc.y, disc.r * 4, 0.5, sun, 10, "sun-halo")
    : [];
  return [...shifted(halo, HALO_PAN), ...shifted(commands, FAR_PAN)];
}

/** The middle layer's static part — the two drowned mangroves with their
 * roots and boughs, the rusted outflow pipe draining the stilted tank, and
 * the canopy dots across the top, seeded 27. The V2 art pass replaced the
 * third mangrove and the old pipe mouth with the lantern boughs and the
 * tank. */
export function buildMidStatic({ theme }) {
  const rnd = seeded(27);
  const dark = colorOf("theme.hills", theme);
  const moss = colorOf("scene.swampMoss", theme);
  const commands = [];
  // The two lantern mangroves at 140 and 640: trunk, seven root legs each,
  // and the two boughs the lantern pods hang from.
  for (const a of [140, 640]) {
    commands.push({
      kind: "fill",
      sceneRole: "mangrove",
      mangrove: a,
      path: polyPath([
        [a - 20, 560],
        [a, 120],
        [a + 22, 120],
        [a + 50, 560],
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
  }
  // The boughs the lantern pods hang from.
  commands.push({
    kind: "stroke",
    sceneRole: "mangrove-bough",
    bough: "left",
    path: "M150 200 Q320 130 470 175",
    stroke: dark,
    width: 16,
  });
  commands.push({
    kind: "stroke",
    sceneRole: "mangrove-bough",
    bough: "right",
    path: "M650 210 Q560 150 430 180",
    stroke: dark,
    width: 14,
  });
  // The stilted tank the pipe drains: tank body, roof, three legs and the
  // two moss bands.
  commands.push({
    kind: "fill",
    sceneRole: "pipe-tank",
    path: rectPath(1040, 230, 220, 170),
    fill: dark,
  });
  commands.push({
    kind: "fill",
    sceneRole: "pipe-tank-roof",
    path: polyPath([
      [1030, 232],
      [1150, 190],
      [1270, 232],
    ]),
    fill: dark,
  });
  for (const a of [1055, 1140, 1230]) {
    commands.push({
      kind: "fill",
      sceneRole: "pipe-tank-leg",
      leg: a,
      path: rectPath(a, 390, 14, 270),
      fill: dark,
    });
  }
  for (const y of [265, 340]) {
    commands.push({
      kind: "fill",
      sceneRole: "pipe-tank-band",
      band: y,
      path: rectPath(1036, y, 228, 7),
      fill: moss,
    });
  }
  // The outflow pipe body and its two supports.
  commands.push({
    kind: "fill",
    sceneRole: "pipe-body",
    path: rectPath(880, 345, 170, 40),
    fill: dark,
  });
  for (const a of [885, 960]) {
    commands.push({
      kind: "fill",
      sceneRole: "pipe-support",
      support: a,
      path: rectPath(a, 338, 16, 54),
      fill: dark,
    });
  }
  // The canopy dots along the top (the mock's every-60 hang).
  for (let a = -220; a < 1500; a += 60) {
    const y = rnd() * 30;
    const r = 30 + rnd() * 40;
    commands.push({
      kind: "fill",
      sceneRole: "canopy",
      canopy: a,
      path: dotPath(a, y, r),
      fill: dark,
    });
  }
  return shifted(commands, MID_PAN);
}

/** The live layer — the acid stream pours from the pipe into the pool
 * glow, three lantern pods hang from the boughs and bob and glow, and the
 * twenty-seven fog glows drift at three depths. The fog lives in this
 * middle layer BEFORE the playfield, so the terrain and mobiles are never
 * covered by a fog pixel. All periods are the named timings in motion.js. */
export function buildLive({ motionTime = 0, theme }) {
  const t = motionTime;
  const acid = colorOf("scene.swampAcid", theme);
  const fog = colorOf("scene.swampFog", theme);
  const sun = colorOf("theme.sun", theme);
  const shadow = colorOf("theme.shadow", theme);
  const dark = colorOf("theme.hills", theme);
  const commands = [];

  // The acid stream pouring from the pipe mouth into the pool.
  commands.push({
    kind: "fill",
    sceneRole: "acid-stream",
    path: polyPath([
      [882, 375],
      [896, 375],
      [872, 620],
      [848, 620],
    ]),
    fill: acid,
    live: true,
    motion: { loop: "pipeDrip", duration: MOTION_TIMINGS.pipeDrip },
  });
  // The painted glow at the foot of the pour (r 80, α .6).
  for (const cmd of paintedGlow(860, 590, 80, 0.6, shadow, 8, "pool-glow")) {
    commands.push({
      ...cmd,
      live: true,
      motion: { loop: "pipeDrip", duration: MOTION_TIMINGS.pipeDrip },
    });
  }

  // The lantern pods hanging from the boughs: the cord, the painted glow
  // (r 55, α .5), the pod and its core. Each bob is sin(t + a) * 8 (the
  // named lanternBob 6.28 s period).
  for (const [a, b, y] of [
    [260, 158, 300],
    [360, 140, 360],
    [500, 165, 280],
  ]) {
    const s = Math.sin(t + a) * 8;
    commands.push({
      kind: "stroke",
      sceneRole: "lantern-cord",
      lantern: a,
      path: `M${a} ${b} Q${a} ${(b + y) / 2} ${a + s} ${y}`,
      stroke: dark,
      width: 3,
      live: true,
      motion: { loop: "lanternBob", duration: MOTION_TIMINGS.lanternBob },
    });
    for (const cmd of paintedGlow(a + s, y + 16, 55, 0.5, shadow, 8, "lantern-glow")) {
      commands.push({
        ...cmd,
        lantern: a,
        live: true,
        motion: { loop: "lanternBob", duration: MOTION_TIMINGS.lanternBob },
      });
    }
    commands.push({
      kind: "fill",
      sceneRole: "lantern",
      lantern: a,
      path: polyPath([
        [a + s - 13, y],
        [a + s + 13, y],
        [a + s + 8, y + 32],
        [a + s - 8, y + 32],
      ]),
      fill: dark,
      live: true,
      motion: { loop: "lanternBob", duration: MOTION_TIMINGS.lanternBob },
    });
    commands.push({
      kind: "fill",
      sceneRole: "lantern-core",
      lantern: a,
      path: dotPath(a + s, y + 14, 5),
      fill: sun,
      live: true,
      motion: { loop: "lanternBob", duration: MOTION_TIMINGS.lanternBob },
    });
  }

  // The fog: twenty-seven painted glows (r 90, α .12) drifting at
  // three depths (y 540 / 590 / 640) on the mock's t*14 wrap 1700.
  const fogPeriod = MOTION_TIMINGS.fogDriftFar;
  for (let i = 0; i < 27; i += 1) {
    const x = ((i * 190 + t * 14) % 1700) - 200;
    const y = 540 + (i % 3) * 50;
    for (const cmd of paintedGlow(x, y, 90, 0.12, fog, 6, "fog-band")) {
      commands.push({
        ...cmd,
        fog: i,
        fogRow: y,
        live: true,
        motion: { loop: "fogDriftFar", duration: fogPeriod },
      });
    }
  }
  return shifted(commands, MID_PAN);
}

/** The front frame's static part — the twisted roots and reeds down both
 * sides (the mock's mirrored side masses, branch hooks, root hooks and
 * surface reeds) with the top centre left OPEN, seeded 41 = bake(37+n). */
export function buildFrontStatic({ theme }) {
  const rnd = seeded(41);
  const near = colorOf("fill.near", theme);
  const commands = [];
  for (const d of [1, -1]) {
    const mx = (x) => (d > 0 ? x : 1280 - x);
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
  return shifted(commands, FRONT_PAN);
}

/** The front frame's live part — the Toxic swamp's front frame is
 * entirely static (the twisted roots and reeds); nothing live hangs from
 * it. */
export function buildFrontLive() {
  return [];
}

/** B149: the level's own air particles — the mock-up's 30 acid-green motes
 * (motes(t, 30, the theme shadow colour, 5, -22, 2.6, .45)),
 * seeded and deterministic. */
export function buildAir({ theme, motionTime = 0 } = {}) {
  return buildAirFor(theme, motionTime);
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
  buildAir,
  buildFrontStatic,
  buildFrontLive,
  // The mock-up's surface props: a bent reed on every fourth column
  // (i%4 == 0, i ≈ col+16 against the mock-up's own grid) and the seed
  // head on every eighth (i%8 == 0), fill.near.
  props: Object.freeze(
    Array.from({ length: 32 }, (_, k) => {
      const column = k * 4;
      return Object.freeze({
        id: `toxic-swamp-prop-${k + 1}`,
        column,
        shape: column % 8 === 0 ? "swamp-reed-head" : "swamp-reed",
      });
    }),
  ),
});

export default scene;
