// art/src/parallax/layer1.js — parallax layer 1: far silhouettes.
// Style-bible §4: scroll 0.15×; mountains / city / canopy.

export const layer = Object.freeze({
  index: 1,
  scroll: 0.15,
  role: "far",
  content: Object.freeze(["mountains", "city", "canopy"]),
  elements: Object.freeze([
    Object.freeze({
      name: "far-mountains",
      path: "M0 520 L140 430 L260 470 L400 390 L560 460 L700 400 L860 468 L1020 410 L1160 456 L1280 420 V720 H0 Z",
      fill: "fill.far",
      fillRule: "nonzero",
    }),
    Object.freeze({
      name: "far-city",
      path: "M60 650 V570 H120 V530 H180 V590 H240 V510 H310 V560 H390 V480 H470 V548 H540 V610 H600 V650 Z",
      fill: "fill.far",
      fillRule: "nonzero",
    }),
    Object.freeze({
      name: "far-canopy",
      path: "M720 650 C760 580 820 552 880 556 C920 520 980 516 1020 548 C1080 540 1140 566 1180 610 L1220 650 Z",
      fill: "fill.far",
      fillRule: "nonzero",
    }),
  ]),
});

export default layer;
