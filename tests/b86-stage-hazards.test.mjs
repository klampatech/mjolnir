// tests/b86-stage-hazards.test.mjs — B86: the stage hazards are in the game.
//
// Criterion 1: the three stage hazard types and eight feature toggles are
//   exposed by shared/stage.js and read by the server and the client.
// Criterion 2: the toggles the spec ties to a rule change play (Return swaps
//   two players' positions when they stand on the matching return pads; Wind
//   off keeps the stage calm) and this file asserts the change.
// Criterion 3: the stage is shown before the match starts and the chosen
//   stage reaches the server (room:stage intent -> authoritative map+Toggles).
// Criterion 4: the client's stage screen shows the hazards and the toggles it
//   can change (the live DOM is checked by tests/browser/b86_probe.py).
// Criterion 5: the conformance matrix's §8.2 cells report zero violations.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer, createHostServer } from "../server/server.js";
import {
  createMessage,
  decodeMessage,
  encodeMessage,
} from "../shared/protocol.js";
import {
  DEFAULT_STAGE_TOGGLES,
  STAGE_FEATURE_TOGGLES,
  STAGE_HAZARD_TYPES,
  STAGE_TOGGLE_IDS,
  hazardSpawnsForMap,
  isStageWindEnabled,
  normaliseStageToggles,
  planReturnSwap,
  returnPadsForMap,
  stageForMap,
} from "../shared/stage.js";
import {
  DEFAULT_MAP,
  MAPS,
  MAP_BY_ID,
  createTerrainForMap,
  surfaceYAtColumn,
} from "../shared/terrain.js";
import {
  applyServerMessage,
  createShellState,
  stageIntent,
} from "../client/app.js";
import { buildMatrix } from "../scripts/conformance-report.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const TABLES = join(REPO, "docs", "thors-hammer-1to1", "tables");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b86_probe.py");
const DISK_WEATHER = JSON.parse(
  readFileSync(join(TABLES, "weather.json"), "utf8"),
);

function joinRoom(game, options = {}) {
  game.receive(
    "c1",
    createMessage("room:join", { roomId: "r1", displayName: "One" }),
  );
  game.receive(
    "c2",
    createMessage("room:join", { roomId: "r1", displayName: "Two" }),
  );
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 }));
  game.receive("c2", createMessage("room:tankSelect", { typeId: 0 }));
  if (options.stage) {
    game.handleIntent(
      "c1",
      createMessage("room:stage", options.stage),
    );
  }
}

function startMatch(options = {}) {
  const game = new GameServer({
    ...(options.mapId !== undefined ? { mapId: options.mapId } : {}),
    ...(options.windSeed !== undefined ? { windSeed: options.windSeed } : {}),
    ...(options.stageToggles !== undefined
      ? { stageToggles: options.stageToggles }
      : {}),
  });
  joinRoom(game, options);
  game.receive("c1", createMessage("room:ready", { ready: true }));
  const out = game.handleIntent(
    "c2",
    createMessage("room:ready", { ready: true }),
  );
  assert.ok(
    out.some((message) => message.type === "turn:state"),
    "the match started",
  );
  return game;
}

function positionCombatant(game, id, x) {
  const combatant = game.combatants.get(id);
  const col = Math.max(
    0,
    Math.min(game.terrain.cols - 1, Math.floor(x / game.terrain.cellSize)),
  );
  combatant.x = x;
  combatant.y = surfaceYAtColumn(game.terrain.heights, col);
  return combatant;
}

function flattenAround(game, x, halfWidth = 60) {
  const cell = game.terrain.cellSize;
  const centre = Math.floor(x / cell);
  const span = Math.ceil(halfWidth / cell);
  const height = game.terrain.heights[centre];
  for (let col = Math.max(0, centre - span); col <= Math.min(game.terrain.cols - 1, centre + span); col += 1) {
    game.terrain.heights[col] = height;
  }
}

function eventsOf(messages) {
  const battle = messages.find((message) => message.type === "battle:damage");
  return battle ? battle.events : [];
}

function stateOf(messages) {
  return messages.find((message) => message.type === "turn:state");
}

