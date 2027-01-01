// tests/icons.test.mjs — B06: the 12 item icons.
//
// Covers criteria 1–9 of queue/b06-the-12-item-icons.md against the runtime
// surface under art/icons/ and art/src/icons/. Criterion 10 is MANUAL.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const ART = join(REPO, "art");
const ICON_SRC = join(ART, "icons");
const ICON_OUT = join(ART, "src", "icons");
const PALETTE_JSON = join(ART, "palette.json");
const ITEMS_JSON = join(REPO, "docs", "thors-hammer-1to1", "tables", "items.json");

const palette = JSON.parse(readFileSync(PALETTE_JSON, "utf8"));
const paletteMod = await import(
  pathToFileURL(join(REPO, "art", "src", "palette.js")).href
);
const iconsMod = await import(
  pathToFileURL(join(ICON_OUT, "index.js")).href
);
const { items: sharedItems } = await import(
  pathToFileURL(join(REPO, "shared", "data.js")).href
);

const EXPECTED_NAMES = [
  "Volley",
  "Displace",
  "Salvo",
  "Toll",
  "Windfall",
  "Surge",
  "Relay",
  "Veer",
  "Empower",
  "Sparkfall",
  "Undertow",
  "Cipher",
];

const EXPECTED_GLYPHS = [
  "duplicate",
  "move",
  "duplicate",
  "damage",
  "energy",
  "energy",
  "move",
  "wind",
  "damage",
  "reload",
  "damage",
  "unknown",
];

function walk(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, base));
    else if (entry.isFile()) out.push(relative(base, full));
  }
  return out.sort();
}

function parsePolygon(path) {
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
      assert.fail(`unsupported path command ${cmd}`);
    }
  }
  assert.ok(points.length >= 3);
  return points;
}

function bbox(icon) {
  const pts = icon.shapes.flatMap((s) => parsePolygon(s.path));
  const xs = pts.map(([x]) => x);
  const ys = pts.map(([, y]) => y);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
}

function canonicalPath(path) {
  const pts = parsePolygon(path);
  return (
    "M" +
    pts.map(([x, y]) => `${Number(x.toFixed(4))} ${Number(y.toFixed(4))}`).join(" L") +
    " Z"
  );
}

function iconHash(icon) {
  const data = icon.shapes.map((s) => canonicalPath(s.path)).join("|");
  return createHash("sha256").update(data).digest("hex");
}

// Criterion 1 — 12 icons in slot order 0–11, names from legal-stance §4.2.
test("12 icons, one per item slot 0–11, named from legal-stance §4.2", () => {
  const legal = readFileSync(
    join(REPO, "docs", "thors-hammer-1to1", "legal-stance.md"),
    "utf8",
  );
  const section = legal.split("### 4.2")[1]?.split("\n### ")[0] || "";
  const rows = [...section.matchAll(/^\|\s*(\d+)\s*\|[^|]+\|\s*\*\*([^*]+)\*\*\s*\|/gm)];
  const stancePairs = rows.map((m) => [Number(m[1]), m[2].trim()]);
  assert.equal(stancePairs.length, 12, "parsed 12 pairs from legal-stance §4.2");

  assert.equal(iconsMod.ICONS.length, 12);
  assert.deepEqual(iconsMod.ICONS.map((i) => i.itemIndex), [
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
  ]);
  assert.deepEqual(iconsMod.ICON_NAMES, EXPECTED_NAMES);
  assert.deepEqual([...iconsMod.ICONS.map((i) => i.name)].sort(), [...EXPECTED_NAMES].sort());
  for (const [itemIndex, name] of stancePairs) {
    assert.equal(iconsMod.BY_ITEM_INDEX[itemIndex]?.name, name);
    assert.equal(iconsMod.BY_NAME[name]?.itemIndex, itemIndex);
  }

  // Built modules match their source JSON.
  const sourceFiles = readdirSync(ICON_SRC).filter((f) => f.endsWith(".json")).sort();
  assert.equal(sourceFiles.length, 12);
  for (const file of sourceFiles) {
    const src = JSON.parse(readFileSync(join(ICON_SRC, file), "utf8"));
    const built = iconsMod.BY_ITEM_INDEX[src.itemIndex];
    assert.ok(built);
    assert.deepEqual(JSON.parse(JSON.stringify(built)), src, `${file} matches built`);
  }
});

