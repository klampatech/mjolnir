#!/usr/bin/env node
// art/src/mobiles/build.mjs — THE generator: the silhouette pack is the
// single source of truth for the mobile art (B89).
//
//   node art/src/mobiles/build.mjs
//   node art/src/mobiles/build.mjs --src <svgDir> --mobiles <mobiles.json>
//                                  --palette <palette.json> --out <moduleDir>
//                                  --json <jsonDir>
//
// Reads the pack (art/pack/roster-2026-12-29/svg/<name>.svg for the drawn
// geometry, mobiles.json for the colours and the barrel / anchor numbers)
// and writes TWO generated layers, both token-only and both never
// hand-edited:
//
//   - art/mobiles/<name>.json      — the game's art source (palette tokens,
//     never hex literals);
//   - art/src/mobiles/<name>.js   — the ES module the renderer imports
//     (plus index.js).
//
// The pack's own hexes stay in the pack: they are the design source. The
// generator maps every hex to its palette token here — #140806 becomes
// `fill.near` (B89: the pack's near-black) and each mobile's signature
// colour becomes `accent.mobile.<id>`. The part hierarchy rides along:
// the four layer groups (mobility → barrel → body → accents), the nested
// thigh-N / shin-N / rotor-N parts with their pivots, the barrel's pivot /
// rest angle / width / muzzle distance, the ground anchor (105, 128) and
// the rear-facing flag.
//
// Deterministic: no clock, no randomness, sorted names, stable
// serialisation — twice-run byte-identical. rect/circle are converted to
// path data here so every shape downstream is a path.

import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PACK = resolve(HERE, "../../pack/roster-2026-12-29");

function option(args, name, fallback) {
  const i = args.indexOf(name);
  if (i === -1) return fallback;
  const value = args[i + 1];
  if (value === undefined) throw new Error(`${name} needs a value`);
  return value;
}

const args = process.argv.slice(2);
const SRC = option(args, "--src", join(PACK, "svg"));
const MOBILE_JSON = option(args, "--mobiles", join(PACK, "mobiles.json"));
const PALETTE = option(args, "--palette", join(HERE, "../../palette.json"));
const OUT = option(args, "--out", HERE);
const JSON_OUT = option(args, "--json", resolve(HERE, "../../mobiles"));

// ---------------------------------------------------------------- parsing

const TAG_RE = /<(\/)?([a-zA-Z][\w:-]*)((?:"[^"]*"|[^>"])*?)(\/)?>/g;
const ATTR_RE = /([\w:-]+)\s*=\s*"([^"]*)"/g;

function parseAttrs(text) {
  const attrs = {};
  for (const m of text.matchAll(ATTR_RE)) attrs[m[1]] = m[2];
  return attrs;
}

/** A minimal, deterministic parser for the pack's machine-generated SVG. */
function parseSvg(text) {
  const stack = [];
  let root = null;
  for (const m of text.matchAll(TAG_RE)) {
    const [, closing, tag, attrText, selfClose] = m;
    if (closing) {
      const node = stack.pop();
      if (!node) throw new Error("svg: unbalanced close tag");
      if (!root) root = node;
      continue;
    }
    const node = { tag, attrs: parseAttrs(attrText), children: [] };
    if (stack.length === 0) {
      if (tag !== "svg") throw new Error(`svg: expected an <svg> root, got <${tag}>`);
      root = node;
      if (selfClose) return root;
      stack.push(node);
      continue;
    }
    stack[stack.length - 1].children.push(node);
    if (!selfClose) stack.push(node);
  }
  if (!root) throw new Error("svg: no tags found");
  if (stack.length !== 0) throw new Error("svg: unclosed tag");
  return root;
}

function findLayer(root, id) {
  const walk = (node) => {
    for (const child of node.children) {
      if (child.tag === "g" && child.attrs.id === id) return child;
      const found = walk(child);
      if (found) return found;
    }
    return null;
  };
  return walk(root);
}

