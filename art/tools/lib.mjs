// art/tools/lib.mjs — shared, dependency-free helpers for the art pipeline.
//
// No framework, no build tool: plain node only (PLAN.md §2). The source is
// art/src/vectors/*.json; the output is art/src/generated/*.js, each a module
// of vector path data (path + fill token + fill rule). Never a raster, never
// a hex literal in the output (style-bible §8).

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TOOLS_DIR = dirname(fileURLToPath(import.meta.url));
export const ART_ROOT = resolve(TOOLS_DIR, "..");
export const REPO_ROOT = resolve(ART_ROOT, "..");
export const DEFAULT_PALETTE = join(ART_ROOT, "palette.json");
export const DEFAULT_SRC = join(ART_ROOT, "src", "vectors");
export const DEFAULT_OUT = join(ART_ROOT, "src", "generated");
export const DEFAULT_MOBILE_SRC = join(ART_ROOT, "mobiles");

export const FILL_RULES = Object.freeze(["nonzero", "evenodd"]);
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
export const HEX_LITERAL_RE = /#(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\b/g;

/** Read `--key value` or `--key=value` from argv, else the fallback. */
export function option(argv, name, fallback) {
  const eq = `${name}=`;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === name) {
      if (i + 1 >= argv.length) throw new Error(`${name} needs a value`);
      return argv[i + 1];
    }
    if (arg.startsWith(eq)) return arg.slice(eq.length);
  }
  return fallback;
}

/** Load and parse palette.json. Throws with the file path in the message. */
export function loadPalette(palettePath = DEFAULT_PALETTE) {
  try {
    return JSON.parse(readFileSync(palettePath, "utf8"));
  } catch (err) {
    throw new Error(`cannot read palette ${palettePath}: ${err.message}`);
  }
}

/** Flatten the colour categories into canonical `category.name` -> hex. */
export function flattenPalette(palette) {
  const map = {};
  if (!palette || typeof palette !== "object") return map;
  for (const [category, group] of Object.entries(palette)) {
    if (category === "rules") continue;
    if (!group || typeof group !== "object" || Array.isArray(group)) continue;
    for (const [name, spec] of Object.entries(group)) {
      if (spec && typeof spec === "object" && typeof spec.hex === "string") {
        map[`${category}.${name}`] = spec.hex;
      }
    }
  }
  return map;
}

