// tests/b85-super-shot-lock.test.mjs — B85: the super shot has a lock.
//
// Criterion 1: firing an SS locks the shooter's super shot for their next 4
//   OWN turns (own turns, not rounds).
// Criterion 2: the lock is visible to the shooter and the other player
//   (turn:state player rows + the live HUD attributes, real browser probe).
// Criterion 3: the lock releases after the fourth own turn.
// Criterion 4: the lock does not stop the player being hit, moving, or using
//   an item.
// Criterion 5: the SS shot itself keeps its measured behaviour: its delay
//   cost (800 / 840), the shared projectile/damage formula and its shot type.
// Criterion 6: this file fires an SS and asserts the lock sets, counts down
//   over four own turns, and releases.
// Criterion 7: the conformance matrix's §6 cells report zero violations.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer, createHostServer } from "../server/server.js";
import { createMessage } from "../shared/protocol.js";
import {
  SUPER_SHOT_LOCK_OWN_TURNS,
  canFireShotWithSuperShotLock,
  isSuperShotLocked,
  shotDamage,
  spendOwnTurnForSuperShotLock,
  superShotLockAfterFiring,
} from "../shared/damage.js";
import { delayIncrement, shotDelayCost } from "../shared/delay.js";
import { applyServerMessage, createShellState } from "../client/app.js";
import { buildMatrix } from "../scripts/conformance-report.mjs";
import { groundTiltRadians, tiltedLaunch } from "../shared/tilt.js";
import {
  createProjectile,
  forceMaxFor,
  nativePower,
  stepProjectile,
} from "../shared/ballistics.js";
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { muzzlePoint } from "../art/src/mobiles/rig.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b85_probe.py");

function startMatch() {
  const game = new GameServer();
  game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
  game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 })); // Bastion
  game.receive("c2", createMessage("room:tankSelect", { typeId: 5 })); // Sweep
  game.receive("c1", createMessage("room:ready", { ready: true }));
  game.handleIntent("c2", createMessage("room:ready", { ready: true }));
  return game;
}

function fire(game, clientId, typeId, shot, angle = 45, power = 60, itemId = null) {
  return game.handleIntent(
    clientId,
    createMessage("turn:shot", { typeId, shot, angle, power, itemId }),
  );
}

function eventsOf(messages) {
  const battle = messages.find((m) => m.type === "battle:damage");
  return battle ? battle.events : [];
}

/** B91/B101: the landing point of an intent, from the muzzle and shared
 * physics — the same computation the server resolves the shot with. */
function predictLanding(game, clientId, typeId, angle, powerPercent) {
  const shooter = game.combatants.get(clientId);
  const facing = shooter.side === "left" ? "right" : "left";
  // B91/B102: the shot launches from the TILTED muzzle — the offset is
  // rotated by the ground tilt and the world angle carries the tilt.
  const anchor = { x: shooter.x, y: shooter.y };
  const tiltRad = groundTiltRadians(game.terrain.heights, anchor.x);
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
    power: nativePower(powerPercent, forceMaxFor(typeId)),
    position: launch,
    wind: { force: game.wind.force, angle: game.wind.angle },
  });
  const terrain = game.terrain;
  const cell = terrain.cellSize;
  for (let i = 0; i < 4000; i += 1) {
    stepProjectile(projectile);
    const px = projectile.position.x / 256;
    const py = projectile.position.y / 256;
    const c = Math.floor(px / cell);
    const r = Math.floor(py / cell);
    if (c < 0 || c >= terrain.cols || r >= terrain.rows || r >= terrain.heights[c]) {
      return { x: px, y: py };
    }
  }
  return { x: projectile.position.x / 256, y: projectile.position.y / 256 };
}

function stateOf(messages) {
  return messages.find((m) => m.type === "turn:state");
}

function lockOf(game, playerId) {
  return game.superShotLocks.get(playerId) ?? 0;
}

function activePlayer(game) {
  return game.room.players.find((p) => p.slot === game.activeSlot());
}

// Advance opponent passes until `clientId` is the active player, without
// touching that player's own turns/lock.
function ensureActive(game, clientId) {
  for (let guard = 0; guard < 30; guard += 1) {
    const active = activePlayer(game);
    if (active && active.id === clientId) return;
    const other = active;
    const tank = other.typeId;
    const out = fire(game, other.id, tank, "S1", 45, 60);
    assert.ok(out.length > 0, `pass by ${other.id} resolved`);
  }
  assert.fail(`${clientId} never became active`);
}

// ── 1 + 3 + 6. lock sets, counts own turns, releases ───────────────────────

