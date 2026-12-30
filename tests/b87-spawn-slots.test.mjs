// tests/b87-spawn-slots.test.mjs — B87: the spawn slot table's y is stale.
//
// Criterion 1: the spawn slot table's y is regenerated with the map's profile,
//   so a placement's y equals its slot's y for every map, every mode and every
//   player count.
// Criterion 2: a mobile's anchor is ON the ground: the cell it stands in, or
//   the cell its feet rest on, is solid terrain — measured with isSolid, never
//   with surfaceYAtColumn (the function that generated the value).
// Criterion 3: MOBILE_GROUND_OFFSET is removed and the placement's y IS the
//   surface row, so the renderer's pack ground anchor (bottom of the treads)
//   lands the feet on the surface (observed through the renderer's own frame
//   command anchor transform, not a source text match).
// Criterion 4: the conformance matrix's §9 row 7 reports ZERO violations for
//   all eleven maps.
// Criterion 5: the checks are against the TERRAIN (isSolid), not against the
//   generator (surfaceYAtColumn).

import { test } from "node:test";
import assert from "node:assert/strict";

import * as TerrainModule from "../shared/terrain.js";
import {
  CELL_SIZE,
  MAPS,
  SPAWN_MODES,
  assignSpawnPositions,
  createTerrainForMap,
  isSolid,
} from "../shared/terrain.js";
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import {
  MOBILE_RENDER_SCALE,
  buildFrame,
} from "../client/render/canvas2d.js";
import { buildMatrix } from "../scripts/conformance-report.mjs";

const PLAYER_COUNTS = [1, 2, 3, 4, 5, 6, 7, 8];

function slotOf(map, placement) {
  return map.spawn.slots.find(
    (slot) => slot.side === placement.side && slot.slotIndex === placement.slotIndex,
  );
}

// ── 1. placement.y is the slot's y, for every map / mode / player count ────

test("B87.1 every placement carries its slot's y for every map, mode and player count", () => {
  const seen = new Map();
  for (const map of MAPS) {
    for (const mode of SPAWN_MODES) {
      for (const playerCount of PLAYER_COUNTS) {
        const { placements } = assignSpawnPositions(map.id, playerCount, mode, 1234);
        assert.equal(placements.length, playerCount);
        for (const placement of placements) {
          const slot = slotOf(map, placement);
          assert.ok(slot, `${map.id} ${mode} ${playerCount}: slot exists`);
          assert.equal(
            placement.y,
            slot.y,
            `${map.id} ${mode} ${playerCount}: placement ${placement.playerIndex} carries its slot's y`,
          );
          assert.ok(
            placement.x >= slot.x_min && placement.x <= slot.x_max,
            `${map.id} ${mode}: placement stays inside the slot's x range`,
          );
          const key = `${map.id}:${placement.side}:${placement.slotIndex}`;
          if (seen.has(key)) {
            assert.equal(
              seen.get(key),
              placement.y,
              `${key}: the same slot's y is the same in every mode and player count`,
            );
          } else {
            seen.set(key, placement.y);
          }
        }
      }
    }
  }
});

// ── 2. the slot y is regenerated with the map's profile, checked on terrain ─

test("B87.1/2/5 every slot's y stands on solid terrain across its whole x range, measured with isSolid", () => {
  for (const map of MAPS) {
    const terrain = createTerrainForMap(map.id);
    for (const slot of map.spawn.slots) {
      const firstCol = Math.floor(slot.x_min / CELL_SIZE);
      const lastCol = Math.floor(slot.x_max / CELL_SIZE);
      let maxHeightRow = -Infinity;
      for (let col = firstCol; col <= lastCol; col += 1) {
        maxHeightRow = Math.max(maxHeightRow, terrain.heights[col]);
      }
      const footRow = Math.floor(slot.y / CELL_SIZE);
      assert.equal(
        footRow,
        maxHeightRow,
        `${map.id} ${slot.side} ${slot.slotIndex}: the slot's y is the surface at its lowest ground`,
      );
      assert.equal(
        slot.y,
        maxHeightRow * CELL_SIZE,
        `${map.id} ${slot.side} ${slot.slotIndex}: the slot's y sits on the surface row boundary`,
      );
      for (let col = firstCol; col <= lastCol; col += 1) {
        assert.equal(
          isSolid(terrain, col, footRow),
          true,
          `${map.id} ${slot.side} ${slot.slotIndex}: feet cell is solid at column ${col}`,
        );
        // The surface at this column is no lower than the slot's foot row,
        // which is exactly what makes the feet solid at every reachable x.
        assert.ok(
          terrain.heights[col] <= footRow,
          `${map.id} ${slot.side} ${slot.slotIndex}: column ${col} is not below the feet`,
        );
      }
    }
  }
});

// ── 2 (placements). every placement stands on solid ground via isSolid ─────

test("B87.2 every placement's anchor is on the ground — the feet cell is solid terrain", () => {
  for (const map of MAPS) {
    const terrain = createTerrainForMap(map.id);
    for (const mode of SPAWN_MODES) {
      for (const playerCount of PLAYER_COUNTS) {
        const { placements } = assignSpawnPositions(map.id, playerCount, mode, 42);
        for (const placement of placements) {
          const col = Math.floor(placement.x / CELL_SIZE);
          const anchorRow = Math.floor(placement.y / CELL_SIZE);
          const footRow = Math.floor(placement.y / CELL_SIZE);
          assert.equal(
            isSolid(terrain, col, footRow) || isSolid(terrain, col, anchorRow),
            true,
            `${map.id} ${mode} ${playerCount}: the mobile stands on solid ground`,
          );
          assert.equal(
            isSolid(terrain, col, footRow),
            true,
            `${map.id} ${mode} ${playerCount}: the cell its feet rest on is solid`,
          );
          // The terrain row directly above the feet is air at the lowest
          // ground (not floating: the feet row IS the surface of the lowest
          // column in the slot, and the surface is solid).
          const slot = slotOf(map, placement);
          const firstCol = Math.floor(slot.x_min / CELL_SIZE);
          const lastCol = Math.floor(slot.x_max / CELL_SIZE);
          let lowestRow = -Infinity;
          for (let c = firstCol; c <= lastCol; c += 1) {
            lowestRow = Math.max(lowestRow, terrain.heights[c]);
          }
          assert.equal(footRow, lowestRow);
        }
      }
    }
  }
});

