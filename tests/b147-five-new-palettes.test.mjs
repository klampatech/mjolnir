// tests/b147-five-new-palettes.test.mjs — B147: the five new palettes.
//
// Criteria 1-8: the five palettes are in the pack with level/shadow/sky/sun/
// hills/shadowOffset/wardenBeam; build.mjs regenerates all eleven themes
// byte-identically; shadowOffset is [2.5, -2.5]; hills and wardenBeam are
// the mock-up's own colours (the mock-up's BEAM array wins over its
// wardenBeam: shadow push); the pack stays the source; and the six existing
// generated theme modules are unchanged byte-for-byte (their SHA-256 is the
// pre-B147 value).

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { THEMES, THEME_BY_ID, THEME_BY_NAME, themeFor } from "../art/src/themes/index.js";
import { parseSky, slugify } from "../art/src/themes/build.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const PACK = join(ROOT, "art", "pack", "roster-2026-12-29", "level-themes.json");
const BUILD = join(ROOT, "art", "src", "themes", "build.mjs");
const THEMES_DIR = join(ROOT, "art", "src", "themes");
const MOCKUP_HTML = join(ROOT, "docs", "design", "mockups", "2027-01-01-level-mockups.html");

const NEW_THEMES = [
  {
    level: "Rosewreck shore",
    id: "rosewreck-shore",
    shadow: "#ffc2c8",
    sky: "#3c4a78,#c9708f 55%,#ffc9b0 79%,#2f7d86 80%,#123f4c",
    sun: "#fff0e0",
    hills: "#a8607e",
    shadowOffset: [2.5, -2.5],
    wardenBeam: "#ff7f9a",
  },
  {
    level: "Terracotta noon",
    id: "terracotta-noon",
    shadow: "#ffe9c2",
    sky: "#1f7f8c,#6fc3b8 55%,#f6dfa8 79%,#c77b4a 80%,#7a3f28",
    sun: "#fff6d6",
    hills: "#b9604c",
    shadowOffset: [2.5, -2.5],
    wardenBeam: "#ffb45a",
  },
  {
    level: "Windmill meadow",
    id: "windmill-meadow",
    shadow: "#fff27a",
    sky: "#3f86e0,#8cc8f4 55%,#f3fbd0 79%,#6fae3e 80%,#356b2a",
    sun: "#fffbe0",
    hills: "#79b9a4",
    shadowOffset: [2.5, -2.5],
    wardenBeam: "#fff27a",
  },
  {
    level: "Starfall crater",
    id: "starfall-crater",
    shadow: "#a9b8ff",
    sky: "#03040f,#0d1440 55%,#2d3a7a 79%,#1a1f48 80%,#0a0c22",
    sun: "#dfe6ff",
    hills: "#222b5c",
    shadowOffset: [2.5, -2.5],
    wardenBeam: "#a9b8ff",
  },
  {
    level: "Iron headframe",
    id: "iron-headframe",
    shadow: "#ff8a7a",
    sky: "#232a31,#4d5a64 55%,#a7b2b4 79%,#3d474e 80%,#1d2328",
    sun: "#f2f0e6",
    hills: "#606c74",
    shadowOffset: [2.5, -2.5],
    wardenBeam: "#ff4a3d",
  },
];

const PRE_B147_SHA256 = {
  "sunset-dock.js": "64f2b48a05d624470bdeee901d1e1d2b4c4f9e1e0556057d60159dac5ea9491b",
  "moonlit-jungle.js": "3655e07e02d22c725ed995afb4b2523bd6543a487046ff0e89105755ea803da8",
  "glacier.js": "57810fc5031dead1c10a5b0b9318716d328e7e2b2fd875b1bc837af6e3cf461b",
  "lava-cavern.js": "ea87b1a39ab90830d8a3c91e24a3e21eba4b67a2a7d2127acaee8fc671f08ed5",
  "toxic-swamp.js": "76cdd4f5c6c083cb066410c73d33da7d4a390b0644cfd96c2260718a40fd35f9",
  "neon-dusk.js": "4c20a09a1f26472d94a5bcb68cdf951341a2f464952aa7cd30bc99469797525a",
};

