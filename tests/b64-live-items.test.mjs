// tests/b64-live-items.test.mjs — B64: the live room issues items and a
// player can use one on a shot, with its effect applied by the server.
//
// Criterion 1: a live player has an item in the server state and the HUD
// renders it (node HUD render + real headless Chromium probe B64.3).
// Criterion 2: the player can select/use the item on a shot and the server
// applies its effect (delay term + power bonus from shared/items.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer, createHostServer } from "../server/server.js";
import { createMessage } from "../shared/protocol.js";
import { createHud } from "../client/ui/hud.js";
import { applyServerMessage, createShellState } from "../client/app.js";
import { DELAY_SCALE, shotDelayCost } from "../shared/delay.js";
import { getItem, itemDelayTerm } from "../shared/items.js";
import {
  createProjectile,
  forceMaxFor,
  nativePower,
  stepProjectile,
} from "../shared/ballistics.js";
import {
  DEFAULT_MAP,
  assignSpawnPositions,
  createTerrain,
} from "../shared/terrain.js";
import { groundTiltRadians, tiltedLaunch } from "../shared/tilt.js";
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { muzzlePoint } from "../art/src/mobiles/rig.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b64_probe.py");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

function findByAttr(root, name, value) {
  return allNodes(root).find((n) => n.attributes?.[name] === value);
}

function findAllByAttr(root, name, value) {
  return allNodes(root).filter((n) => n.attributes?.[name] === value);
}

function allText(root) {
  return allNodes(root)
    .map((n) => n.textContent || "")
    .filter(Boolean)
    .join(" ");
}

function startMatch(options = {}) {
  const game = new GameServer(options);
  game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
  game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 })); // Bastion
  game.receive("c2", createMessage("room:tankSelect", { typeId: 5 })); // Sweep
  game.receive("c1", createMessage("room:ready", { ready: true }));
  const out = game.handleIntent("c2", createMessage("room:ready", { ready: true }));
  const state = out.find((m) => m.type === "turn:state");
  assert.ok(state, "the match start emits turn:state");
  return { game, state };
}

function fire(game, clientId, typeId, angle, power, itemId = null) {
  return game.handleIntent(
    clientId,
    createMessage("turn:shot", { typeId, shot: "S1", angle, power, itemId }),
  );
}

function expectedLanding({ typeId, angle, nativeP, anchor, facing, wind, terrain }) {
  const cell = terrain.cellSize;
  // B91/B102: the shot launches from the TILTED muzzle — the offset is
  // rotated by the ground tilt and the world angle carries the tilt.
  const tiltRad = groundTiltRadians(terrain.heights, anchor.x);
  const upright = muzzlePoint(BY_TYPE_ID[typeId], {
    x: anchor.x,
    y: anchor.y,
    facing,
    angle,
  });
  const { launch, worldTheta } = tiltedLaunch({
    anchor,
    muzzle: upright,
    aim: angle,
    facingRight: facing === "right",
    tiltRad,
  });
  const projectile = createProjectile({
    typeId,
    theta: worldTheta,
    power: nativeP,
    position: launch,
    wind: { force: wind.force, angle: wind.angle },
  });
  for (let i = 0; i < 4000; i += 1) {
    stepProjectile(projectile);
    const px = projectile.position.x / 256;
    const py = projectile.position.y / 256;
    const c = Math.floor(px / cell);
    const r = Math.floor(py / cell);
    if (c < 0 || c >= terrain.cols) return { x: px, y: py };
    if (r >= terrain.rows) return { x: px, y: py };
    if (r >= terrain.heights[c]) return { x: px, y: py };
  }
  return { x: projectile.position.x / 256, y: projectile.position.y / 256 };
}

// ── criterion 1: live player has an item; the HUD renders it ───────────────