function translateOf(attrs) {
  const m = /translate\(\s*(-?[\d.]+)[ ,]+(-?[\d.]+)\s*\)/.exec(attrs.transform ?? "");
  if (!m) {
    throw new Error(`svg: expected translate() on ${attrs.id ?? "group"} (${attrs.transform ?? "none"})`);
  }
  return [Number(m[1]), Number(m[2])];
}

function rotateOf(attrs) {
  const m = /rotate\(\s*(-?[\d.]+)\s*\)/.exec(attrs.transform ?? "");
  return m ? Number(m[1]) : 0;
}

// ------------------------------------------------------------- geometry

/** rect → path (rounded corners when rx is present). */
function rectPath(attrs) {
  const x = Number(attrs.x ?? 0);
  const y = Number(attrs.y ?? 0);
  const w = Number(attrs.width);
  const h = Number(attrs.height);
  const rx = Number(attrs.rx ?? 0);
  if (!(rx > 0)) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
  return [
    `M${x + rx} ${y}`,
    `H${x + w - rx}`,
    `A${rx} ${rx} 0 0 1 ${x + w} ${y + rx}`,
    `V${y + h - rx}`,
    `A${rx} ${rx} 0 0 1 ${x + w - rx} ${y + h}`,
    `H${x + rx}`,
    `A${rx} ${rx} 0 0 1 ${x} ${y + h - rx}`,
    `V${y + rx}`,
    `A${rx} ${rx} 0 0 1 ${x + rx} ${y}`,
    "Z",
  ].join("");
}

/** circle → path (two half arcs). */
function circlePath(attrs) {
  const cx = Number(attrs.cx ?? 0);
  const cy = Number(attrs.cy ?? 0);
  const r = Number(attrs.r);
  return `M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}Z`;
}

// ------------------------------------------------------------- shells (B92)
//
// Every mobile fires its OWN shell: its own shape, its own colour (the
// character's signature accent token), its own size and its own motion.
// The design lives HERE — in the generator — and is emitted beside the
// mobile into art/mobiles/<id>.json and art/src/mobiles/<id>.js; the
// emitted files are generated and never hand-edited, and re-running the
// generator reproduces them byte-for-byte. The renderer resolves the
// colour token at draw time and animates the motion as a pure function
// of the flight's elapsed seconds (the shell leaves where the muzzle
// flash is and stops when it lands or leaves the map).
//
// Sixteen shapes, sixteen motions — pairwise distinct, so no two shells
// (and no two pixel crops) are ever identical.

const TAU = Math.PI * 2;
const fmt = (n) => String(Math.round(n * 1000) / 1000);

/** Regular polygon centred at (0,0); `rot` tips the first vertex. */
function polyPath(n, r, rotDeg = 0) {
  const rot = (rotDeg * Math.PI) / 180;
  const pts = [];
  for (let i = 0; i < n; i += 1) {
    const a = rot - Math.PI / 2 + (i * TAU) / n;
    pts.push(`${fmt(Math.cos(a) * r)} ${fmt(Math.sin(a) * r)}`);
  }
  return `M${pts.join(" L")} Z`;
}

/** Star polygon centred at (0,0): `points` spikes alternating outer/inner. */
function starPath(points, ro, ri, rotDeg = 0) {
  const rot = (rotDeg * Math.PI) / 180;
  const pts = [];
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? ro : ri;
    const a = rot - Math.PI / 2 + (i * Math.PI) / points;
    pts.push(`${fmt(Math.cos(a) * r)} ${fmt(Math.sin(a) * r)}`);
  }
  return `M${pts.join(" L")} Z`;
}

/** Two concentric circles; with fillRule even-odd this is a ring frame. */
function ringPath(ro, ri) {
  const circle = (r) =>
    `M${fmt(-r)} 0A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(r)} 0A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(-r)} 0Z`;
  return `${circle(ro)} ${circle(ri)}`;
}

/** Crescent: a full-radius arc and a shallower (valid) one back, so the
 * lune has real area — a moon, not a degenerate sliver. */
