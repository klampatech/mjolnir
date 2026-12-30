// art/src/stage-art.js — the battle stage's scene art, in the 2026-12-29 design.
//
// Owned by: B58 — the battle scene in the new design.
//
// The design of record is docs/design/2026-12-29-ui-mockups.md §8.5 and §9;
// the exact markup is docs/design/mockups/09-battle-hud.html: water, a palm
// at the left, a ship at the right, a sun on the horizon, fireflies, and a
// satellite hovering overhead. This module translates that scenery into
// token-only vector data. B90: the sky, sun and hills come from the level
// theme (art/src/themes/, generated from the pack) and the parallax layers
// read the current map's theme — stage-art keeps the per-map place (sun
// position, horizon, scenery shifts), never a hard-coded palette sky.
//
// The scene is pure data: no clock, no random source, no animation
// constants forked into it — the loop timings are the design's named
// timings from art/src/ui/motion.js (B54's single home), re-exported here
// as SCENE_LOOPS so a test can assert each loop carries its design duration.

import { MOTION_TIMINGS } from "./ui/motion.js";

/** The loop durations the scene registers, in seconds (design §6). */
export const SCENE_LOOPS = Object.freeze({
  palmSway: MOTION_TIMINGS.palmSway, // 7 s — the palm sways
  shipBob: MOTION_TIMINGS.shipBob, // 6 s — the ship bobs
  waterGlint: MOTION_TIMINGS.waterGlint, // 5 s — the water glints
  fireflies: MOTION_TIMINGS.fireflies, // 8 s — the fireflies drift
  mobileIdleBob: MOTION_TIMINGS.mobileIdleBob, // 2.8 s — the mobiles bob
  satelliteHover: MOTION_TIMINGS.satelliteHover, // 4 s — the satellite hovers
  satelliteBeam: MOTION_TIMINGS.satelliteBeam, // 4 s — the beam loop
  trajectoryFlow: MOTION_TIMINGS.aimArc, // 1.6 s — the trajectory dashes flow
});

/** The scene's own colder ink set (design §9): the battle HUD's ink. */
export const SCENE_INK = Object.freeze({
  ink: "ui.battleInk",
  paper: "ui.battlePaper",
  deep: "ui.battleDeep",
  signal: "ui.battleSignal",
  white: "ui.whiteMark",
});

/** Sun radius and the visible horizon placement above the playfield (y=400
 * at the default 40-cell surface). The design's horizon sits behind the
 * battlefield, so it is drawn just above the playfield terrain's surface so
 * the water and the sun's disc read in a live match. */
export const SUN_RADIUS = 120;

/** The water/sea body, from the horizon to the bottom of the frame. */
export const WATER_FILL = "ui.emberDeep";

/** The glint strokes on the water (the design's 8 px ember dashes). */
export const GLINTS = Object.freeze([
  Object.freeze({ name: "glint-near", path: "M560 358 H800" }),
  Object.freeze({ name: "glint-mid", path: "M610 378 H760" }),
  Object.freeze({ name: "glint-left", path: "M200 372 H380" }),
  Object.freeze({ name: "glint-right", path: "M930 364 H1130" }),
  Object.freeze({ name: "glint-far", path: "M1000 388 H1200" }),
]);

/** The palm silhouette (design mockup path), rooted at (100, 620). */
export const PALM = Object.freeze({
  name: "palm",
  path: "M70 620Q120 450 95 300L120 300Q160 470 110 620ZM105 305L0 340L40 275L-10 215L90 260L110 150L140 260L260 225L190 300L250 390L140 330Z",
  fill: "design.night",
  pivot: Object.freeze([100, 620]),
});

/** The ship silhouette (design mockup path), moored at the right. */
export const SHIP = Object.freeze({
  name: "ship",
  path: "M1060 432h150l-25 30h-100ZM1130 432v-110l50 80h-45v-95l-55 95h45v30Z",
  fill: "design.night",
});

/** The far cliff silhouette (design mockup path, top right). */
export const FAR_CLIFF = Object.freeze({
  name: "far-cliff",
  path: "M760 0H1280V190L1210 110L1190 170L1150 80L1040 95L1060 45L930 60L940 20Z",
  fill: "design.night",
});

/** B90: the hill silhouette along the horizon. Its fill is the current
 * level theme's hills colour (never a palette token) — the rolling far
 * land against the theme's sky, in front of the theme's sun. */
export const HILLS = Object.freeze({
  name: "hills",
  path: "M0 340V314C90 286 140 306 180 306C260 306 300 294 360 300C440 308 490 322 540 318C610 312 660 300 720 306C800 314 850 326 900 322C980 316 1020 300 1080 304C1160 310 1220 322 1280 318V340Z",
});

/** The shore/foreground ridge (design mockup path). */
export const SHORE = Object.freeze({
  name: "shore",
  path: "M0 610Q260 570 470 640T900 600T1280 560V720H0Z",
  fill: "design.night",
});

