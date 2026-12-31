// art/src/scenes/sunset-dock.js — the Sunset dock level scene (B104's system; B118–B123 fill the art).
//
// The scene system's home. B104 lands the descriptor and its surface
// prop recipe; the scene's own far/middle/front art and live motion are
// the scene beads' business.

export const scene = Object.freeze({
  id: "sunset-dock",
  name: "Sunset dock",
  theme: "sunset-dock",
  kind: "level",
  solid: false,
  props: Object.freeze([
    Object.freeze({ id: "sunset-dock-prop-1", column: 41, shape: "tuft" }),
    Object.freeze({ id: "sunset-dock-prop-2", column: 47, shape: "post" }),
    Object.freeze({ id: "sunset-dock-prop-3", column: 55, shape: "rock" }),
  ]),
});

export default scene;
