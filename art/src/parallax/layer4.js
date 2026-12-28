// art/src/parallax/layer4.js — parallax layer 4: near foreground.
// Style-bible §4: scroll 1.60×; foreground foliage, vines, grass, rain.
// Authored as separate, occludable elements so the renderer can fade any
// element that crosses the playfield to 25 % alpha while a projectile is in
// flight — never one baked sheet.

export const layer = Object.freeze({
  index: 4,
  scroll: 1.6,
  role: "near",
  content: Object.freeze(["foreground foliage", "vines", "grass", "rain"]),
  projectileFadeAlpha: 0.25,
  elements: Object.freeze([
    Object.freeze({
      name: "foreground-foliage-clump",
      path: "M0 720 V560 C60 520 140 540 190 590 C240 548 320 552 360 610 C400 590 450 620 470 720 Z",
      fill: "fill.near",
      fillRule: "nonzero",
      occludable: true,
    }),
    Object.freeze({
      name: "vine",
      path: "M1120 0 C1090 120 1140 220 1110 360 C1092 450 1120 560 1100 720 L1116 720 C1136 560 1108 450 1126 360 C1156 220 1106 120 1136 0 Z",
      fill: "fill.near",
      fillRule: "nonzero",
      occludable: true,
    }),
    Object.freeze({
      name: "grass-blades",
      path: "M700 720 L710 640 L724 700 L742 620 L752 702 L772 648 L782 720 Z",
      fill: "fill.near",
      fillRule: "nonzero",
      occludable: true,
    }),
    Object.freeze({
      name: "rain-streaks",
      path: "M520 40 L516 92 L521 92 L525 40 Z M610 160 L606 212 L611 212 L615 160 Z M430 280 L426 332 L431 332 L435 280 Z M680 360 L676 412 L681 412 L685 360 Z",
      fill: "fill.haze",
      fillRule: "nonzero",
      occludable: true,
    }),
  ]),
});

export default layer;
