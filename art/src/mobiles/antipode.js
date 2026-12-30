// Generated from art/pack/roster-2026-12-29/svg/antipode.svg + mobiles.json by
// art/src/mobiles/build.mjs. Do not edit by hand.
// source: pack

export const mobile = Object.freeze({
  header: "Generated from art/pack/roster-2026-12-29 (svg/antipode.svg + mobiles.json) by art/src/mobiles/build.mjs. Do not edit by hand.",
  source: "pack",
  id: "antipode",
  typeId: 2,
  name: "Antipode",
  accentToken: "accent.mobile.antipode",
  shell: Object.freeze({
    shape: Object.freeze({
      d: "M0 -16 L16 0 L0 16 L-16 0 Z",
      fill: "accent.mobile.antipode",
    }),
    size: 16,
    motion: Object.freeze({
      kind: "tumble",
      rate: 0.6,
      amp: 0.3,
    }),
  }),
  viewBox: Object.freeze([0, 0, 210, 156]),
  groundAnchor: Object.freeze([105, 128]),
  rearFacing: true,
  barrel: Object.freeze({
    pivot: Object.freeze([66, 90]),
    restAngle: 180,
    width: 12,
    muzzleDistance: 42,
    shapes: Object.freeze([
      { tag: "path", d: "M-6 -6H40A2 2 0 0 1 42 -4V4A2 2 0 0 1 40 6H-6A2 2 0 0 1 -8 4V-4A2 2 0 0 1 -6 -6Z", fill: "fill.near" },
      { tag: "path", d: "M33 -8H42V8H33Z", fill: "fill.near" },
      { tag: "path", d: "M36 -7H38.5V7H36Z", fill: "accent.mobile.antipode" },
    ]),
  }),
  mobility: Object.freeze([
    { tag: "path", d: "M70 92V112", fill: "none", stroke: "fill.near", strokeWidth: 10 },
    { part: "rotor-1", pivot: Object.freeze([70, 112]), nodes: Object.freeze([{ tag: "path", d: "M-16 0A16 16 0 1 0 16 0A16 16 0 1 0 -16 0Z", fill: "fill.near" }, { tag: "path", d: "M-8.8 0A8.8 8.8 0 1 0 8.8 0A8.8 8.8 0 1 0 -8.8 0Z", fill: "none", stroke: "accent.mobile.antipode", strokeWidth: 1.8, dash: Object.freeze([12.8, 5.6]) }]) },
    { tag: "path", d: "M136 92V112", fill: "none", stroke: "fill.near", strokeWidth: 10 },
    { part: "rotor-2", pivot: Object.freeze([136, 112]), nodes: Object.freeze([{ tag: "path", d: "M-16 0A16 16 0 1 0 16 0A16 16 0 1 0 -16 0Z", fill: "fill.near" }, { tag: "path", d: "M-8.8 0A8.8 8.8 0 1 0 8.8 0A8.8 8.8 0 1 0 -8.8 0Z", fill: "none", stroke: "accent.mobile.antipode", strokeWidth: 1.8, dash: Object.freeze([12.8, 5.6]) }]) },
  ]),
  body: Object.freeze({
    shapes: Object.freeze([
      { tag: "path", d: "M46 100Q52 54 104 48Q148 50 158 100L142 112H66Z", fill: "fill.near" },
    ]),
  }),
  accents: Object.freeze({
    shapes: Object.freeze([
      { tag: "path", d: "M146.6 80.2L136.2 65.5L122.1 56.5L104.1 52.9L82.7 57.9L66.7 67.6L56.2 81.6L53.2 92.0L55.1 92.0L57.8 82.4L67.9 68.9L83.4 59.6L104.1 54.7L121.4 58.1L134.9 66.8L145.0 81.0L148.6 92.0L150.4 92.0Z", fill: "accent.mobile.antipode", fillRule: "evenodd" },
      { tag: "path", d: "M80 96L86 76H92L86 96ZM102 96V74H108V96ZM124 96L118 76H124L131 96Z", fill: "accent.mobile.antipode", stroke: "accent.mobile.antipode", strokeWidth: 4, strokeOpacity: 0.28 },
      { tag: "path", d: "M80 96L86 76H92L86 96ZM102 96V74H108V96ZM124 96L118 76H124L131 96Z", fill: "accent.mobile.antipode" },
    ]),
  }),
});

export default mobile;
