// tests/b35-accent-detail.test.mjs — B35: the accent is a detail of the model.
//
// Asserts the geometry of the sixteen accent paths the renderer consumes
// (art/src/mobiles/*.js, built from art/mobiles/*.json):
//   1. one connected form
//   2. attached to the model
//   3. not a primitive fitted to its own bounding box
//   4. no two mobiles share an accent
//   5. the accent changes the silhouette's bounding box
//   6. the sixteen accents vary in bounding-box proportion
//   8. the generated modules are fresh from the sources
//   9. tools/art-contact-sheet.mjs runs and produces the sheet, icons, frame
// Criterion 7 (a human judges the contact sheet) is MANUAL.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const SOURCE_DIR = join(REPO, "art", "mobiles");
const BUILT_DIR = join(REPO, "art", "src", "mobiles");
const BUILD = join(BUILT_DIR, "build.mjs");
const CONTACT_SHEET = join(REPO, "tools", "art-contact-sheet.mjs");

const { MOBILES } = await import(pathToFileURL(join(BUILT_DIR, "index.js")).href);

/** Parse the M/L/Z polygon paths used by the mobile designs. */
function parsePolygon(path) {
  const tokens = path.match(/[MLZ]|-?\d+(?:\.\d+)?/g) || [];
  const points = [];
  let i = 0;
  let moves = 0;
  let closes = 0;
  while (i < tokens.length) {
    const cmd = tokens[i++];
    if (cmd === "M" || cmd === "L") {
      if (cmd === "M") moves += 1;
      const x = Number(tokens[i++]);
      const y = Number(tokens[i++]);
      assert.ok(Number.isFinite(x) && Number.isFinite(y), `bad coords in ${path}`);
      points.push([x, y]);
    } else if (cmd === "Z") {
      closes += 1;
      break;
    } else {
      assert.fail(`unsupported path command ${cmd} in ${path}`);
    }
  }
  assert.ok(points.length >= 3, `path has <3 points: ${path}`);
  points.moves = moves;
  points.closes = closes;
  return points;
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
  };
}

function shapesOf(mobile, role) {
  return mobile.shapes.filter((s) => s.role === role);
}

function accentPolygons(mobile) {
  return shapesOf(mobile, "accent").map((s) => parsePolygon(s.path));
}

function silhouettePolygons(mobile) {
  return shapesOf(mobile, "silhouette").map((s) => parsePolygon(s.path));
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

function segmentsIntersect(a, b, c, d) {
  const cross = (p, q, r) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
      ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }
  const onSegment = (p, q, r) =>
    Math.abs(cross(p, q, r)) < 1e-9 &&
    r[0] >= Math.min(p[0], q[0]) - 1e-9 &&
    r[0] <= Math.max(p[0], q[0]) + 1e-9 &&
    r[1] >= Math.min(p[1], q[1]) - 1e-9 &&
    r[1] <= Math.max(p[1], q[1]) + 1e-9;
  return (
    onSegment(a, b, c) || onSegment(a, b, d) ||
    onSegment(c, d, a) || onSegment(c, d, b)
  );
}