// Criterion 2 — original item names appear nowhere in the icon tree.
test("no original item name appears anywhere under art/icons or art/src/icons", () => {
  const originalNames = [
    "Dual",
    "Teleport",
    "Dual+",
    "Blood",
    "Energy up 1",
    "Energy up 2",
    "Team Teleport",
    "Change Wind",
    "Power up",
    "Thunder",
    "Bunge shot",
  ];
  const files = [
    ...walk(ICON_SRC).map((f) => join(ICON_SRC, f)),
    ...walk(ICON_OUT).map((f) => join(ICON_OUT, f)),
  ];
  for (const full of files) {
    const text = readFileSync(full, "utf8").toLowerCase();
    for (const original of originalNames) {
      assert.equal(
        text.includes(original.toLowerCase()),
        false,
        `${relative(REPO, full)} contains original item name "${original}"`,
      );
    }
  }
  for (const icon of iconsMod.ICONS) {
    assert.notEqual(icon.name, "1");
    assert.notEqual(icon.id, "1");
  }
  assert.equal(
    readdirSync(ICON_SRC).some((f) => f === "1.json"),
    false,
    "no icon file named 1.json",
  );
});

// Criterion 3 — vector path data only: no raster extension or binary blob.
test("art/icons and art/src/icons contain no raster or binary blob", () => {
  const RASTER = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"];
  const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const files = [
    ...walk(ICON_SRC).map((f) => join(ICON_SRC, f)),
    ...walk(ICON_OUT).map((f) => join(ICON_OUT, f)),
  ];
  assert.ok(files.length > 12);
  for (const full of files) {
    assert.equal(RASTER.includes(extname(full).toLowerCase()), false, `${full} raster ext`);
    const buf = readFileSync(full);
    assert.equal(buf.includes(0), false, `${relative(REPO, full)} has NUL bytes`);
    assert.ok(
      !(buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIG)),
      `${relative(REPO, full)} has PNG signature`,
    );
    assert.doesNotThrow(
      () => new TextDecoder("utf-8", { fatal: true }).decode(buf),
      `${relative(REPO, full)} is UTF-8 text`,
    );
  }
});

// Criterion 4 — reads at 24 px: bbox within 24×24 with non-trivial extent + slotPx 24.
test("each icon declares slotPx 24 and fits 24×24 with non-trivial extent", () => {
  for (const icon of iconsMod.ICONS) {
    assert.equal(icon.slotPx, 24, `${icon.name} slotPx`);
    assert.deepEqual(icon.viewBox, [0, 0, 24, 24]);
    const box = bbox(icon);
    assert.ok(box.width > 0 && box.height > 0, `${icon.name} non-zero extent`);
    assert.ok(box.width <= 24, `${icon.name} width ${box.width} > 24`);
    assert.ok(box.height <= 24, `${icon.name} height ${box.height} > 24`);
    assert.ok(box.width >= 6, `${icon.name} width ${box.width} too thin`);
    assert.ok(box.height >= 6, `${icon.name} height ${box.height} too thin`);
    assert.ok(box.minX >= 0 && box.maxX <= 24);
    assert.ok(box.minY >= 0 && box.maxY <= 24);
  }
});

// Criterion 5 — all 12 normalised path hashes pairwise different.
test("all 12 icon path hashes are pairwise different", () => {
  const hashes = iconsMod.ICONS.map((icon) => [icon.name, iconHash(icon)]);
  assert.equal(new Set(hashes.map(([, h]) => h)).size, 12);
});