test("B64.1 the live server issues a player an item in turn:state and the HUD renders it", () => {
  const { state } = startMatch();
  assert.ok(state.players.length === 2);
  for (const player of state.players) {
    assert.ok(Array.isArray(player.items) && player.items.length > 0, `slot ${player.slot} owns an item`);
    assert.ok(player.item, `slot ${player.slot} has a carried item`);
    const item = player.item;
    assert.equal(item.id, "empower");
    assert.equal(item.ourName, "Empower");
    assert.equal(item.delay, getItem("empower").delay);
    assert.ok(!("originalName" in item), "the public item summary never exposes originalName");
    assert.equal(item.delay, 150);
  }

  // The client shell keeps the server's authoritative inventory.
  const shellState = applyServerMessage(createShellState(), state);
  const active = state.players.find((p) => p.slot === state.activeSlot);
  assert.deepEqual(
    shellState.players.find((p) => p.slot === state.activeSlot).items,
    active.items,
  );

  // The HUD renders the active player's item: non-empty bar, one filled
  // slot with our name and delay cost, and a selectable item button.
  let selected = null;
  const hud = createHud(
    {
      source: "server",
      mobile: active.typeId,
      shot: "S1",
      angle: 45,
      power: 60,
      tick: 0,
      turn: state.turn,
      delay: active.delay,
      wind: state.wind,
      item: active.item,
      items: active.items,
      hp: active.hp,
      shield: active.shield,
      players: state.players,
      activeSlot: state.activeSlot,
    },
    { onItemSelect: (entry) => { selected = entry; } },
  );
  const root = hud.render(makeFakeDocument());
  const bar = findByAttr(root, "data-element", "itemBar");
  assert.ok(bar, "item bar is rendered");
  assert.equal(bar.attributes["data-empty"], "false", "the item bar is not empty");
  assert.equal(bar.attributes["data-item-id"], "empower");
  const filled = findByAttr(root, "data-role", "item-slot", "true");
  assert.ok(filled, "a filled item slot is rendered");
  assert.match(allText(filled), /Empower/);
  assert.match(allText(filled), /Delay: 150/);

  const button = findByAttr(root, "data-role", "item-button");
  assert.ok(button, "the mounted item control is rendered");
  assert.ok(button.attributes["data-role"] !== undefined);
  assert.equal(button.attributes["data-item-id"], "empower");
  assert.match(button.textContent, /Empower/);
  assert.equal(typeof button.listeners.click[0], "function");
  button.listeners.click[0]({ preventDefault() {} });
  assert.deepEqual(selected, active.items[0], "clicking the item button selects the item");
});

// ── criterion 2: select/use the item; server applies its effect ─────────────