// ── 1. the module exposes the table's hazards and toggles ──────────────────

test("B86.1 shared/stage.js exposes the three hazard types and eight toggles, read by server and client", () => {
  const tableHazards = DISK_WEATHER.stageHazards.hazardTypes;
  const tableToggles = DISK_WEATHER.stageHazards.featureToggles;

  assert.equal(STAGE_HAZARD_TYPES.length, 3, "three stage hazard types");
  assert.deepEqual(
    STAGE_HAZARD_TYPES.map((row) => row.id),
    tableHazards.map((row) => row.id),
    "the hazard types are the table's",
  );
  for (const [index, hazard] of STAGE_HAZARD_TYPES.entries()) {
    assert.equal(hazard.spawnSlots, 8, "eight spawn slots each");
    assert.equal(hazard.spawnSlots, tableHazards[index].spawnSlots);
    assert.equal(typeof hazard.ourName, "string");
  }

  assert.equal(STAGE_FEATURE_TOGGLES.length, 8, "eight stage toggles");
  assert.deepEqual(
    STAGE_TOGGLE_IDS,
    tableToggles.map((row) => row.id),
    "the toggles are the table's eight",
  );
  assert.equal(STAGE_TOGGLE_IDS.length, 8);
  assert.deepEqual(Object.keys(DEFAULT_STAGE_TOGGLES).sort(), [...STAGE_TOGGLE_IDS].sort());
  for (const id of STAGE_TOGGLE_IDS) {
    assert.equal(typeof DEFAULT_STAGE_TOGGLES[id], "boolean", `${id} is boolean`);
  }
  assert.equal(
    STAGE_FEATURE_TOGGLES.find((row) => row.id === "version").changeable,
    false,
    "version is a version field, not a changeable hazard",
  );
  assert.equal(
    STAGE_FEATURE_TOGGLES.filter((row) => row.changeable).length,
    7,
    "seven changeable stage toggles",
  );

  // Validation and freezing.
  assert.ok(Object.isFrozen(DEFAULT_STAGE_TOGGLES));
  assert.ok(Object.isFrozen(STAGE_HAZARD_TYPES));
  assert.ok(Object.isFrozen(STAGE_FEATURE_TOGGLES));
  assert.deepEqual(
    normaliseStageToggles({ return: false }, DEFAULT_STAGE_TOGGLES),
    { ...DEFAULT_STAGE_TOGGLES, return: false },
  );
  assert.throws(() => normaliseStageToggles({ nope: true }), RangeError);
  assert.throws(() => normaliseStageToggles({ wind: "yes" }), TypeError);

  // Hazards have eight deterministic slots on every map's surface.
  for (const map of MAPS) {
    const hazards = hazardSpawnsForMap(map.id);
    assert.equal(hazards.length, 3, `${map.id}: three hazard types`);
    for (const hazard of hazards) {
      assert.equal(hazard.slots.length, 8, `${hazard.id}: eight spawn slots`);
      for (const slot of hazard.slots) {
        const col = Math.floor(slot.x / 10);
        assert.equal(
          slot.y,
          surfaceYAtColumn(map.heights, col),
          `${map.id}/${hazard.id} slot ${slot.slotIndex} stands on the surface`,
        );
      }
    }
    assert.deepEqual(
      hazardSpawnsForMap(map.id),
      hazards,
      `${map.id}: spawn placement is deterministic`,
    );
  }
  const hollow = stageForMap("hollow");
  assert.equal(hollow.mapId, "hollow");
  assert.equal(hollow.name, DEFAULT_MAP.name);
  assert.equal(hollow.hazards.length, 3);
  assert.equal(Object.keys(hollow.toggles).length, 8);
  assert.equal(hollow.returnPads.length, 2);
  assert.notDeepEqual(
    hazardSpawnsForMap("hollow"),
    hazardSpawnsForMap("serenity"),
    "the per-map placement differs by map",
  );

  // The server reads the same stage module and puts it on the wire.
  const game = new GameServer();
  assert.deepEqual(
    game.stageModel().hazards,
    stageForMap("hollow", game.stageToggles).hazards,
    "the server exposes the stage hazards",
  );
  const stageMessage = game.stageMessage();
  assert.equal(stageMessage.type, "room:stage");
  assert.equal(stageMessage.mapId, "hollow");
  assert.deepEqual(stageMessage.toggles, game.stageToggles);
  assert.deepEqual(
    decodeMessage(encodeMessage(stageMessage)),
    stageMessage,
    "room:stage round-trips the wire protocol",
  );

  // The client reads the same stage module and the server's message.
  let shell = createShellState();
  shell = applyServerMessage(shell, stageMessage);
  assert.equal(shell.mapId, "hollow");
  assert.deepEqual(shell.stageToggles, game.stageToggles);
  const intent = stageIntent("serenity", { ...DEFAULT_STAGE_TOGGLES, wind: false });
  assert.equal(intent.type, "room:stage");
  assert.equal(intent.mapId, "serenity");
  assert.equal(intent.toggles.wind, false);
  assert.equal(decodeMessage(encodeMessage(intent)).mapId, "serenity");
});

