// art/src/scenes/glacier.js — the Glacier level scene (B104's system; B118–B123 fill the art).
//
// The scene system's home. B104 lands the descriptor and its surface
// prop recipe; the scene's own far/middle/front art and live motion are
// the scene beads' business.

export const scene = Object.freeze({
  id: "glacier",
  name: "Glacier",
  theme: "glacier",
  kind: "level",
  solid: false,
  props: Object.freeze([
    Object.freeze({ id: "glacier-prop-1", column: 45, shape: "rock" }),
    Object.freeze({ id: "glacier-prop-2", column: 51, shape: "post" }),
    Object.freeze({ id: "glacier-prop-3", column: 63, shape: "tuft" }),
  ]),
});

export default scene;