test("B85.1/3/6 firing an SS locks the super shot for the shooter's next 4 own turns and releases after the fourth", () => {
  const game = startMatch();
  // Slot 1 (Sweep) passes; slot 0 (Bastion) fires the SS.
  fire(game, "c2", 5, "S1", 45, 60);
  assert.equal(game.activeSlot(), 0);
  const delayBefore = game.room.delays[0];
  const ss = fire(game, "c1", 0, "SS", 45, 60);
  const shotEvent = eventsOf(ss).find((e) => e.type === "shot");
  assert.ok(shotEvent, "the SS shot resolved");
  assert.equal(shotEvent.shot, "SS", "the resolved shot is the super shot");
  assert.equal(
    game.room.delays[0] - delayBefore,
    delayIncrement(0, "SS", 0, 0),
    "the SS shot charges the table's SS shot cost (x10)",
  );
  assert.equal(shotDelayCost(0, "SS"), 800);
  assert.equal(lockOf(game, "c1"), 4, "the SS lock is set to 4 own turns");
  assert.equal(SUPER_SHOT_LOCK_OWN_TURNS, 4);
  assert.equal(superShotLockAfterFiring(), 4);
  assert.equal(spendOwnTurnForSuperShotLock(4), 3);
  assert.equal(isSuperShotLocked(4), true);
  assert.equal(canFireShotWithSuperShotLock(4, "SS"), false);
  assert.equal(canFireShotWithSuperShotLock(4, "S1"), true);

  // Both player rows in the broadcast turn:state show the lock state.
  const started = stateOf(ss);
  assert.equal(started.players.find((p) => p.slot === 0).ssLock, 4);
  assert.equal(started.players.find((p) => p.slot === 1).ssLock, 0);

  // Count four of the shooter's OWN turns. Opponent turns do not count.
  let ownTurns = 0;
  for (let guard = 0; guard < 40 && ownTurns < 4; guard += 1) {
    const active = activePlayer(game);
    if (active.id === "c1") {
      assert.equal(game.activeSlot(), 0);
      const ssLegal = game.shotIsLegal(
        "c1",
        createMessage("turn:shot", { typeId: 0, shot: "SS", angle: 45, power: 60, itemId: null }),
      );
      assert.equal(ssLegal, false, `own turn ${ownTurns + 1}: SS is locked`);
      const refused = fire(game, "c1", 0, "SS", 45, 60);
      assert.deepEqual(refused, [], "a locked SS shot is refused and broadcasts nothing");
      // A normal shot is permitted and spends this own turn's lock count.
      const before = lockOf(game, "c1");
      const out = fire(game, "c1", 0, "S1", 45, 60);
      assert.ok(out.length > 0, "S1 still resolves while SS is locked");
      ownTurns += 1;
      assert.equal(
        lockOf(game, "c1"),
        before - 1,
        `own turn ${ownTurns}: the lock counts down (${before} -> ${lockOf(game, "c1")})`,
      );
      assert.equal(
        stateOf(out).players.find((p) => p.slot === 0).ssLock,
        before - 1,
        "turn:state carries the counted-down lock",
      );
    } else {
      const before = lockOf(game, "c1");
      fire(game, active.id, active.typeId, "S1", 45, 60);
      assert.equal(
        lockOf(game, "c1"),
        before,
        "an opponent's turn does not count down the shooter's own-turn lock",
      );
    }
  }
  assert.equal(ownTurns, 4, "the lock counted down over four own turns");
  assert.equal(lockOf(game, "c1"), 0, "the lock released after the fourth own turn");

  // With the lock released the shooter can fire the SS normally again.
  ensureActive(game, "c1");
  assert.equal(
    game.shotIsLegal(
      "c1",
      createMessage("turn:shot", { typeId: 0, shot: "SS", angle: 45, power: 60, itemId: null }),
    ),
    true,
    "SS is legal again after the fourth own turn",
  );
  const again = fire(game, "c1", 0, "SS", 45, 60);
  assert.ok(again.length > 0, "the SS fires again");
  assert.equal(lockOf(game, "c1"), 4, "firing SS again re-arms the 4-own-turn lock");
});

test("B85.3b a turn that expires by timeout is still one of the shooter's own turns", () => {
  const game = startMatch();
  fire(game, "c2", 5, "S1", 45, 60);
  fire(game, "c1", 0, "SS", 45, 60);
  assert.equal(lockOf(game, "c1"), 4);
  ensureActive(game, "c1");
  // Expire the locked player's active turn with the existing B70 timeout.
  for (let i = 0; i < 400; i += 1) {
    const result = game.tick();
    if (result.turnExpired) break;
  }
  assert.equal(lockOf(game, "c1"), 3, "the timeout pass counted one own turn");
  assert.notEqual(game.activeSlot(), 0, "the turn passed on");
});

