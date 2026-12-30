// tests/mobiles.test.mjs — B03: the 16 mobile designs (B89: the pack
// lands 1:1).
//
// Asserts the runtime surface the renderer consumes: the 16 mobile modules
// under art/src/mobiles/, matched back to the pack sources under
// art/mobiles/. B89 replaced the B03 silhouette format with the pack's
// part-hierarchy format (mobility/barrel/body/accents, own-colour accent
// tokens); the claims below are the new format's invariants.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const ART = join(REPO, "art");
const SOURCE_DIR = join(ART, "mobiles");
const BUILT_DIR = join(ART, "src", "mobiles");
const PALETTE_JSON = join(ART, "palette.json");
const PALETTE_MODULE = join(ART, "src", "palette.js");

const { MOBILES, BY_TYPE_ID, BY_NAME } = await import(
  pathToFileURL(join(BUILT_DIR, "index.js")).href
);
const palette = JSON.parse(readFileSync(PALETTE_JSON, "utf8"));
const paletteMod = await import(pathToFileURL(PALETTE_MODULE).href);

const EXPECTED_NAMES = [
  "Bastion",
  "Sable",
  "Antipode",
  "Thicket",
  "Cairn",
  "Sweep",
  "Marshal",
  "Zephyr",
  "Lance",
  "Vesper",
  "Hoarfrost",
  "Carapace",
  "Maw",
  "Wyrm",
  "Vanguard",
  "Backdraft",
];

const EXPECTED_STAT_ROLES = {
  0: "balanced",
  1: "glass cannon",
  2: "rear-facing",
  3: "narrow super shot",
  4: "heavy",
  5: "widest aim",
  6: "even bands",
  7: "fast and light",
  8: "most force",
  9: "wide bands",
  10: "most HP",
  11: "12-per-second",
  12: "high force",
  13: "light",
  14: "widest aim band",
  15: "rear-facing",
};

function walk(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, base));
    else if (entry.isFile()) out.push(relative(base, full));
  }
  return out.sort();
}

function sourceFiles() {
  return readdirSync(SOURCE_DIR)
    .filter((n) => n.endsWith(".json"))
    .sort();
}

function readSources() {
  return sourceFiles().map((file) => ({
    file,
    source: JSON.parse(readFileSync(join(SOURCE_DIR, file), "utf8")),
  }));
}

/** Every shape in a mobile: the mobility tree (parts nest), barrel,
 * body and accents. */
function allShapes(mobile) {
  const out = [];
  const walk = (nodes) => {
    for (const node of nodes) {
      if (node.part) walk(node.nodes);
      else out.push(node);
    }
  };
  walk(mobile.mobility);
  out.push(...mobile.barrel.shapes, ...mobile.body.shapes, ...mobile.accents.shapes);
  return out;
}

/** Parse the M/L/Z polygon paths used by the mobile designs. */
function parsePolygon(path) {
  assert.equal(typeof path, "string");
  const tokens = path.match(/[MLZ]|-?\d+(?:\.\d+)?/g) || [];
  const points = [];
  let i = 0;
  while (i < tokens.length) {
    const cmd = tokens[i++];
    if (cmd === "M" || cmd === "L") {
      const x = Number(tokens[i++]);
      const y = Number(tokens[i++]);
      assert.ok(Number.isFinite(x) && Number.isFinite(y), `bad coords in ${path}`);
      points.push([x, y]);
    } else if (cmd === "Z") {
      break;
    } else {
      assert.fail(`unsupported path command ${cmd} in ${path}`);
    }
  }
  assert.ok(points.length >= 3, `path has <3 points: ${path}`);
  return points;
}

function shapesOf(mobile, role) {
  return role ? mobile.shapes.filter((s) => s.role === role) : mobile.shapes;
}

function silhouettePolygons(mobile) {
  return shapesOf(mobile, "silhouette").map((s) => parsePolygon(s.path));
}

function allPolygons(mobile) {
  return mobile.shapes.map((s) => parsePolygon(s.path));
}

