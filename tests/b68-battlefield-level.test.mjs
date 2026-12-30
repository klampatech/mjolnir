// tests/b68-battlefield-level.test.mjs — B68: the battlefield is a level.
//
// Asserts that every map's terrain is generated from its seed, is non-flat,
// deterministic and distinct; that the profile is owned by shared/terrain.js
// and reaches the server and the renderer unchanged; that spawn placements
// stand on the generated surface; and that a blast carves a crater into the
// generated ground so a mobile can fall into it.

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  CELL_SIZE,
  DEFAULT_MAP,
  GRID_COLS,
  GRID_ROWS,
  MAPS,
  MAP_BY_ID,
  MOBILE_GROUND_OFFSET,
  assignSpawnPositions,
  carveCrater,
  createTerrainForMap,
  generateHeights,
  isSolid,
  serializeTerrain,
  surfaceYAtColumn,
} from "../shared/terrain.js";
import { GameServer } from "../server/server.js";
import { createMessage } from "../shared/protocol.js";
import { buildRenderState } from "../client/app.js";
import { buildFrame } from "../client/render/canvas2d.js";

function startMatch(mapId = DEFAULT_MAP.id) {
  const game = new GameServer({ mapId });
  game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
  game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 }));
  game.receive("c2", createMessage("room:tankSelect", { typeId: 5 }));
  game.receive("c1", createMessage("room:ready", { ready: true }));
  const out = game.handleIntent("c2", createMessage("room:ready", { ready: true }));
  assert.ok(out.find((m) => m.type === "turn:state"), "match started");
  return game;
}

test("B68.1-3 every map's profile is generated from its seed, non-flat, deterministic and distinct", () => {
  assert.equal(MAPS.length, 11, "eleven maps");
  const profiles = new Set();

  for (const map of MAPS) {
    // Generated from the map's seed, exposed on the map, and validated.
    const generated = generateHeights(map.seed);
    assert.equal(generated.length, GRID_COLS, `${map.id}: 128 columns`);
    assert.deepEqual(map.heights, generated, `${map.id}: profile is generateHeights(seed)`);
    assert.ok(
      generated.every((h) => Number.isInteger(h) && h >= 0 && h <= GRID_ROWS),
      `${map.id}: every height is a valid row`,
    );

    // Non-flat: the surface varies across the columns.
    assert.ok(
      new Set(generated).size > 1 && Math.min(...generated) < Math.max(...generated),
      `${map.id}: the profile must not be a flat line`,
    );

    // Deterministic: the same map and seed are byte-identical.
    const a = serializeTerrain(createTerrainForMap(map.id));
    const b = serializeTerrain(createTerrainForMap(map.id));
    assert.ok(
      Buffer.from(a, "utf8").equals(Buffer.from(b, "utf8")),
      `${map.id}: same map and seed must be byte-identical`,
    );
    assert.deepEqual(generateHeights(map.seed), generated, `${map.id}: generator is pure`);

    profiles.add(JSON.stringify(generated));
  }

  // Distinct: no two maps share a height array.
  assert.equal(
    profiles.size,
    MAPS.length,
    "every one of the eleven maps produces a distinct profile",
  );
});

test("B68.4 the profile is generated in shared/terrain.js and reaches both the server and the renderer", () => {
  const game = new GameServer();
  assert.deepEqual(
    game.terrain.heights,
    MAP_BY_ID[DEFAULT_MAP.id].heights,
    "the server's terrain is the default map's profile",
  );
  const terrainEvent = game.terrainMessage().events.find((e) => e.type === "terrain");
  assert.equal(terrainEvent.mapId, DEFAULT_MAP.id);
  assert.deepEqual(
    terrainEvent.heights,
    MAP_BY_ID[DEFAULT_MAP.id].heights,
    "the terrain frame carries the exact generated profile",
  );

  const harbour = new GameServer({ mapId: "harbour-town" });
  assert.deepEqual(
    harbour.terrain.heights,
    MAP_BY_ID["harbour-town"].heights,
    "the server generates the selected map's profile from its seed",
  );
  assert.notDeepEqual(
    harbour.terrain.heights,
    game.terrain.heights,
    "two maps do not share one terrain",
  );

  // The renderer reads the same profile when the server has not yet synced
  // terrain, and draws the silhouette from those exact heights.
  const render = buildRenderState({
    mapId: "harbour-town",
    players: [
      { id: "a", slot: 0, typeId: 0, team: "cinder" },
      { id: "b", slot: 1, typeId: 5, team: "tide" },
    ],
  });
  assert.equal(render.stage, "harbour-town");
  assert.deepEqual(
    render.terrain.heights,
    MAP_BY_ID["harbour-town"].heights,
    "the renderer receives the map's generated height profile",
  );
  const frame = buildFrame(render);
  const terrainFill = frame.passes[3].commands.find(
    (c) => c.kind === "fill" && c.sceneRole === "terrain",
  );
  assert.ok(terrainFill, "the terrain silhouette is drawn");
  for (const col of [10, 64, 100]) {
    const point = `L${col * CELL_SIZE} ${MAP_BY_ID["harbour-town"].heights[col] * CELL_SIZE}`;
    assert.ok(
      terrainFill.path.includes(point),
      `the drawn surface follows the generated height at column ${col}`,
    );
  }
});