// ── 2. the toggles tied to a rule change play ──────────────────────────────

test("B86.2 the Return toggle swaps two players on the matching return pads, and off does nothing", () => {
  const pads = returnPadsForMap("hollow");
  assert.deepEqual(pads.map((pad) => pad.id), ["left", "right"]);
  const [leftPad, rightPad] = pads;

  function scenario(stage) {
    const game = startMatch(stage ? { stage: stage } : {});
    assert.equal(game.activeSlot(), 0, "both mobiles share a base delay: slot 0 is active");
    flattenAround(game, leftPad.x);
    positionCombatant(game, "c1", leftPad.x - 20);
    positionCombatant(game, "c2", rightPad.x);
    const before = {
      c1: { x: game.combatants.get("c1").x, y: game.combatants.get("c1").y },
      c2: { x: game.combatants.get("c2").x, y: game.combatants.get("c2").y },
    };
    const out = game.handleIntent(
      "c1",
      createMessage("turn:move", { direction: "right" }),
    );
    return { game, out, before };
  }

  // Toggle on (the default): stepping onto the left pad swaps with the
  // player standing on the matching right pad, and both endpoints are
  // reported for the clients.
  const on = scenario(null);
  assert.equal(on.game.stageToggles.return, true);
  const returnEvents = eventsOf(on.out).filter((event) => event.type === "return");
  assert.equal(returnEvents.length, 1, "a Return event is emitted");
  assert.equal(returnEvents[0].swaps.length, 2, "both endpoints are reported");
  assert.deepEqual(
    returnEvents[0].swaps.map((swap) => swap.id).sort(),
    ["c1", "c2"],
  );
  const stateOn = stateOf(on.out);
  const c1On = stateOn.players.find((player) => player.id === "c1");
  const c2On = stateOn.players.find((player) => player.id === "c2");
  assert.equal(c1On.x, rightPad.x, "c1 now stands on the right pad");
  assert.equal(c2On.x, leftPad.x, "c2 now stands on the left pad");
  assert.equal(c1On.y, rightPad.y, "c1 took the right pad's height");
  assert.equal(c2On.y, leftPad.y, "c2 took the left pad's height");
  assert.equal(
    on.game.combatants.get("c1").x,
    rightPad.x,
    "the server's combatant was swapped",
  );

  // Toggle off: the mover simply walks onto the pad; nothing swaps.
  const off = scenario({
    mapId: "hollow",
    toggles: { ...DEFAULT_STAGE_TOGGLES, return: false },
  });
  assert.equal(off.game.stageToggles.return, false);
  assert.equal(
    eventsOf(off.out).filter((event) => event.type === "return").length,
    0,
    "with Return off no swap event is emitted",
  );
  const stateOff = stateOf(off.out);
  assert.equal(
    stateOff.players.find((player) => player.id === "c1").x,
    leftPad.x,
    "c1 walked onto the left pad and stayed",
  );
  assert.equal(
    stateOff.players.find((player) => player.id === "c2").x,
    rightPad.x,
    "c2 did not move",
  );

  // Toggle on but nobody on the matching pad: no swap (the rule swaps with
  // whoever stands on the matching pad).
  const game = startMatch();
  flattenAround(game, leftPad.x);
  positionCombatant(game, "c1", leftPad.x - 20);
  positionCombatant(game, "c2", 640);
  const walkOn = game.handleIntent(
    "c1",
    createMessage("turn:move", { direction: "right" }),
  );
  assert.equal(eventsOf(walkOn).filter((event) => event.type === "return").length, 0);
  assert.equal(
    stateOf(walkOn).players.find((player) => player.id === "c1").x,
    leftPad.x,
  );
  assert.equal(
    stateOf(walkOn).players.find((player) => player.id === "c2").x,
    640,
  );

  // The pure rule agrees.
  assert.equal(
    planReturnSwap({
      mapId: "hollow",
      toggles: { ...DEFAULT_STAGE_TOGGLES, return: false },
      moverId: "c1",
      positions: [
        { id: "c1", slot: 0, x: leftPad.x, y: leftPad.y },
        { id: "c2", slot: 1, x: rightPad.x, y: rightPad.y },
      ],
    }),
    null,
  );
});

