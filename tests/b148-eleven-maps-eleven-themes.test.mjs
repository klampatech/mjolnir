// tests/b148-eleven-maps-eleven-themes.test.mjs — B148: eleven maps,
// eleven themes.
//
// Criteria 1-6 from queue/b148-eleven-maps-eleven-themes.md:
//  1. shared/terrain.js carries the mock-up's map-to-theme assignment
//     exactly, including the Hollow / Harbour Town swap;
//  2. every map resolves to a theme that exists, and the resolver's
//     fallback path still works for a theme that does not exist;
//  3. nothing counts six themes any more — the generated theme module and
//     the scene registry carry eleven;
//  4. the scene registry has a slot for the five new themes and never
//     silently falls back to the sunset dock for them;
//  5. the map picker and the client's theme resolution agree end to end
//     (the server's map -> room:stage -> shell -> render state -> frame);
//  6. no map id, name, seed or terrain profile changed, and no bar
//     membership changed.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { MAPS, MAP_BY_ID, DEFAULT_MAP } from "../shared/terrain.js";
import { createMessage, decodeMessage, encodeMessage } from "../shared/protocol.js";
import { GameServer } from "../server/server.js";
import { applyServerMessage, buildRenderState, createShellState } from "../client/app.js";
import { buildFrame } from "../client/render/canvas2d.js";
import { createRoomScreen } from "../client/ui/room.js";
import {
  DEFAULT_THEME,
  THEMES,
  THEME_BY_ID,
  themeFor,
} from "../art/src/themes/index.js";
import {
  DEFAULT_SCENE,
  LEVEL_SCENES,
  SCENES,
  sceneFor,
} from "../art/src/scenes/index.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const BUILD = join(ROOT, "art", "src", "themes", "build.mjs");
const PACK = join(ROOT, "art", "pack", "roster-2026-12-29", "level-themes.json");

const ASSIGNMENT = Object.freeze({
  hollow: "moonlit-jungle",
  "harbour-town": "sunset-dock",
  serenity: "glacier",
  skyline: "neon-dusk",
  "heros-shore": "rosewreck-shore",
  deeproot: "toxic-swamp",
  wyrmspire: "lava-cavern",
  warmtower: "terracotta-noon",
  "practice-slope": "windmill-meadow",
  starfall: "starfall-crater",
  ironshaft: "iron-headframe",
});

const NEW_THEMES = [
  "rosewreck-shore",
  "terracotta-noon",
  "windmill-meadow",
  "starfall-crater",
  "iron-headframe",
];

// Criterion 6: the maps' identity and terrain profiles are unchanged by
// this bead (only the per-map theme field moves). The seeds are the B04
// map seeds; the hashes are the generated height profiles at that seed.
const MAP_IDENTITY = [
  ["hollow", "Hollow", 0, 104729, "2533ae75d7f8e17ba1a36dab776df77b4b65ad77c3c102c6b12a88275bee71b8"],
  ["harbour-town", "Harbour Town", 1, 130363, "c1b58d13b8f9c14e820ef3a23e38710902a43e853a63693b661a18e8a49d8a0b"],
  ["serenity", "Serenity", 2, 155921, "4df439b015c22a429cbb8e0f21b0812658f84e3e2c2bbb1cbb8d9d02224f2b52"],
  ["skyline", "Skyline", 3, 181081, "9de1d1abca67df2f5f645d0d1deec3c5edfb022b447bcd68a7613be4ebfc526c"],
  ["heros-shore", "Hero's Shore", 4, 206369, "278b9385b40e11ea07fa43a7d229c71a2a3d5b8801ae7cd4d55ce9c5f92591df"],
  ["deeproot", "Deeproot", 5, 231701, "9dc0104e489fe1164461d6afc99a561b33aa0b72feecea5927c73cee8fd235dd"],
  ["wyrmspire", "Wyrmspire", 6, 257053, "2cff4a52b4e7beda69afd2745b2f9e9dacde21a96b51164ff3cbbde18bef32f1"],
  ["warmtower", "Warmtower", 7, 282407, "71babef0311e9ed62e8a43a23476efa14542055c5df48a5e746d604a39c31499"],
  ["practice-slope", "Practice Slope", 8, 307759, "c333b27af0399fcd1b8dc9beb680c7d154f091ea51e5b07e717f1436ca68b416"],
  ["starfall", "Starfall", 9, 333113, "4507be17a1ec05771c1c0cb468223c909f0ea77f9cf2c1867ee0d2e316b55e6c"],
  ["ironshaft", "Ironshaft", 10, 358471, "c435eca5d9a005556d52d368d6130a61f690ffc847c2f81d9b3082b25e138ac8"],
];

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function makeFakeDocument() {
  return {
    createElement(tag) {
      return {
        tagName: String(tag).toUpperCase(),
        id: "",
        textContent: "",
        attributes: {},
        children: [],
        listeners: {},
        style: {},
        hidden: false,
        setAttribute(name, value) {
          this.attributes[name] = String(value);
          if (name === "id") this.id = String(value);
        },
        getAttribute(name) {
          return this.attributes[name];
        },
        addEventListener(type, fn) {
          if (!this.listeners[type]) this.listeners[type] = [];
          this.listeners[type].push(fn);
        },
        appendChild(child) {
          this.children.push(child);
          return child;
        },
        replaceChildren() {
          this.children.length = 0;
        },
      };
    },
  };
}

