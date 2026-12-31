// art/src/scenes/neon-dusk.js — the Neon dusk level scene (B104's system; B118–B123 fill the art).
//
// The scene system's home. B104 lands the descriptor and its surface
// prop recipe; the scene's own far/middle/front art and live motion are
// the scene beads' business.

export const scene = Object.freeze({
  id: "neon-dusk",
  name: "Neon dusk",
  theme: "neon-dusk",
  kind: "level",
  solid: false,
  props: Object.freeze([
    Object.freeze({ id: "neon-dusk-prop-1", column: 51, shape: "post" }),
    Object.freeze({ id: "neon-dusk-prop-2", column: 57, shape: "tuft" }),
    Object.freeze({ id: "neon-dusk-prop-3", column: 75, shape: "rock" }),
  ]),
});

export default scene;