test("B68.5/B87 spawn placements carry their slot's y and stand on solid terrain", () => {
  for (const map of MAPS) {
    const terrain = createTerrainForMap(map.id);
    for (const mode of ["ordered", "reversed", "mirrored", "random"]) {
      for (const playerCount of [2, 4, 8]) {
        const { placements } = assignSpawnPositions(map.id, playerCount, mode, 42);
        for (const placement of placements) {
          const col = Math.floor(placement.x / CELL_SIZE);
          const slot = map.spawn.slots.find(
            (s) => s.side === placement.side && s.slotIndex === placement.slotIndex,
          );
          assert.ok(slot, `${map.id} ${mode}: the placement names a slot`);
          assert.equal(
            placement.y,
            slot.y,
            `${map.id} ${mode} ${playerCount}: placement.y is its slot's y`,
          );
          // B87: the ground is checked against the TERRAIN (isSolid), not
          // against the generator (surfaceYAtColumn). The mobile stands on
          // the cell its feet rest on (placement.y + MOBILE_GROUND_OFFSET).
          const footRow = Math.floor(
            (placement.y + MOBILE_GROUND_OFFSET) / CELL_SIZE,
          );
          assert.equal(
            isSolid(terrain, col, footRow),
            true,
            `${map.id} ${mode} ${playerCount}: the cell the mobile's feet rest on is solid`,
          );
        }
      }
    }
  }

  // The server's combatant placement agrees with the shared placement.
  const game = startMatch("hollow");
  const placements = assignSpawnPositions("hollow", 2, "ordered", 0).placements;
  for (const player of game.room.players) {
    const combatant = game.combatants.get(player.id);
    const placement = placements.find((p) => p.playerIndex === player.slot);
    assert.equal(combatant.x, placement.x);
    assert.equal(combatant.y, placement.y);
  }
});

test("B68.6 a blast on the generated terrain carves a crater and removes the ground so a mobile falls in", () => {
  const terrain = createTerrainForMap("hollow");
  const col = 60;
  const oldSurface = terrain.heights[col];
  carveCrater(terrain, { col, row: oldSurface }, 4, 12345);
  assert.ok(
    terrain.heights[col] > oldSurface,
    "the crater lowers the surface at its centre",
  );
  for (let row = oldSurface; row < terrain.heights[col]; row += 1) {
    assert.equal(
      isSolid(terrain, col, row),
      false,
      `row ${row} below the old surface was removed`,
    );
  }
  assert.equal(
    isSolid(terrain, col, terrain.heights[col]),
    true,
    "the terrain below the crater floor remains solid",
  );

  // A mobile rendered at the crater's column falls to the new surface.
  const players = [
    { id: "a", slot: 0, typeId: 0, team: "cinder" },
    { id: "b", slot: 1, typeId: 5, team: "tide" },
  ];
  const before = buildRenderState({ mapId: "hollow", players });
  const craterCol = Math.floor(before.mobiles[0].x / CELL_SIZE);
  const carved = createTerrainForMap("hollow");
  const craterSurface = carved.heights[craterCol];
  carveCrater(carved, { col: craterCol, row: craterSurface }, 4, 7);
  const after = buildRenderState({ mapId: "hollow", players, terrain: carved });
  assert.ok(
    after.mobiles[0].y > before.mobiles[0].y,
    "the mobile falls into the crater",
  );
  assert.equal(after.mobiles[0].y, surfaceYAtColumn(carved.heights, craterCol));

  // A live server shot on the generated terrain carves the server's grid.
  const game = startMatch("hollow");
  const beforeShot = [...game.terrain.heights];
  // Slot 1 passes off-map; slot 0's in-band shot lands on generated ground.
  game.handleIntent(
    "c2",
    createMessage("turn:shot", { typeId: 5, shot: "S1", angle: 45, power: 60, itemId: null }),
  );
  const messages = game.handleIntent(
    "c1",
    createMessage("turn:shot", { typeId: 0, shot: "S1", angle: 25, power: 60, itemId: null }),
  );
  const battle = messages.find((m) => m.type === "battle:damage");
  const crater = battle.events.find((e) => e.type === "crater");
  const shot = battle.events.find((e) => e.type === "shot");
  assert.ok(crater, "the live shot carved a crater");
  assert.equal(crater.col, shot.landing.col);
  assert.equal(crater.row, shot.landing.row);
  assert.notDeepEqual(game.terrain.heights, beforeShot, "the blast changed the surface");
  assert.ok(
    game.terrain.heights[crater.col] > beforeShot[crater.col],
    "the blast removed terrain at the crater column",
  );
});
