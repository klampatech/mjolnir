// Generated from art/pack/roster-2026-12-29/svg/zephyr.svg + mobiles.json by
// art/src/mobiles/build.mjs. Do not edit by hand.
// source: pack

export const mobile = Object.freeze({
  header: "Generated from art/pack/roster-2026-12-29 (svg/zephyr.svg + mobiles.json) by art/src/mobiles/build.mjs. Do not edit by hand.",
  source: "pack",
  id: "zephyr",
  typeId: 7,
  name: "Zephyr",
  accentToken: "accent.mobile.zephyr",
  shell: Object.freeze({
    shape: Object.freeze({
      d: "M0 -9Q5.94 -5.94 5.94 0A5.94 5.94 0 1 1 -5.94 0Q-5.94 -5.94 0 -9Z",
      fill: "accent.mobile.zephyr",
    }),
    size: 9,
    motion: Object.freeze({
      kind: "tumble",
      rate: 0.8,
      amp: 0.25,
    }),
  }),
  viewBox: Object.freeze([0, 0, 210, 156]),
  groundAnchor: Object.freeze([105, 128]),
  rearFacing: false,
  barrel: Object.freeze({
    pivot: Object.freeze([144, 54]),
    restAngle: 0,
    width: 8,
    muzzleDistance: 36,
    shapes: Object.freeze([
      { tag: "path", d: "M-6 -4H34A2 2 0 0 1 36 -2V2A2 2 0 0 1 34 4H-6A2 2 0 0 1 -8 2V-2A2 2 0 0 1 -6 -4Z", fill: "fill.near" },
      { tag: "path", d: "M27 -6H36V6H27Z", fill: "fill.near" },
      { tag: "path", d: "M30 -5H32.5V5H30Z", fill: "accent.mobile.zephyr" },
    ]),
  }),
  mobility: Object.freeze([
    { tag: "path", d: "M66 94V110", fill: "none", stroke: "fill.near", strokeWidth: 10 },
    { part: "rotor-1", pivot: Object.freeze([66, 110]), nodes: Object.freeze([{ tag: "path", d: "M-18 0A18 18 0 1 0 18 0A18 18 0 1 0 -18 0Z", fill: "fill.near" }, { tag: "path", d: "M-9.9 0A9.9 9.9 0 1 0 9.9 0A9.9 9.9 0 1 0 -9.9 0Z", fill: "none", stroke: "accent.mobile.zephyr", strokeWidth: 1.8, dash: Object.freeze([14.4, 6.3]) }]) },
    { part: "thigh-1", pivot: Object.freeze([110, 76]), nodes: Object.freeze([{ tag: "path", d: "M-7 -3L7 -3L14 24L5 25Z", fill: "fill.near" }, { part: "shin-1", pivot: Object.freeze([9, 24]), nodes: Object.freeze([{ tag: "path", d: "M-4 -2L5 0L-6 24L1 28H-14L-12 24Z", fill: "fill.near" }, { tag: "path", d: "M-4.5 0A4.5 4.5 0 1 0 4.5 0A4.5 4.5 0 1 0 -4.5 0Z", fill: "fill.near" }, { tag: "path", d: "M-2 0A2 2 0 1 0 2 0A2 2 0 1 0 -2 0Z", fill: "accent.mobile.zephyr" }]) }]) },
  ]),
  body: Object.freeze({
    shapes: Object.freeze([
      { tag: "path", d: "M56 100L96 56L132 36L164 52L122 64L94 104Z", fill: "fill.near" },
    ]),
  }),
  accents: Object.freeze({
    shapes: Object.freeze([
      { tag: "path", d: "M119.1 59.9L151.0 50.8L132.1 41.4L99.0 59.8L80.6 80.0L83.0 80.0L100.1 61.2L132.2 43.3L146.1 50.3L118.0 58.4L102.9 80.0L105.0 80.0Z", fill: "accent.mobile.zephyr", fillRule: "evenodd" },
      { tag: "path", d: "M134 46L148 49.5L134 53Z", fill: "accent.mobile.zephyr", stroke: "accent.mobile.zephyr", strokeWidth: 4, strokeOpacity: 0.28 },
      { tag: "path", d: "M134 46L148 49.5L134 53Z", fill: "accent.mobile.zephyr" },
    ]),
  }),
});

export default mobile;