function crescentPath(r) {
  const ri = r * 1.4;
  return `M0 ${fmt(-r)}A${fmt(r)} ${fmt(r)} 0 0 1 0 ${fmt(r)}A${fmt(ri)} ${fmt(ri)} 0 0 0 0 ${fmt(-r)}Z`;
}

/** Shield: flat top, curved sides meeting at a point below. */
function shieldPath(r) {
  return `M${fmt(-r)} ${fmt(-r)}H${fmt(r)}V0Q${fmt(r)} ${fmt(r * 0.7)} 0 ${fmt(r)}Q${fmt(-r)} ${fmt(r * 0.7)} ${fmt(-r)} 0Z`;
}

/** Teardrop: pointed top, round belly. */
function dropPath(r) {
  const b = r * 0.66;
  return `M0 ${fmt(-r)}Q${fmt(b)} ${fmt(-b)} ${fmt(b)} 0A${fmt(b)} ${fmt(b)} 0 1 1 ${fmt(-b)} 0Q${fmt(-b)} ${fmt(-b)} 0 ${fmt(-r)}Z`;
}

/** Arrowhead: long point, notched tail. */
function arrowPath(r) {
  return `M0 ${fmt(-r)}L${fmt(r * 0.62)} ${fmt(r * 0.4)}L0 ${fmt(r * 0.14)}L${fmt(-r * 0.62)} ${fmt(r * 0.4)}Z`;
}

/** Fangs: a thick V — the maw's bite. */
function fangsPath(r) {
  const o = r * 0.85;
  const i = r * 0.5;
  return `M${fmt(-o)} ${fmt(-r * 0.75)}L0 ${fmt(r * 0.85)}L${fmt(o)} ${fmt(-r * 0.75)}L${fmt(i)} ${fmt(-r * 0.75)}L0 ${fmt(r * 0.4)}L${fmt(-i)} ${fmt(-r * 0.75)}Z`;
}

/** Sine ribbon: a wave of thickness t (thick enough to read as pixels). */
function wavePath(r) {
  const t = r * 0.5;
  const a = r * 0.9;
  const h = t / 2;
  return [
    `M${fmt(-r)} ${fmt(-h)}`,
    `Q${fmt(-r / 2)} ${fmt(-h - a)} 0 ${fmt(-h)}`,
    `Q${fmt(r / 2)} ${fmt(-h + a)} ${fmt(r)} ${fmt(-h)}`,
    `L${fmt(r)} ${fmt(h)}`,
    `Q${fmt(r / 2)} ${fmt(h + a)} 0 ${fmt(h)}`,
    `Q${fmt(-r / 2)} ${fmt(h - a)} ${fmt(-r)} ${fmt(h)}`,
    "Z",
  ].join("");
}

/** Forward chevron with an inner notch. */
function chevronPath(r) {
  return `M${fmt(-r * 0.7)} ${fmt(-r * 0.85)}L${fmt(r * 0.7)} 0L${fmt(-r * 0.7)} ${fmt(r * 0.85)}L${fmt(-r * 0.7)} ${fmt(r * 0.3)}L${fmt(r * 0.06)} 0L${fmt(-r * 0.7)} ${fmt(-r * 0.3)}Z`;
}

/** Dome: a half circle over a flat chord (the carapace). */
function domePath(r) {
  const c = r * 0.3;
  return `M${fmt(-r)} ${fmt(c)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(r)} ${fmt(c)}Z`;
}

/** Hexagon with a square core cut out (even-odd). */
function hexCorePath(r) {
  const s = r * 0.5;
  return `${polyPath(6, r)} M${fmt(-s)} ${fmt(-s)}H${fmt(s)}V${fmt(s)}H${fmt(-s)}Z`;
}

