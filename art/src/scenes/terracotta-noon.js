// art/src/scenes/terracotta-noon.js — the Terracotta noon level scene slot (B148).
//
// Terracotta noon level scene slot (art lands with its level bead).
// B148 gives the theme its registry slot (keyed by theme id) so the map's
// theme resolves to its own level scene, never to the sunset dock; the
// level bead fills in the mock-up's far/mid/live/front art.

import {
  buildAir,
  buildFar,
  buildFrontLive,
  buildFrontStatic,
  buildLive,
  buildMidStatic,
  makeSceneSlot,
} from "./slot.js";

export {
  buildAir,
  buildFar,
  buildFrontLive,
  buildFrontStatic,
  buildLive,
  buildMidStatic,
};

export const scene = makeSceneSlot({
  id: "terracotta-noon",
  name: "Terracotta noon",
  theme: "terracotta-noon",
});

export default scene;