// ── 3. the standing offset is removed; placement.y IS the surface row ──────

test("B87.3 MOBILE_GROUND_OFFSET is removed and the placement's y IS the surface row (B99: the feet land ON the surface)", () => {
  assert.equal(
    "MOBILE_GROUND_OFFSET" in TerrainModule,
    false,
    "the standing offset is removed from shared/terrain.js",
  );
  const terrain = createTerrainForMap("hollow");
  const placement = assignSpawnPositions("hollow", 2, "ordered", 0).placements[0];
  const slot = slotOf(MAPS[0], placement);
  assert.ok(slot, "the placement names its slot");
  const firstCol = Math.floor(slot.x_min / CELL_SIZE);
  const lastCol = Math.floor(slot.x_max / CELL_SIZE);
  let lowCol = firstCol;
  for (let col = firstCol + 1; col <= lastCol; col += 1) {
    if (terrain.heights[col] > terrain.heights[lowCol]) lowCol = col;
  }
  // The placement's y is the top edge of the surface row at the slot's
  // lowest ground: the cell above it is air and the cell at it is solid —
  // measured with isSolid, not with the generator.
  const footRow = Math.floor(placement.y / CELL_SIZE);
  assert.equal(
    placement.y,
    footRow * CELL_SIZE,
    "placement.y sits on a row boundary",
  );
  assert.equal(placement.y, slot.y, "every placement carries the slot's y");
  assert.equal(
    isSolid(terrain, lowCol, footRow),
    true,
    "the feet cell is solid terrain",
  );
  assert.equal(
    isSolid(terrain, lowCol, footRow - 1),
    false,
    "the cell above the surface row is air",
  );
  assert.equal(
    terrain.heights[lowCol] * CELL_SIZE,
    placement.y,
    "the placement's y is the surface row at the slot's lowest ground",
  );
  // The renderer places the mobile by subtracting the pack's ground anchor
  // (105, 128) at 1 pack unit = 1 px, so the bottom of the treads lands on
  // the placement's y — which now IS the surface row, not 12 px above it.
  const mobile = {
    id: "m0",
    typeId: 0,
    x: placement.x,
    y: placement.y,
    facing: "right",
    seatColor: "#FF4D4D",
  };
  const frame = buildFrame({
    camera: { x: 0, y: 0 },
    terrain: { heights: [...MAPS[0].heights] },
    mobiles: [mobile],
    stage: "hollow",
  });
  const art = BY_TYPE_ID[0];
  assert.equal(art.groundAnchor[0] > 0 && art.groundAnchor[1] > 0, true);
  const mobileCommands = frame.passes
    .flatMap((pass) => pass.commands)
    .filter((command) => command.mobileId === mobile.id && Array.isArray(command.at));
  assert.ok(mobileCommands.length > 0, "the renderer emits mobile commands");
  const expectedAt = [
    placement.x - art.groundAnchor[0],
    placement.y - art.groundAnchor[1],
  ];
  for (const command of mobileCommands) {
    assert.equal(command.gameplay, true, "the mobile is a gameplay entity");
    assert.equal(
      command.at[0] > placement.x - art.groundAnchor[0] - 60 &&
        command.at[0] < placement.x - art.groundAnchor[0] + 60,
      true,
      "the mobile is drawn relative to its placement anchor",
    );
  }
  assert.ok(
    mobileCommands.some(
      (command) => command.at[0] === expectedAt[0] && command.at[1] === expectedAt[1],
    ),
    "the mobile's body/mobility is drawn at placement − groundAnchor (the pack's feet anchor)",
  );
  assert.equal(MOBILE_RENDER_SCALE, 1, "1 pack unit = 1 px");
  assert.equal(
    expectedAt[1] + art.groundAnchor[1],
    footRow * CELL_SIZE,
    "the pack ground line (bottom of the treads) lands on the surface row",
  );
  assert.equal(
    isSolid(terrain, Math.floor(placement.x / CELL_SIZE), footRow),
    true,
    "the cell under the treads is solid terrain",
  );
});

// ── 4. the conformance matrix's §9 row 7 reports zero violations ───────────

test("B87.4 the conformance matrix's §9 row 7 reports zero violations for all eleven maps", () => {
  const cells = buildMatrix().cells;
  const rowCells = cells.filter((cell) => cell.spec === "spec.md §9 row 7");
  assert.ok(rowCells.length >= 11, "the matrix enumerates §9 row 7 per map");
  const violating = rowCells.filter((cell) => cell.verdict !== "PASS");
  assert.deepEqual(
    violating.map((cell) => `${cell.subject}: ${cell.verdict}`),
    [],
    "every §9 row 7 cell PASSes",
  );
  const carriers = rowCells.filter((cell) =>
    cell.subject.includes("carry their slot's y"),
  );
  assert.equal(carriers.length, 11, "one slot-y cell per map");
});