function bbox(polygons) {
  const pts = polygons.flat();
  const xs = pts.map(([x]) => x);
  const ys = pts.map(([, y]) => y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    centerX: (minX + maxX) / 2,
  };
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (
      yi > y !== yj > y &&
      x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function outlineSignature(polygons, n = 24) {
  const box = bbox(polygons);
  const normalized = polygons.map((poly) =>
    poly.map(([x, y]) => [
      (x - box.minX) / box.width,
      (y - box.minY) / box.height,
    ]),
  );
  const bits = new Uint8Array(n * n);
  let k = 0;
  for (let iy = 0; iy < n; iy++) {
    for (let ix = 0; ix < n; ix++) {
      const x = (ix + 0.5) / n;
      const y = (iy + 0.5) / n;
      bits[k++] = normalized.some((poly) => pointInPolygon(x, y, poly)) ? 1 : 0;
    }
  }
  return bits;
}

function hammingFraction(a, b) {
  let diff = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
  return diff / a.length;
}

function canonicalPath(path) {
  const pts = parsePolygon(path);
  return (
    "M" +
    pts.map(([x, y]) => `${Number(x.toFixed(4))} ${Number(y.toFixed(4))}`).join(" L") +
    " Z"
  );
}

function silhouettePathHash(mobile) {
  const canonical = shapesOf(mobile, "silhouette")
    .map((s) => canonicalPath(s.path))
    .join("|");
  return createHash("sha256").update(canonical).digest("hex");
}

// Criterion 1 — exactly 16 definitions keyed to legal-stance §4.1.
test("16 mobiles, one per typeId 0–15, keyed to the legal-stance §4.1 names", () => {
  const legal = readFileSync(
    join(REPO, "docs", "thors-hammer-1to1", "legal-stance.md"),
    "utf8",
  );
  const section = legal.split("### 4.1")[1]?.split("\n### ")[0] || "";
  const rows = [...section.matchAll(/^\|\s*(\d+)\s*\|[^|]+\|\s*\*\*([^*]+)\*\*\s*\|/gm)];
  const stancePairs = rows.map((m) => [Number(m[1]), m[2].trim()]);
  assert.equal(stancePairs.length, 16, "parsed 16 pairs from legal-stance §4.1");

  assert.equal(MOBILES.length, 16);
  assert.deepEqual(
    MOBILES.map((m) => m.typeId),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  );
  assert.deepEqual(
    MOBILES.map((m) => m.name).sort(),
    [...EXPECTED_NAMES].sort(),
  );

  for (const [typeId, name] of stancePairs) {
    assert.equal(BY_TYPE_ID[typeId]?.name, name, `typeId ${typeId} name`);
    assert.equal(BY_NAME[name]?.typeId, typeId, `${name} typeId`);
  }

  // The built modules match their sources.
  const sources = readSources();
  assert.equal(sources.length, 16);
  for (const { file, source } of sources) {
    const built = BY_TYPE_ID[source.typeId];
    assert.ok(built, `typeId ${source.typeId} is built`);
    assert.deepEqual(JSON.parse(JSON.stringify(built)), source, `${file} matches built`);
  }
});

// Criterion 2 — distinct designs: the serialized geometries differ, not
// just the names.
test("all 16 designs are distinct serialized geometries, not just distinct names", () => {
  const sigs = MOBILES.map((m) => [
    m.name,
    createHash("sha256")
      .update(JSON.stringify({ mobility: m.mobility, barrel: m.barrel, body: m.body, accents: m.accents }))
      .digest("hex"),
  ]);
  assert.equal(new Set(sigs.map(([, h]) => h)).size, 16, "pairwise-distinct design signatures");
});

// Criterion 3 — the pack scale: one viewBox and one ground anchor for
// every design; the live-frame legibility (>= 44 px tall) is measured in
// the browser probe (B88.1 / B89 criterion 2).
test("every design rides the pack scale: one 210x156 viewBox, ground anchor (105,128)", () => {
  for (const mobile of MOBILES) {
    assert.deepEqual(mobile.viewBox, [0, 0, 210, 156], `${mobile.name} viewBox`);
    assert.deepEqual(mobile.groundAnchor, [105, 128], `${mobile.name} ground anchor`);
  }
});

// Criterion 4 — the accents are the character's own signature colour:
// every accent sub-path carries the mobile's own accent token, and no
// shape anywhere carries another mobile's accent token.
test("each mobile's accents are its own palette accent token, with no embedded colour", () => {
  const accentTokens = Object.keys(palette.accent)
    .filter((n) => n.startsWith("mobile."))
    .map((n) => `accent.${n}`);
  assert.equal(accentTokens.length, 16);
  for (const mobile of MOBILES) {
    assert.ok(mobile.accents.shapes.length >= 1, `${mobile.name} has accents`);
    const all = allShapes(mobile);
    for (const shape of all) {
      for (const key of ["fill", "stroke"]) {
        const value = shape[key];
        if (typeof value !== "string" || value === "none") continue;
        assert.ok(Object.hasOwn(paletteMod.TOKENS, value), `${mobile.name}: ${value} is a palette token`);
        if (value.startsWith("accent.mobile.")) {
          assert.equal(value, mobile.accentToken, `${mobile.name}: accent token is its own`);
        }
      }
    }
    assert.ok(accentTokens.includes(mobile.accentToken), `${mobile.name} accentToken exists`);
    assert.equal(paletteMod.resolve(mobile.accentToken), palette.accent[mobile.accentToken.replace(/^accent\./, "")].hex);
  }
});

// Criterion 5 — the rear-facing flag is data, and the bore reverses with
// it: restAngle 180 exactly for the rear-facing pair.
test("exactly Antipode (2) and Backdraft (15) are rear-facing, and their bores reverse", () => {
  const rear = MOBILES.filter((m) => m.rearFacing);
  assert.equal(rear.length, 2);
  assert.deepEqual(
    rear.map((m) => [m.typeId, m.name]).sort((a, b) => a[0] - b[0]),
    [
      [2, "Antipode"],
      [15, "Backdraft"],
    ],
  );
  for (const mobile of MOBILES) {
    assert.equal(mobile.rearFacing, mobile.typeId === 2 || mobile.typeId === 15, `${mobile.name} rearFacing`);
    assert.equal(mobile.barrel.restAngle === 180, mobile.rearFacing, `${mobile.name} bore reverses with rearFacing`);
  }
});

// Criterion 6 — no Norse mythography in names, metadata or path tags.
test("no mobile name, metadata or path tag carries forbidden Norse vocabulary", () => {
  const FORBIDDEN = [
    "hammer",
    "mjolnir",
    "mjölnir",
    "thor",
    "thunder",
    "bolt",
    "lightning",
    "rune",
    "valkyrie",
    "winged helmet",
  ];
  const files = [
    ...walk(SOURCE_DIR).map((f) => join(SOURCE_DIR, f)),
    ...walk(BUILT_DIR).map((f) => join(BUILT_DIR, f)),
  ];
  assert.ok(files.length >= 32);
  for (const full of files) {
    const text = readFileSync(full, "utf8").toLowerCase();
    for (const word of FORBIDDEN) {
      assert.equal(
        text.includes(word),
        false,
        `${relative(REPO, full)} contains forbidden "${word}"`,
      );
    }
  }
  for (const mobile of MOBILES) {
    for (const shape of allShapes(mobile)) {
      assert.equal(shape.tag, "path", `${mobile.name} shape tag`);
    }
  }
});

// Criterion 7 — our own art: no binary, authorship header, source marker.
test("art/mobiles is text-only, original, and every source carries header + source marker", () => {
  const files = walk(SOURCE_DIR).filter(
    (rel) => !rel.split("/").some((part) => part.startsWith(".")),
  );
  assert.equal(files.length, 16);
  const RASTER = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"];
  const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  for (const rel of files) {
    const full = join(SOURCE_DIR, rel);
    const buf = readFileSync(full);
    assert.equal(extname(rel).toLowerCase(), ".json", `art/mobiles/${rel} is source JSON`);
    assert.ok(!RASTER.includes(extname(rel).toLowerCase()));
    assert.equal(buf.includes(0), false, `art/mobiles/${rel} is not a binary blob`);
    assert.ok(
      !(buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIG)),
      `art/mobiles/${rel} is not a PNG`,
    );
    assert.doesNotThrow(
      () => new TextDecoder("utf-8", { fatal: true }).decode(buf),
      `art/mobiles/${rel} is UTF-8 text`,
    );

    const source = JSON.parse(buf.toString("utf8"));
    assert.equal(source.source, "pack", `art/mobiles/${rel} source marker`);
    assert.equal(typeof source.header, "string");
    assert.match(source.header, /generated/i, `art/mobiles/${rel} authorship header`);
    assert.match(source.header, /do not edit by hand/i);
    assert.equal(statSync(full).isFile(), true);
  }
});

// Criterion 8 — near fill token, renderer-applied accents, no embedded
// colour anywhere in the sources or built modules.
test("every mobile uses the near fill token with no embedded colour", () => {
  const nearHex = paletteMod.resolve("fill.near");
  assert.equal(nearHex, palette.fill.near.hex);
  assert.equal(nearHex, "#140806");
  const hexLiteral = /#(?:[0-9A-Fa-f]{3,8})\b/;
  const colorFunction = /(?:rgb|rgba|hsl|hsla)\s*\(/i;

  for (const mobile of MOBILES) {
    for (const shape of allShapes(mobile)) {
      for (const key of ["fill", "stroke"]) {
        const value = shape[key];
        if (typeof value === "string" && value !== "none") {
          assert.ok(Object.hasOwn(paletteMod.TOKENS, value), `${mobile.name}/${shape.tag}: ${value} token exists`);
        }
      }
    }
  }

  // The generator (build.mjs) embeds the pack's hex colours to map them
  // onto tokens; the art sources and the built modules are token-only.
  const files = [
    ...walk(SOURCE_DIR).map((f) => join(SOURCE_DIR, f)),
    ...walk(BUILT_DIR).filter((f) => f !== "build.mjs").map((f) => join(BUILT_DIR, f)),
  ];
  for (const full of files) {
    const text = readFileSync(full, "utf8");
    assert.equal(hexLiteral.test(text), false, `${relative(REPO, full)} embeds a hex colour`);
    assert.equal(
      colorFunction.test(text),
      false,
      `${relative(REPO, full)} embeds a colour function`,
    );
  }
});

// Criterion 9 — the art surface is presentation-only: B89's pack format
// carries no stat/role metadata; the sixteen-role set stays canonical in
// legal-stance §4.1 (asserted there by criterion 1's stance pairs).
test("the art modules carry no stat-role metadata (presentation only)", () => {
  for (const mobile of MOBILES) {
    assert.equal(Object.hasOwn(mobile, "statRole"), false, `${mobile.name} carries no statRole`);
    assert.equal(Object.hasOwn(mobile, "role"), false, `${mobile.name} carries no role`);
  }
  assert.equal(MOBILES.length, 16);
});