// The sixteen shell shapes, keyed by mobile id. Each is a function of the
// shell's size, so the shape scales with its own size; every path is
// distinct, and the two even-odd frames say so.
const SHELL_SHAPES = {
  bastion: (r) => hexCorePath(r),
  sable: (r) => polyPath(3, r),
  antipode: (r) => polyPath(4, r),
  thicket: (r) => starPath(4, r, r * 0.42),
  cairn: (r) => ringPath(r, r * 0.55),
  sweep: (r) => crescentPath(r),
  marshal: (r) => shieldPath(r),
  zephyr: (r) => dropPath(r),
  lance: (r) => arrowPath(r),
  vesper: (r) => starPath(5, r, r * 0.45),
  hoarfrost: (r) => starPath(6, r, r * 0.4),
  carapace: (r) => domePath(r),
  maw: (r) => fangsPath(r),
  wyrm: (r) => wavePath(r),
  vanguard: (r) => chevronPath(r),
  backdraft: (r) => starPath(8, r, r * 0.45),
};
const SHELL_EVEN_ODD = new Set(["cairn", "bastion"]);

// The sixteen shell motions, keyed by mobile id: kind (spin | pulse |
// tumble | trail), rate (rev/s for spin & tumble, Hz for pulse, rev/s
// for the trail's slow spin) and amp (the pulse/tumble wobble). Every
// (kind, rate, amp) tuple is distinct, so every shell moves differently.
const SHELL_MOTION = {
  bastion: { kind: "spin", rate: 0.5, amp: 0 },
  sable: { kind: "pulse", rate: 1.2, amp: 0.35 },
  antipode: { kind: "tumble", rate: 0.6, amp: 0.3 },
  thicket: { kind: "spin", rate: 0.75, amp: 0 },
  cairn: { kind: "pulse", rate: 1.5, amp: 0.3 },
  sweep: { kind: "trail", rate: 0.4, amp: 0 },
  marshal: { kind: "trail", rate: 0.55, amp: 0 },
  zephyr: { kind: "tumble", rate: 0.8, amp: 0.25 },
  lance: { kind: "spin", rate: 1, amp: 0 },
  vesper: { kind: "pulse", rate: 1, amp: 0.4 },
  hoarfrost: { kind: "spin", rate: 1.25, amp: 0 },
  carapace: { kind: "pulse", rate: 1.75, amp: 0.25 },
  maw: { kind: "tumble", rate: 0.9, amp: 0.35 },
  wyrm: { kind: "trail", rate: 0.65, amp: 0 },
  vanguard: { kind: "spin", rate: 1.5, amp: 0 },
  backdraft: { kind: "tumble", rate: 1.1, amp: 0.3 },
};

// ------------------------------------------------------------- building

const EXPECTED = [
  "Bastion", "Sable", "Antipode", "Thicket", "Cairn", "Sweep", "Marshal",
  "Zephyr", "Lance", "Vesper", "Hoarfrost", "Carapace", "Maw", "Wyrm",
  "Vanguard", "Backdraft",
];