test("B86.2 the Wind toggle off keeps the stage calm and changes the shot", () => {
  const windOn = startMatch();
  assert.equal(isStageWindEnabled(windOn.stageToggles), true);
  assert.ok(
    windOn.wind.force > 0 || windOn.wind.angle !== 90,
    "wind on rolls the seeded wind",
  );
  const seededWind = { ...windOn.wind };

  const windOff = startMatch({
    stage: {
      mapId: DEFAULT_MAP.id,
      toggles: { ...DEFAULT_STAGE_TOGGLES, wind: false },
    },
  });
  assert.equal(isStageWindEnabled(windOff.stageToggles), false);
  assert.deepEqual(windOff.wind, { force: 0, angle: 90 }, "wind off starts calm");
  for (let i = 0; i < 3; i += 1) {
    windOff.advanceTurn();
    assert.deepEqual(
      windOff.wind,
      { force: 0, angle: 90 },
      "wind off stays calm across turns",
    );
  }

  // The same shot flies differently with the wind on and off.
  const fire = (game) =>
    game.handleIntent(
      "c1",
      createMessage("turn:shot", {
        typeId: 0,
        shot: "S1",
        angle: 45,
        power: 60,
        itemId: null,
      }),
    );
  const onShot = eventsOf(fire(windOn)).find((event) => event.type === "shot");
  const offShot = eventsOf(fire(windOff)).find((event) => event.type === "shot");
  assert.ok(onShot && offShot, "both shots resolved");
  assert.notDeepEqual(
    onShot.landing,
    offShot.landing,
    "the Wind toggle changes the shot's flight",
  );
  assert.notDeepEqual(seededWind, windOff.wind);
});

// ── 3. the chosen stage reaches the server before the match starts ─────────