/** The satellite silhouette (design mockup path, hovering top). */
export const SATELLITE = Object.freeze({
  name: "satellite",
  path: "M250 120l40-22h50l40 22-45 20h-40zM305 140h20l-10 30zM200 112h60v14h-60zM370 112h60v14h-60z",
  fill: "design.night",
  offset: Object.freeze([600, 0]),
});

/** The satellite beam (design: "beam strike effect to be designed") —
 * a simple signal-coloured shaft whose opacity loops on the 4 s timing. */
export const SATELLITE_BEAM = Object.freeze({
  name: "satellite-beam",
  path: "M895 150 L935 150 L925 310 L905 310 Z",
  fill: "ui.battleSignal",
});

/** The fireflies (design mockup positions, drifted in the visible sky). */
export const FIREFLIES = Object.freeze([
  Object.freeze([150, 280]),
  Object.freeze([330, 360]),
  Object.freeze([520, 300]),
  Object.freeze([860, 350]),
  Object.freeze([1010, 270]),
  Object.freeze([1180, 340]),
]);

/**
 * The eleven stages, keyed to the shared map table's id / mapIndex (see
 * shared/terrain.js MAPS). B90: the sky, sun and hills colour are the
 * map's LEVEL THEME (MAPS[].theme → art/src/themes/), read by the
 * renderer; each stage keeps only the place — where its sun sits, its
 * horizon and its scenery shifts.
 */
const STAGE_DEFS = [
  { id: "hollow", mapIndex: 0, sunX: 680, horizonY: 340, palmShiftX: 0, shipShiftX: 0, fireflies: 6 },
  { id: "harbour-town", mapIndex: 1, sunX: 560, horizonY: 340, palmShiftX: -24, shipShiftX: 36, fireflies: 5 },
  { id: "serenity", mapIndex: 2, sunX: 720, horizonY: 340, palmShiftX: 18, shipShiftX: -30, fireflies: 6 },
  { id: "skyline", mapIndex: 3, sunX: 600, horizonY: 340, palmShiftX: -10, shipShiftX: 10, fireflies: 4 },
  { id: "heros-shore", mapIndex: 4, sunX: 760, horizonY: 340, palmShiftX: 8, shipShiftX: -18, fireflies: 6 },
  { id: "deeproot", mapIndex: 5, sunX: 640, horizonY: 340, palmShiftX: 30, shipShiftX: 24, fireflies: 6 },
  { id: "wyrmspire", mapIndex: 6, sunX: 700, horizonY: 340, palmShiftX: -18, shipShiftX: -8, fireflies: 5 },
  { id: "warmtower", mapIndex: 7, sunX: 660, horizonY: 340, palmShiftX: 12, shipShiftX: 18, fireflies: 6 },
  { id: "practice-slope", mapIndex: 8, sunX: 620, horizonY: 340, palmShiftX: -6, shipShiftX: 4, fireflies: 4 },
  { id: "starfall", mapIndex: 9, sunX: 740, horizonY: 340, palmShiftX: 22, shipShiftX: -22, fireflies: 6 },
  { id: "ironshaft", mapIndex: 10, sunX: 580, horizonY: 340, palmShiftX: -14, shipShiftX: 30, fireflies: 5 },
];

export const STAGES = Object.freeze(
  STAGE_DEFS.map((def) =>
    Object.freeze({
      ...def,
      shoreY: 340,
    }),
  ),
);

export const STAGE_BY_ID = Object.freeze(
  Object.fromEntries(STAGES.map((stage) => [stage.id, stage])),
);

export const STAGE_BY_INDEX = Object.freeze(
  Object.fromEntries(STAGES.map((stage) => [stage.mapIndex, stage])),
);

/** Resolve a render-state stage selector (id, mapIndex, or absent = stage 1). */
export function stageFor(selector) {
  if (typeof selector === "string") {
    if (STAGE_BY_ID[selector]) return STAGE_BY_ID[selector];
    const numeric = Number(selector);
    if (Number.isInteger(numeric) && STAGE_BY_INDEX[numeric]) {
      return STAGE_BY_INDEX[numeric];
    }
    return STAGES[0];
  }
  if (Number.isInteger(selector) && STAGE_BY_INDEX[selector]) {
    return STAGE_BY_INDEX[selector];
  }
  return STAGES[0];
}

export default {
  SCENE_LOOPS,
  SCENE_INK,
  SUN_RADIUS,
  WATER_FILL,
  GLINTS,
  PALM,
  SHIP,
  FAR_CLIFF,
  HILLS,
  SHORE,
  SATELLITE,
  SATELLITE_BEAM,
  FIREFLIES,
  STAGES,
  STAGE_BY_ID,
  STAGE_BY_INDEX,
  stageFor,
};
