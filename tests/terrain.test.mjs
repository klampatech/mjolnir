// tests/terrain.test.mjs — B04: the terrain and map silhouettes.
//
// Covers criteria 1–9 of queue/b04-the-terrain-and-map-silhouettes.md against
// the runtime surface: the terrain/crater materials, the 11 generated map
// modules, their spawn tables, and the four parallax art layers. Criterion 10
// is MANUAL.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const ART = join(REPO, "art");
const PALETTE_JSON = join(ART, "palette.json");
const TERRAIN_SRC = join(ART, "terrain");
const TERRAIN_OUT = join(ART, "src", "terrain");
const PARALLAX_DIR = join(ART, "src", "parallax");

const palette = JSON.parse(readFileSync(PALETTE_JSON, "utf8"));
const paletteMod = await import(pathToFileURL(join(ART, "src", "palette.js")).href);
const material = await import(
  pathToFileURL(join(TERRAIN_OUT, "material.js")).href
);
const generator = await import(
  pathToFileURL(join(TERRAIN_OUT, "generator.js")).href
);
const mapsMod = await import(
  pathToFileURL(join(TERRAIN_OUT, "maps", "index.js")).href
);
const parallaxMod = await import(
  pathToFileURL(join(PARALLAX_DIR, "index.js")).href
);

function walk(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, base));
    else if (entry.isFile()) out.push(relative(base, full));
  }
  return out.sort();
}

// Criterion 1 — the exact three-part terrain treatment.
test("terrain material declares fill.near, a 1–2 px lit rim and a haze top bounce", () => {
  const m = material.TERRAIN_MATERIAL;
  assert.equal(m.fill, "fill.near");
  assert.equal(paletteMod.resolve(m.fill), palette.fill.near.hex);
  assert.equal(m.rim.side, "lit");
  assert.equal(typeof m.rim.widthPx.min, "number");
  assert.equal(typeof m.rim.widthPx.max, "number");
  assert.ok(m.rim.widthPx.min >= 1 && m.rim.widthPx.max <= 2);
  assert.ok(m.rim.widthPx.min <= m.rim.widthPx.max);
  assert.equal(m.rim.tokens.playerA, "accent.playerA");
  assert.equal(m.rim.tokens.playerB, "accent.playerB");
  assert.equal(paletteMod.resolve(m.rim.tokens.playerA), palette.accent.playerA.hex);
  assert.equal(paletteMod.resolve(m.rim.tokens.playerB), palette.accent.playerB.hex);
  assert.equal(m.topBounce.token, "fill.haze");
  assert.equal(paletteMod.resolve(m.topBounce.token), palette.fill.haze.hex);
  assert.ok(m.topBounce.alpha.min >= 0.12 && m.topBounce.alpha.max <= 0.2);
});

// Criterion 2 — per-player rim colour, fixed and never swapped.
test("terrain rim resolves playerA to #FF4D4D and playerB to #4DA6FF", () => {
  assert.equal(material.terrainRimFor("playerA"), "#FF4D4D");
  assert.equal(material.terrainRimFor("playerB"), "#4DA6FF");
  assert.notEqual(
    material.terrainRimFor("playerA"),
    material.terrainRimFor("playerB"),
  );
  assert.equal(
    paletteMod.resolve(material.TERRAIN_MATERIAL.rim.tokens.playerA),
    "#FF4D4D",
  );
  assert.equal(
    paletteMod.resolve(material.TERRAIN_MATERIAL.rim.tokens.playerB),
    "#4DA6FF",
  );
  assert.throws(() => material.terrainRimFor("playerC"));
});

// Criterion 3 — craters inherit the identical treatment.
test("crater material inherits the terrain fill, rim width and rim resolution", () => {
  const t = material.TERRAIN_MATERIAL;
  const c = material.CRATER_MATERIAL;
  assert.notEqual(c.kind, t.kind);
  assert.equal(c.fill, t.fill);
  assert.deepEqual(c.rim.widthPx, t.rim.widthPx);
  assert.deepEqual(c.rim.tokens, t.rim.tokens);
  assert.equal(c.rim.side, t.rim.side);
  assert.deepEqual(c.topBounce, t.topBounce);
  for (const player of ["playerA", "playerB"]) {
    assert.equal(material.craterRimFor(player), material.terrainRimFor(player));
  }
  assert.equal(material.craterRimFor("playerA"), "#FF4D4D");
  assert.equal(material.craterRimFor("playerB"), "#4DA6FF");
});