// ── 2. the lock is visible to both players ────────────────────────────────

test("B85.2 the lock is carried on both players' turn:state rows and stays visible on every client", () => {
  const game = startMatch();
  fire(game, "c2", 5, "S1", 45, 60);
  const ss = fire(game, "c1", 0, "SS", 45, 60);
  const state = stateOf(ss);
  assert.equal(state.players.find((p) => p.slot === 0).ssLock, 4);
  assert.equal(state.players.find((p) => p.slot === 1).ssLock, 0);

  // Both clients fold the same broadcast turn:state into their shell state.
  let shellA = createShellState();
  let shellB = createShellState();
  shellA = applyServerMessage(shellA, state);
  shellB = applyServerMessage(shellB, state);
  for (const [name, shell] of [["shooter", shellA], ["other player", shellB]]) {
    const shooter = shell.players.find((p) => p.slot === 0);
    const other = shell.players.find((p) => p.slot === 1);
    assert.equal(shooter.ssLock, 4, `${name}: the shooter's lock is in its state`);
    assert.equal(other.ssLock, 0, `${name}: the other player's state carries it too`);
  }
});

// ── 4. lock does not stop being hit, moving, or using an item ─────────────

test("B85.4 the lock does not stop the player being hit, moving, or using an item", () => {
  const game = startMatch();
  fire(game, "c2", 5, "S1", 45, 60);
  fire(game, "c1", 0, "SS", 45, 60);
  assert.equal(lockOf(game, "c1"), 4);
  // Right after the SS the opponent (Sweep, slot 1) is active; advance its
  // off-map passes until the locked Bastion's own turn is active.
  ensureActive(game, "c1");
  const locked = game.combatants.get("c1");

  // Moving: on the locked player's own active turn it can still walk.
  const xBefore = locked.x;
  const move = createMessage("turn:move", { direction: "right" });
  assert.equal(game.moveIsLegal("c1", move), true, "the locked player can move");
  const moveOut = game.handleIntent("c1", move);
  assert.ok(moveOut.length > 0, "the move resolved");
  assert.ok(locked.x > xBefore, "the locked player moved");
  assert.equal(lockOf(game, "c1"), 4, "moving does not spend an own turn's lock count");

  // Using an item: on the same own turn the locked player can fire S1 with
  // its carried Empower item; the item's effect applies and it is consumed.
  assert.deepEqual(
    game._inventoryItems("c1").map((i) => i.id),
    ["empower"],
    "the locked player still holds its item",
  );
  const delayBefore = game.room.delays[0];
  const itemOut = fire(game, "c1", 0, "S1", 45, 60, "empower");
  const itemShot = eventsOf(itemOut).find((e) => e.type === "shot");
  assert.ok(itemShot, "the shot with the item resolved while SS is locked");
  assert.equal(itemShot.itemId, "empower", "the item was used on the shot");
  assert.equal(
    game.room.delays[0] - delayBefore,
    delayIncrement(0, "S1", 0, 150),
    "the item's delay term joined the shot's cost",
  );
  assert.deepEqual(game._inventoryItems("c1"), [], "the item was consumed");
  assert.equal(lockOf(game, "c1"), 3, "the own turn counted down the lock");

  // Being hit: the locked Bastion still takes damage from a blast. Sweep
  // fires its short 50°/10% shot; B101 maps the aim to the world angle
  // (130° — the shot flies behind Sweep), so stand the locked Bastion at
  // the shot's landing point: the blast lands exactly on it.
  ensureActive(game, "c2");
  const landing = predictLanding(game, "c2", 5, 50, 10);
  locked.x = landing.x;
  locked.y = landing.y;
  const lockBeforeHit = lockOf(game, "c1");
  assert.ok(lockBeforeHit > 0, "the Bastion is still locked when the hit lands");
  const hpBefore = locked.hp;
  const hitOut = fire(game, "c2", 5, "S1", 50, 10);
  const hit = eventsOf(hitOut)
    .find((e) => e.type === "damage")
    ?.hits.find((h) => h.id === "c1");
  assert.ok(hit, "the locked player is still hittable");
  assert.ok(locked.hp < hpBefore, `locked HP fell ${hpBefore} -> ${locked.hp}`);
  assert.equal(lockOf(game, "c1"), lockBeforeHit, "being hit does not change the lock");
});

// ── 5. the SS shot itself keeps its measured behaviour ────────────────────

