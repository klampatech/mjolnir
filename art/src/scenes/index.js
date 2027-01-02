// art/src/scenes/index.js — the scene system's registry (B104, B148).
//
// art/src/scenes/ is the home of the eleven level scenes and the Warden
// (docs/PLAN.md §2). The renderer resolves a scene by its id through
// sceneFor(); the scenes are keyed by the level theme id (one scene per
// theme — eleven themes, eleven slots), and the Warden has its own id.
// The five new themes' slots (B148) exist before their level art, so the
// resolver never falls back to the sunset dock for them. Scenery is never
// solid.

import sunsetDock from "./sunset-dock.js";
import moonlitJungle from "./moonlit-jungle.js";
import glacier from "./glacier.js";
import lavaCavern from "./lava-cavern.js";
import toxicSwamp from "./toxic-swamp.js";
import neonDusk from "./neon-dusk.js";
import rosewreckShore from "./rosewreck-shore.js";
import terracottaNoon from "./terracotta-noon.js";
import windmillMeadow from "./windmill-meadow.js";
import starfallCrater from "./starfall-crater.js";
import ironHeadframe from "./iron-headframe.js";
import warden from "./warden.js";

/** The eleven level scenes, in the pack's theme order (B148). */
export const LEVEL_SCENES = Object.freeze([
  sunsetDock,
  moonlitJungle,
  glacier,
  lavaCavern,
  toxicSwamp,
  neonDusk,
  rosewreckShore,
  terracottaNoon,
  windmillMeadow,
  starfallCrater,
  ironHeadframe,
]);

/** Every scene the system knows: eleven level scenes plus the Warden. */
export const SCENES = Object.freeze([...LEVEL_SCENES, warden]);

export const SCENE_BY_ID = Object.freeze(
  Object.fromEntries(SCENES.map((scene) => [scene.id, scene])),
);

export const SCENE_BY_NAME = Object.freeze(
  Object.fromEntries(SCENES.map((scene) => [scene.name, scene])),
);

export const WARDEN_SCENE_ID = warden.id;
export const DEFAULT_SCENE = LEVEL_SCENES[0];

/** Resolve a scene by its id (or its name, or a theme object carrying an
 * id). Returns null when the id names no scene — the caller chooses its
 * fallback. */
export function sceneFor(selector) {
  if (selector && typeof selector === "object") {
    if (typeof selector.sceneId === "string" && SCENE_BY_ID[selector.sceneId]) {
      return SCENE_BY_ID[selector.sceneId];
    }
    if (typeof selector.id === "string" && SCENE_BY_ID[selector.id]) {
      return SCENE_BY_ID[selector.id];
    }
    return null;
  }
  if (typeof selector === "string") {
    return SCENE_BY_ID[selector] ?? SCENE_BY_NAME[selector] ?? null;
  }
  return null;
}

export default SCENES;