function readPack() {
  return JSON.parse(readFileSync(PACK, "utf8"));
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function generatedThemeFiles(dir) {
  return readdirSync(dir)
    .filter((name) => name !== "build.mjs" && (name.endsWith(".js") || name.endsWith(".mjs")))
    .sort();
}

test("B147.1 the five palettes are in level-themes.json with every field the bead names", () => {
  const pack = readPack();
  assert.equal(pack.length, 11, "the pack carries the six existing + five new themes");
  assert.deepEqual(
    pack.map((entry) => entry.level),
    [
      "Sunset dock", "Moonlit jungle", "Glacier", "Lava cavern", "Toxic swamp",
      "Neon dusk", ...NEW_THEMES.map((t) => t.level),
    ],
    "the five new entries are appended in the mock-up's order",
  );
  for (const expected of NEW_THEMES) {
    const entry = pack.find((e) => e.level === expected.level);
    assert.ok(entry, `${expected.level}: in the pack`);
    assert.deepEqual(
      Object.keys(entry).sort(),
      ["hills", "level", "shadow", "shadowOffset", "sky", "sun", "wardenBeam"],
      `${expected.level}: the named fields`,
    );
    assert.equal(entry.shadow, expected.shadow, `${expected.level}: shadow`);
    assert.equal(entry.sky, expected.sky, `${expected.level}: sky`);
    assert.equal(entry.sun, expected.sun, `${expected.level}: sun`);
    assert.equal(entry.hills, expected.hills, `${expected.level}: hills`);
    assert.equal(entry.wardenBeam, expected.wardenBeam, `${expected.level}: wardenBeam`);
    assert.deepEqual(entry.shadowOffset, expected.shadowOffset, `${expected.level}: shadowOffset`);
  }
});

test("B147.2 build.mjs was run: the five generated modules exist and match the pack", () => {
  assert.equal(THEMES.length, 11, "eleven generated themes");
  for (const expected of NEW_THEMES) {
    const path = join(THEMES_DIR, `${expected.id}.js`);
    assert.ok(existsSync(path), `${expected.id}.js exists`);
    const theme = THEME_BY_ID[expected.id];
    assert.ok(theme, `${expected.id}: in THEME_BY_ID`);
    assert.equal(THEME_BY_NAME[expected.level], theme);
    assert.equal(themeFor(expected.id), theme);
    assert.equal(theme.name, expected.level);
    assert.equal(theme.sun, expected.sun.toLowerCase());
    assert.equal(theme.hills, expected.hills.toLowerCase());
    assert.equal(theme.shadow, expected.shadow.toLowerCase());
    assert.equal(theme.wardenBeam, expected.wardenBeam.toLowerCase());
    assert.deepEqual([...theme.shadowOffset], [2.5, -2.5]);
    assert.deepEqual(theme.sky, parseSky(expected.sky));
    assert.equal(Object.isFrozen(theme), true);
    assert.equal(Object.isFrozen(theme.sunDisc), true);
  }
});

test("B147.3 shadowOffset is [2.5, -2.5] for all five, the mock-up's hard-coded offset", () => {
  const html = readFileSync(MOCKUP_HTML, "utf8");
  assert.match(html, /2\.5,\s*-2\.5|2\.5, -2\.5/, "the mock-up draws the same 2.5/-2.5 offset");
  for (const expected of NEW_THEMES) {
    assert.deepEqual(THEME_BY_ID[expected.id].shadowOffset, [2.5, -2.5], `${expected.id}: offset`);
  }
});

test("B147.4 each hills colour is the mock-up's own ground-band colour (and appears in the mock-up)", () => {
  const html = readFileSync(MOCKUP_HTML, "utf8");
  const expected = {
    "rosewreck-shore": "#a8607e",
    "terracotta-noon": "#b9604c",
    "windmill-meadow": "#79b9a4",
    "starfall-crater": "#222b5c",
    "iron-headframe": "#606c74",
  };
  for (const [id, hex] of Object.entries(expected)) {
    assert.equal(THEME_BY_ID[id].hills, hex, `${id}: hills colour`);
    assert.ok(html.includes(hex), `${id}: ${hex} is a colour the mock-up paints`);
  }
});

test("B147.5 each wardenBeam is the mock-up's BEAM colour, not its shadow push", () => {
  const html = readFileSync(MOCKUP_HTML, "utf8");
  const base = html.match(/const BEAM=\s*\[([^\]]+)\]/);
  const pushed = html.match(/BEAM\.push\(([^)]+)\)/);
  assert.ok(base && pushed, "the mock-up's BEAM array and push are readable");
  const beams = [
    ...[...base[1].matchAll(/'(#[0-9a-f]{6})'/g)].map((m) => m[1]),
    ...[...pushed[1].matchAll(/'(#[0-9a-f]{6})'/g)].map((m) => m[1]),
  ];
  assert.equal(beams.length, 11, "the mock-up carries eleven BEAM colours");
  const expected = ["#ff7f9a", "#ffb45a", "#fff27a", "#a9b8ff", "#ff4a3d"];
  assert.deepEqual(beams.slice(6), expected, "the mock-up's five new BEAM colours");
  NEW_THEMES.forEach((theme, i) => {
    assert.equal(theme.wardenBeam, beams[6 + i], `${theme.id}: spec beam matches BEAM`);
    assert.equal(THEME_BY_ID[theme.id].wardenBeam, beams[6 + i], `${theme.id}: generated wardenBeam`);
  });
  // The mock-up pushes wardenBeam=shadow for the new palettes; where the
  // two disagree (rosewreck, terracotta, iron) BEAM wins.
  for (const id of ["rosewreck-shore", "terracotta-noon", "iron-headframe"]) {
    assert.notEqual(THEME_BY_ID[id].wardenBeam, THEME_BY_ID[id].shadow, `${id}: BEAM wins over shadow`);
  }
});

