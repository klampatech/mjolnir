// tests/art-pipeline.test.mjs — B02: the palette as data and the art pipeline.
//
// Every acceptance criterion in queue/b02-the-palette-as-data-and-the-art-pipeline.md
// (except the MANUAL visual row) is asserted against the runtime surface:
// the palette data itself, the module's resolved values and frozen table, the
// bytes of the built output, and the validator's exit code on broken trees.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const ART = join(REPO, "art");
const PALETTE_JSON = join(ART, "palette.json");
const PALETTE_MODULE = join(ART, "src", "palette.js");
const SRC = join(ART, "src", "vectors");
const OUT = join(ART, "src", "generated");
const BUILD = join(ART, "tools", "build.mjs");
const VALIDATE = join(ART, "tools", "validate.mjs");
const README = join(ART, "README.md");

function walk(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, base));
    else if (entry.isFile()) out.push(relative(base, full));
  }
  return out.sort();
}

function runNode(script, args = [], opts = {}) {
  return spawnSync(process.execPath, [script, ...args], {
    encoding: "utf8",
    timeout: 30_000,
    ...opts,
  });
}

const HAZE_ALPHA_RANGE = [0.12, 0.2];

// Criterion 1 — exact palette contents, no stray colour.
test("art/palette.json holds exactly the style-bible §3 colours", () => {
  const palette = JSON.parse(readFileSync(PALETTE_JSON, "utf8"));

  assert.deepEqual(
    Object.keys(palette).sort(),
    ["accent", "design", "fill", "rules", "scene", "sky", "ui"],
    "palette.json holds the scene categories, the rules and B54's design/ui tokens (and B58's scene tokens)",
  );

  const expectedSky = {
    zenith: "#1B1B3A",
    upper: "#4A2C5C",
    mid: "#A63D5B",
    lower: "#E86A3C",
    horizon: "#FFC24B",
    sunCore: "#FFF1C9",
  };
  const expectedFill = {
    far: "#5A3A5E",
    mid: "#331F38",
    // B89: the pack's near-black — the characters and the ground share one.
    near: "#140806",
    haze: "#FFC24B",
  };
  // B89: each character's signature colour is its own palette token; the
  // seat colours stay on the name plate and the team chip.
  const expectedAccent = {
    playerA: "#FF4D4D",
    playerB: "#4DA6FF",
    neutral: "#FFD166",
    danger: "#FF2E63",
    heal: "#7CE38B",
    "mobile.bastion": "#ff3b3b",
    "mobile.sable": "#c264ff",
    "mobile.antipode": "#21e0d0",
    "mobile.thicket": "#62e04a",
    "mobile.cairn": "#ffc21c",
    "mobile.sweep": "#19c29a",
    "mobile.marshal": "#e8263c",
    "mobile.zephyr": "#36b8ff",
    "mobile.lance": "#ff7a1a",
    "mobile.vesper": "#ff3fae",
    "mobile.hoarfrost": "#9fe8ff",
    "mobile.carapace": "#c8e62e",
    "mobile.maw": "#ff5470",
    "mobile.wyrm": "#2fe889",
    "mobile.vanguard": "#3f7dff",
    "mobile.backdraft": "#ff6a00",
  };

  assert.deepEqual(Object.keys(palette.sky).sort(), Object.keys(expectedSky).sort());
  assert.deepEqual(Object.keys(palette.fill).sort(), Object.keys(expectedFill).sort());
  assert.deepEqual(
    Object.keys(palette.accent).sort(),
    Object.keys(expectedAccent).sort(),
  );

  for (const [name, hex] of Object.entries(expectedSky)) {
    assert.equal(palette.sky[name].hex, hex, `sky.${name}`);
  }
  for (const [name, hex] of Object.entries(expectedFill)) {
    assert.equal(palette.fill[name].hex, hex, `fill.${name}`);
  }
  for (const [name, hex] of Object.entries(expectedAccent)) {
    assert.equal(palette.accent[name].hex, hex, `accent.${name}`);
  }

  // No stray hex: every hex field in the whole file is one of the scene
  // tokens above or one of the design/ui tokens added by B54 (whose exact
  // values are asserted by tests/b54-design-system.test.mjs).
  const allowed = new Set([
    ...Object.values(expectedSky),
    ...Object.values(expectedFill),
    ...Object.values(expectedAccent),
  ]);
  const found = [];
  const visit = (value) => {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === "object") {
      for (const [key, child] of Object.entries(value)) {
        if (key === "hex") found.push(child);
        else visit(child);
      }
    }
  };
  visit(palette);
  const designHexes = Object.values(palette.design).map((t) => t.hex);
  const uiHexes = Object.values(palette.ui).map((t) => t.hex);
  const sceneHexes = Object.values(palette.scene).map((t) => t.hex);
  assert.equal(designHexes.length, 12, "twelve design tokens");
  assert.equal(uiHexes.length, 14, "fourteen ui tokens");
  // B119: the Moonlit jungle adds seven scene tokens (the jungle
  // silhouette, the idol's moss and its eye, the brush blink, and the
  // firefly glow and core) on top of B58's two.
  // B120: the Glacier scene adds nine scene.* tokens (ice, whale, spike,
  // veil, three aurora ribbons, glint and snow) on top of B119's.
  // B121: the Lava cavern scene adds three scene.* tokens (the pour, the
  // rising streaks and the cage / cave mouths) on top of B120's.
  // B122: the Toxic swamp scene adds two scene.* tokens (the acid stream
  // and the fog bands) on top of B121's.
  // B123: the Neon dusk scene adds six scene.* tokens (the far towers,
  // the live night silhouettes, the pink and cyan windows, the monorail
  // light strip and the falling star) on top of B122's.
  // B150 adds the Moonlit jungle's deep-teal backdrop; B151 adds the
  // Sunset dock's haze-compensated lower-sky, quay and low ink tokens — four
  // on top of B119-B123's twenty-nine.
  // B154 adds the Rosewreck shore hull token. B58's two scene tokens plus
  // B119's seven, B120's nine, B121's three, B122's two, B123's six, B150's
  // one, B151's three, B154's one, B155's one, B156's eight and B157's fourteen.
  assert.equal(sceneHexes.length, 57, "scene tokens incl. B157's fourteen Warmtower tokens");
  for (const hex of [...designHexes, ...uiHexes, ...sceneHexes]) allowed.add(hex);
  assert.equal(found.length, 31 + 12 + 14 + 57, "the scene (incl. the 16 character tokens), design and ui colour tokens");
  for (const hex of found) {
    assert.match(hex, /^#[0-9A-Fa-f]{6}$/, `hex ${hex} is #RRGGBB`);
    assert.ok(allowed.has(hex), `stray colour ${hex}`);
  }

  // Haze is the horizon amber at 12–20 % alpha.
  const haze = palette.fill.haze.alpha;
  assert.ok(haze, "fill.haze carries its alpha range");
  assert.ok(haze.min >= HAZE_ALPHA_RANGE[0], `haze min ${haze.min} >= 0.12`);
  assert.ok(haze.max <= HAZE_ALPHA_RANGE[1], `haze max ${haze.max} <= 0.20`);
  assert.ok(haze.min <= haze.max);

  // Layer roles sit next to the fills and are exactly far/mid/near.
  const roles = [];
  for (const name of ["far", "mid", "near"]) {
    assert.equal(palette.fill[name].role, name, `fill.${name} role`);
    roles.push(palette.fill[name].role);
  }
  assert.deepEqual(roles, ["far", "mid", "near"]);
  assert.equal(palette.fill.haze.role, undefined, "haze is not a layer role");
});

