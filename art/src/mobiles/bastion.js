// Generated from art/pack/roster-2026-12-29/svg/bastion.svg + mobiles.json by
// art/src/mobiles/build.mjs. Do not edit by hand.
// source: pack

export const mobile = Object.freeze({
  header: "Generated from art/pack/roster-2026-12-29 (svg/bastion.svg + mobiles.json) by art/src/mobiles/build.mjs. Do not edit by hand.",
  source: "pack",
  id: "bastion",
  typeId: 0,
  name: "Bastion",
  accentToken: "accent.mobile.bastion",
  shell: Object.freeze({
    shape: Object.freeze({
      d: "M0 -6 L5.196 -3 L5.196 3 L0 6 L-5.196 3 L-5.196 -3 Z M-3 -3H3V3H-3Z",
      fill: "accent.mobile.bastion",
      fillRule: "evenodd",
    }),
    size: 6,
    motion: Object.freeze({
      kind: "spin",
      rate: 0.5,
      amp: 0,
    }),
  }),
  viewBox: Object.freeze([0, 0, 210, 156]),
  groundAnchor: Object.freeze([105, 128]),
  rearFacing: false,
  barrel: Object.freeze({
    pivot: Object.freeze([134, 80]),
    restAngle: 0,
    width: 14,
    muzzleDistance: 48,
    shapes: Object.freeze([
      { tag: "path", d: "M-6 -7H46A2 2 0 0 1 48 -5V5A2 2 0 0 1 46 7H-6A2 2 0 0 1 -8 5V-5A2 2 0 0 1 -6 -7Z", fill: "fill.near" },
      { tag: "path", d: "M39 -9H48V9H39Z", fill: "fill.near" },
      { tag: "path", d: "M42 -8H44.5V8H42Z", fill: "accent.mobile.bastion" },
    ]),
  }),
  mobility: Object.freeze([
    { tag: "path", d: "M62 98H134L142 112H54Z", fill: "fill.near" },
    { tag: "path", d: "M59 106H137A11 11 0 0 1 148 117V117A11 11 0 0 1 137 128H59A11 11 0 0 1 48 117V117A11 11 0 0 1 59 106Z", fill: "fill.near" },
    { tag: "path", d: "M59 123H137", fill: "none", stroke: "accent.mobile.bastion", strokeWidth: 2, dash: Object.freeze([6, 4]) },
    { part: "rotor-1", pivot: Object.freeze([66, 116]), nodes: Object.freeze([{ tag: "path", d: "M-4.5 0A4.5 4.5 0 1 0 4.5 0A4.5 4.5 0 1 0 -4.5 0Z", fill: "none", stroke: "accent.mobile.bastion", strokeWidth: 1.8, dash: Object.freeze([9, 5]) }]) },
    { part: "rotor-2", pivot: Object.freeze([98, 116]), nodes: Object.freeze([{ tag: "path", d: "M-4.5 0A4.5 4.5 0 1 0 4.5 0A4.5 4.5 0 1 0 -4.5 0Z", fill: "none", stroke: "accent.mobile.bastion", strokeWidth: 1.8, dash: Object.freeze([9, 5]) }]) },
    { part: "rotor-3", pivot: Object.freeze([130, 116]), nodes: Object.freeze([{ tag: "path", d: "M-4.5 0A4.5 4.5 0 1 0 4.5 0A4.5 4.5 0 1 0 -4.5 0Z", fill: "none", stroke: "accent.mobile.bastion", strokeWidth: 1.8, dash: Object.freeze([9, 5]) }]) },
  ]),
  body: Object.freeze({
    shapes: Object.freeze([
      { tag: "path", d: "M52 68L72 48H128L150 68V92L130 110H66L52 94Z", fill: "fill.near" },
    ]),
  }),
  accents: Object.freeze({
    shapes: Object.freeze([
      { tag: "path", d: "M145.2 70.1L126.2 52.8L74.0 52.8L56.8 70.0L56.8 72.0L58.5 72.0L58.5 70.7L74.7 54.5L125.5 54.5L143.5 70.9L143.5 72.0L145.2 72.0Z", fill: "accent.mobile.bastion", fillRule: "evenodd" },
      { tag: "path", d: "M106 79H134L130 85H110ZM72 79H96L92 85H76Z", fill: "accent.mobile.bastion", stroke: "accent.mobile.bastion", strokeWidth: 4, strokeOpacity: 0.28 },
      { tag: "path", d: "M106 79H134L130 85H110ZM72 79H96L92 85H76Z", fill: "accent.mobile.bastion" },
    ]),
  }),
});

export default mobile;
