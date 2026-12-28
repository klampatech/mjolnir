// art/src/parallax/index.js — the four parallax art layers.
//
// Layers 0, 1, 2 and 4 are decoration. Layer 3 is the playfield (terrain,
// mobiles, projectiles) and deliberately has no art module here — that is
// the renderer's job (B24), not the art lane's (style-bible §4).

import layer0 from "./layer0.js";
import layer1 from "./layer1.js";
import layer2 from "./layer2.js";
import layer4 from "./layer4.js";

export const LAYERS = Object.freeze([layer0, layer1, layer2, layer4]);

export const LAYER_BY_INDEX = Object.freeze({
  0: layer0,
  1: layer1,
  2: layer2,
  4: layer4,
});

export default LAYERS;