function allNodes(node, out = []) {
  out.push(node);
  for (const child of node.children || []) allNodes(child, out);
  return out;
}

test("B148.1 shared/terrain.js carries the mock-up's map-to-theme assignment map by map, including the Hollow/Harbour Town swap", () => {
  assert.equal(MAPS.length, 11, "eleven maps");
  assert.deepEqual(
    Object.fromEntries(MAPS.map((map) => [map.id, map.theme])),
    ASSIGNMENT,
    "the exact mock-up assignment (Hollow moonlit-jungle, Harbour Town sunset-dock)",
  );
  assert.equal(MAP_BY_ID.hollow.theme, "moonlit-jungle", "Hollow is the moonlit jungle");
  assert.equal(MAP_BY_ID["harbour-town"].theme, "sunset-dock", "Harbour Town is the sunset dock");
  assert.equal(MAP_BY_ID["heros-shore"].theme, "rosewreck-shore");
  assert.equal(MAP_BY_ID.warmtower.theme, "terracotta-noon");
  assert.equal(MAP_BY_ID["practice-slope"].theme, "windmill-meadow");
  assert.equal(MAP_BY_ID.starfall.theme, "starfall-crater");
  assert.equal(MAP_BY_ID.ironshaft.theme, "iron-headframe");
  // One map per theme: no two maps share a theme and none is unused.
  assert.equal(new Set(MAPS.map((map) => map.theme)).size, 11, "eleven distinct themes, one per map");
});

test("B148.2 every map resolves to an existing theme; the resolver's fallback still works for a missing one", () => {
  for (const map of MAPS) {
    const theme = themeFor(map.theme);
    assert.ok(theme, `${map.id}: theme ${map.theme} exists`);
    assert.equal(theme.id, map.theme, `${map.id}: resolves to its own theme`);
    const render = buildRenderState({ mapId: map.id });
    assert.equal(render.theme.id, map.theme, `${map.id}: client render state names the map's theme`);
    assert.equal(render.sceneId, map.theme, `${map.id}: scene resolves to the theme's slot`);
    const frame = buildFrame(render);
    assert.equal(frame.theme, map.theme, `${map.id}: frame paints the map's theme`);
    assert.equal(frame.scene, map.theme, `${map.id}: frame carries the theme's scene slot`);
  }
  // The fallback path is exercised and still works — no map needs it.
  assert.equal(themeFor("no-such-theme"), null, "an unknown theme resolves to null");
  assert.equal(themeFor({ id: "no-such-theme" }), null, "an unknown theme object resolves to null");
  const fallbackFrame = buildFrame({
    camera: { x: 0, y: 0 },
    progress: 0,
    weather: 0,
    time: 0,
    theme: "no-such-theme",
    terrain: { heights: new Array(128).fill(40) },
    mobiles: [],
    projectiles: [],
  });
  assert.equal(fallbackFrame.theme, DEFAULT_THEME.id, "an unknown theme falls back to DEFAULT_THEME");
  assert.equal(DEFAULT_THEME.id, "sunset-dock");
  // An unknown map falls back to the default map (Hollow -> Moonlit jungle).
  assert.equal(buildRenderState({ mapId: "no-such-map" }).theme.id, DEFAULT_MAP.theme);
  assert.equal(DEFAULT_MAP.theme, "moonlit-jungle");
});

