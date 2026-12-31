// client/render/props.js — surface prop draw commands (B104).
//
// The mechanism lives in art/src/scenes/props.js (anchoring a prop to a
// terrain column and dropping it when the column's height changes); this
// module turns the still-active props into playfield draw commands. A prop
// is decoration, never gameplay and never solid.

import { resolve } from "../../art/src/palette.js";
import {
  PROP_SHAPES,
  activeSurfaceProps,
  PROP_CELL_PX,
} from "../../art/src/scenes/props.js";

export const SURFACE_PROP_ROLE = "surface-prop";

/** Build the playfield commands for the props still standing on the
 * current heightmap. `props` are anchored props (see placeProps); a prop
 * whose column height no longer matches its baseHeight is omitted. */
export function surfacePropCommands(props, heights, cell = PROP_CELL_PX) {
  const commands = [];
  for (const prop of activeSurfaceProps(props, heights)) {
    const shape = PROP_SHAPES[prop.shape];
    if (!shape) continue;
    commands.push(
      Object.freeze({
        kind: "fill",
        gameplay: false,
        layer: 3,
        sceneRole: SURFACE_PROP_ROLE,
        propId: prop.id,
        column: prop.column,
        path: shape.path,
        fill: resolve(shape.fill),
        at: Object.freeze([
          prop.column * cell + (Number.isFinite(prop.offsetX) ? prop.offsetX : cell / 2),
          heights[prop.column] * cell,
        ]),
        solid: false,
      }),
    );
  }
  return commands;
}

export default { SURFACE_PROP_ROLE, surfacePropCommands };