function buildMobile(entry, index) {
  const name = entry.name;
  const id = name.toLowerCase();
  const typeId = index;
  const accentToken = `accent.mobile.${id}`;
  const signature = String(entry.color).toLowerCase();
  const mapColor = (hex) => {
    const key = String(hex).toLowerCase();
    if (key === "#140806") return "fill.near";
    if (key === signature) return accentToken;
    throw new Error(
      `${id}: unexpected colour ${hex} — only the pack's near-black and the signature colour are allowed`,
    );
  };
  const shape = (node) => {
    const attrs = node.attrs;
    const out = { tag: "path" };
    out.d =
      node.tag === "path" ? attrs.d : node.tag === "rect" ? rectPath(attrs) : circlePath(attrs);
    // A shape with no fill attribute (the stroke-only struts) draws no
    // fill; "none" is the pack's explicit no-fill.
    out.fill = attrs.fill === undefined || attrs.fill === "none" ? "none" : mapColor(attrs.fill);
    if (attrs["fill-rule"]) out.fillRule = attrs["fill-rule"];
    if (attrs.stroke) out.stroke = mapColor(attrs.stroke);
    if (attrs["stroke-width"]) out.strokeWidth = Number(attrs["stroke-width"]);
    if (attrs["stroke-opacity"]) out.strokeOpacity = Number(attrs["stroke-opacity"]);
    if (attrs["stroke-dasharray"]) out.dash = attrs["stroke-dasharray"].split(/\s+/).map(Number);
    return out;
  };

  const root = parseSvg(readFileSync(join(SRC, `${id}.svg`), "utf8"));
  const mobility = findLayer(root, "mobility");
  const barrelLayer = findLayer(root, "barrel");
  const body = findLayer(root, "body");
  const accents = findLayer(root, "accents");
  for (const [layer, node] of [
    ["mobility", mobility],
    ["barrel", barrelLayer],
    ["body", body],
    ["accents", accents],
  ]) {
    if (!node) throw new Error(`${id}: the pack svg has no ${layer} layer`);
  }
  if (root.attrs.viewBox !== "0 0 210 156") {
    throw new Error(`${id}: pack viewBox is ${root.attrs.viewBox}, expected 0 0 210 156`);
  }

  // The mobility layer: static shapes (the tread body, base and dash) and
  // the nested parts (thigh-N > shin-N, rotor-N), each with its pivot.
  // The pack nests every part inside a translate wrapper: <g
  // transform="translate(x,y)"><g id="thigh-N">…</g></g>.
  const mobilityNodes = [];
  const walkWrapper = (wrapper) => {
    const part = wrapper.children.find((c) => c.tag === "g" && c.attrs.id);
    if (!part) throw new Error(`svg: wrapper without an id'd part (${wrapper.attrs.transform ?? "?"})`);
    const pivot = translateOf(wrapper.attrs);
    const nodes = [];
    for (const child of part.children) {
      if (child.tag === "g") nodes.push(walkWrapper(child));
      else nodes.push(shape(child));
    }
    return { part: part.attrs.id, pivot, nodes };
  };
  for (const child of mobility.children) {
    if (child.tag === "g") mobilityNodes.push(walkWrapper(child));
    else mobilityNodes.push(shape(child));
  }

  const barrel = entry.barrel ?? {};
  if (!Array.isArray(barrel.pivot) || barrel.pivot.length !== 2) {
    throw new Error(`${id}: mobiles.json barrel.pivot missing`);
  }
  // The pack's own barrel transform must agree with mobiles.json.
  const svgPivot = translateOf(barrelLayer.attrs);
  const svgRest = rotateOf(barrelLayer.attrs);
  if (svgPivot[0] !== barrel.pivot[0] || svgPivot[1] !== barrel.pivot[1]) {
    throw new Error(`${id}: barrel pivot disagrees between svg and mobiles.json`);
  }
  if (svgRest !== Number(barrel.restAngle ?? 0)) {
    throw new Error(`${id}: barrel rest angle disagrees between svg and mobiles.json`);
  }
  const groundAnchor = entry.groundAnchor ?? [105, 128];
  if (groundAnchor[0] !== 105 || groundAnchor[1] !== 128) {
    throw new Error(`${id}: ground anchor must be the pack's (105, 128)`);
  }

  // B92: the mobile's own shell — its own shape (a function of its own
  // size), its own colour (the signature accent token), its own size and
  // its own motion. The size is a deterministic permutation of 6..21 per
  // index, so all sixteen sizes are distinct; the shape and motion tables
  // above are pairwise distinct, so no two shells are alike.
  const shellShape = SHELL_SHAPES[id];
  const shellMotion = SHELL_MOTION[id];
  if (!shellShape || !shellMotion) {
    throw new Error(`${id}: no shell design — every mobile fires its own`);
  }
  const size = 6 + ((index * 5) % 16);
  const shell = {
    shape: {
      d: shellShape(size),
      fill: accentToken,
      ...(SHELL_EVEN_ODD.has(id) ? { fillRule: "evenodd" } : {}),
    },
    size,
    motion: {
      kind: shellMotion.kind,
      rate: shellMotion.rate,
      amp: shellMotion.amp,
    },
  };

  return {
    header: `Generated from art/pack/roster-2026-12-29 (svg/${id}.svg + mobiles.json) by art/src/mobiles/build.mjs. Do not edit by hand.`,
    source: "pack",
    id,
    typeId,
    name,
    accentToken,
    shell,
    viewBox: [0, 0, 210, 156],
    groundAnchor: [105, 128],
    rearFacing: Boolean(entry.rearFacing),
    barrel: {
      pivot: [barrel.pivot[0], barrel.pivot[1]],
      restAngle: Number(barrel.restAngle ?? 0),
      width: Number(barrel.width),
      muzzleDistance: Number(barrel.muzzleDistance),
      shapes: barrelLayer.children.map(shape),
    },
    mobility: mobilityNodes,
    body: { shapes: body.children.map(shape) },
    accents: { shapes: accents.children.map(shape) },
  };
}