// Criterion 2 — the two prose rules are encoded as data.
test("art/palette.json encodes the terrain rule and the scarce-accent rule", () => {
  const palette = JSON.parse(readFileSync(PALETTE_JSON, "utf8"));
  const rules = palette.rules;

  assert.equal(rules.terrain.fill, "fill.near");
  assert.equal(rules.terrain.rim.side, "lit");
  assert.deepEqual(rules.terrain.rim.tokens, ["accent.playerA", "accent.playerB"]);
  assert.equal(rules.terrain.topEdgeBounce.token, "fill.haze");

  const { min, max } = rules.terrain.rim.widthPx;
  assert.equal(typeof min, "number");
  assert.equal(typeof max, "number");
  assert.ok(min >= 1 && max <= 2 && min <= max, `rim width ${min}..${max} is within [1, 2]`);

  assert.equal(rules.scarceAccent.maxFullySaturatedInFrame, 3);

  // Every token the rules name exists in the palette.
  const tokens = new Set();
  for (const group of ["sky", "fill", "accent"]) {
    for (const name of Object.keys(palette[group])) tokens.add(`${group}.${name}`);
  }
  const ruleTokens = [
    rules.terrain.fill,
    ...rules.terrain.rim.tokens,
    rules.terrain.topEdgeBounce.token,
  ];
  for (const token of ruleTokens) {
    assert.ok(tokens.has(token), `terrain rule token ${token} exists in palette`);
  }
});