// Criterion 4 — layers 0, 1, 2 and 4 only, with exact scroll factors.
test("parallax art has layers 0/1/2/4 with exact scroll factors and no layer 3", () => {
  const layerFiles = readdirSync(PARALLAX_DIR)
    .map((name) => /^layer(\d+)\.js$/.exec(name))
    .filter(Boolean)
    .map((m) => Number(m[1]))
    .sort((a, b) => a - b);
  assert.deepEqual(layerFiles, [0, 1, 2, 4]);
  assert.equal(
    readdirSync(PARALLAX_DIR).some((name) => name === "layer3.js"),
    false,
    "no art module may exist for layer 3 (the playfield)",
  );

  assert.equal(parallaxMod.LAYERS.length, 4);
  const byIndex = Object.fromEntries(parallaxMod.LAYERS.map((l) => [l.index, l]));
  assert.deepEqual(Object.keys(byIndex).map(Number).sort((a, b) => a - b), [0, 1, 2, 4]);
  assert.equal(byIndex[0].scroll, 0.0);
  assert.equal(byIndex[1].scroll, 0.15);
  assert.equal(byIndex[2].scroll, 0.4);
  assert.equal(byIndex[4].scroll, 1.6);
  assert.equal("3" in parallaxMod.LAYER_BY_INDEX, false);
});

// Criterion 5 — layer roles and content match style-bible §4's table.
test("each parallax layer declares its style-bible §4 role and content", () => {
  const expected = {
    0: { role: "sky", content: ["gradient", "sun", "cloud bands"] },
    1: { role: "far", content: ["mountains", "city", "canopy"] },
    2: { role: "mid", content: ["trees", "structures", "distant figures"] },
    4: {
      role: "near",
      content: ["foreground foliage", "vines", "grass", "rain"],
    },
  };
  for (const layer of parallaxMod.LAYERS) {
    const want = expected[layer.index];
    assert.equal(layer.role, want.role);
    assert.deepEqual([...layer.content], want.content);
    assert.ok(Array.isArray(layer.elements) && layer.elements.length > 0);
    for (const element of layer.elements) {
      assert.equal(typeof element.path, "string");
      assert.ok(element.path.length > 0);
      assert.ok(Object.hasOwn(paletteMod.TOKENS, element.fill), element.fill);
      assert.ok(["nonzero", "evenodd"].includes(element.fillRule));
    }
  }
  // Layer 4 is authored as separate occludable elements, not one baked sheet.
  const near = parallaxMod.LAYER_BY_INDEX[4];
  assert.ok(near.elements.length > 1);
  assert.ok(near.elements.every((e) => e.occludable === true));
  assert.equal(near.projectileFadeAlpha, 0.25);
});

// Criterion 6 — the 11 map names are ours; none of the original's appears.
test("the map manifest holds exactly our 11 names, and no original name is under art/", () => {
  const expectedNames = [
    "Hollow",
    "Harbour Town",
    "Serenity",
    "Skyline",
    "Hero's Shore",
    "Deeproot",
    "Wyrmspire",
    "Warmtower",
    "Practice Slope",
    "Starfall",
    "Ironshaft",
  ];
  assert.deepEqual([...mapsMod.MAP_NAMES], expectedNames);
  assert.deepEqual(mapsMod.MAPS.map((m) => m.name), expectedNames);
  assert.deepEqual(Object.keys(mapsMod.MAP_BY_NAME).sort(), [...expectedNames].sort());
  assert.equal(mapsMod.MAPS.length, 11);

  const originalNames = [
    "CAVE",
    "MIRAMO TOWN",
    "NIRVANA",
    "METROPOLIS",
    "SEA OF HERO",
    "ADIUMROOT",
    "DRAGON",
    "COZYTOWER",
    "DUMMY SLOPE",
    "STARDUST",
    "META MINE",
  ];
  for (const rel of walk(ART)) {
    const text = readFileSync(join(ART, rel), "utf8").toLowerCase();
    for (const original of originalNames) {
      assert.equal(
        text.includes(original.toLowerCase()),
        false,
        `art/${rel} contains original map name "${original}"`,
      );
    }
  }
});