/** Validate the palette's shape and the two prose rules encoded in it. */
export function validatePalette(palette) {
  const errors = [];
  if (!palette || typeof palette !== "object" || Array.isArray(palette)) {
    return ["palette: must be a JSON object"];
  }

  const categories = Object.keys(palette).filter((key) => key !== "rules");
  if (categories.length === 0) errors.push("palette: no colour categories");

  let tokenCount = 0;
  for (const category of categories) {
    const group = palette[category];
    if (!group || typeof group !== "object" || Array.isArray(group)) {
      errors.push(`palette category "${category}" must be an object`);
      continue;
    }
    for (const [name, spec] of Object.entries(group)) {
      tokenCount++;
      if (!spec || typeof spec !== "object" || typeof spec.hex !== "string") {
        errors.push(`palette ${category}.${name}: missing hex`);
        continue;
      }
      if (!HEX_RE.test(spec.hex)) {
        errors.push(
          `palette ${category}.${name}: hex "${spec.hex}" must be #RRGGBB`,
        );
      }
    }
  }
  if (tokenCount === 0) errors.push("palette: no colour tokens");

  const tokens = flattenPalette(palette);
  const fill = palette.fill;
  if (!fill || typeof fill !== "object" || Array.isArray(fill)) {
    errors.push("palette fill: missing");
  } else {
    const roles = [];
    for (const role of ["far", "mid", "near"]) {
      const spec = fill[role];
      if (!spec) errors.push(`palette fill.${role}: missing`);
      else if (spec.role !== role) {
        errors.push(`palette fill.${role}: must carry layer role "${role}"`);
      } else {
        roles.push(spec.role);
      }
    }
    for (const [name, spec] of Object.entries(fill)) {
      if (!["far", "mid", "near"].includes(name) && spec && spec.role !== undefined) {
        errors.push(`palette fill.${name}: unexpected layer role "${spec.role}"`);
      }
    }
    const haze = fill.haze;
    if (!haze) errors.push("palette fill.haze: missing");
    else if (!haze.alpha || typeof haze.alpha !== "object") {
      errors.push("palette fill.haze: missing alpha range");
    } else {
      const { min, max } = haze.alpha;
      if (typeof min !== "number" || typeof max !== "number" || min > max) {
        errors.push("palette fill.haze.alpha: invalid range");
      } else if (min < 0.12 || max > 0.2) {
        errors.push("palette fill.haze.alpha: must be within 12-20%");
      }
    }
  }

  const rules = palette.rules;
  if (!rules || typeof rules !== "object" || Array.isArray(rules)) {
    errors.push("palette rules: missing");
  } else {
    const terrain = rules.terrain;
    if (!terrain || typeof terrain !== "object" || Array.isArray(terrain)) {
      errors.push("palette rules.terrain: missing");
    } else {
      if (!tokens[terrain.fill]) {
        errors.push(`palette rules.terrain.fill: unknown token "${terrain.fill}"`);
      }
      const rim = terrain.rim;
      if (!rim || typeof rim !== "object" || Array.isArray(rim)) {
        errors.push("palette rules.terrain.rim: missing");
      } else {
        if (rim.side !== "lit") {
          errors.push('palette rules.terrain.rim.side: must be "lit"');
        }
        if (!Array.isArray(rim.tokens) || rim.tokens.length === 0) {
          errors.push("palette rules.terrain.rim.tokens: must be a non-empty list");
        } else {
          for (const token of rim.tokens) {
            if (!tokens[token]) {
              errors.push(`palette rules.terrain.rim.tokens: unknown token "${token}"`);
            }
          }
        }
        const w = rim.widthPx;
        if (
          !w ||
          typeof w.min !== "number" ||
          typeof w.max !== "number" ||
          w.min > w.max ||
          w.min < 1 ||
          w.max > 2
        ) {
          errors.push("palette rules.terrain.rim.widthPx: must be within [1, 2]");
        }
      }
      const bounce = terrain.topEdgeBounce;
      if (!bounce || !tokens[bounce.token]) {
        errors.push("palette rules.terrain.topEdgeBounce: must name a palette token");
      }
    }
    const scarce = rules.scarceAccent;
    if (!scarce || scarce.maxFullySaturatedInFrame !== 3) {
      errors.push(
        "palette rules.scarceAccent.maxFullySaturatedInFrame: must be 3",
      );
    }
  }

  return errors;
}

/** Read every *.json source file under srcDir, sorted by filename. */
export function loadSources(srcDir = DEFAULT_SRC) {
  const errors = [];
  const assets = [];
  if (!existsSync(srcDir) || !statSync(srcDir).isDirectory()) {
    return { assets, errors: [`source directory not found: ${srcDir}`] };
  }
  const files = readdirSync(srcDir)
    .filter((name) => name.endsWith(".json"))
    .sort();
  if (files.length === 0) {
    return { assets, errors: [`no vector source files under ${srcDir}`] };
  }
  for (const file of files) {
    const full = join(srcDir, file);
    try {
      const asset = JSON.parse(readFileSync(full, "utf8"));
      assets.push({ file, asset });
    } catch (err) {
      errors.push(`${file}: cannot parse JSON: ${err.message}`);
    }
  }
  return { assets, errors };
}

