// tests/mobiles.test.mjs — B03: the 16 mobile silhouettes.
//
// Asserts the runtime surface the renderer consumes: the 16 mobile modules
// under art/src/mobiles/, matched back to the original-design sources under
// art/mobiles/. Covers criteria 1–9 of
// queue/b03-the-16-mobile-silhouettes.md; criterion 10 is MANUAL.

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

// Criterion 2 — distinct outline: path hashes and outline signature distance.
test("all 16 silhouettes are distinct outlines, not just distinct names", () => {
  const hashes = MOBILES.map((m) => [m.name, silhouettePathHash(m)]);
  assert.equal(new Set(hashes.map(([, h]) => h)).size, 16, "pairwise-different path hashes");

  const sigs = MOBILES.map((m) => ({
    name: m.name,
    sig: outlineSignature(silhouettePolygons(m)),
  }));
  const THRESHOLD = 0.1;
  for (let i = 0; i < sigs.length; i++) {
    for (let j = i + 1; j < sigs.length; j++) {
      const d = hammingFraction(sigs[i].sig, sigs[j].sig);
      assert.ok(
        d > THRESHOLD,
        `${sigs[i].name} vs ${sigs[j].name} outline distance ${d.toFixed(3)} <= ${THRESHOLD}`,
      );
    }
  }
});

// Criterion 3 — the 40 px read: bounding box fits 64×48 when scaled to 40 tall.
test("every silhouette fits the 40 px read (≤ 64 px wide, ≤ 48 px tall)", () => {
  for (const mobile of MOBILES) {
    const box = bbox(allPolygons(mobile));
    assert.ok(box.height > 0, `${mobile.name} has a non-zero height`);
    const scale = 40 / box.height;
    const scaledWidth = box.width * scale;
    const scaledHeight = box.height * scale;
    assert.ok(
      scaledWidth <= 64,
      `${mobile.name}: scaled width ${scaledWidth.toFixed(1)} > 64`,
    );
    assert.ok(
      scaledHeight <= 48,
      `${mobile.name}: scaled height ${scaledHeight.toFixed(1)} > 48`,
    );
    assert.ok(
      scaledWidth >= 16,
      `${mobile.name}: scaled width ${scaledWidth.toFixed(1)} is a hairline`,
    );
  }
});

// Criterion 4 — exactly one accent-role sub-path, resolving to a palette accent.
test("each mobile has exactly one accent-role sub-path in a palette accent token", () => {
  const accentTokens = Object.keys(palette.accent).map((n) => `accent.${n}`);
  for (const mobile of MOBILES) {
    const accentShapes = shapesOf(mobile, "accent");
    assert.equal(
      accentShapes.length,
      1,
      `${mobile.name}: expected exactly one accent-role sub-path`,
    );
    const [accent] = accentShapes;
    assert.ok(accent.path.length > 0);
    assert.ok(
      accentTokens.includes(accent.fill),
      `${mobile.name}: accent fill ${accent.fill} is a palette accent token`,
    );
    assert.equal(
      paletteMod.resolve(accent.fill),
      palette.accent[accent.fill.split(".")[1]].hex,
    );
    for (const shape of mobile.shapes) {
      assert.ok(
        ["silhouette", "accent"].includes(shape.role),
        `${mobile.name}/${shape.tag}: unexpected role ${shape.role}`,
      );
      assert.ok(["nonzero", "evenodd"].includes(shape.fillRule));
    }
  }
});

// Criterion 5 — rear-facing flag is data, and the bore actually points back.
test("exactly Antipode (2) and Backdraft (15) are rear-facing, and their bores reverse", () => {
  const rear = MOBILES.filter((m) => m.facing === "rear");
  assert.equal(rear.length, 2);
  assert.deepEqual(
    rear.map((m) => [m.typeId, m.name]).sort((a, b) => a[0] - b[0]),
    [
      [2, "Antipode"],
      [15, "Backdraft"],
    ],
  );
  for (const mobile of MOBILES) {
    if (mobile.typeId === 2 || mobile.typeId === 15) continue;
    assert.equal(mobile.facing, "forward", `${mobile.name} facing`);
  }

  for (const mobile of MOBILES) {
    const body = shapesOf(mobile, "silhouette").filter((s) => s.tag === "body");
    const bore = shapesOf(mobile, "silhouette").filter((s) => s.tag === "bore");
    assert.equal(body.length, 1, `${mobile.name}: one body path`);
    assert.equal(bore.length, 1, `${mobile.name}: one bore path`);
    const bodyCenter = bbox([parsePolygon(body[0].path)]).centerX;
    const boreCenter = bbox([parsePolygon(bore[0].path)]).centerX;
    const axis = boreCenter - bodyCenter;
    if (mobile.facing === "rear") {
      assert.ok(
        axis < 0,
        `${mobile.name}: rear-facing bore must point left, axis=${axis}`,
      );
    } else {
      assert.ok(
        axis > 0,
        `${mobile.name}: forward bore must point right, axis=${axis}`,
      );
    }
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
    for (const shape of mobile.shapes) {
      assert.ok(
        !["hammer", "bolt", "winged helmet"].includes(shape.tag.toLowerCase()),
        `${mobile.name} has forbidden tag ${shape.tag}`,
      );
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
    assert.equal(source.source, "original", `art/mobiles/${rel} source marker`);
    assert.equal(typeof source.header, "string");
    assert.match(source.header, /original/i, `art/mobiles/${rel} authorship header`);
    assert.match(source.header, /not derived from any external image/i);
    assert.equal(statSync(full).isFile(), true);
  }
});

// Criterion 8 — near silhouette fill, renderer-applied accent, no embedded colour.
test("every mobile uses the near fill token with no embedded colour", () => {
  const nearHex = paletteMod.resolve("fill.near");
  assert.equal(nearHex, palette.fill.near.hex);
  const hexLiteral = /#(?:[0-9A-Fa-f]{3,8})\b/;
  const colorFunction = /(?:rgb|rgba|hsl|hsla)\s*\(/i;

  for (const mobile of MOBILES) {
    assert.equal(mobile.fill, "fill.near", `${mobile.name} fill token`);
    assert.equal(mobile.accentFillRole, "player", `${mobile.name} accent comes from player`);
    for (const shape of shapesOf(mobile, "silhouette")) {
      assert.equal(shape.fill, "fill.near", `${mobile.name}/${shape.tag} fill`);
    }
    for (const shape of mobile.shapes) {
      assert.ok(Object.hasOwn(paletteMod.TOKENS, shape.fill), `${shape.fill} token exists`);
    }
  }

  const files = [
    ...walk(SOURCE_DIR).map((f) => join(SOURCE_DIR, f)),
    ...walk(BUILT_DIR).map((f) => join(BUILT_DIR, f)),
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

// Criterion 9 — stat-linked metadata roles match legal-stance §4.1.
test("each mobile's statRole is the sixteen-role set from legal-stance §4.1", () => {
  for (const mobile of MOBILES) {
    assert.equal(
      mobile.statRole,
      EXPECTED_STAT_ROLES[mobile.typeId],
      `typeId ${mobile.typeId} (${mobile.name}) role`,
    );
  }
  assert.deepEqual(
    MOBILES.map((m) => m.statRole).sort(),
    Object.values(EXPECTED_STAT_ROLES).sort(),
  );
  assert.equal(MOBILES.length, 16);
});