function polygonsIntersect(a, b) {
  if (a.some(([x, y]) => pointInPolygon(x, y, b))) return true;
  if (b.some(([x, y]) => pointInPolygon(x, y, a))) return true;
  for (let i = 0; i < a.length; i += 1) {
    const a1 = a[i];
    const a2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j += 1) {
      const b1 = b[j];
      const b2 = b[(j + 1) % b.length];
      if (segmentsIntersect(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

function bboxesIntersect(a, b) {
  return (
    Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) > 0 &&
    Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY) > 0
  );
}

function canonicalPath(poly) {
  return (
    "M" +
    poly.map(([x, y]) => `${Number(x.toFixed(4))} ${Number(y.toFixed(4))}`).join(" L") +
    " Z"
  );
}

/**
 * The largest raster IoU between `poly` and any primitive template fitted
 * to poly's own bounding box: rectangle, diamond, ellipse/circle, and eight
 * triangles (four full-side/base triangles and four corner half-boxes).
 * A pure primitive scores ~1.0; a detail of a model scores well below.
 */
function maxPrimitiveIoU(poly, N = 40) {
  const b = bbox([poly]);
  const templates = {
    rectangle: () => true,
    diamond: (x, y) =>
      Math.abs((x - b.minX) / b.width - 0.5) +
        Math.abs((y - b.minY) / b.height - 0.5) <=
      0.5,
    circle: (x, y) =>
      ((x - (b.minX + b.maxX) / 2) / (b.width / 2)) ** 2 +
        ((y - (b.minY + b.maxY) / 2) / (b.height / 2)) ** 2 <=
      1,
    triangleTop: (x, y) =>
      pointInPolygon(x, y, [
        [b.minX, b.minY],
        [b.maxX, b.minY],
        [(b.minX + b.maxX) / 2, b.maxY],
      ]),
    triangleBottom: (x, y) =>
      pointInPolygon(x, y, [
        [b.minX, b.maxY],
        [b.maxX, b.maxY],
        [(b.minX + b.maxX) / 2, b.minY],
      ]),
    triangleLeft: (x, y) =>
      pointInPolygon(x, y, [
        [b.minX, b.minY],
        [b.minX, b.maxY],
        [b.maxX, (b.minY + b.maxY) / 2],
      ]),
    triangleRight: (x, y) =>
      pointInPolygon(x, y, [
        [b.maxX, b.minY],
        [b.maxX, b.maxY],
        [b.minX, (b.minY + b.maxY) / 2],
      ]),
    triangleTopLeft: (x, y) =>
      pointInPolygon(x, y, [
        [b.minX, b.minY],
        [b.maxX, b.minY],
        [b.minX, b.maxY],
      ]),
    triangleTopRight: (x, y) =>
      pointInPolygon(x, y, [
        [b.minX, b.minY],
        [b.maxX, b.minY],
        [b.maxX, b.maxY],
      ]),
    triangleBottomLeft: (x, y) =>
      pointInPolygon(x, y, [
        [b.minX, b.minY],
        [b.minX, b.maxY],
        [b.maxX, b.maxY],
      ]),
    triangleBottomRight: (x, y) =>
      pointInPolygon(x, y, [
        [b.maxX, b.minY],
        [b.maxX, b.maxY],
        [b.minX, b.maxY],
      ]),
  };

  let best = { name: "", iou: 0 };
  for (const [name, template] of Object.entries(templates)) {
    let inAccent = 0;
    let inTemplate = 0;
    let inBoth = 0;
    for (let iy = 0; iy < N; iy += 1) {
      for (let ix = 0; ix < N; ix += 1) {
        const x = b.minX + ((ix + 0.5) / N) * b.width;
        const y = b.minY + ((iy + 0.5) / N) * b.height;
        const a = pointInPolygon(x, y, poly);
        const t = template(x, y);
        if (a && t) inBoth += 1;
        if (a) inAccent += 1;
        if (t) inTemplate += 1;
      }
    }
    const iou = inBoth / (inAccent + inTemplate - inBoth);
    if (iou > best.iou) best = { name, iou };
  }
  return best;
}

// ── 1. one connected form ──────────────────────────────────────────────────

test("B35.1: every accent is ONE connected form — one closed path, or overlapping paths", () => {
  for (const mobile of MOBILES) {
    const accents = accentPolygons(mobile);
    assert.ok(accents.length >= 1, `${mobile.name}: no accent path`);
    for (const poly of accents) {
      assert.equal(poly.moves, 1, `${mobile.name}: accent must be one sub-path`);
      assert.equal(poly.closes, 1, `${mobile.name}: accent path must close`);
    }
    if (accents.length > 1) {
      // Several paths are allowed only when their bounds overlap into one
      // connected form (a graph of bbox overlaps must be connected).
      const boxes = accents.map((p) => bbox([p]));
      const seen = new Set([0]);
      const queue = [0];
      while (queue.length) {
        const i = queue.pop();
        for (let j = 0; j < boxes.length; j += 1) {
          if (!seen.has(j) && bboxesIntersect(boxes[i], boxes[j])) {
            seen.add(j);
            queue.push(j);
          }
        }
      }
      assert.equal(
        seen.size,
        accents.length,
        `${mobile.name}: accent paths are disconnected`,
      );
    }
  }
});

// ── 2. attached to the model ───────────────────────────────────────────────

test("B35.2: every accent is ATTACHED — bounds intersect the silhouette and the form overlaps it", () => {
  for (const mobile of MOBILES) {
    const accents = accentPolygons(mobile);
    const silhouette = silhouettePolygons(mobile);
    const accentBox = bbox(accents);
    const silhouetteBox = bbox(silhouette);
    assert.ok(
      bboxesIntersect(accentBox, silhouetteBox),
      `${mobile.name}: accent bounds do not intersect the silhouette bounds`,
    );
    assert.ok(
      accents.some((accent) =>
        silhouette.some((shape) => polygonsIntersect(accent, shape)),
      ),
      `${mobile.name}: accent is a floating badge, not attached to a silhouette path`,
    );
  }
});

// ── 3. not a primitive ─────────────────────────────────────────────────────

test("B35.3: no accent is a primitive fitted to its own bounding box", () => {
  // The detector must catch real primitives, or it proves nothing.
  const synthetic = {
    triangle: [[0, 0], [10, 0], [5, 10]],
    rectangle: [[0, 0], [10, 0], [10, 10], [0, 10]],
    diamond: [[5, 0], [10, 5], [5, 10], [0, 5]],
    circle: Array.from({ length: 40 }, (_, i) => [
      5 + 5 * Math.cos((i / 40) * Math.PI * 2),
      5 + 5 * Math.sin((i / 40) * Math.PI * 2),
    ]),
  };
  for (const [name, poly] of Object.entries(synthetic)) {
    const best = maxPrimitiveIoU(poly);
    assert.ok(
      best.iou > 0.9,
      `primitive sanity check: ${name} only scored ${best.iou.toFixed(3)} against ${best.name}`,
    );
  }

  // Every real accent is a shape of its own, not a triangle, rectangle,
  // circle or diamond fitted to its own box.
  for (const mobile of MOBILES) {
    const accent = accentPolygons(mobile)[0];
    const best = maxPrimitiveIoU(accent);
    assert.ok(
      best.iou < 0.8,
      `${mobile.name}: accent is too close to a fitted ${best.name} (IoU ${best.iou.toFixed(3)})`,
    );
  }
});

// ── 4. all sixteen accents are distinct ────────────────────────────────────

test("B35.4: no two mobiles share an accent — all sixteen accent paths are distinct", () => {
  const paths = MOBILES.map((m) => canonicalPath(accentPolygons(m)[0]));
  assert.equal(paths.length, 16);
  assert.equal(new Set(paths).size, 16, "two mobiles reuse the same accent path");
});

// ── 5. the accent changes the silhouette ───────────────────────────────────

test("B35.5: every accent CHANGES the silhouette — the union's bounding box is larger", () => {
  for (const mobile of MOBILES) {
    const accent = accentPolygons(mobile);
    const silhouette = silhouettePolygons(mobile);
    const silhouetteBox = bbox(silhouette);
    const unionBox = bbox([...silhouette, ...accent]);
    assert.ok(
      unionBox.width >= silhouetteBox.width &&
        unionBox.height >= silhouetteBox.height,
      `${mobile.name}: union box shrank relative to the body`,
    );
    assert.ok(
      unionBox.width > silhouetteBox.width ||
        unionBox.height > silhouetteBox.height,
      `${mobile.name}: accent hides inside the silhouette's bounds`,
    );
    assert.ok(
      unionBox.width * unionBox.height >
        silhouetteBox.width * silhouetteBox.height,
      `${mobile.name}: union area is not larger than the body's`,
    );
  }
});

// ── 6. the accents vary in form ────────────────────────────────────────────

test("B35.6: the sixteen accents have distinct bounding-box proportions", () => {
  const aspects = MOBILES.map((mobile) => {
    const box = bbox(accentPolygons(mobile));
    return {
      name: mobile.name,
      aspect: box.width / box.height,
    };
  }).sort((a, b) => a.aspect - b.aspect);

  for (let i = 0; i < aspects.length; i += 1) {
    for (let j = i + 1; j < aspects.length; j += 1) {
      const gap = Math.abs(aspects[j].aspect - aspects[i].aspect);
      assert.ok(
        gap >= 0.04,
        `${aspects[i].name} (${aspects[i].aspect.toFixed(3)}) and ` +
          `${aspects[j].name} (${aspects[j].aspect.toFixed(3)}) ` +
          `share nearly the same bbox proportion (gap ${gap.toFixed(3)})`,
      );
    }
  }
});

// ── 8. the generator is fresh ──────────────────────────────────────────────

test("B35.8: art/src/mobiles/*.js is regenerated from art/mobiles/*.json and matches", () => {
  const root = mkdtempSync(join(tmpdir(), "mjolnir-mobiles-fresh-"));
  try {
    const srcDir = join(root, "art", "mobiles");
    const buildDir = join(root, "art", "src", "mobiles");
    mkdirSync(srcDir, { recursive: true });
    mkdirSync(buildDir, { recursive: true });
    cpSync(SOURCE_DIR, srcDir, { recursive: true });
    copyFileSync(BUILD, join(buildDir, "build.mjs"));

    const r = spawnSync(process.execPath, [join(buildDir, "build.mjs")], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(r.status, 0, `generator failed:\n${r.stdout}\n${r.stderr}`);

    const expected = readdirSync(BUILT_DIR)
      .filter((name) => name.endsWith(".js") && name !== "build.mjs")
      .sort();
    const produced = readdirSync(buildDir)
      .filter((name) => name.endsWith(".js") && name !== "build.mjs")
      .sort();
    assert.equal(expected.length, 17, "16 mobile modules plus index.js");
    assert.deepEqual(produced, expected, "generated file set differs from the tree");

    for (const name of expected) {
      const fresh = readFileSync(join(buildDir, name));
      const committed = readFileSync(join(BUILT_DIR, name));
      assert.ok(
        fresh.equals(committed),
        `art/src/mobiles/${name} is stale — rerun node art/src/mobiles/build.mjs`,
      );
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ── 9. the contact sheet tool runs ─────────────────────────────────────────

function pngSize(path) {
  const buf = readFileSync(path);
  assert.ok(
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    `${path} is not a PNG`,
  );
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bytes: buf.length,
  };
}

test("B35.9: tools/art-contact-sheet.mjs produces the sheet, the icons and a renderer frame", () => {
  const outDir = mkdtempSync(join(tmpdir(), "mjolnir-contact-sheet-test-"));
  try {
    const r = spawnSync(process.execPath, [CONTACT_SHEET, "--out", outDir], {
      cwd: REPO,
      encoding: "utf8",
      timeout: 60000,
    });
    assert.equal(r.status, 0, `contact sheet failed:\n${r.stdout}\n${r.stderr}`);
    const report = JSON.parse(r.stdout.trim().split("\n")[0]);
    assert.equal(report.ok, true);

    const files = {
      "mobiles.png": { width: 1280, height: 1020 },
      "icons.png": { width: 960, height: 600 },
      "frame.png": { width: 1280, height: 720 },
    };
    for (const [name, expected] of Object.entries(files)) {
      const path = join(outDir, name);
      assert.ok(existsSync(path) && statSync(path).isFile(), `${name} was not written`);
      const size = pngSize(path);
      assert.equal(size.width, expected.width, `${name} width`);
      assert.equal(size.height, expected.height, `${name} height`);
      assert.ok(size.bytes > 5000, `${name} looks empty (${size.bytes} bytes)`);
      assert.ok(report.files[name].inkPixels > 0, `${name} rendered blank`);
    }
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});