/** Validate vector sources against the palette and return referenced tokens. */
export function validateSources(
  loaded,
  palette,
  { requireAllTokens = true } = {},
) {
  const errors = [];
  const tokens = flattenPalette(palette);
  const referenced = new Set();
  const ids = new Set();
  let shapeCount = 0;

  for (const { file, asset } of loaded) {
    if (!asset || typeof asset !== "object" || Array.isArray(asset)) {
      errors.push(`${file}: source must be a JSON object`);
      continue;
    }
    if (typeof asset.id !== "string" || !ID_RE.test(asset.id)) {
      errors.push(`${file}: id must be lowercase [a-z0-9-]`);
    } else {
      if (`${asset.id}.json` !== basename(file)) {
        errors.push(`${file}: filename must be ${asset.id}.json`);
      }
      if (ids.has(asset.id)) errors.push(`${file}: duplicate asset id "${asset.id}"`);
      ids.add(asset.id);
    }
    if (
      !Array.isArray(asset.viewBox) ||
      asset.viewBox.length !== 4 ||
      asset.viewBox.some((n) => typeof n !== "number" || !Number.isFinite(n))
    ) {
      errors.push(`${file}: viewBox must be four finite numbers`);
    }
    if (!Array.isArray(asset.shapes) || asset.shapes.length === 0) {
      errors.push(`${file}: no shapes — source file has no fill rule`);
      continue;
    }
    asset.shapes.forEach((shape, index) => {
      const label = `${file} shape ${shape?.name || `#${index}`}`;
      if (!shape || typeof shape !== "object" || Array.isArray(shape)) {
        errors.push(`${label}: shape must be an object`);
        return;
      }
      shapeCount++;
      if (typeof shape.name !== "string" || shape.name.trim() === "") {
        errors.push(`${label}: missing name`);
      }
      if (typeof shape.path !== "string" || shape.path.trim() === "") {
        errors.push(`${label}: missing vector path`);
      }
      if (typeof shape.fill !== "string" || shape.fill.trim() === "") {
        errors.push(`${label}: no fill rule (missing palette token)`);
      } else if (!Object.hasOwn(tokens, shape.fill)) {
        errors.push(`${label}: unknown palette token "${shape.fill}"`);
      } else {
        referenced.add(shape.fill);
      }
      if (!FILL_RULES.includes(shape.fillRule)) {
        errors.push(
          `${label}: no fill rule (fillRule must be "nonzero" or "evenodd")`,
        );
      }
    });
  }

  if (requireAllTokens) {
    // The design and ui categories are the interface palette (B54); the
    // scene category is the battle scene's ink/keylight set (B58). They are
    // consumed by client/styles.css, art/src/ui and client/render, not by
    // the vector art sources. Every scene token (sky/fill/accent) must still
    // be referenced by a vector source, so an unused art token stays an error.
    const UI_CATEGORIES = new Set(["design", "ui", "scene"]);
    for (const token of Object.keys(tokens).sort()) {
      if (UI_CATEGORIES.has(token.split(".")[0])) continue;
      // B89: the accent.mobile.* tokens belong to the mobile sources,
      // which validateMobileSources checks and references separately.
      if (token.startsWith("accent.mobile.")) continue;
      if (!referenced.has(token)) {
        errors.push(`unreferenced palette token: ${token}`);
      }
    }
  }

  return { errors, referenced, shapeCount };
}

/** Read the generated mobile sources (art/mobiles/*.json, token-only). */
export function loadMobileSources(srcDir = DEFAULT_MOBILE_SRC) {
  const errors = [];
  const assets = [];
  if (!existsSync(srcDir) || !statSync(srcDir).isDirectory()) {
    return { assets, errors: [`mobile source directory not found: ${srcDir}`] };
  }
  const files = readdirSync(srcDir)
    .filter((name) => name.endsWith(".json"))
    .sort();
  for (const file of files) {
    const full = join(srcDir, file);
    try {
      const asset = JSON.parse(readFileSync(full, "utf8"));
      assets.push({ file, asset });
    } catch (err) {
      errors.push(`${file}: cannot parse JSON: ${err.message}`);
    }
  }
  return { assets, errors };
}

/** Validate the mobile sources: token-only (no hex literals), every
 * colour a valid palette token, and every accent.mobile.* token
 * referenced by its mobile. */
export function validateMobileSources(loaded, palette) {
  const errors = [];
  const tokens = flattenPalette(palette);
  const referenced = new Set();
  for (const { file, asset } of loaded) {
    if (!asset || typeof asset !== "object" || Array.isArray(asset)) {
      errors.push(`${file}: mobile source must be a JSON object`);
      continue;
    }
    if (typeof asset.id !== "string" || !ID_RE.test(asset.id)) {
      errors.push(`${file}: id must be lowercase [a-z0-9-]`);
    } else if (`${asset.id}.json` !== basename(file)) {
      errors.push(`${file}: filename must be ${asset.id}.json`);
    }
    if (asset.source !== "pack") {
      errors.push(`${file}: source must be "pack" (generated, never hand-edited)`);
    }
    const color = (value, label) => {
      if (value === "none") return;
      if (typeof value !== "string" || !Object.hasOwn(tokens, value)) {
        errors.push(`${file} ${label}: colour "${value}" is not a palette token`);
      } else {
        referenced.add(value);
      }
    };
    const walk = (nodes, label) => {
      for (const node of nodes ?? []) {
        if (node && node.part) {
          if (!Array.isArray(node.pivot) || node.pivot.length !== 2) {
            errors.push(`${file} ${node.part}: pivot must be [x, y]`);
          }
          walk(node.nodes, label);
          continue;
        }
        if (!node || typeof node !== "object") {
          errors.push(`${file}: shape must be an object`);
          continue;
        }
        color(node.fill, `${label} fill`);
        if (node.stroke !== undefined) color(node.stroke, `${label} stroke`);
      }
    };
    walk(asset.mobility, "mobility");
    walk(asset.barrel?.shapes, "barrel");
    walk(asset.body?.shapes, "body");
    walk(asset.accents?.shapes, "accents");
    color(asset.accentToken, "accentToken");
  }
  // Every accent.mobile.* token in the palette must be referenced by a
  // mobile source — an unused character token stays an error.
  for (const token of Object.keys(tokens).sort()) {
    if (!token.startsWith("accent.mobile.")) continue;
    if (!referenced.has(token)) {
      errors.push(`unreferenced palette token: ${token}`);
    }
  }
  return { errors, referenced };
}

