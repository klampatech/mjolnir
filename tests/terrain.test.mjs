// tests/terrain.test.mjs
//
// B14 — the terrain grid and crater carving.
//
// Asserts the fixed grid and circular carve, deterministic byte-identical
// carving with an injected seed and no clock/random call, the adaptation row
// in spec.md §9 naming unknowns.md U1, the 8-slots-a-side structure, the four
// position modes plus the small-mode threshold, and seeded placement.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CELL_SIZE,
  DEFAULT_MAP,
  GRID_COLS,
  GRID_ROWS,
  MAPS,
  MAP_BY_ID,
  NORMAL_MODE,
  SLOTS_PER_SIDE,
  SMALL_MODE,
  SPAWN_MODES,
  SPAWN_SLOTS,
  SPAWN_SLOTS_LEFT,
  SPAWN_SLOTS_RIGHT,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  assignSpawnPositions,
  carveCrater,
  createTerrain,
  isSolid,
  serializeTerrain,
  spawnVariantFor,
  surfaceRowAt,
} from "../shared/terrain.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SPEC = join(ROOT, "docs", "thors-hammer-1to1", "spec.md");

// ---------------------------------------------------------------- 1. grid + carve
test("the terrain is a fixed grid and a crater removes the cells within its radius", () => {
  // Fixed exported dimensions.
  assert.equal(CELL_SIZE, 10);
  assert.equal(WORLD_WIDTH, 1280);
  assert.equal(WORLD_HEIGHT, 720);
  assert.equal(GRID_COLS, 128);
  assert.equal(GRID_ROWS, 72);

  const terrain = createTerrain({ surfaceRow: 30 });
  assert.equal(terrain.cols, GRID_COLS);
  assert.equal(terrain.rows, GRID_ROWS);
  assert.equal(terrain.cellSize, CELL_SIZE);
  assert.equal(terrain.heights.length, GRID_COLS);
  assert.equal(surfaceRowAt(terrain, 50), 30);

  // Crater centred on cell (50, 30), radius 2 cells.
  const centre = { col: 50, row: 30 };
  const radius = 2;
  carveCrater(terrain, centre, radius, 12345);

  // The centre cell was removed (no longer solid).
  assert.equal(isSolid(terrain, centre.col, centre.row), false);

  // Every originally solid cell inside the radius is removed, and every
  // originally solid cell beyond the radius is untouched.
  for (let col = 45; col <= 55; col += 1) {
    for (let row = 25; row <= 36; row += 1) {
      const dist = Math.hypot(col - centre.col, row - centre.row);
      const solid = isSolid(terrain, col, row);
      if (dist <= radius) {
        assert.equal(solid, false, `cell (${col},${row}) dist=${dist} should be removed`);
      } else if (row >= 30) {
        assert.equal(solid, true, `cell (${col},${row}) dist=${dist} beyond radius must be solid`);
      }
    }
  }

  // Columns beyond the radius keep their original surface height.
  assert.equal(surfaceRowAt(terrain, centre.col - 3), 30);
  assert.equal(surfaceRowAt(terrain, centre.col + 3), 30);
  // The centre column was lowered to just below the crater bottom.
  assert.equal(surfaceRowAt(terrain, centre.col), 33);
});