// Criterion 6 — flat value-plane art: palette tokens only, no embedded colour.
test("every icon declares a palette fill token and contains no literal colour", () => {
  const hexLiteral = /#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\b/;
  for (const icon of iconsMod.ICONS) {
    assert.ok(Object.hasOwn(paletteMod.TOKENS, icon.fill), `${icon.name} fill token`);
    for (const shape of icon.shapes) {
      assert.ok(
        Object.hasOwn(paletteMod.TOKENS, shape.fill),
        `${icon.name}/${shape.tag} fill token`,
      );
      assert.equal(shape.fill, icon.fill, `${icon.name} uses its declared flat fill`);
      assert.ok(["nonzero", "evenodd"].includes(shape.fillRule));
    }
  }
  const files = [
    ...walk(ICON_SRC).map((f) => join(ICON_SRC, f)),
    ...walk(ICON_OUT).map((f) => join(ICON_OUT, f)),
  ];
  for (const full of files) {
    const text = readFileSync(full, "utf8");
    assert.equal(hexLiteral.test(text), false, `${relative(REPO, full)} embeds a hex colour`);
    assert.doesNotMatch(text, /\b(?:rgb|rgba|hsl|hsla)\s*\(/, `${relative(REPO, full)} colour fn`);
  }
  // Every fill token resolves through the one palette module.
  for (const icon of iconsMod.ICONS) {
    assert.ok(paletteMod.resolve(icon.fill).startsWith("#"));
  }
});

// Criterion 7 — every icon is bound to its authoritative item row.
test("every icon's item index matches its row in docs/.../items.json", () => {
  const raw = JSON.parse(readFileSync(ITEMS_JSON, "utf8"));
  const sharedByRecord = new Map(sharedItems.map((row) => [row.recordIndex, row]));
  for (const icon of iconsMod.ICONS) {
    const rawRow = raw.items[icon.itemIndex];
    assert.ok(rawRow, `${icon.name} row at slot ${icon.itemIndex}`);
    assert.equal(icon.itemIndex, raw.items.indexOf(rawRow));
    assert.equal(icon.recordIndex, rawRow.recordIndex, `${icon.name} recordIndex`);
    const sharedRow = sharedByRecord.get(icon.recordIndex);
    assert.ok(sharedRow, `${icon.name} shared item row`);
    assert.equal(icon.name, sharedRow.ourName, `${icon.name} matches our item name`);
  }
  assert.equal(new Set(iconsMod.ICONS.map((i) => i.recordIndex)).size, 12);
});

// Criterion 8 — glyph family matches the item effect text.
test("each icon's glyph family matches its item row effect", () => {
  const allowed = new Set(["duplicate", "move", "energy", "damage", "wind", "reload"]);
  const raw = JSON.parse(readFileSync(ITEMS_JSON, "utf8"));
  const keywords = {
    duplicate: /twice|two DIFFERENT weapons/i,
    move: /teleports|Swaps position/i,
    energy: /energy/i,
    wind: /wind/i,
    damage: /damage|power/i,
    reload: /projectile/i,
    unknown: /no effect recorded/i,
  };
  assert.deepEqual(
    iconsMod.ICONS.map((icon) => icon.glyph),
    EXPECTED_GLYPHS,
  );
  for (const icon of iconsMod.ICONS) {
    const row = raw.items[icon.itemIndex];
    if (icon.itemIndex === 11) {
      assert.equal(icon.glyph, "unknown");
    } else {
      assert.ok(allowed.has(icon.glyph), `${icon.name} glyph ${icon.glyph}`);
    }
    assert.match(
      row.effect,
      keywords[icon.glyph],
      `${icon.name} glyph ${icon.glyph} vs effect: ${row.effect}`,
    );
  }
  // Only Cipher may be unknown (its effect was not recovered).
  assert.deepEqual(
    iconsMod.ICONS.filter((i) => i.glyph === "unknown").map((i) => i.itemIndex),
    [11],
  );
});

// Criterion 9 — original art only: source marker, header, no external image.
test("every icon source is marked original and the tree carries no external reference", () => {
  const sourceFiles = readdirSync(ICON_SRC)
    .filter((f) => !f.startsWith(".") && extname(f).toLowerCase() === ".json")
    .sort();
  assert.equal(sourceFiles.length, 12);
  for (const file of sourceFiles) {
    const full = join(ICON_SRC, file);
    assert.equal(extname(file).toLowerCase(), ".json");
    const source = JSON.parse(readFileSync(full, "utf8"));
    assert.equal(source.source, "original", `${file} source marker`);
    assert.equal(typeof source.header, "string");
    assert.match(source.header, /original/i, `${file} header`);
    assert.match(source.header, /not derived from any external image/i, `${file} header`);
    const text = readFileSync(full, "utf8");
    assert.equal(/mjolnir-refs|refs\/|data:image|<\s*svg/i.test(text), false, `${file} external ref`);
  }
  // No "traced" marker or external coordinate provenance anywhere.
  for (const full of [
    ...walk(ICON_SRC).map((f) => join(ICON_SRC, f)),
    ...walk(ICON_OUT).map((f) => join(ICON_OUT, f)),
  ]) {
    const text = readFileSync(full, "utf8");
    assert.equal(/\btraced\b/i.test(text), false, `${relative(REPO, full)} mentions traced art`);
  }
});