test("B85.5 the SS shot keeps its table cost, measured damage formula and shot event", () => {
  const game = startMatch();
  fire(game, "c2", 5, "S1", 45, 60);
  const delayBefore = game.room.delays[0];
  const targetBefore = { ...game.combatants.get("c2") };
  const messages = fire(game, "c1", 0, "SS", 25, 48);
  const events = eventsOf(messages);
  const shot = events.find((e) => e.type === "shot");
  assert.equal(shot.shot, "SS");
  assert.equal(shot.typeId, 0);
  assert.equal(shot.angle, 25);
  assert.equal(shot.power, 48);
  assert.ok(shot.launch && shot.landing && shot.ticks > 0, "the SS has its projectile flight");
  const damage = events.find((e) => e.type === "damage");
  const hit = damage.hits.find((h) => h.slot === 1);
  assert.ok(hit, "the SS blast hit slot 1");
  const distance = Math.hypot(
    shot.landing.x - targetBefore.x,
    shot.landing.y - targetBefore.y,
  );
  assert.ok(distance < 25, `the SS landed inside the 25 px blast radius (${distance.toFixed(1)})`);
  assert.equal(
    hit.damage,
    shotDamage(0, "SS", 25, distance),
    "the SS damage is the shared measured formula",
  );
  assert.equal(game.room.delays[0] - delayBefore, delayIncrement(0, "SS", 0, 0));
  assert.equal(delayIncrement(0, "SS", 0, 0), 10 * 800);
  assert.equal(delayIncrement(13, "SS", 0, 0), 10 * 840, "the 840-SS mobiles keep their table cost");
});

// ── 7. conformance §6 cells ────────────────────────────────────────────────

test("B85.7 the conformance matrix's §6 cells report zero violations", () => {
  const matrix = buildMatrix();
  const shotLockCells = matrix.cells.filter(
    (cell) => cell.spec === "spec.md §6 row 3",
  );
  assert.ok(shotLockCells.length > 0, "the matrix has the §6 row-3 SS-lock cell");
  for (const cell of shotLockCells) {
    assert.notEqual(
      cell.verdict,
      "VIOLATION",
      `cell "${cell.subject}" is still a VIOLATION: ${cell.observed}`,
    );
  }
  const lockCell = shotLockCells.find((cell) =>
    /super shot locks for the shooter's next 4 own turns/i.test(cell.subject),
  );
  assert.ok(lockCell, "the super-shot lock cell exists");
  assert.equal(lockCell.verdict, "PASS", `super-shot lock cell: ${lockCell.observed}`);
});

// ── 2. real browser: the lock is visible on both clients' HUD ─────────────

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
    child.on("exit", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`serve.mjs exited (${code ?? signal})\n${err}`));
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
      reject(new Error(`b85 browser probe timed out\n${stdout}\n${stderr}`));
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

function parseProbe(probe) {
  assert.equal(
    probe.status,
    0,
    `b85 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
  );
  const line = probe.stdout.trim().split("\n").filter(Boolean).pop();
  try {
    return JSON.parse(line);
  } catch {
    assert.fail(`b85 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
  }
}

test("B85.2b a real headless browser shows the lock to the shooter and the other player", async () => {
  const staticServer = await startStaticServer();
  const gameServer = createHostServer({
    host: "127.0.0.1",
    port: 0,
    turnClock: false,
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
    const report = parseProbe(probe);
    assert.deepEqual(report.errors.console_errors, [], "zero console errors");
    assert.deepEqual(report.errors.page_errors, [], "zero page errors");
    assert.deepEqual(report.errors.unhandled_rejections, [], "zero unhandled rejections");
    assert.deepEqual(report.errors.bad_responses, [], "no bad responses");
    assert.deepEqual(report.errors.failed_requests, [], "no failed requests");

    for (const key of ["page1", "page2"]) {
      const afterSS = report.afterSS[key];
      assert.equal(afterSS.shellSSLock, 4, `${key}: shell carries the shooter's lock 4`);
      assert.equal(afterSS.rosterLock, "4", `${key}: the roster row shows the lock`);
      const active = report.activeLocked[key];
      assert.equal(active.ssButtonLocked, "true", `${key}: the SS button shows locked for the active shooter`);
      assert.ok(
        /locked for 4 more own turns/.test(active.ssButtonLabel),
        `${key}: the SS button's accessible label names the lock (${active.ssButtonLabel})`,
      );
      const afterOwn = report.afterOwnTurn[key];
      assert.equal(afterOwn.rosterLock, "3", `${key}: after one own turn the row shows 3`);
      assert.equal(afterOwn.shellSSLock, 3, `${key}: shell carries the counted-down lock 3`);
    }
  } finally {
    await new Promise((resolve) => {
      gameServer.closeAllConnections?.();
      gameServer.close(() => resolve());
    });
    await stopStaticServer(staticServer);
  }
});