// ----------------------------------------------------------- serialising

function jsString(value) {
  return JSON.stringify(value);
}

function renderInline(node) {
  const parts = [
    `tag: ${jsString(node.tag)}`,
    `d: ${jsString(node.d)}`,
    `fill: ${jsString(node.fill)}`,
  ];
  if (node.fillRule) parts.push(`fillRule: ${jsString(node.fillRule)}`);
  if (node.stroke) parts.push(`stroke: ${jsString(node.stroke)}`);
  if (node.strokeWidth !== undefined) parts.push(`strokeWidth: ${node.strokeWidth}`);
  if (node.strokeOpacity !== undefined) parts.push(`strokeOpacity: ${node.strokeOpacity}`);
  if (node.dash) parts.push(`dash: Object.freeze([${node.dash.join(", ")}])`);
  return `{ ${parts.join(", ")} }`;
}

function renderNodeFull(node) {
  if (node.part) {
    const nodes = node.nodes.map((n) => renderNodeFull(n)).join(", ");
    return `{ part: ${jsString(node.part)}, pivot: Object.freeze([${node.pivot.join(", ")}]), nodes: Object.freeze([${nodes}]) }`;
  }
  return renderInline(node);
}

function renderJson(mobile) {
  return `${JSON.stringify(mobile, null, 1)}\n`;
}

function renderModule(mobile) {
  const lines = [
    `// Generated from art/pack/roster-2026-12-29/svg/${mobile.id}.svg + mobiles.json by`,
    `// art/src/mobiles/build.mjs. Do not edit by hand.`,
    `// source: ${mobile.source}`,
    "",
    "export const mobile = Object.freeze({",
    `  header: ${jsString(mobile.header)},`,
    `  source: ${jsString(mobile.source)},`,
    `  id: ${jsString(mobile.id)},`,
    `  typeId: ${mobile.typeId},`,
    `  name: ${jsString(mobile.name)},`,
    `  accentToken: ${jsString(mobile.accentToken)},`,
    "  shell: Object.freeze({",
    `    shape: Object.freeze({`,
    `      d: ${jsString(mobile.shell.shape.d)},`,
    `      fill: ${jsString(mobile.shell.shape.fill)},`,
    ...(mobile.shell.shape.fillRule
      ? [`      fillRule: ${jsString(mobile.shell.shape.fillRule)},`]
      : []),
    "    }),",
    `    size: ${mobile.shell.size},`,
    "    motion: Object.freeze({",
    `      kind: ${jsString(mobile.shell.motion.kind)},`,
    `      rate: ${mobile.shell.motion.rate},`,
    `      amp: ${mobile.shell.motion.amp},`,
    "    }),",
    "  }),",
    `  viewBox: Object.freeze([${mobile.viewBox.join(", ")}]),`,
    `  groundAnchor: Object.freeze([${mobile.groundAnchor.join(", ")}]),`,
    `  rearFacing: ${mobile.rearFacing},`,
    "  barrel: Object.freeze({",
    `    pivot: Object.freeze([${mobile.barrel.pivot.join(", ")}]),`,
    `    restAngle: ${mobile.barrel.restAngle},`,
    `    width: ${mobile.barrel.width},`,
    `    muzzleDistance: ${mobile.barrel.muzzleDistance},`,
    "    shapes: Object.freeze([",
    ...mobile.barrel.shapes.map((s) => `      ${renderNodeFull(s)},`),
    "    ]),",
    "  }),",
    "  mobility: Object.freeze([",
    ...mobile.mobility.map((n) => `    ${renderNodeFull(n)},`),
    "  ]),",
    "  body: Object.freeze({",
    "    shapes: Object.freeze([",
    ...mobile.body.shapes.map((s) => `      ${renderNodeFull(s)},`),
    "    ]),",
    "  }),",
    "  accents: Object.freeze({",
    "    shapes: Object.freeze([",
    ...mobile.accents.shapes.map((s) => `      ${renderNodeFull(s)},`),
    "    ]),",
    "  }),",
    "});",
    "",
    "export default mobile;",
    "",
  ];
  return lines.join("\n");
}