test("B64.2 using an item on a shot sends it in the intent and the server applies its delay and power effects", () => {
  const { game, state } = startMatch();
  assert.equal(game.activeSlot(), 1);
  const player = game.room.players.find((p) => p.slot === 1);
  const item = getItem("empower");

  // A forged item (not owned) is refused with no mutation or broadcast.
  const beforeRoom = JSON.stringify(game.room.snapshot());
  const forged = fire(game, player.id, 5, 45, 60, "volley");
  assert.deepEqual(forged, [], "an unowned itemId is refused and broadcasts nothing");
  assert.equal(JSON.stringify(game.room.snapshot()), beforeRoom, "the room is unchanged");
  assert.equal(game.room.lastShotIntent, null, "no forged intent was recorded");

  // Use the owned item on the shot: the server computes with the item's
  // delay term and power bonus (shared/items.js's declared effect).
  const wind = { force: game.wind.force, angle: game.wind.angle };
  const delayBefore = game.room.delays[1];
  const messages = fire(game, player.id, 5, 45, 60, "empower");
  const events = messages.find((m) => m.type === "battle:damage").events;
  const shotEvent = events.find((e) => e.type === "shot");
  assert.equal(shotEvent.itemId, "empower", "the shot event records the used item");
  assert.equal(game.lastShot.itemId, "empower");
  assert.equal(game.room.lastShotIntent.itemId, "empower", "the intent carried itemId");

  const baseP = nativePower(60, forceMaxFor(5));
  const expectedP = Math.round(baseP * (1 + item.params.powerBonusFraction));
  assert.equal(baseP, 210);
  assert.equal(expectedP, 279);
  assert.equal(shotEvent.nativePower, expectedP, "the item's power bonus scaled native P");

  const placements = assignSpawnPositions(DEFAULT_MAP.id, 2, "ordered", 0).placements;
  const boosted = expectedLanding({
    typeId: 5,
    angle: 45,
    nativeP: expectedP,
    anchor: placements[1],
    facing: "left",
    wind,
    terrain: createTerrain(),
  });
  const unboosted = expectedLanding({
    typeId: 5,
    angle: 45,
    nativeP: baseP,
    anchor: placements[1],
    facing: "left",
    wind,
    terrain: createTerrain(),
  });
  assert.ok(
    Math.abs(shotEvent.landing.x - boosted.x) < 0.01 &&
      Math.abs(shotEvent.landing.y - boosted.y) < 0.01,
    `the shot landed on the item-boosted trajectory (${boosted.x.toFixed(2)},${boosted.y.toFixed(2)})`,
  );
  assert.ok(
    Math.hypot(shotEvent.landing.x - unboosted.x, shotEvent.landing.y - unboosted.y) > 50,
    "the item's power bonus changed the shot's landing",
  );

  // B79: delay is ADDED (x10 stored scale), with the item's table delay term
  // joining the shot cost.
  const expectedDelta = DELAY_SCALE * (shotDelayCost(5, "S1") + itemDelayTerm(item));
  const expectedStored = delayBefore + expectedDelta;
  assert.equal(expectedDelta, 4000);
  assert.equal(game.room.delays[1], expectedStored, "item delay term added with shot cost");

  // The item is consumed: the post-shot authoritative state no longer has
  // it in the shooter's inventory, while the other player keeps theirs.
  const afterState = messages.find((m) => m.type === "turn:state");
  const shooter = afterState.players.find((p) => p.slot === 1);
  assert.deepEqual(shooter.items, [], "the used item left the shooter's inventory");
  assert.equal(shooter.item, null, "the shooter has no carried item after use");
  assert.equal(shooter.delay, Math.floor(expectedStored / 10), "turn:state carries the displayed delay");
  const other = afterState.players.find((p) => p.slot === 0);
  assert.equal(other.items.length, 1, "the other player's item is untouched");

  // The consumed item cannot be reused on a later turn.
  fire(game, "c1", 0, 10, 50, null);
  if (game.activeSlot() === 1) {
    const reuse = fire(game, player.id, 5, 45, 60, "empower");
    assert.deepEqual(reuse, [], "a consumed item cannot be used again");
  } else {
    assert.equal(
      game.shotIsLegal(
        player.id,
        createMessage("turn:shot", { typeId: 5, shot: "S1", angle: 45, power: 60, itemId: "empower" }),
      ),
      false,
      "the consumed item is no longer legal on a shot",
    );
  }
});

// ── browser: mounted HUD renders the item, select + Fire uses it ───────────

function startStaticServer() {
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
      try { child.kill("SIGTERM"); } catch { /* gone */ }
      reject(new Error(`timed out starting serve.mjs\n${out}\n${err}`));
    }, 8000);
    child.stdout.on("data", (chunk) => {
      out += chunk.toString();
      const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
      if (m && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ child, port: Number(m[1]), base: `http://127.0.0.1:${m[1]}` });
      }
    });
    child.stderr.on("data", (chunk) => { err += chunk.toString(); });
    child.on("error", (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(e);
    });
    child.on("exit", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`serve.mjs exited (${code ?? signal})\n${err}`));
    });
  });
}

