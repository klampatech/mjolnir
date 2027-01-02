#!/usr/bin/env node
// art/src/themes/build.mjs — THE generator for the eleven level themes (B90, B147).
//
//   node art/src/themes/build.mjs
//   node art/src/themes/build.mjs --src <level-themes.json> --out <moduleDir>
//
// Reads art/pack/roster-2026-12-29/level-themes.json (the design source,
// never hand-edited by the lanes) and writes the generated theme modules
// beside this script:
//
//   - art/src/themes/<id>.js     one frozen theme: name, parsed five-stop
//                                sky gradient, sun, hills, shadow and the
//                                pack's shadowOffset;
//   - art/src/themes/index.js    THEMES (pack order), THEME_BY_ID,
//                                THEME_BY_NAME, DEFAULT_THEME and themeFor().
//
// The pack's sky is a five-stop vertical gradient string, e.g.
// "#8d6f8f,#e8805a 55%,#ffb054 79%,#b9472f 80%,#6e2420". It is PARSED
// here into { offset, color } stops (first/last omitted offsets default to
// 0 and 1) — the renderer builds its gradient from these stops and never
// hard-codes a sky.
//
// Deterministic: no clock, no randomness, stable serialisation — twice-run
// byte-identical.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { MAPS } from "../../../shared/terrain.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_SRC = resolve(HERE, "../../pack/roster-2026-12-29/level-themes.json");
const MOCKUP_REF = resolve(
  HERE,
  "../../../docs/design/mockups/20-level-scenes-reference.js",
);

// B147: the five new themes are not in the v1 mockup reference. Their sun
// discs come from the newest mockup (2027-01-01-level-mockups.html): its
// final `L.sun` geometry per new level. Terracotta noon and Starfall crater
// set `L.sun` r=0 because their v3/v4 scenes paint the sun themselves — the
// banded sun dot at [960, 210, 105] and the crescent at [300, 180, 90] — so
// the theme carries that painted disc (position + radius) here.
const NEW_MOCKUP_SUN_DISCS = Object.freeze({
  "rosewreck-shore": Object.freeze({ x: 620, y: 480, r: 80 }),
  "terracotta-noon": Object.freeze({ x: 960, y: 210, r: 105 }),
  "windmill-meadow": Object.freeze({ x: 250, y: 160, r: 55 }),
  "starfall-crater": Object.freeze({ x: 300, y: 180, r: 90 }),
  "iron-headframe": Object.freeze({ x: 700, y: 190, r: 50 }),
});

function option(args, name, fallback) {
  const i = args.indexOf(name);
  if (i === -1) return fallback;
  const value = args[i + 1];
  if (value === undefined) throw new Error(`${name} needs a value`);
  return value;
}

