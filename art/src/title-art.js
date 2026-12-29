// art/src/title-art.js — the title screen's sky and silhouettes.
//
// Owned by: B43 — the title screen's composition.
//
// The style-bible thesis in one frame: near-black silhouettes with a lit rim
// standing against a deep sky. The sky is a smooth palette-token ramp (not
// flat strips), atmospheric haze separates the layers, and the horizon
// carries the key light's colour. The silhouettes are shaped vector paths,
// not rectangles; only the near layer is near-black, and each layer's lit
// rim is the key light's warm neutral, never a seat accent.
//
// Pure data: palette tokens only, no hex literals.

/** The key light's colour in clear weather (same token as lighting.js). */
export const TITLE_KEY_LIGHT = "accent.neutral";

/** The sky ramp, top to horizon. Each band blends its token into the next,
 * so the five bands read as one deep gradient. The horizon closes on the
 * key light's colour (style-bible §3.3 / B36: the horizon carries the key). */
export const SKY_BANDS = Object.freeze([
  Object.freeze({ key: "zenith", token: "sky.zenith", to: "sky.upper", top: 0, height: 20 }),
  Object.freeze({ key: "upper", token: "sky.upper", to: "sky.mid", top: 20, height: 20 }),
  Object.freeze({ key: "mid", token: "sky.mid", to: "sky.lower", top: 40, height: 20 }),
  Object.freeze({ key: "lower", token: "sky.lower", to: "sky.horizon", top: 60, height: 20 }),
  Object.freeze({
    key: "horizon",
    token: "sky.horizon",
    to: TITLE_KEY_LIGHT,
    top: 80,
    height: 20,
    keyLight: true,
  }),
]);

/** Atmospheric haze between the silhouette layers, stronger toward the
 * back (style-bible §4). Opacities decrease with depth. */
export const TITLE_HAZE = Object.freeze([
  Object.freeze({ key: "far-mid", after: "far", opacity: 0.2, y: 430, height: 290 }),
  Object.freeze({ key: "mid-near", after: "mid", opacity: 0.16, y: 505, height: 215 }),
  Object.freeze({ key: "near-front", after: "near", opacity: 0.12, y: 560, height: 160 }),
]);

/** The title silhouettes, in viewBox units (1280×720). Shaped ridges, trees,
 * structures and two standing figures — never a flat rectangle. `rim` paths
 * trace only the edges that face the key light (the sun sits low to the
 * right at x=900), stroked in the key light's colour. */
export const TITLE_SILHOUETTES = Object.freeze([
  Object.freeze({
    key: "far",
    fill: "fill.far",
    rimOpacity: 0.45,
    rimWidth: 1.25,
    shapes: Object.freeze([
      Object.freeze({
        name: "far-range",
        path: "M0 590 L86 520 L152 556 L238 454 L300 506 L392 404 L456 470 L532 436 L610 492 L704 398 L778 458 L858 426 L944 496 L1030 462 L1114 520 L1190 486 L1280 512 V720 H0 Z",
      }),
    ]),
    rims: Object.freeze([
      "M238 454 L300 506",
      "M392 404 L456 470",
      "M532 436 L610 492",
      "M704 398 L778 458",
      "M944 496 L1030 462",
      "M1114 520 L1190 486",
    ]),
  }),
  Object.freeze({
    key: "mid",
    fill: "fill.mid",
    rimOpacity: 0.7,
    rimWidth: 1.5,
    shapes: Object.freeze([
      Object.freeze({
        name: "mid-ridge",
        path: "M0 630 L96 582 L176 604 L262 548 L334 586 L418 560 L500 596 L574 538 L660 580 L742 520 L818 562 L900 590 L986 552 L1074 584 L1160 536 L1226 568 L1280 548 V720 H0 Z",
      }),
      Object.freeze({
        name: "mid-trees",
        path: "M150 606 L172 548 L160 550 L188 486 L216 550 L204 548 L226 606 Z M238 600 L258 552 L248 554 L272 500 L296 554 L286 552 L306 600 Z M1180 566 L1200 514 L1190 516 L1214 458 L1238 516 L1228 514 L1248 566 Z",
      }),
      Object.freeze({
        name: "mid-structures",
        path: "M1044 584 V546 H1064 V530 H1084 V552 H1116 V512 H1138 V584 Z M636 580 V552 H652 V540 H668 V558 H700 V584 Z",
      }),
    ]),
    rims: Object.freeze([
      "M96 582 L176 604",
      "M262 548 L334 586",
      "M574 538 L660 580",
      "M742 520 L818 562",
      "M986 552 L1074 584",
      "M1160 536 L1226 568",
    ]),
  }),
  Object.freeze({
    key: "near",
    fill: "fill.near",
    rimOpacity: 1,
    rimWidth: 2,
    shapes: Object.freeze([
      Object.freeze({
        name: "near-ridge",
        path: "M0 704 L0 648 L74 632 L148 658 L236 622 L326 648 L414 610 L504 638 L586 598 L676 628 L760 592 L846 618 L938 586 L1028 614 L1118 592 L1208 620 L1280 600 V720 H0 Z",
      }),
      Object.freeze({
        name: "near-figures",
        path: "M742 628 L728 588 L734 566 L746 558 L752 532 L772 532 L780 558 L792 566 L798 588 L786 628 Z M914 618 L902 582 L908 562 L918 554 L924 532 L940 532 L946 554 L956 562 L962 582 L952 618 Z",
      }),
      Object.freeze({
        name: "near-trees",
        path: "M56 668 L82 604 L68 606 L100 524 L132 606 L118 604 L144 668 Z M1080 614 L1100 560 L1090 562 L1114 502 L1138 562 L1128 560 L1148 614 Z",
      }),
    ]),
    rims: Object.freeze([
      "M148 658 L236 622",
      "M414 610 L504 638",
      "M586 598 L676 628",
      "M760 592 L846 618",
      "M938 586 L1028 614",
      "M1118 592 L1208 620",
      "M780 558 L792 566 L798 588",
      "M780 532 L780 558",
    ]),
  }),
]);

/** Cloud bands use the haze token at its mid alpha (style-bible §3.3). */
export const TITLE_CLOUDS = Object.freeze([
  Object.freeze({
    name: "cloud-high",
    path: "M90 250 C230 226 370 264 530 242 C670 222 810 260 990 238 L990 256 C810 280 670 244 530 264 C370 288 230 250 90 270 Z",
    opacity: 0.14,
  }),
  Object.freeze({
    name: "cloud-low",
    path: "M520 462 C660 440 780 474 940 454 C1040 440 1130 464 1230 452 L1230 468 C1130 480 1040 456 940 470 C780 490 660 456 520 478 Z",
    opacity: 0.12,
  }),
]);

export default {
  TITLE_KEY_LIGHT,
  SKY_BANDS,
  TITLE_HAZE,
  TITLE_SILHOUETTES,
  TITLE_CLOUDS,
};