async function stopStaticServer(server) {
  const { child } = server;
  if (child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  try { child.kill("SIGTERM"); } catch { /* gone */ }
  await Promise.race([exited, sleep(2000)]);
  if (child.exitCode === null) {
    try { child.kill("SIGKILL"); } catch { /* gone */ }
  }
}

async function startGameServer() {
  const server = createHostServer({ host: "127.0.0.1", port: 0, turnClock: false });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return server;
}

async function stopGameServer(server) {
  await new Promise((resolve) => {
    server.closeAllConnections?.();
    server.close(() => resolve());
  });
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
      try { child.kill("SIGKILL"); } catch { /* gone */ }
      reject(new Error(`b64 browser probe timed out\n${stdout}\n${stderr}`));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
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

function parseProbe(probe) {
  assert.equal(
    probe.status,
    0,
    `b64 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
  );
  const line = probe.stdout.trim().split("\n").filter(Boolean).pop();
  try {
    return JSON.parse(line);
  } catch {
    assert.fail(`b64 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
  }
}

test("B64.3 a real browser: the live HUD renders the item, the mounted item button selects it for Fire, and the server applies its effect", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 120000);
    const report = parseProbe(probe);

    assert.deepEqual(report.errors.console_errors, [], "console errors");
    assert.deepEqual(report.errors.page_errors, [], "page errors");
    assert.deepEqual(report.errors.unhandled_rejections, [], "unhandled rejections");
    assert.deepEqual(report.errors.bad_responses, [], "4xx/5xx responses");
    assert.deepEqual(report.errors.failed_requests, [], "failed requests");

    assert.equal(report.active_slot, 1);
    const item = getItem("empower");

    // Both clients' mounted HUDs render the active player's server item.
    for (const key of ["page1", "page2"]) {
      const before = report.before[key];
      assert.equal(before.activeSlot, 1);
      assert.ok(Array.isArray(before.activeItems) && before.activeItems.length === 1);
      assert.equal(before.activeItems[0].id, "empower");
      assert.equal(before.activeItems[0].ourName, "Empower");
      assert.equal(before.itemBarEmpty, "false", `${key}: item bar is not empty`);
      assert.equal(before.itemBarId, "empower", `${key}: item bar carries the item id`);
      assert.equal(before.filledCount, 1, `${key}: one filled item slot`);
      assert.ok(before.filledText.some((t) => t.includes("Empower")), `${key}: name rendered`);
      assert.ok(before.filledText.some((t) => t.includes("Delay: 150")), `${key}: delay rendered`);
      assert.ok(before.buttonIds.includes("empower"), `${key}: item button rendered`);
      assert.ok(before.buttonLabels.some((t) => t === "Empower"), `${key}: button labelled`);
    }

    // Clicking the item button selected it for Fire.
    assert.equal(report.selected.aim.itemId, "empower");
    assert.ok(report.selected.hud.selectedButtons.includes("empower"));
    assert.equal(report.after_aim.itemId, "empower", "the selection survived the pointer aim");

    // The server resolved the shot with the item's effects.
    const shot = report.after.shot;
    assert.ok(shot, "the server's shot event arrived");
    assert.equal(shot.itemId, "empower");
    const baseP = nativePower(60, forceMaxFor(5));
    const expectedP = Math.round(baseP * (1 + item.params.powerBonusFraction));
    assert.equal(shot.nativePower, expectedP, "the item's power bonus scaled native P");

    const beforeState = report.before.state;
    const placements = assignSpawnPositions(DEFAULT_MAP.id, 2, "ordered", 0).placements;
    const boosted = expectedLanding({
      typeId: 5,
      angle: 45,
      nativeP: expectedP,
      anchor: placements[1],
      facing: "left",
      wind: beforeState.wind,
      terrain: createTerrain(),
    });
    const unboosted = expectedLanding({
      typeId: 5,
      angle: 45,
      nativeP: baseP,
      anchor: placements[1],
      facing: "left",
      wind: beforeState.wind,
      terrain: createTerrain(),
    });
    assert.ok(
      Math.abs(shot.landing.x - boosted.x) < 0.01 &&
        Math.abs(shot.landing.y - boosted.y) < 0.01,
      "the live shot landed on the item-boosted trajectory",
    );
    assert.ok(
      Math.hypot(shot.landing.x - unboosted.x, shot.landing.y - unboosted.y) > 50,
      "the item's power bonus visibly changed the live shot",
    );

    const afterState = report.after.state;
    const shooter = afterState.players.find((p) => p.slot === 1);
    const beforeShooter = beforeState.players.find((p) => p.slot === 1);
    const expectedDelay =
      beforeShooter.delay + shotDelayCost(5, "S1") + itemDelayTerm(item);
    assert.equal(expectedDelay, 880);
    assert.equal(shooter.delay, expectedDelay, "the server applied the item delay term upward");
    assert.deepEqual(shooter.items, [], "the item was consumed on use");
    assert.equal(shooter.item, null);
    assert.equal(afterState.players.find((p) => p.slot === 0).items.length, 1);
    // Both clients see the shooter's consumed inventory in the shell state.
    for (const key of ["page1", "page2"]) {
      assert.equal(report.after[key].activeSlot, 0);
      assert.ok(Array.isArray(report.after[key].activeItems) && report.after[key].activeItems.length === 1);
    }
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});