test("B86.3 the chosen stage reaches the server before the match starts", () => {
  const game = new GameServer();
  joinRoom(game);
  const before = game.stageModel();

  const chosen = {
    mapId: "serenity",
    toggles: { ...DEFAULT_STAGE_TOGGLES, wind: false, return: false, fog: true },
  };
  const out = game.handleIntent("c1", createMessage("room:stage", chosen));
  assert.equal(game.mapId, "serenity", "the server accepted the chosen map");
  assert.deepEqual(game.stageToggles, normaliseStageToggles(chosen.toggles));
  assert.deepEqual(
    game.terrain.heights,
    createTerrainForMap("serenity").heights,
    "the server's terrain is the chosen stage's profile",
  );
  const stageBroadcast = out.find((message) => message.type === "room:stage");
  assert.ok(stageBroadcast, "the server broadcasts its authoritative stage");
  assert.equal(stageBroadcast.mapId, "serenity");
  assert.equal(stageBroadcast.toggles.fog, true);
  assert.ok(
    out.some(
      (message) =>
        message.type === "battle:damage" &&
        message.events.some(
          (event) =>
            event.type === "terrain" && event.mapId === "serenity",
        ),
    ),
    "the new stage's terrain reaches the clients",
  );
  assert.ok(
    out.some((message) => message.type === "turn:state"),
    "the room state is rebroadcast",
  );
  assert.notDeepEqual(
    game.stageModel().hazards,
    before.hazards,
    "the stage model follows the chosen map",
  );

  // Rejection: an unknown map or bad toggle changes nothing and broadcasts
  // nothing.
  const snapshot = JSON.stringify({
    mapId: game.mapId,
    toggles: game.stageToggles,
    heights: game.terrain.heights,
  });
  assert.deepEqual(
    game.handleIntent(
      "c1",
      createMessage("room:stage", { mapId: "nowhere", toggles: game.stageToggles }),
    ),
    [],
    "an unknown stage broadcasts nothing",
  );
  assert.deepEqual(
    game.handleIntent(
      "c1",
      createMessage("room:stage", { mapId: "hollow", toggles: { wind: "loud" } }),
    ),
    [],
    "a bad toggle broadcasts nothing",
  );
  assert.equal(
    JSON.stringify({
      mapId: game.mapId,
      toggles: game.stageToggles,
      heights: game.terrain.heights,
    }),
    snapshot,
    "rejected stage choices leave the server unchanged",
  );

  // The stage is settled before the match: once the match starts, a stage
  // intent is refused unchanged.
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 }));
  game.receive("c2", createMessage("room:tankSelect", { typeId: 0 }));
  game.receive("c1", createMessage("room:ready", { ready: true }));
  const started = game.handleIntent(
    "c2",
    createMessage("room:ready", { ready: true }),
  );
  assert.ok(started.some((message) => message.type === "turn:state"));
  assert.deepEqual(
    game.handleIntent(
      "c1",
      createMessage("room:stage", { mapId: "hollow", toggles: DEFAULT_STAGE_TOGGLES }),
    ),
    [],
    "the stage is fixed once the match starts",
  );
  assert.equal(game.mapId, "serenity");
  assert.equal(isStageWindEnabled(game.stageToggles), false);
});

// ── 4. the client's stage screen (node half; the live DOM is B86.4b) ───────

test("B86.4 the client shell carries the server's stage and the stage intent", () => {
  const game = startMatch({
    stage: {
      mapId: "skyline",
      toggles: { ...DEFAULT_STAGE_TOGGLES, return: false },
    },
  });
  let shell = createShellState();
  shell = applyServerMessage(shell, game.stageMessage());
  assert.equal(shell.mapId, "skyline");
  assert.equal(shell.stageToggles.return, false);
  assert.equal(shell.stageToggles.wind, true);
  // A stage intent is outbound-only: building it changes no rendered state.
  const copy = JSON.stringify(shell);
  const intent = stageIntent(shell.mapId, shell.stageToggles);
  assert.equal(intent.type, "room:stage");
  assert.equal(JSON.stringify(shell), copy, "the intent mutates no state");
});

test("B86.5 the conformance matrix's §8.2 cells report zero violations", () => {
  const cells = buildMatrix().cells;
  const stageCells = cells.filter((cell) => cell.spec.startsWith("spec.md §8.2"));
  assert.ok(stageCells.length >= 4, "the matrix carries the §8.2 stage cells");
  const violating = stageCells.filter((cell) => cell.verdict !== "PASS");
  assert.deepEqual(
    violating.map((cell) => `${cell.subject}: ${cell.verdict}`),
    [],
    "every §8.2 cell PASSes",
  );
  const bySpec = new Set(stageCells.map((cell) => cell.spec));
  assert.ok(bySpec.has("spec.md §8.2 row 1"));
  assert.ok(bySpec.has("spec.md §8.2 row 3"));
  assert.ok(bySpec.has("spec.md §8.2 row 4"));
});

// ── 4 + 3 live: the stage screen shows hazards and toggles, and the chosen
// stage reaches the server in a real browser ──────────────────────────────

async function startStaticServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVE, "--port", "0"], {
      cwd: REPO,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill("SIGTERM");
      } catch {
        /* gone */
      }
      reject(new Error(`timed out starting serve.mjs\n${out}\n${err}`));
    }, 8000);
    child.stdout.on("data", (chunk) => {
      out += chunk.toString();
      const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
      if (m && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ child, base: `http://127.0.0.1:${m[1]}` });
      }
    });
    child.stderr.on("data", (chunk) => {
      err += chunk.toString();
    });
    child.on("error", (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(e);
    });
  });
}

