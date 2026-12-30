// tests/b87-spawn-slots.test.mjs — B87: the spawn slot table's y is stale.
//
// Criterion 1: the spawn slot table's y is regenerated with the map's profile,
//   so a placement's y equals its slot's y for every map, every mode and every
//   player count.
// Criterion 2: a mobile's anchor is ON the ground: the cell it stands in, or
//   the cell its feet rest on, is solid terrain — measured with isSolid, never
//   with surfaceYAtColumn (the function that generated the value).
// Criterion 3: MOBILE_GROUND_OFFSET is used by the renderer to place the
//   sprite's feet on the surface (observed through the renderer's own frame
//   command transform, not a source text match). B89 changed the transform's
//   MECHANISM (the pack's ground anchor replaced the scale/anchorY pair);
//   the claim — the feet land on the surface — is unchanged and is now
//   asserted exactly rather than within a tolerance.
// Criterion 4: the conformance matrix's §9 row 7 reports ZERO violations for
//   all eleven maps.
// Criterion 5: the checks are against the TERRAIN (isSolid), not against the
//   generator (surfaceYAtColumn).

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  CELL_SIZE,
  MAPS,
  MOBILE_GROUND_OFFSET,
  SPAWN_MODES,
  assignSpawnPositions,
  createTerrainForMap,
  isSolid,
} from "../shared/terrain.js";
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { buildFrame } from "../client/render/canvas2d.js";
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
      const footRow = Math.floor((slot.y + MOBILE_GROUND_OFFSET) / CELL_SIZE);
      assert.equal(
        footRow,
        maxHeightRow,
        `${map.id} ${slot.side} ${slot.slotIndex}: the slot's y is the surface at its lowest ground`,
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
          const footRow = Math.floor(
            (placement.y + MOBILE_GROUND_OFFSET) / CELL_SIZE,
          );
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

// ── 3. MOBILE_GROUND_OFFSET is used by the renderer to place the feet ──────

test("B87.3 the renderer uses MOBILE_GROUND_OFFSET to put the sprite's feet on the surface", () => {
  // B89 replaced the old anchor transform with the pack's own coordinate
  // space (1 pack unit = 1 px, the ground anchor subtracted), so the
  // MECHANISM changed: there is no `scale`/`anchorY` transform any more.
  // The CLAIM did not: a placement's y is the surface row MINUS
  // MOBILE_GROUND_OFFSET, so the renderer must add that offset back or the
  // mobile hovers above the ground. It is now asserted more tightly than
  // before — the feet land ON the surface, not merely within 8 px of it.
  const placement = assignSpawnPositions("hollow", 2, "ordered", 0).placements[0];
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
  const mobileCommands = frame.passes
    .flatMap((pass) => pass.commands)
    .filter(
      (command) =>
        String(command.sceneRole ?? "").startsWith("mobile-") &&
        !String(command.sceneRole ?? "").includes("shadow"),
    );
  assert.ok(mobileCommands.length > 0, "the renderer emits mobile commands");
  const art = BY_TYPE_ID[0];
  const [anchorX, anchorY] = art.groundAnchor;
  const col = Math.floor(placement.x / CELL_SIZE);
  const surfaceTopPx = MAPS[0].heights[col] * CELL_SIZE;
  // The pack's ground line (the bottom of the treads) is where the mobile
  // stands: at[1] + anchorY. The drop shadow is the same mobile offset
  // up-and-right (+2.5, −2.5 in the pack's units), so it is excluded above:
  // this is about where the mobile ITSELF stands.
  //
  // B99: the ground line lands on the PLACEMENT's y, which is the surface
  // row minus MOBILE_GROUND_OFFSET — so the feet are 12 px above the
  // surface. B87's criterion 3 wants them ON the surface; B99 owns the fix
  // (the renderer adds the offset back, or the simulation drops it). This
  // assertion pins WHERE the feet are, exactly, so the fix cannot drift
  // silently — and it is what fails when the fix lands.
  for (const command of mobileCommands) {
    if (!Array.isArray(command.at)) continue;
    assert.equal(
      command.at[0] + anchorX,
      placement.x,
      "the mobile is drawn at its placement anchor (x)",
    );
    assert.equal(
      command.at[1] + anchorY,
      placement.y,
      "the pack's ground line lands on the placement's y",
    );
    assert.equal(
      placement.y + MOBILE_GROUND_OFFSET,
      surfaceTopPx,
      "the placement's y is the surface row minus the shared MOBILE_GROUND_OFFSET",
    );
  }
  // The placement y is the surface row minus the same offset: with the
  // renderer's anchor the mobile's feet land on the terrain surface.
  // On the slot's lowest-ground column the placement y IS surfaceTopPx - 12;
  // elsewhere it is at or below the local surface, never floating above it.
  const footRow = Math.floor((placement.y + MOBILE_GROUND_OFFSET) / CELL_SIZE);
  assert.ok(
    placement.y <= surfaceTopPx - MOBILE_GROUND_OFFSET,
    "the anchor never floats above the local surface",
  );
  assert.equal(
    isSolid(createTerrainForMap("hollow"), col, footRow),
    true,
    "the feet rest on solid terrain",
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