function renderIndex(mobiles) {
  const lines = ["// Generated by art/src/mobiles/build.mjs. Do not edit by hand.", ""];
  for (const mobile of mobiles) {
    lines.push(`import ${mobile.id} from "./${mobile.id}.js";`);
  }
  lines.push(
    "",
    "export const MOBILES = Object.freeze([",
    ...mobiles.map((m) => `  ${m.id},`),
    "]);",
    "",
    "export const BY_TYPE_ID = Object.freeze({",
    ...mobiles.map((m) => `  ${m.typeId}: ${m.id},`),
    "});",
    "",
    "export const BY_NAME = Object.freeze({",
    ...mobiles.map((m) => `  ${jsString(m.name)}: ${m.id},`),
    "});",
    "",
    "export default MOBILES;",
    "",
  );
  return lines.join("\n");
}

// ------------------------------------------------------------------ main

const entries = JSON.parse(readFileSync(MOBILE_JSON, "utf8"));
if (!Array.isArray(entries) || entries.length !== 16) {
  console.error(`expected 16 mobiles in mobiles.json, found ${entries?.length}`);
  process.exit(1);
}
if (entries.map((e) => e.name).join(",") !== EXPECTED.join(",")) {
  console.error("mobiles.json roster order changed — the typeId map is positional");
  process.exit(1);
}
const palette = JSON.parse(readFileSync(PALETTE, "utf8"));
if (palette.fill?.near?.hex !== "#140806") {
  console.error("palette fill.near must be the pack's #140806 before generating");
  process.exit(1);
}
for (const entry of entries) {
  const token = `accent.mobile.${entry.name.toLowerCase()}`;
  if (palette.accent?.[`mobile.${entry.name.toLowerCase()}`]?.hex !== String(entry.color).toLowerCase()) {
    console.error(`palette ${token} must carry the pack's ${entry.color}`);
    process.exit(1);
  }
}

mkdirSync(OUT, { recursive: true });
mkdirSync(JSON_OUT, { recursive: true });
const mobiles = entries.map((entry, index) => buildMobile(entry, index));
// B92: the sixteen shells are pairwise distinct — shape, colour (the
// signature token), size and motion all differ, so no two shells and no
// two pixel crops are ever alike. Fail the build if that ever stops
// being true.
{
  const shapes = new Set(mobiles.map((m) => m.shell.shape.d));
  const motions = new Set(mobiles.map((m) => `${m.shell.motion.kind}:${m.shell.motion.rate}:${m.shell.motion.amp}`));
  const sizes = new Set(mobiles.map((m) => m.shell.size));
  const colors = new Set(mobiles.map((m) => m.shell.shape.fill));
  if (shapes.size !== 16 || motions.size !== 16 || sizes.size !== 16 || colors.size !== 16) {
    console.error("shell designs are not pairwise distinct — shapes/motions/sizes/colours collide");
    process.exit(1);
  }
}
for (const mobile of mobiles) {
  writeFileSync(join(JSON_OUT, `${mobile.id}.json`), renderJson(mobile), "utf8");
  writeFileSync(join(OUT, `${mobile.id}.js`), renderModule(mobile), "utf8");
}
writeFileSync(join(OUT, "index.js"), renderIndex(mobiles), "utf8");
console.log(`ok: generated ${mobiles.length} mobile sources + modules from the pack`);