// Criterion 7 — every layout is generated from seed + params, byte-for-byte.
test("each map's stored terrain profile is reproduced byte-for-byte from its seed and params", () => {
  assert.equal(mapsMod.MAPS.length, 11);
  const profiles = new Set();
  for (const map of mapsMod.MAPS) {
    assert.equal(Number.isInteger(map.seed), true, `${map.name} seed is an integer`);
    assert.equal(typeof map.params, "object");
    const regenerated = generator.generateTerrain(map.seed, map.params);
    const regeneratedProfile = generator.profileString(regenerated);
    assert.equal(
      regeneratedProfile,
      map.terrainProfile,
      `${map.name} profile does not reproduce byte-for-byte`,
    );
    assert.equal(regenerated.path, map.terrainPath, `${map.name} terrain path`);
    assert.ok(map.terrainProfile.startsWith("[["));
    profiles.add(map.terrainProfile);
  }
  assert.equal(profiles.size, 11, "all 11 generated terrain profiles are distinct");

  // The committed modules are the deterministic output of our sources.
  const sourceFiles = readdirSync(TERRAIN_SRC + "/maps")
    .filter((n) => n.endsWith(".json"))
    .sort();
  assert.equal(sourceFiles.length, 11);
  for (const file of sourceFiles) {
    const src = JSON.parse(readFileSync(join(TERRAIN_SRC, "maps", file), "utf8"));
    const built = mapsMod.MAP_BY_ID[src.id];
    assert.ok(built, `map ${src.id} is built`);
    assert.equal(built.name, src.name);
    assert.equal(built.seed, src.seed);
    assert.deepEqual(built.params, {
      width: src.width,
      height: src.height,
      ...src.params,
    });
  }
});

// Criterion 8 — the spawn-slot structure: 8 per side, 16 per map, 4 modes.
test("every map has 16 spawn slots (8 per side), required fields and four modes", () => {
  for (const map of mapsMod.MAPS) {
    const spawn = map.spawn;
    assert.ok(spawn, `${map.name} spawn table`);
    assert.equal(spawn.slotsPerSide, 8);
    assert.equal(spawn.slots.length, 16, `${map.name} has 16 slots`);
    assert.equal(
      spawn.slots.filter((s) => s.side === "left").length,
      8,
      `${map.name} has 8 left slots`,
    );
    assert.equal(
      spawn.slots.filter((s) => s.side === "right").length,
      8,
      `${map.name} has 8 right slots`,
    );
    for (const slot of spawn.slots) {
      assert.equal(typeof slot.x_min, "number", `${map.name} slot x_min`);
      assert.equal(typeof slot.x_max, "number", `${map.name} slot x_max`);
      assert.equal(typeof slot.y, "number", `${map.name} slot y`);
      assert.ok(slot.x_min < slot.x_max, `${map.name} x_min < x_max`);
      assert.ok(slot.x_min >= 0 && slot.x_max <= map.width);
      assert.ok(slot.y >= 0 && slot.y <= map.height);
    }
    assert.equal(spawn.modes.length, 4);
    assert.equal(new Set(spawn.modes).size, 4);
    assert.ok(spawn.modes.includes("random"), `${map.name} includes random mode`);
    assert.ok(spawn.smallMode, `${map.name} has a small-mode variant`);
    assert.equal(typeof spawn.smallMode.belowPlayers, "number");
    assert.ok(spawn.smallMode.belowPlayers > 0);
    assert.equal(typeof spawn.smallMode.variant, "string");
    assert.ok(spawn.smallMode.variant.length > 0);
  }
});

// Criterion 9 — terrain art is vector text only, no raster or binary.
test("art/terrain and art/src/terrain contain no raster or binary asset", () => {
  const RASTER = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"];
  const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const files = [
    ...walk(TERRAIN_SRC).map((f) => ["art/terrain", join(TERRAIN_SRC, f)]),
    ...walk(TERRAIN_OUT).map((f) => ["art/src/terrain", join(TERRAIN_OUT, f)]),
  ];
  assert.ok(files.length >= 20);
  for (const [label, full] of files) {
    const ext = extname(full).toLowerCase();
    assert.equal(RASTER.includes(ext), false, `${label}/${relative(join(REPO, "art"), full)} is raster`);
    const buf = readFileSync(full);
    assert.equal(buf.includes(0), false, `${label} file contains NUL bytes`);
    assert.ok(
      !(buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIG)),
      `${label} file has a PNG signature`,
    );
    assert.doesNotThrow(
      () => new TextDecoder("utf-8", { fatal: true }).decode(buf),
      `${label} file is UTF-8 text`,
    );
    assert.equal(statSync(full).isFile(), true);
  }
});