test("B147.6 the pack is still the source: a fresh build regenerates every module byte-identically", () => {
  const tmp = mkdtempSync(join(tmpdir(), "b147-themes-"));
  try {
    const outA = join(tmp, "a");
    const outB = join(tmp, "b");
    for (const out of [outA, outB]) {
      const res = spawnSync(process.execPath, [BUILD, "--src", PACK, "--out", out], {
        cwd: ROOT,
        encoding: "utf8",
        timeout: 15000,
      });
      assert.equal(res.status, 0, `generator succeeded: ${res.stderr}`);
    }
    const names = generatedThemeFiles(outA);
    assert.equal(names.length, 12, "eleven theme modules + index.js");
    assert.deepEqual(names, generatedThemeFiles(outB));
    assert.deepEqual(names, generatedThemeFiles(THEMES_DIR), "no stray hand-written module");
    for (const name of names) {
      const a = readFileSync(join(outA, name));
      const b = readFileSync(join(outB, name));
      assert.equal(sha256(a), sha256(b), `${name}: twice-run byte-identical`);
      const committed = readFileSync(join(THEMES_DIR, name));
      assert.equal(sha256(committed), sha256(a), `${name} is stale — rerun node art/src/themes/build.mjs`);
    }
    // Changing the pack changes the generated module for a new theme too.
    const pack = readPack();
    const idx = pack.findIndex((e) => e.level === "Iron headframe");
    pack[idx] = { ...pack[idx], hills: "#123456" };
    const src = join(tmp, "mutated.json");
    const out = join(tmp, "mutated-out");
    writeFileSync(src, JSON.stringify(pack), "utf8");
    const res = spawnSync(process.execPath, [BUILD, "--src", src, "--out", out], {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 15000,
    });
    assert.equal(res.status, 0, res.stderr);
    const module = readFileSync(join(out, "iron-headframe.js"), "utf8");
    assert.match(module, /hills: "#123456"/, "a changed pack hills colour regenerates the module");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("B147.7 the six existing generated themes are unchanged byte-for-byte before and after", () => {
  for (const [file, expectedSha] of Object.entries(PRE_B147_SHA256)) {
    const bytes = readFileSync(join(THEMES_DIR, file));
    assert.equal(sha256(bytes), expectedSha, `${file}: unchanged from its pre-B147 generated bytes`);
  }
});

test("B147.8 the theme-count expectations are eleven: pack, generated modules and THEMES carry eleven", () => {
  assert.equal(readPack().length, 11, "pack has eleven");
  assert.equal(THEMES.length, 11, "THEMES has eleven");
  assert.equal(
    readdirSync(THEMES_DIR).filter((n) => n.endsWith(".js") && n !== "build.mjs").length,
    12,
    "eleven theme modules + index.js",
  );
  assert.deepEqual(
    THEMES.map((t) => t.id),
    [
      "sunset-dock", "moonlit-jungle", "glacier", "lava-cavern", "toxic-swamp",
      "neon-dusk", ...NEW_THEMES.map((t) => slugify(t.level)),
    ],
  );
});