// Criterion 3 — one palette module, resolves tokens, frozen exports.
test("art/src/palette.js resolves every token from the frozen palette", async () => {
  const mod = await import(pathToFileURL(PALETTE_MODULE).href);
  const palette = JSON.parse(readFileSync(PALETTE_JSON, "utf8"));

  // B89: every token the palette declares — the scene colours (sky,
  // fill, accent incl. the 16 character tokens), the design, ui and
  // scene categories — resolves through the module.
  const expectedTokens = [
    ...Object.keys(palette.sky).map((name) => `sky.${name}`),
    ...Object.keys(palette.fill).map((name) => `fill.${name}`),
    ...Object.keys(palette.accent).map((name) => `accent.${name}`),
    ...Object.keys(palette.design).map((name) => `design.${name}`),
    ...Object.keys(palette.ui).map((name) => `ui.${name}`),
    ...Object.keys(palette.scene).map((name) => `scene.${name}`),
  ].sort();

  assert.deepEqual(Object.keys(mod.TOKENS).sort(), expectedTokens);
  assert.deepEqual([...mod.TOKEN_NAMES].sort(), expectedTokens);
  for (const token of expectedTokens) {
    const dot = token.indexOf(".");
    const group = token.slice(0, dot);
    const name = token.slice(dot + 1);
    assert.equal(mod.resolve(token), palette[group][name].hex, `resolve(${token})`);
    assert.equal(mod.TOKENS[token], palette[group][name].hex, `TOKENS[${token}]`);
  }

  assert.equal(mod.resolve("accent.playerA"), "#FF4D4D");
  assert.equal(mod.resolve("playerA"), "#FF4D4D");
  assert.equal(mod.resolve("accent.playerB"), "#4DA6FF");
  assert.notEqual(mod.resolve("accent.playerA"), mod.resolve("accent.playerB"));
  assert.notEqual(mod.resolve("sky.mid"), mod.resolve("fill.mid"));
  assert.throws(() => mod.resolve("mid"), /ambiguous/);
  assert.throws(() => mod.resolve("no.such.token"), /unknown palette token/);

  // Frozen: a caller cannot reassign a player colour.
  assert.ok(Object.isFrozen(mod.TOKENS));
  assert.ok(Object.isFrozen(mod.RULES));
  assert.throws(() => {
    mod.TOKENS["accent.playerA"] = "#000000";
  }, TypeError);
  assert.equal(mod.resolve("accent.playerA"), "#FF4D4D");

  // B89: the runtime loader is exactly one module (palette.js); the
  // mobile generator (mobiles/build.mjs) also names palette.json — it
  // validates the palette's tokens before generating, it does not load
  // the palette at runtime.
  const srcFiles = walk(join(ART, "src")).filter(
    (f) => f.endsWith(".js") || f.endsWith(".mjs"),
  );
  const loaders = srcFiles.filter((f) =>
    readFileSync(join(ART, "src", f), "utf8").includes("palette.json"),
  );
  assert.deepEqual(loaders, ["mobiles/build.mjs", "palette.js"]);
});