function jsString(value) {
  return JSON.stringify(value);
}

function camelCase(id) {
  return id.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
}

/** Render one asset as a deterministic ES module of vector path data. */
export function renderAssetModule(asset) {
  const lines = [
    "// Generated by art/tools/build.mjs. Do not edit by hand.",
    `// Source: art/src/vectors/${asset.id}.json`,
    "",
    "export const asset = Object.freeze({",
    `  id: ${jsString(asset.id)},`,
    '  kind: "vector",',
    `  viewBox: Object.freeze([${asset.viewBox.join(", ")}]),`,
    "  shapes: Object.freeze([",
  ];
  for (const shape of asset.shapes) {
    lines.push(
      "    Object.freeze({",
      `      name: ${jsString(shape.name)},`,
      `      path: ${jsString(shape.path)},`,
      `      fill: ${jsString(shape.fill)},`,
      `      fillRule: ${jsString(shape.fillRule)},`,
      "    }),",
    );
  }
  lines.push("  ]),", "});", "", "export default asset;", "");
  return lines.join("\n");
}

/** Render the deterministic index module over all assets. */
export function renderIndexModule(assets) {
  const lines = [
    "// Generated by art/tools/build.mjs. Do not edit by hand.",
    "",
  ];
  for (const asset of assets) {
    lines.push(`import ${camelCase(asset.id)} from "./${asset.id}.js";`);
  }
  lines.push("", "export const ASSETS = Object.freeze({");
  for (const asset of assets) {
    lines.push(`  ${jsString(asset.id)}: ${camelCase(asset.id)},`);
  }
  lines.push("});", "", "export default ASSETS;", "");
  return lines.join("\n");
}

/** The exact output tree (filename -> bytes) a build must produce. */
export function expectedOutputs(sources) {
  const assets = sources
    .map(({ asset }) => asset)
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const outputs = new Map();
  for (const asset of assets) {
    outputs.set(`${asset.id}.js`, renderAssetModule(asset));
  }
  outputs.set("index.js", renderIndexModule(assets));
  return outputs;
}

/** Write the built modules into outDir. Removes stale generated .js files. */
export function writeOutputs(outDir, sources) {
  const outputs = expectedOutputs(sources);
  mkdirSync(outDir, { recursive: true });
  for (const [name, content] of outputs) {
    writeFileSync(join(outDir, name), content, "utf8");
  }
  for (const entry of readdirSync(outDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".js")) continue;
    if (!outputs.has(entry.name)) unlinkSync(join(outDir, entry.name));
  }
  return outputs;
}

/** Check the built output is present, fresh and free of hex literals. */
export function validateOutputs(sources, outDir) {
  const errors = [];
  const expected = expectedOutputs(sources);

  for (const [name, content] of expected) {
    const full = join(outDir, name);
    if (!existsSync(full)) {
      errors.push(`missing asset: ${name} is not present in ${outDir}`);
      continue;
    }
    const actual = readFileSync(full, "utf8");
    if (actual !== content) {
      errors.push(`stale asset: ${name} differs from a fresh build`);
    }
    const hexes = actual.match(HEX_LITERAL_RE);
    if (hexes) {
      errors.push(
        `built asset ${name}: contains hard-coded hex literal(s): ${hexes.join(", ")}`,
      );
    }
  }

  if (existsSync(outDir) && statSync(outDir).isDirectory()) {
    for (const entry of readdirSync(outDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".js")) continue;
      if (!expected.has(entry.name)) {
        errors.push(`stale asset: unexpected generated file ${entry.name}`);
      }
    }
  } else {
    errors.push(`missing asset: output directory ${outDir} does not exist`);
  }

  return errors;
}