export function slugify(name) {
  return String(name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/** Parse the pack's CSS-like vertical gradient into five { offset, color } stops. */
export function parseSky(sky) {
  if (typeof sky !== "string") {
    throw new Error(`theme sky must be a string (got ${typeof sky})`);
  }
  const parts = sky.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length !== 5) {
    throw new Error(`theme sky must carry five stops (found ${parts.length}): ${sky}`);
  }
  const stops = parts.map((part, index) => {
    const match = /^(#[0-9a-fA-F]{6})(?:\s+([0-9]+(?:\.[0-9]+)?)%)?$/.exec(part);
    if (!match) throw new Error(`theme sky stop ${index} is malformed: ${JSON.stringify(part)}`);
    const color = match[1].toLowerCase();
    let offset;
    if (match[2] !== undefined) {
      offset = Number(match[2]) / 100;
    } else if (index === 0) {
      offset = 0;
    } else if (index === parts.length - 1) {
      offset = 1;
    } else {
      offset = null; // filled from the previous stop below
    }
    return { offset, color };
  });
  for (let i = 1; i < stops.length; i += 1) {
    if (stops[i].offset === null) stops[i].offset = stops[i - 1].offset;
  }
  for (let i = 0; i < stops.length; i += 1) {
    if (!(stops[i].offset >= 0 && stops[i].offset <= 1)) {
      throw new Error(`theme sky stop ${i} offset is outside 0..1: ${stops[i].offset}`);
    }
    if (i > 0 && stops[i].offset < stops[i - 1].offset) {
      throw new Error(`theme sky stop ${i} offset ${stops[i].offset} goes backwards`);
    }
  }
  if (stops[0].offset !== 0 || stops[stops.length - 1].offset !== 1) {
    throw new Error(`theme sky must span 0..1 (got ${stops[0].offset}..${stops[stops.length - 1].offset})`);
  }
  return stops;
}

/** Normalise a map name for comparison (the reference uses a curly apostrophe). */
function normaliseMapName(name) {
  return String(name).replace(/\u2019/g, "'").trim().toLowerCase();
}

/**
 * Read each theme's sun disc from the designer's reference implementation
 * (`docs/design/mockups/20-level-scenes-reference.js`): every scene block
 * carries `maps: '...'` and `sun: [x, y, r]`. The scene's maps name the
 * repo's maps, whose theme field carries the theme id — so the sun belongs
 * to the theme, and every map sharing that theme inherits it.
 */
export function parseMockupSuns(text) {
  const re = /maps:\s*'([^']+)'\s*,\s*\n?\s*sun:\s*\[\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\]/g;
  const scenes = [];
  let match;
  while ((match = re.exec(text)) !== null) {
    scenes.push({
      maps: match[1].split(",").map((name) => normaliseMapName(name)),
      sunDisc: { x: Number(match[2]), y: Number(match[3]), r: Number(match[4]) },
    });
  }
  if (scenes.length !== 6) {
    throw new Error(`expected 6 mockup suns, found ${scenes.length}`);
  }
  const themeByMap = new Map(
    MAPS.map((map) => [normaliseMapName(map.name), map.theme]),
  );
  const sunByTheme = {};
  for (const scene of scenes) {
    const themes = new Set();
    for (const mapName of scene.maps) {
      const theme = themeByMap.get(mapName);
      if (!theme) throw new Error(`mockup scene names unknown map ${JSON.stringify(mapName)}`);
      themes.add(theme);
    }
    if (themes.size !== 1) {
      throw new Error(`mockup scene maps share more than one theme: ${scene.maps.join(", ")}`);
    }
    const [themeId] = themes;
    if (sunByTheme[themeId]) throw new Error(`theme ${themeId} has two mockup suns`);
    sunByTheme[themeId] = scene.sunDisc;
  }
  const missing = Object.keys(themeByMap);
  for (const id of new Set(themeByMap.values())) {
    if (!sunByTheme[id]) throw new Error(`theme ${id} has no mockup sun`);
  }
  void missing;
  return sunByTheme;
}

function buildTheme(entry, sunDisc) {
  const name = String(entry.level);
  const id = slugify(name);
  if (!id) throw new Error(`theme has no id: ${JSON.stringify(entry.level)}`);
  if (!sunDisc || !Number.isFinite(sunDisc.x) || !Number.isFinite(sunDisc.y) || !Number.isFinite(sunDisc.r)) {
    throw new Error(`${id}: a theme needs its sun disc {x, y, r} from the mockup`);
  }
  for (const key of ["sun", "hills", "shadow", "wardenBeam"]) {
    if (!HEX_RE.test(String(entry[key] ?? ""))) {
      throw new Error(`${id}: ${key} must be #RRGGBB (got ${JSON.stringify(entry[key])})`);
    }
  }
  const shadowOffset = Array.isArray(entry.shadowOffset) && entry.shadowOffset.length === 2
    ? entry.shadowOffset.map(Number)
    : [2.5, -2.5];
  if (shadowOffset.some((n) => !Number.isFinite(n))) {
    throw new Error(`${id}: shadowOffset must be two numbers`);
  }
  return {
    id,
    name,
    sky: parseSky(entry.sky),
    sun: String(entry.sun).toLowerCase(),
    sunDisc: { x: sunDisc.x, y: sunDisc.y, r: sunDisc.r },
    hills: String(entry.hills).toLowerCase(),
    shadow: String(entry.shadow).toLowerCase(),
    wardenBeam: String(entry.wardenBeam).toLowerCase(),
    shadowOffset,
  };
}

