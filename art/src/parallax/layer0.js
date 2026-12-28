// art/src/parallax/layer0.js — parallax layer 0: sky.
// Style-bible §4: scroll 0.00×; gradient, sun, cloud bands.

export const layer = Object.freeze({
  index: 0,
  scroll: 0,
  role: "sky",
  content: Object.freeze(["gradient", "sun", "cloud bands"]),
  elements: Object.freeze([
    Object.freeze({
      name: "sky-gradient-zenith",
      path: "M0 0 H1280 V120 H0 Z",
      fill: "sky.zenith",
      fillRule: "nonzero",
    }),
    Object.freeze({
      name: "sky-gradient-upper",
      path: "M0 120 H1280 V280 H0 Z",
      fill: "sky.upper",
      fillRule: "nonzero",
    }),
    Object.freeze({
      name: "sky-gradient-mid",
      path: "M0 280 H1280 V420 H0 Z",
      fill: "sky.mid",
      fillRule: "nonzero",
    }),
    Object.freeze({
      name: "sky-gradient-lower",
      path: "M0 420 H1280 V520 H0 Z",
      fill: "sky.lower",
      fillRule: "nonzero",
    }),
    Object.freeze({
      name: "sky-gradient-horizon",
      path: "M0 520 H1280 V560 H0 Z",
      fill: "sky.horizon",
      fillRule: "nonzero",
    }),
    Object.freeze({
      name: "sun",
      path: "M880 500 m-56 0 a56 56 0 1 0 112 0 a56 56 0 1 0 -112 0 Z",
      fill: "sky.sunCore",
      fillRule: "nonzero",
    }),
    Object.freeze({
      name: "cloud-band-high",
      path: "M80 260 C220 236 360 276 520 252 C660 232 800 270 980 248 L980 268 C800 292 660 254 520 276 C360 300 220 260 80 282 Z",
      fill: "fill.haze",
      fillRule: "nonzero",
    }),
    Object.freeze({
      name: "cloud-band-low",
      path: "M500 470 C640 448 760 482 920 462 C1030 448 1120 474 1220 460 L1220 478 C1120 492 1030 466 920 480 C760 500 640 466 500 488 Z",
      fill: "fill.haze",
      fillRule: "nonzero",
    }),
  ]),
});

export default layer;
