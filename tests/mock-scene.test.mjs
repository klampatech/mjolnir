// tests/mock-scene.test.mjs
//
// The level mock-up IS the design of record, and the game now renders the
// levels with the mock-up's OWN drawing code (client/render/mock-scene.js),
// lifted out of the mock-up verbatim by tools/extract-mock-scene.mjs.
//
// Three claims are pinned here:
//
//   1. The committed runtime IS the mock-up — byte for byte. When the
//      mock-up changes, the extractor says so instead of the game quietly
//      drifting away from the design.
//   2. The runtime carries all eleven levels and all eleven themes, and
//      the map order matches the mock-up's own display order.
//   3. The renderer takes the mock-up's path for a level — the frame says
//      which mock level it is drawing.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

import { createMockRuntime, MOCK_ORDER, MOCK_NAMES } from "../art/src/scenes/mock/runtime.js";
import { mockLevelIndexFor } from "../client/render/mock-scene.js";
import { buildFrame } from "../client/render/canvas2d.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");

test("the committed runtime IS the mock-up", () => {
  // The extractor's own --check mode compares the committed runtime with
  // the mock-up and exits non-zero when they differ.
  let out = "";
  let code = 0;
  try {
    out = execFileSync("node", [resolve(REPO, "tools/extract-mock-scene.mjs"), "--check"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    code = err.status ?? 1;
    out = `${err.stdout ?? ""}${err.stderr ?? ""}`;
  }
  assert.equal(
    code,
    0,
    `the committed runtime does not match the mock-up — run: node tools/extract-mock-scene.mjs\n${out}`,
  );
});

test("the runtime carries every level and theme the mock-up has", () => {
  const runtime = createMockRuntime({ createCanvas: () => null });
  assert.equal(runtime.levels.length, 11, "eleven levels");
  assert.equal(runtime.themes.length, 11, "eleven themes");
  assert.equal(MOCK_NAMES.length, 11, "eleven names");
  for (const name of MOCK_NAMES) assert.equal(typeof name, "string");
  // Every level draws a far, a middle, a live layer and a front frame.
  for (const level of runtime.levels) {
    assert.equal(typeof level.far, "function", "far");
    assert.equal(typeof level.mid, "function", "mid");
    assert.equal(typeof level.live, "function", "live");
    assert.equal(typeof level.front, "function", "front");
    assert.ok(Array.isArray(level.sun) && level.sun.length === 3, "the level's own sun");
  }
});

test("the map order is the mock-up's own display order", () => {
  assert.equal(MOCK_NAMES[0], "Hollow");
  assert.equal(MOCK_NAMES[1], "Harbour Town");
  assert.equal(MOCK_NAMES[10], "Ironshaft");
  // Hollow is the mock-up's second level; the mock-up's ORDER says so.
  assert.equal(MOCK_ORDER[0], 1);
  assert.equal(mockLevelIndexFor(0), 1);
  assert.equal(mockLevelIndexFor(10), 10);
  assert.equal(mockLevelIndexFor(-1), null);
  assert.equal(mockLevelIndexFor(11), null);
});

test("a frame says which mock level it is drawing", () => {
  const state = {
    camera: { x: 0, y: 0 },
    stage: "hollow",
    terrain: { heights: new Array(160).fill(500) },
    mobiles: [],
  };
  const frame = buildFrame(state);
  assert.equal(frame.mockLevelIndex, 1, "Hollow is the mock-up's level 1");
});