function jsString(value) {
  return JSON.stringify(value);
}

function renderModule(theme) {
  const lines = [
    "// Generated from art/pack/roster-2026-12-29/level-themes.json by",
    "// art/src/themes/build.mjs. Do not edit by hand.",
    "",
    "export const theme = Object.freeze({",
    `  id: ${jsString(theme.id)},`,
    `  name: ${jsString(theme.name)},`,
    "  sky: Object.freeze([",
    ...theme.sky.map(
      (stop) =>
        `    Object.freeze({ offset: ${stop.offset}, color: ${jsString(stop.color)} }),`,
    ),
    "  ]),",
    `  sun: ${jsString(theme.sun)},`,
    `  sunDisc: Object.freeze({ x: ${theme.sunDisc.x}, y: ${theme.sunDisc.y}, r: ${theme.sunDisc.r} }),`,
    `  hills: ${jsString(theme.hills)},`,
    `  shadow: ${jsString(theme.shadow)},`,
    `  wardenBeam: ${jsString(theme.wardenBeam)},`,
    `  shadowOffset: Object.freeze([${theme.shadowOffset.join(", ")}]),`,
    "});",
    "",
    "export default theme;",
    "",
  ];
  return lines.join("\n");
}

function renderIndex(themes) {
  const lines = ["// Generated by art/src/themes/build.mjs. Do not edit by hand.", ""];
  for (const theme of themes) {
    lines.push(`import ${camel(theme.id)} from "./${theme.id}.js";`);
  }
  lines.push(
    "",
    "export const THEMES = Object.freeze([",
    ...themes.map((t) => `  ${camel(t.id)},`),
    "]);",
    "",
    "export const THEME_BY_ID = Object.freeze({",
    ...themes.map((t) => `  ${jsString(t.id)}: ${camel(t.id)},`),
    "});",
    "",
    "export const THEME_BY_NAME = Object.freeze({",
    ...themes.map((t) => `  ${jsString(t.name)}: ${camel(t.id)},`),
    "});",
    "",
    "export const DEFAULT_THEME = THEMES[0];",
    "",
    "/** Resolve a theme by id, name, or an object carrying one of them. */",
    "export function themeFor(selector) {",
    "  if (selector && typeof selector === \"object\") {",
    "    if (typeof selector.id === \"string\" && THEME_BY_ID[selector.id]) return THEME_BY_ID[selector.id];",
    "    if (typeof selector.name === \"string\" && THEME_BY_NAME[selector.name]) return THEME_BY_NAME[selector.name];",
    "    return null;",
    "  }",
    "  if (typeof selector === \"string\") {",
    "    return THEME_BY_ID[selector] ?? THEME_BY_NAME[selector] ?? null;",
    "  }",
    "  return null;",
    "}",
    "",
    "export default THEMES;",
    "",
  );
  return lines.join("\n");
}

function camel(id) {
  const parts = id.split("-");
  return parts[0] + parts.slice(1).map((p) => p[0].toUpperCase() + p.slice(1)).join("");
}

function main() {
  const args = process.argv.slice(2);
  const src = option(args, "--src", DEFAULT_SRC);
  const out = option(args, "--out", HERE);
  const entries = JSON.parse(readFileSync(src, "utf8"));
  if (!Array.isArray(entries) || entries.length !== 11) {
    console.error(`expected 11 level themes in ${src}, found ${entries?.length}`);
    process.exit(1);
  }
  const suns = {
    ...parseMockupSuns(readFileSync(MOCKUP_REF, "utf8")),
    ...NEW_MOCKUP_SUN_DISCS,
  };
  const themes = entries.map((entry) => buildTheme(entry, suns[slugify(entry.level)]));
  if (new Set(themes.map((t) => t.id)).size !== themes.length) {
    console.error("level theme names collide after slugifying");
    process.exit(1);
  }
  mkdirSync(out, { recursive: true });
  for (const theme of themes) {
    writeFileSync(join(out, `${theme.id}.js`), renderModule(theme), "utf8");
  }
  writeFileSync(join(out, "index.js"), renderIndex(themes), "utf8");
  console.log(`ok: generated ${themes.length} theme modules from the pack`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
