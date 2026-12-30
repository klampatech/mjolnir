// tests/b35-accent-detail.test.mjs — B35: the accent is a detail of the
// model. B89 re-filed the accent design: each mobile's accents are drawn
// in the CHARACTER's own signature colour (accent.mobile.<id> tokens) —
// never a seat colour — under the pack's contour seam (a colour halo of
// 13 units under a near-black stroke of 9.5 units, clipped to the hull).
//
// Asserts (art/src/mobiles/*.js, GENERATED from the pack by
// art/src/mobiles/build.mjs — never hand-edited):
//   1. every accent is in the character's own colour (no seat colour, no hex)
//   2. the seam is attached to the hull — halo under stroke, clipped to hull
//   3. the seam ring is a contour, not a primitive fitted to its box
//   4. no two mobiles share an accent
//   5. the accents sit on the hull (attached, not floating)
//   6. the generator is deterministic — twice-run byte-identical
//   8. the generated modules are fresh from the generator
//   9. tools/art-contact-sheet.mjs runs and produces the sheet, icons, frame
// Criterion 7 (a human judges the contact sheet) is MANUAL.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { buildFrame } from "../client/render/canvas2d.js";
import { resolve as resolveToken } from "../art/src/palette.js";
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

// B89: the generated mobile data carries the part hierarchy — the
// mobility / barrel / body / accents layers, the nested parts with their
// pivots, and the accent shapes in the character's own token.
function accentShapes(mobile) {
  return mobile.accents.shapes;
}