// ---------------------------------------------------------------- 2. deterministic carve
test("the carve is deterministic, seed-injected, and contains no clock or random call", () => {
  const impact = { col: 64, row: 32 };
  const make = () => {
    const t = createTerrain({ surfaceRow: 32 });
    carveCrater(t, impact, 3, 987654321);
    return t;
  };
  const a = make();
  const b = make();
  const bytesA = Buffer.from(serializeTerrain(a), "utf8");
  const bytesB = Buffer.from(serializeTerrain(b), "utf8");
  assert.ok(bytesA.equals(bytesB), "same carve twice must be byte-identical");

  // The carve takes the injected seed as its 4th argument and never reads a
  // global random source.
  const withSeed = createTerrain({ surfaceRow: 32 });
  carveCrater(withSeed, impact, 3, 42);
  assert.equal(
    serializeTerrain(withSeed),
    serializeTerrain(a),
    "an injected seed must not use any global state",
  );

  const src = readFileSync(join(ROOT, "shared", "terrain.js"), "utf8");
  assert.ok(!/Math\s*\.\s*random\s*\(/.test(src), "terrain.js must not call Math.random()");
  assert.ok(!/Date\s*\.\s*now\s*\(/.test(src), "terrain.js must not call Date.now()");
  assert.ok(!/\bMath\s*\.\s*random\b/.test(src), "terrain.js must not reference Math.random");
  assert.ok(!/\bDate\s*\.\s*now\b/.test(src), "terrain.js must not reference Date.now");
});

// ---------------------------------------------------------------- 3. spec labelled
test("spec.md §9 carries the carve as an adaptation that names unknowns.md U1", () => {
  const spec = readFileSync(SPEC, "utf8");
  const section = spec.split(/^## 9\. /m)[1].split(/^## 10\. /m)[0];
  assert.ok(section, "spec.md §9 not found");
  const rows = section.split("\n").filter((line) => line.startsWith("|"));
  const adaptationRows = rows
    .map((line) => line.split("|").slice(1, -1).map((c) => c.trim()))
    .filter((cells) => cells.length === 4 && cells[3] === "adaptation");
  assert.ok(adaptationRows.length > 0, "§9 has no adaptation row for the carving algorithm");
  const carveRow = adaptationRows.find((cells) =>
    /carv/i.test(cells[0] + " " + cells[1]),
  );
  assert.ok(carveRow, "§9 adaptation row does not name the carving algorithm");
  assert.match(
    carveRow[0] + " " + carveRow[1],
    /unknowns\.md\s*U1/,
    "the adaptation row must name unknowns.md U1 as what will replace it",
  );
  assert.ok(carveRow[2], "the adaptation row needs a provenance column");
});

// ---------------------------------------------------------------- 4. spawn slots
test("each side has 8 spawn slots carrying x_min, x_max and y, exported by the module", () => {
  assert.equal(SLOTS_PER_SIDE, 8);
  assert.equal(SPAWN_SLOTS.length, 16);
  assert.equal(SPAWN_SLOTS_LEFT.length, 8);
  assert.equal(SPAWN_SLOTS_RIGHT.length, 8);

  for (const [side, slots] of [
    ["left", SPAWN_SLOTS_LEFT],
    ["right", SPAWN_SLOTS_RIGHT],
  ]) {
    assert.equal(slots.length, 8, `${side} side must have 8 slots`);
    for (const slot of slots) {
      assert.equal(slot.side, side);
      assert.ok(Number.isInteger(slot.x_min), "x_min must be an integer");
      assert.ok(Number.isInteger(slot.x_max), "x_max must be an integer");
      assert.ok(slot.x_min <= slot.x_max, `${side} slot ${slot.slotIndex}: x_min > x_max`);
      assert.ok(Number.isFinite(slot.y), `${side} slot ${slot.slotIndex}: y is not finite`);
    }
  }

  // Every map carries the same 8-per-side structure.
  assert.equal(MAPS.length, 11);
  for (const map of MAPS) {
    const left = map.spawn.slots.filter((s) => s.side === "left");
    const right = map.spawn.slots.filter((s) => s.side === "right");
    assert.equal(left.length, 8, `${map.name}: left slots`);
    assert.equal(right.length, 8, `${map.name}: right slots`);
    for (const slot of map.spawn.slots) {
      assert.ok(slot.x_min <= slot.x_max, `${map.name} slot ${slot.slotIndex}`);
      assert.ok(Number.isFinite(slot.y), `${map.name} slot ${slot.slotIndex} y`);
    }
  }
  assert.equal(DEFAULT_MAP.id, "hollow");
});

// ---------------------------------------------------------------- 5. modes + small threshold
test("four position modes, random deterministic by seed, and the small-mode threshold", () => {
  assert.equal(SPAWN_MODES.length, 4);
  assert.equal(new Set(SPAWN_MODES).size, 4);
  assert.ok(SPAWN_MODES.includes("random"));
  assert.deepEqual([...SPAWN_MODES], ["ordered", "reversed", "mirrored", "random"]);

  // Deterministic random mode for the same seed.
  const r1 = assignSpawnPositions("hollow", 4, "random", 20261228);
  const r2 = assignSpawnPositions("hollow", 4, "random", 20261228);
  assert.deepEqual(r1, r2);

  // Small-mode variant below the threshold, normal at or above it.
  assert.deepEqual({ ...SMALL_MODE }, { variant: "compact", belowPlayers: 4 });
  assert.equal(spawnVariantFor(1), SMALL_MODE);
  assert.equal(spawnVariantFor(3), SMALL_MODE);
  assert.equal(spawnVariantFor(4), NORMAL_MODE);
  assert.equal(spawnVariantFor(8), NORMAL_MODE);
  assert.equal(assignSpawnPositions("hollow", 3, "ordered", 1).variant, "compact");
  assert.equal(assignSpawnPositions("hollow", 4, "ordered", 1).variant, "normal");
});

// ---------------------------------------------------------------- 6. seeded placement
test("position assignment is deterministic given a seed; another seed changes random mode", () => {
  const a = assignSpawnPositions("harbour-town", 6, "random", 111);
  const b = assignSpawnPositions("harbour-town", 6, "random", 111);
  assert.deepEqual(a, b);
  assert.equal(a.placements.length, 6);
  assert.ok(a.placements.every((p) => Number.isInteger(p.x)));
  assert.ok(a.placements.every((p) => p.x >= 0 && p.x <= 1280));
  assert.ok(a.placements.every((p) => Number.isFinite(p.y)));

  const other = assignSpawnPositions("harbour-town", 6, "random", 222);
  assert.notDeepEqual(
    other.placements,
    a.placements,
    "a different seed must change the random placement",
  );

  // Deterministic modes are also repeatable and stay within their slot.
  const ordered1 = assignSpawnPositions("hollow", 4, "ordered", 5);
  const ordered2 = assignSpawnPositions("hollow", 4, "ordered", 5);
  assert.deepEqual(ordered1, ordered2);
  for (const placement of ordered1.placements) {
    const sideSlots =
      placement.side === "left" ? SPAWN_SLOTS_LEFT : SPAWN_SLOTS_RIGHT;
    const slot = sideSlots[placement.slotIndex];
    assert.ok(slot, `no slot ${placement.slotIndex} on ${placement.side}`);
    assert.ok(placement.x >= slot.x_min && placement.x <= slot.x_max);
    // B87: the placement carries its slot's y (regenerated with the map's
    // profile), and its ground is checked against the terrain with isSolid,
    // not against the function that generated the height. The placement's
    // y IS the surface row — there is no standing offset (B87.3).
    assert.equal(placement.y, slot.y);
    const col = Math.floor(placement.x / CELL_SIZE);
    const terrain = createTerrain({ heights: [...MAP_BY_ID.hollow.heights] });
    const footRow = Math.floor(placement.y / CELL_SIZE);
    assert.equal(isSolid(terrain, col, footRow), true);
  }
});
