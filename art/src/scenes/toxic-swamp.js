// art/src/scenes/toxic-swamp.js — the Toxic swamp level scene (B104's system; B118–B123 fill the art).
//
// The scene system's home. B104 lands the descriptor and its surface
// prop recipe; the scene's own far/middle/front art and live motion are
// the scene beads' business.

export const scene = Object.freeze({
  id: "toxic-swamp",
  name: "Toxic swamp",
  theme: "toxic-swamp",
  kind: "level",
  solid: false,
  props: Object.freeze([
    Object.freeze({ id: "toxic-swamp-prop-1", column: 49, shape: "tuft" }),
    Object.freeze({ id: "toxic-swamp-prop-2", column: 55, shape: "rock" }),
    Object.freeze({ id: "toxic-swamp-prop-3", column: 71, shape: "post" }),
  ]),
});

export default scene;