async function stopStaticServer({ child }) {
  if (child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  try {
    child.kill("SIGTERM");
  } catch {
    /* gone */
  }
  await Promise.race([exited, new Promise((r) => setTimeout(r, 2000))]);
  if (child.exitCode === null) {
    try {
      child.kill("SIGKILL");
    } catch {
      /* gone */
    }
  }
}

function runProbe(args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", args, {
      cwd: REPO,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill("SIGKILL");
      } catch {
        /* gone */
      }
      reject(new Error(`b86 browser probe timed out\n${stdout}\n${stderr}`));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on("exit", (status) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

test("B86.4b a real headless browser shows the stage screen's hazards and toggles, and the chosen stage reaches the server", async () => {
  const staticServer = await startStaticServer();
  const game = new GameServer();
  const gameServer = createHostServer({
    host: "127.0.0.1",
    port: 0,
    turnClock: false,
    game,
  });
  await new Promise((resolve, reject) => {
    gameServer.once("error", reject);
    gameServer.listen(0, "127.0.0.1", resolve);
  });
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 60000);
    assert.equal(
      probe.status,
      0,
      `b86 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const line = probe.stdout.trim().split("\n").filter(Boolean).pop();
    const report = JSON.parse(line);

    assert.deepEqual(report.errors.console_errors, [], "zero console errors");
    assert.deepEqual(report.errors.page_errors, [], "zero page errors");
    assert.deepEqual(report.errors.unhandled_rejections, [], "zero unhandled rejections");
    assert.deepEqual(report.errors.bad_responses, [], "no bad responses");
    assert.deepEqual(report.errors.failed_requests, [], "no failed requests");

    // Criterion 4: the stage screen shows the three hazards and eight toggles
    // (seven changeable; version is a version field).
    assert.equal(report.before.hazards.length, 3, "three hazards shown");
    for (const hazard of report.before.hazards) {
      assert.equal(hazard.spawnSlots, 8, `${hazard.id} shows eight spawn slots`);
      assert.ok(hazard.name && hazard.name.length > 0);
    }
    assert.equal(report.before.toggles.length, 8, "eight toggles shown");
    assert.equal(
      report.before.toggles.filter((toggle) => toggle.changeable).length,
      7,
      "seven toggles can be changed",
    );
    assert.equal(
      report.before.toggles.find((toggle) => toggle.id === "version").changeable,
      false,
      "version is a read-only field",
    );
    assert.equal(report.before.mapButtons, 11, "the 11 map buttons remain");
    assert.equal(report.before.stageMapId, "hollow");
    assert.equal(report.before.windOn, "true");
    assert.equal(report.before.returnOn, "true");

    // Criterion 3: the chosen stage reaches the server and both clients
    // re-render from the server's authoritative stage.
    assert.equal(game.mapId, "serenity", "the server holds the chosen stage");
    assert.deepEqual(
      game.terrain.heights,
      createTerrainForMap("serenity").heights,
      "the server's terrain is the chosen stage's",
    );
    for (const key of ["page1", "page2"]) {
      assert.equal(report[key].shellMapId, "serenity", `${key}: shell mapId`);
      assert.equal(report[key].stageMapId, "serenity", `${key}: stage panel map`);
      assert.equal(report[key].heading, "Stage: Serenity", `${key}: stage heading`);
      assert.equal(
        report[key].returnOn,
        "false",
        `${key}: the server's Return toggle reached both clients`,
      );
      assert.equal(report[key].shellReturn, false, `${key}: shell toggle`);
    }
    assert.equal(game.stageToggles.return, false, "the server applied the toggle");
    assert.equal(
      game.terrain.heights.length,
      createTerrainForMap("serenity").heights.length,
    );
  } finally {
    await new Promise((resolve) => {
      gameServer.closeAllConnections?.();
      gameServer.close(() => resolve());
    });
    await stopStaticServer(staticServer);
  }
});
