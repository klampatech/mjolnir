// art/src/scenes/slot.js — the five new themes' scene slots (B148).
//
// B148 assigns one theme per map; five of those themes (rosewreck-shore,
// terracotta-noon, windmill-meadow, starfall-crater, iron-headframe) have
// generated palettes and air recipes but no level scene art yet — their
// level beads own that art. This module gives each one its registry slot:
// a real scene keyed by its theme id, so sceneFor() resolves the theme to
// its own level slot and never to the sunset dock. The slot paints no new
// art: only the theme's hills silhouette (the B90 rule every level keeps)
// and the level's existing air particles (B149). The level beads replace
// the empty builders with the mock-up's own far/mid/live/front layers.

import { HILLS } from "../stage-art.js";
import { buildAirFor } from "./air.js";

/** The far layer: the shared hills ridge in this theme's own hills colour
 * (no dock or old stage scenery — the level art arrives with its bead). */
export function buildFar({ theme }) {
  return [
    {
      kind: "fill",
      sceneRole: "hills",
      path: HILLS.path,
      fill: theme.hills,
    },
  ];
}

/** No middle-layer scene art yet (the level bead adds it). */
export function buildMidStatic() {
  return [];
}

/** No live scene art yet (the level bead adds it). */
export function buildLive() {
  return [];
}

/** The level's own air particles, from the B149 recipes. */
export function buildAir({ theme, motionTime = 0 } = {}) {
  return buildAirFor(theme, motionTime);
}

/** No front-frame scene art yet (the level bead adds it). */
export function buildFrontStatic() {
  return [];
}

/** No live front-frame art yet (the level bead adds it). */
export function buildFrontLive() {
  return [];
}

/** Build a frozen level scene slot for one of the five new themes. */
export function makeSceneSlot({ id, name, theme }) {
  return Object.freeze({
    id,
    name,
    theme,
    kind: "level",
    solid: false,
    artPending: true,
    buildFar,
    buildMidStatic,
    buildLive,
    buildAir,
    buildFrontStatic,
    buildFrontLive,
    props: Object.freeze([]),
  });
}

export default makeSceneSlot;