test("B148.3 nothing counts six themes any more — the pack, generated module and scene registry all carry eleven", () => {
  assert.equal(JSON.parse(readFileSync(PACK, "utf8")).length, 11, "the pack carries eleven themes");
  assert.equal(THEMES.length, 11, "THEMES carries eleven themes");
  assert.equal(Object.keys(THEME_BY_ID).length, 11, "THEME_BY_ID carries eleven themes");
  assert.equal(LEVEL_SCENES.length, 11, "eleven level scenes, one per theme");
  assert.equal(SCENES.length, 12, "eleven level scenes + the Warden");
  // The generator itself writes eleven themes (fresh build, not a stale copy).
  const tmp = mkdtempSync(join(tmpdir(), "b148-themes-"));
  try {
    const out = join(tmp, "out");
    const res = spawnSync(process.execPath, [BUILD, "--src", PACK, "--out", out], {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 15000,
    });
    assert.equal(res.status, 0, `generator failed: ${res.stderr}`);
    assert.match(res.stdout, /generated 11 theme modules/, "the generator emits eleven themes");
    const index = readFileSync(join(out, "index.js"), "utf8");
    assert.equal((index.match(/^import /gm) || []).length, 11, "index imports eleven theme modules");
    assert.equal(sha256(index), sha256(readFileSync(join(ROOT, "art", "src", "themes", "index.js"))), "committed index is current");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("B148.4 the scene registry has a slot for each of the five new themes, and never falls back to the sunset dock", () => {
  assert.equal(DEFAULT_SCENE.id, "sunset-dock", "the fallback default scene stays the sunset dock");
  const sunset = sceneFor("sunset-dock");
  assert.ok(sunset, "sunset-dock scene resolves");
  for (const id of NEW_THEMES) {
    const scene = sceneFor(id);
    assert.ok(scene, `${id}: has a scene slot`);
    assert.equal(scene.id, id, `${id}: slot id is the theme id`);
    assert.equal(scene.theme, id, `${id}: slot is keyed by the theme id`);
    assert.equal(scene.name, THEME_BY_ID[id].name, `${id}: slot names the theme`);
    assert.equal(scene.kind, "level", `${id}: a level scene`);
    assert.equal(scene.solid, false, `${id}: scenery is never solid`);
    assert.notEqual(scene, sunset, `${id}: does not resolve to the sunset dock`);
    assert.equal(sceneFor({ id }), scene, `${id}: resolves by theme object too`);
    const theme = THEME_BY_ID[id];
    // The slot keeps B90's hills silhouette in the theme's own colour and
    // B149's air — no dock boats / old dock art pretending it is sunset dock.
    const far = scene.buildFar({ theme });
    const hills =
      far.find((c) => c.sceneRole === "hills") ??
      (id === "terracotta-noon" ? far.find((c) => c.sceneRole === "mesa") : undefined);
    assert.ok(hills, `${id}: the theme's hills silhouette is drawn`);
    assert.equal(hills.fill, theme.hills, `${id}: hills use the theme's own hills colour`);
    assert.equal(far.some((c) => /dock|crane/.test(c.sceneRole)), false, `${id}: no dock/crane fallback art`);
    const air = scene.buildAir({ theme, motionTime: 1.5 });
    assert.ok(air.length > 0, `${id}: the level's air particles render`);
    // The frame for the map naming the theme carries its slot, not sunset-dock.
    const map = MAPS.find((m) => m.theme === id);
    const frame = buildFrame(buildRenderState({ mapId: map.id }));
    assert.equal(frame.scene, id, `${map.id}: frame carries the ${id} slot`);
    for (const pass of frame.passes) {
      assert.equal(pass.commands.some((c) => /dock|crane/.test(c.sceneRole)), false, `${map.id}: no dock fallback commands`);
    }
  }
  assert.equal(sceneFor("no-such-scene"), null, "unknown scene ids still resolve to null");
});

test("B148.5 the map picker and the client's theme resolution agree end to end, from the server's map to the frame", () => {
  // The room screen's map picker exposes each map's theme id, matching MAPS.
  const doc = makeFakeDocument();
  const screen = createRoomScreen({ players: [], mapId: "hollow", selectedTank: 0 }, {});
  const root = screen.render(doc);
  const picker = allNodes(root).find((n) => n.attributes?.["data-feature"] === "mapPicker");
  assert.ok(picker, "the room screen renders the map picker");
  const options = allNodes(picker).filter((n) => n.attributes?.["data-map-id"] !== undefined);
  assert.equal(options.length, 11, "the map picker lists eleven maps");
  for (const option of options) {
    const map = MAP_BY_ID[option.attributes["data-map-id"]];
    assert.ok(map, `picker option ${option.attributes["data-map-id"]} is a real map`);
    assert.equal(option.attributes["data-theme"], map.theme, `${map.id}: picker carries the map's theme`);
    assert.equal(option.attributes["data-theme"], ASSIGNMENT[map.id], `${map.id}: picker theme matches the assignment`);
  }

  // End to end: the server's map travels over room:stage to each client's
  // shell, whose render state resolves the map's theme and scene.
  for (const map of MAPS) {
    const game = new GameServer({ mapId: map.id });
    game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
    game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
    game.receive("c1", createMessage("room:tankSelect", { typeId: 0 }));
    game.receive("c2", createMessage("room:tankSelect", { typeId: 5 }));
    game.receive("c1", createMessage("room:ready", { ready: true }));
    const out = game.handleIntent("c2", createMessage("room:ready", { ready: true }));
    const turnState = out.find((msg) => msg.type === "turn:state");
    assert.ok(turnState, `${map.id}: the match starts`);
    const wireStage = decodeMessage(encodeMessage(game.stageMessage()));
    const wireTurn = decodeMessage(encodeMessage(turnState));
    assert.equal(wireStage.mapId, map.id, `${map.id}: the server's stage message names the map`);
    const shell = applyServerMessage(applyServerMessage(createShellState(), wireStage), wireTurn);
    assert.equal(shell.mapId, map.id, `${map.id}: the client shell holds the server's map`);
    const render = buildRenderState(shell);
    assert.equal(render.theme.id, map.theme, `${map.id}: client resolves the map's theme`);
    assert.equal(render.sceneId, map.theme, `${map.id}: client resolves the map's scene slot`);
    const frame = buildFrame(render);
    assert.equal(frame.theme, map.theme, `${map.id}: the frame paints the map's theme`);
    assert.equal(frame.scene, map.theme, `${map.id}: the frame carries the map's scene`);
    assert.equal(themeFor(map.theme).id, map.theme, `${map.id}: the resolved theme exists`);
  }
});

test("B148.6 no map id, name, seed or terrain profile changed, and no bar membership changed", () => {
  assert.deepEqual(
    MAPS.map((map) => [map.id, map.name, map.mapIndex, map.seed, sha256(JSON.stringify(map.heights))]),
    MAP_IDENTITY,
    "map ids, names, indices, seeds and generated terrain profiles are unchanged",
  );
  for (const map of MAPS) {
    assert.equal(map.width, 1280, `${map.id}: width unchanged`);
    assert.equal(map.height, 720, `${map.id}: height unchanged`);
  }
  // No bar membership change: this bead touches no playtest-matrix row, no
  // bar-watch list and no scorecard other than its own.
  const matrix = readFileSync(join(ROOT, "tests", "browser", "playtest_matrix.py"), "utf8");
  assert.match(matrix, /"P40"/, "the bar's playtest rows stay in place");
  assert.match(matrix, /"P53"/, "the bar's level rows stay in place");
});