// Criterion 4 — vector only: no raster extension, no binary blob under art/.
const RASTER_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"];
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function rasterOrBinaryReason(name, buf) {
  const ext = extname(name).toLowerCase();
  if (RASTER_EXTENSIONS.includes(ext)) return `raster extension ${ext}`;
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIG)) return "PNG signature";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "JPEG signature";
  }
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString("ascii"))) {
    return "GIF signature";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "WEBP signature";
  }
  if (buf.length >= 2 && buf.subarray(0, 2).toString("ascii") === "BM") {
    return "BMP signature";
  }
  if (buf.includes(0)) return "binary blob (NUL byte)";
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return "binary blob (not UTF-8 text)";
  }
  return null;
}

test("every file under art/ is text vector data — never a raster or binary", () => {
  // The scanner must actually catch rasters, not just pass an empty tree.
  assert.match(rasterOrBinaryReason("x.png", Buffer.from("not empty")), /raster/);
  assert.match(rasterOrBinaryReason("x.bin", PNG_SIG), /PNG/);
  assert.match(rasterOrBinaryReason("x.bin", Buffer.from([1, 2, 0, 3])), /binary/);

  const files = walk(ART);
  assert.ok(files.length > 0, "art/ is not empty");
  for (const rel of files) {
    const buf = readFileSync(join(ART, rel));
    const reason = rasterOrBinaryReason(rel, buf);
    assert.equal(reason, null, `art/${rel}: ${reason}`);
  }
});

// Criterion 5 — built assets carry palette tokens and fill rules, never hex.
test("built output modules have no hex literals and resolve fills via the palette", async () => {
  const mod = await import(pathToFileURL(PALETTE_MODULE).href);
  const builtFiles = walk(OUT).filter((f) => f.endsWith(".js"));
  assert.ok(builtFiles.length > 0, "the build produced modules");

  const hexLiteral = /#(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\b/;
  for (const rel of builtFiles) {
    const text = readFileSync(join(OUT, rel), "utf8");
    assert.equal(hexLiteral.test(text), false, `generated/${rel} has a hex literal`);
  }
  const paletteSource = readFileSync(PALETTE_MODULE, "utf8");
  assert.equal(
    hexLiteral.test(paletteSource),
    false,
    "palette.js must resolve from palette.json, not embed hex",
  );

  const { ASSETS } = await import(pathToFileURL(join(OUT, "index.js")).href);
  const fills = new Set();
  const shapes = [];
  for (const [id, asset] of Object.entries(ASSETS)) {
    assert.equal(asset.id, id);
    assert.equal(asset.kind, "vector");
    assert.ok(Array.isArray(asset.shapes) && asset.shapes.length > 0);
    for (const shape of asset.shapes) {
      assert.equal(typeof shape.path, "string");
      assert.ok(shape.path.length > 0, `${id}/${shape.name} has a path`);
      assert.ok(Object.hasOwn(mod.TOKENS, shape.fill), `${shape.fill} is a palette token`);
      assert.ok(["nonzero", "evenodd"].includes(shape.fillRule), `${shape.name} fill rule`);
      fills.add(shape.fill);
      shapes.push(shape);
    }
  }
  assert.ok(shapes.length > 0);
  // B89: the accent.mobile.* tokens belong to the mobile sources (the
  // validator checks them there), not to the vector shapes.
  const sceneTokenNames = mod.TOKEN_NAMES.filter(
    (token) =>
      !token.startsWith("design.") &&
      !token.startsWith("ui.") &&
      !token.startsWith("scene.") &&
      !token.startsWith("accent.mobile."),
  );
  assert.deepEqual([...fills].sort(), sceneTokenNames.sort());
});

