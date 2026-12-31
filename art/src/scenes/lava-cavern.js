// art/src/scenes/lava-cavern.js — the Lava cavern level scene (B104's system; B118–B123 fill the art).
//
// The scene system's home. B104 lands the descriptor and its surface
// prop recipe; the scene's own far/middle/front art and live motion are
// the scene beads' business.

export const scene = Object.freeze({
  id: "lava-cavern",
  name: "Lava cavern",
  theme: "lava-cavern",
  kind: "level",
  solid: false,
  props: Object.freeze([
    Object.freeze({ id: "lava-cavern-prop-1", column: 47, shape: "rock" }),
    Object.freeze({ id: "lava-cavern-prop-2", column: 53, shape: "post" }),
    Object.freeze({ id: "lava-cavern-prop-3", column: 67, shape: "tuft" }),
  ]),
});

export default scene;
