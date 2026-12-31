// art/src/scenes/moonlit-jungle.js — the Moonlit jungle level scene (B104's system; B118–B123 fill the art).
//
// The scene system's home. B104 lands the descriptor and its surface
// prop recipe; the scene's own far/middle/front art and live motion are
// the scene beads' business.

export const scene = Object.freeze({
  id: "moonlit-jungle",
  name: "Moonlit jungle",
  theme: "moonlit-jungle",
  kind: "level",
  solid: false,
  props: Object.freeze([
    Object.freeze({ id: "moonlit-jungle-prop-1", column: 43, shape: "tuft" }),
    Object.freeze({ id: "moonlit-jungle-prop-2", column: 49, shape: "post" }),
    Object.freeze({ id: "moonlit-jungle-prop-3", column: 59, shape: "rock" }),
  ]),
});

export default scene;