// Criterion 6 — deterministic: two builds into temp dirs hash identically.
test("the build is deterministic: two temp builds are byte-identical", () => {
  const root = mkdtempSync(join(tmpdir(), "mjolnir-art-determinism-"));
  try {
    const outA = join(root, "a");
    const outB = join(root, "b");
    for (const out of [outA, outB]) {
      const r = runNode(BUILD, [
        "--src",
        SRC,
        "--palette",
        PALETTE_JSON,
        "--out",
        out,
      ]);
      assert.equal(r.status, 0, `build failed:\n${r.stdout}\n${r.stderr}`);
    }

    const digest = (dir) => {
      const files = walk(dir);
      const map = {};
      for (const rel of files) {
        map[rel] = createHash("sha256")
          .update(readFileSync(join(dir, rel)))
          .digest("hex");
      }
      return map;
    };

    const a = digest(outA);
    const b = digest(outB);
    assert.ok(Object.keys(a).length > 1, "output contains asset modules plus index");
    assert.deepEqual(a, b, "two builds of the same source differ");
    assert.deepEqual(a, digest(OUT), "committed generated output is stale");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// Criterion 7 — validator exits 0 now and non-zero on the three failure modes.
test("the validator passes on the current tree", () => {
  const r = runNode(VALIDATE, [], { cwd: REPO });
  assert.equal(r.status, 0, `validator failed:\n${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /^ok:/);
});

function withTempArtTree(fn) {
  const root = mkdtempSync(join(tmpdir(), "mjolnir-art-validate-"));
  try {
    const vectors = join(root, "vectors");
    cpSync(SRC, vectors, { recursive: true });
    return fn(root, vectors);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("the validator rejects a source shape with no fill rule", () => {
  withTempArtTree((root, vectors) => {
    const file = join(vectors, "sky-ramp.json");
    const source = JSON.parse(readFileSync(file, "utf8"));
    delete source.shapes[0].fill;
    writeFileSync(file, JSON.stringify(source));
    const r = runNode(VALIDATE, [
      "--src",
      vectors,
      "--palette",
      PALETTE_JSON,
      "--out",
      OUT,
    ]);
    assert.notEqual(r.status, 0);
    assert.match(`${r.stdout}\n${r.stderr}`, /no fill rule/);
  });
});

test("the validator rejects an unreferenced palette token", () => {
  withTempArtTree((root, vectors) => {
    const file = join(vectors, "world-accents.json");
    const source = JSON.parse(readFileSync(file, "utf8"));
    source.shapes = source.shapes.filter((s) => s.fill !== "accent.heal");
    writeFileSync(file, JSON.stringify(source));
    const r = runNode(VALIDATE, [
      "--src",
      vectors,
      "--palette",
      PALETTE_JSON,
      "--out",
      OUT,
    ]);
    assert.notEqual(r.status, 0);
    assert.match(
      `${r.stdout}\n${r.stderr}`,
      /unreferenced palette token: accent\.heal/,
    );
  });
});

test("the validator rejects a missing built asset", () => {
  withTempArtTree((root, vectors) => {
    const out = join(root, "generated");
    cpSync(OUT, out, { recursive: true });
    const victim = join(out, "sky-ramp.js");
    assert.ok(existsSync(victim));
    rmSync(victim);
    const r = runNode(VALIDATE, [
      "--src",
      SRC,
      "--palette",
      PALETTE_JSON,
      "--out",
      out,
    ]);
    assert.notEqual(r.status, 0);
    assert.match(`${r.stdout}\n${r.stderr}`, /missing asset: sky-ramp\.js/);
  });
});

// Criterion 8 — the README documents the pipeline.
test("art/README.md names the source, build, validator, palette and vector rule", () => {
  const readme = readFileSync(README, "utf8");
  assert.ok(readme.includes("node art/tools/build.mjs"), "names the build command");
  assert.ok(
    readme.includes("node art/tools/validate.mjs"),
    "names the validator command",
  );
  assert.ok(readme.includes("art/palette.json"), "names art/palette.json");
  assert.ok(readme.includes("art/src/vectors"), "names where the vector source lives");
  assert.match(readme, /add a new asset/i);
  assert.match(readme, /vector paths/i);
  assert.match(readme, /style-bible §8/i);
});
