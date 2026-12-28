// art/src/parallax/layer2.js — parallax layer 2: mid silhouettes.
// Style-bible §4: scroll 0.40×; trees, structures, distant figures.

export const layer = Object.freeze({
  index: 2,
  scroll: 0.4,
  role: "mid",
  content: Object.freeze(["trees", "structures", "distant figures"]),
  elements: Object.freeze([
    Object.freeze({
      name: "mid-trees",
      path: "M40 620 L70 520 L54 522 L92 430 L126 520 L110 522 L144 620 Z M170 620 L194 548 L182 550 L210 476 L238 550 L226 548 L250 620 Z",
      fill: "fill.mid",
      fillRule: "nonzero",
    }),
    Object.freeze({
      name: "mid-structures",
      path: "M300 620 V520 H360 V480 H430 V540 H470 V450 H540 V520 H580 V620 Z",
      fill: "fill.mid",
      fillRule: "nonzero",
    }),
    Object.freeze({
      name: "mid-distant-figures",
      path: "M860 620 L848 574 L856 548 L868 540 L876 514 L892 514 L900 540 L912 548 L920 574 L908 620 Z M960 620 L952 584 L958 562 L968 554 L974 534 L986 534 L992 554 L1002 562 L1008 584 L1000 620 Z",
      fill: "fill.mid",
      fillRule: "nonzero",
    }),
  ]),
});

export default layer;