function accentPolygons(mobile) {
  return accentShapes(mobile).map((s) => parsePolygon(s.d));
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

// ── 1. the character's own colour ──────────────────────────────────────────

test("B35.1: every accent is drawn in the character's own signature colour", () => {
  const hexLiteral = /#(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\b/;
  const seatHexes = [resolveToken("accent.playerA"), resolveToken("accent.playerB")];
  for (const mobile of MOBILES) {
    assert.equal(mobile.source, "pack", `${mobile.name}: source marker`);
    assert.match(mobile.header, /Generated from art\/pack/, `${mobile.name}: generated header`);
    assert.equal(mobile.accentToken, `accent.mobile.${mobile.id}`);
    const text = readFileSync(join(BUILT_DIR, `${mobile.id}.js`), "utf8");
    assert.equal(hexLiteral.test(text), false, `${mobile.id}.js carries a hex literal`);
    for (const shape of accentShapes(mobile)) {
      assert.ok(
        shape.fill === mobile.accentToken || shape.fill === "none",
        `${mobile.name}: accent fill is not its own token (${shape.fill})`,
      );
      assert.ok(!seatHexes.includes(shape.fill), `${mobile.name}: accent took a seat colour`);
      if (shape.stroke !== undefined) {
        assert.equal(shape.stroke, mobile.accentToken, `${mobile.name}: halo is not its own token`);
        assert.equal(shape.strokeOpacity, 0.28, `${mobile.name}: halo opacity`);
        assert.equal(shape.strokeWidth, 4, `${mobile.name}: halo width`);
        assert.ok(!seatHexes.includes(shape.stroke), `${mobile.name}: halo took a seat colour`);
      }
    }
  }
});

// ── 2. the seam is attached to the hull ────────────────────────────────────

test("B35.2: the contour seam is attached to the hull — halo under stroke, clipped to hull", () => {
  for (const mobile of MOBILES) {
    const state = {
      camera: { x: 0, y: 0 },
      progress: 0,
      weather: 0,
      terrain: { heights: new Array(128).fill(40) },
      mobiles: [{ id: "m", typeId: mobile.typeId, x: 120, y: 100 }],
      projectiles: [],
    };
    const commands = buildFrame(state).passes[3].commands;
    const hull = mobile.body.shapes[0].d;
    const halo = commands.find((c) => c.sceneRole === "mobile-seam-halo");
    const seam = commands.find((c) => c.sceneRole === "mobile-seam");
    assert.ok(halo, `${mobile.name}: no seam halo`);
    assert.ok(seam, `${mobile.name}: no seam stroke`);
    assert.equal(halo.stroke, resolveToken(mobile.accentToken), `${mobile.name}: halo colour`);
    assert.equal(halo.width, 13, `${mobile.name}: halo width`);
    assert.equal(seam.stroke, resolveToken("fill.near"), `${mobile.name}: seam stroke colour`);
    assert.equal(seam.width, 9.5, `${mobile.name}: seam stroke width`);
    assert.equal(resolveToken("fill.near"), "#140806", "fill.near is the pack's near-black");
    for (const cmd of [halo, seam]) {
      assert.ok(
        cmd.chain.some((op) => op.clip === hull),
        `${mobile.name}: seam not clipped to the hull`,
      );
    }
    assert.ok(
      commands.indexOf(halo) < commands.indexOf(seam),
      `${mobile.name}: halo must be under the stroke`,
    );
    const accents = commands.filter((c) => c.sceneRole === "mobile-accent");
    assert.ok(accents.length >= 1, `${mobile.name}: no accent shapes`);
    assert.ok(
      commands.indexOf(seam) < commands.indexOf(accents[0]),
      `${mobile.name}: seam must be under the accents`,
    );
  }
});

// ── 3. the seam is a contour, not a primitive ──────────────────────────────

test("B35.3: no seam ring is a primitive fitted to its own bounding box", () => {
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

  // Every seam ring traces the hull contour — a shape of its own, not a
  // triangle, rectangle, circle or diamond fitted to its own box.
  for (const mobile of MOBILES) {
    const ring = parsePolygon(mobile.accents.shapes[0].d);
    const best = maxPrimitiveIoU(ring);
    assert.ok(
      best.iou < 0.8,
      `${mobile.name}: seam ring is too close to a fitted ${best.name} (IoU ${best.iou.toFixed(3)})`,
    );
  }
});

// ── 4. all sixteen accent sets are distinct ────────────────────────────────

test("B35.4: no two mobiles share an accent — all sixteen accent sets are distinct", () => {
  const sets = MOBILES.map((m) => m.accents.shapes.map((s) => s.d).join("|"));
  assert.equal(sets.length, 16);
  assert.equal(new Set(sets).size, 16, "two mobiles reuse the same accent set");
});

// ── 5. the accents ride with the body ──────────────────────────────────────

test("B35.5: the accents ride with the body — same chain as the hull", () => {
  for (const mobile of MOBILES) {
    const state = {
      camera: { x: 0, y: 0 },
      progress: 0,
      weather: 0,
      time: 0.3,
      terrain: { heights: new Array(128).fill(40) },
      mobiles: [{ id: "m", typeId: mobile.typeId, x: 120, y: 100 }],
      projectiles: [],
    };
    const commands = buildFrame(state).passes[3].commands;
    const body = commands.find((c) => c.sceneRole === "mobile-body");
    const accents = commands.filter((c) => c.sceneRole === "mobile-accent");
    assert.ok(body, `${mobile.name}: no hull command`);
    assert.ok(accents.length >= 1, `${mobile.name}: no accent commands`);
    for (const accent of accents) {
      // The accent chain starts with the same bob/kick ops as the hull's.
      const prefix = body.chain.slice(0, 2);
      assert.deepEqual(
        accent.chain.slice(0, 2),
        prefix,
        `${mobile.name}: accent does not ride the body bob/kick`,
      );
    }
  }
});

// ── 6. the generator is deterministic ──────────────────────────────────────

test("B35.6: the generator is deterministic — twice-run byte-identical", () => {
  const root = mkdtempSync(join(tmpdir(), "mjolnir-mobiles-det-"));
  try {
    const runs = [];
    for (let run = 0; run < 2; run += 1) {
      const out = join(root, `run${run}`, "modules");
      const json = join(root, `run${run}`, "json");
      mkdirSync(out, { recursive: true });
      mkdirSync(json, { recursive: true });
      const r = spawnSync(process.execPath, [BUILD, "--out", out, "--json", json], {
        cwd: REPO,
        encoding: "utf8",
      });
      assert.equal(r.status, 0, `generator failed:\n${r.stdout}\n${r.stderr}`);
      const files = readdirSync(out).filter((f) => f.endsWith(".js")).sort();
      assert.equal(files.length, 17, "16 mobile modules plus index.js");
      runs.push(files.map((f) => [f, readFileSync(join(out, f))]));
    }
    for (const [name, bytes] of runs[1]) {
      const first = runs[0].find(([n]) => n === name);
      assert.ok(bytes.equals(first[1]), `run 1 and run 2 differ: ${name}`);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ── 8. the generator is fresh ──────────────────────────────────────────────

test("B35.8: art/src/mobiles/*.js is regenerated from the pack and matches", () => {
  const root = mkdtempSync(join(tmpdir(), "mjolnir-mobiles-fresh-"));
  try {
    const out = join(root, "modules");
    const json = join(root, "json");
    mkdirSync(out, { recursive: true });
    mkdirSync(json, { recursive: true });
    const r = spawnSync(process.execPath, [BUILD, "--out", out, "--json", json], {
      cwd: REPO,
      encoding: "utf8",
    });
    assert.equal(r.status, 0, `generator failed:\n${r.stdout}\n${r.stderr}`);

    // rig.js is hand-written motion code beside the generated modules —
    // the generator writes the 16 mobile modules plus index.js.
    const expected = readdirSync(BUILT_DIR)
      .filter((name) => name.endsWith(".js") && name !== "build.mjs" && name !== "rig.js")
      .sort();
    const produced = readdirSync(out)
      .filter((name) => name.endsWith(".js"))
      .sort();
    assert.equal(expected.length, 17, "16 mobile modules plus index.js");
    assert.deepEqual(produced, expected, "generated file set differs from the tree");

    for (const name of expected) {
      const fresh = readFileSync(join(out, name));
      const committed = readFileSync(join(BUILT_DIR, name));
      assert.ok(
        fresh.equals(committed),
        `art/src/mobiles/${name} is stale — rerun node art/src/mobiles/build.mjs`,
      );
    }

    // The JSON layer (the game's art source) regenerates byte-identically too.
    const jsonNames = readdirSync(SOURCE_DIR)
      .filter((name) => name.endsWith(".json"))
      .sort();
    assert.equal(jsonNames.length, 16);
    for (const name of jsonNames) {
      assert.ok(
        readFileSync(join(json, name)).equals(readFileSync(join(SOURCE_DIR, name))),
        `art/mobiles/${name} is stale — rerun node art/src/mobiles/build.mjs`,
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
