// tests/b84-fall-death.test.mjs — B84: falling into a crater does not kill.
//
// Criterion 1: when a blast removes the ground under a mobile, the mobile FALLS.
// Criterion 2: a mobile that falls into the water / out of the world DIES
//   outright — the spec's §10 row 6 instant dead state, not a damage number.
// Criterion 3: the death is reported to BOTH clients and the mobile is removed
//   from the turn order.
// Criterion 4: the fall is animated in the frame the player is watching (real
//   headless Chromium probe, fail-closed).
// Criterion 5: a test blasts the ground under a mobile and asserts it fell,
//   died, and that the death reached both clients.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer, createHostServer } from "../server/server.js";
import { createMessage, decodeMessage, encodeMessage } from "../shared/protocol.js";
import {
  DAMAGE_CONSTANTS,
  applyFallDamage,
  fallDamage,
  isDead,
  isOutOfWorld,
  killByFall,
} from "../shared/damage.js";
import { assignSpawnPositions, surfaceYAtColumn } from "../shared/terrain.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b84_probe.py");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startTwoPlayerMatch() {
  const game = new GameServer();
  game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
  game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 })); // Bastion
  game.receive("c2", createMessage("room:tankSelect", { typeId: 5 })); // Sweep
  game.receive("c1", createMessage("room:ready", { ready: true }));
  game.handleIntent("c2", createMessage("room:ready", { ready: true }));
  return game;
}

function fire(game, id, typeId, angle, power) {
  return game.handleIntent(
    id,
    createMessage("turn:shot", { typeId, shot: "S1", angle, power, itemId: null }),
  );
}

function eventsOf(messages) {
  const battle = messages.find((m) => m.type === "battle:damage");
  return battle ? battle.events : [];
}

// ── 1. the blast removes the ground and the mobile falls ───────────────────

test("B84.1 a blast that removes the ground under a mobile makes the mobile fall", () => {
  const game = startTwoPlayerMatch();
  const before = { ...game.combatants.get("c2") };
  // Slot 1 passes off-map; slot 0's shot (B91: from the muzzle; B102: the
  // ground tilts it) lands at column 89 and its crater lowers the ground
  // under slot 1 (x=898, column 89).
  fire(game, "c2", 5, 45, 60);
  const messages = fire(game, "c1", 0, 25, 48);
  const events = eventsOf(messages);
  const crater = events.find((e) => e.type === "crater");
  assert.ok(crater, "the blast carved a crater");
  const fall = events.find((e) => e.type === "fall");
  assert.ok(fall, "the blast reports the fall");
  const fallen = fall.falls.find((f) => f.slot === 1);
  assert.ok(fallen, "slot 1 fell");
  assert.equal(fallen.dead, false, "the ground is still solid below the crater");
  assert.equal(fallen.fromY, before.y);
  const combatant = game.combatants.get("c2");
  const col = Math.floor(combatant.x / game.terrain.cellSize);
  const expectedY = surfaceYAtColumn(game.terrain.heights, col);
  assert.ok(expectedY > before.y, "the new surface is lower than the old one");
  assert.equal(combatant.y, expectedY, "the mobile fell to the new surface");
  assert.equal(fallen.toY, expectedY);
  assert.equal(combatant.alive, true, "a fall onto solid ground does not kill");
  const state = messages.find((m) => m.type === "turn:state");
  assert.equal(
    state.players.find((p) => p.slot === 1).y,
    expectedY,
    "turn:state carries the fallen y",
  );
});

// ── 2. the fall/drown rule is an instant dead state, not a damage number ────

test("B84.2 a mobile that falls out of the world dies outright with no fall-damage number", () => {
  assert.equal(DAMAGE_CONSTANTS.fall.instantDeath, true);
  assert.equal(fallDamage(300), 0, "there is no fall-damage number");
  assert.equal(isOutOfWorld(719, 720), false);
  assert.equal(isOutOfWorld(720, 720), true);

  const c = {
    id: "x",
    hp: 950,
    shield: 220,
    alive: true,
  };
  assert.equal(applyFallDamage(c, 10000), true);
  assert.equal(c.alive, false, "the instant dead state");
  assert.equal(c.hp, 950, "no fall-damage number was subtracted from HP");
  assert.equal(c.shield, 220);
  assert.equal(isDead(c), true);
  assert.equal(killByFall(c), false, "already dead");
});

test("B84.2b a real blast that removes the last ground under a mobile kills it outright (no damage number, no score)", () => {
  const game = startTwoPlayerMatch();
  // Fixture: a deep basin. Slot 1 (Sweep) fires first and its own shot
  // flies BEHIND it (B101: the shot leaves the way the barrel points) —
  // a harmless crater. Slot 0's blast is the one that removes the last
  // solid ground under slot 1: it stands at column 76 — inside the
  // blast's crater columns, 36 px from the landing point, outside the
  // 25 px blast radius, so the death is the instant fall and no damage
  // number touches it.
  game.terrain.heights.fill(game.terrain.rows - 3);
  const target = game.combatants.get("c2");
  target.x = 760;
  target.y = 400;
  fire(game, "c2", 5, 45, 60);
  const messages = fire(game, "c1", 0, 13, 55);
  const events = eventsOf(messages);
  const fall = events.find((e) => e.type === "fall");
  assert.ok(fall, "the blast reports the fall");
  const fallen = fall.falls.find((f) => f.slot === 1);
  assert.ok(fallen, "slot 1 fell");
  assert.equal(fallen.dead, true, "no ground left -> falls out of the world");
  assert.equal(fallen.toY, game.terrain.rows * game.terrain.cellSize);
  assert.equal(target.alive, false, "the instant dead state");
  assert.equal(target.hp, 1000, "no fall-damage number touched HP");
  assert.equal(target.shield, 0);
  const damage = events.find((e) => e.type === "damage");
  assert.ok(
    !damage || !damage.hits.some((h) => h.slot === 1),
    "the death is not a blast-damage number",
  );
  const result = events.find((e) => e.type === "result");
  assert.ok(result, "the last standing mobile wins");
  assert.equal(result.winnerId, "c1");
  assert.equal(result.scores.find((s) => s.name === "One").score, 0, "no damage number means no score");
  const state = messages.find((m) => m.type === "turn:state");
  assert.equal(state.players.find((p) => p.slot === 1).alive, false);
  assert.deepEqual(state.order, [], "the fallen mobile is out of the turn order");
});

test("B84.3 a fall death is removed from the turn order while the match continues", () => {
  // Three players: one falls out, two remain alive, no result yet.
  const game = new GameServer();
  for (const [id, name] of [["c1", "One"], ["c2", "Two"], ["c3", "Three"]]) {
    game.receive(id, createMessage("room:join", { roomId: "r1", displayName: name }));
  }
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 }));
  game.receive("c2", createMessage("room:tankSelect", { typeId: 5 }));
  game.receive("c3", createMessage("room:tankSelect", { typeId: 0 }));
  game.receive("c1", createMessage("room:ready", { ready: true }));
  game.receive("c2", createMessage("room:ready", { ready: true }));
  game.handleIntent("c3", createMessage("room:ready", { ready: true }));
  game.terrain.heights.fill(game.terrain.rows - 3);
  const target = game.combatants.get("c2");
  target.x = 760;
  target.y = 400;
  // Sweep (slot 1) is fastest; its own shot flies behind it (harmless
  // crater), then slot 0 fires the blast under it — slot 1 stands at
  // column 76, inside the crater columns, outside the 25 px blast radius.
  fire(game, "c2", 5, 45, 60);
  const active = game.room.players.find((p) => p.slot === game.activeSlot());
  assert.equal(active.id, "c1", "slot 0 fires next");
  const messages = fire(game, "c1", 0, 13, 55);
  const events = eventsOf(messages);
  const result = events.find((e) => e.type === "result");
  assert.equal(result, undefined, "two mobiles still live — the match continues");
  assert.equal(game.matchEnded, false);
  assert.equal(game.combatants.get("c2").alive, false, "slot 1 died by the fall");
  assert.ok(!game.room.order.includes(1), "the dead mobile is removed from the turn order");
  assert.ok(game.room.order.includes(0) && game.room.order.includes(2));
  const state = messages.find((m) => m.type === "turn:state");
  assert.deepEqual(state.order, game.room.order);
});

// ── 3+5. the death reaches BOTH live WebSocket clients ─────────────────────

class DeepBasinGame extends GameServer {
  startMatch() {
    const out = super.startMatch();
    // A deep basin plus the right-side mobile at column 76 — inside
    // client A's 13°/55% blast's crater columns, outside its 25 px blast
    // radius — so the real blast's crater removes the last ground beneath
    // it and the death is the instant fall (B101: client B's own 45°
    // shot flies behind it).
    this.terrain.heights.fill(this.terrain.rows - 3);
    const right = [...this.combatants.values()].find((c) => c.side === "right");
    if (right) {
      right.x = 760;
      right.y = 400;
    }
    return out;
  }
}

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const received = [];
    const waiters = [];
    const notify = () => {
      for (let i = waiters.length - 1; i >= 0; i -= 1) {
        if (waiters[i].predicate(received)) {
          const { resolve: done } = waiters.splice(i, 1)[0];
          done(received.slice());
        }
      }
    };
    ws.onmessage = (event) => {
      try {
        received.push(decodeMessage(String(event.data)));
      } catch {
        /* ignore malformed server frame in the spy */
      }
      notify();
    };
    ws.onerror = () => reject(new Error("websocket error"));
    ws.onopen = () => {
      const send = (type, payload) => ws.send(encodeMessage(createMessage(type, payload)));
      const waitFor = (predicate, timeoutMs = 5000) =>
        new Promise((done, fail) => {
          if (predicate(received)) return done(received.slice());
          const waiter = { predicate, resolve: done };
          waiters.push(waiter);
          setTimeout(() => {
            const index = waiters.indexOf(waiter);
            if (index >= 0) waiters.splice(index, 1);
            fail(new Error("timed out waiting for a server message"));
          }, timeoutMs).unref?.();
        });
      resolve({ ws, send, waitFor, received });
    };
  });
}

async function stopHost(server) {
  await new Promise((resolve) => {
    server.closeAllConnections?.();
    server.close(() => resolve());
  });
}

test("B84.4/B84.5b a blast that drops a mobile into the water kills it and the death reaches BOTH clients", async () => {
  const game = new DeepBasinGame();
  const server = createHostServer({
    host: "127.0.0.1",
    port: 0,
    turnClock: false,
    game,
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  let a;
  let b;
  try {
    a = await connectWs(`ws://127.0.0.1:${port}/ws`);
    a.send("room:join", { roomId: "r1", displayName: "One" });
    b = await connectWs(`ws://127.0.0.1:${port}/ws`);
    b.send("room:join", { roomId: "r1", displayName: "Two" });
    await a.waitFor((ms) => ms.some((m) => m.type === "turn:state" && m.players.length === 2));
    a.send("room:tankSelect", { typeId: 0 });
    b.send("room:tankSelect", { typeId: 5 });
    a.send("room:ready", { ready: true });
    b.send("room:ready", { ready: true });
    const started = (ms) =>
      ms.some((m) => m.type === "turn:state" && m.turn === 0 && m.players.length === 2 && m.activeSlot === 1);
    await a.waitFor(started);
    await b.waitFor(started);
    // Slot 1 (Sweep, client B) passes off-map; slot 0 (Bastion, client A)
    // blasts the ground.
    b.send("turn:shot", { typeId: 5, shot: "S1", angle: 45, power: 60, itemId: null });
    const slot0Turn = (ms) =>
      ms.some((m) => m.type === "turn:state" && m.activeSlot === 0 && m.turn === 1);
    await a.waitFor(slot0Turn);
    await b.waitFor(slot0Turn);
    a.send("turn:shot", { typeId: 0, shot: "S1", angle: 13, power: 55, itemId: null });
    const gotDeath = (ms) =>
      ms.some(
        (m) =>
          m.type === "battle:damage" &&
          m.events.some(
            (e) =>
              e.type === "fall" &&
              e.falls.some((f) => f.slot === 1 && f.dead === true),
          ),
      ) && ms.some((m) => m.type === "battle:damage" && m.events.some((e) => e.type === "result"));
    await a.waitFor(gotDeath);
    await b.waitFor(gotDeath);
    for (const [name, client] of [["client A", a], ["client B", b]]) {
      const battle = client.received
        .filter((m) => m.type === "battle:damage")
        .flatMap((m) => m.events);
      // B101: client B's own 45° shot flies behind it and settles it
      // (a dead:false fall); the death is the later fall — slot 1's
      // dead fall out of the world.
      const dead = battle
        .filter((e) => e.type === "fall")
        .flatMap((e) => e.falls)
        .find((f) => f.slot === 1 && f.dead === true);
      assert.ok(dead, `${name} received the fall death`);
      assert.equal(dead.toY, 720, `${name}: fallen out of the world`);
      const result = battle.find((e) => e.type === "result");
      assert.ok(result, `${name} received the result event`);
      assert.equal(result.winnerId, "c1", `${name}: the last standing mobile wins`);
      const lastState = [...client.received].reverse().find((m) => m.type === "turn:state");
      const deadPlayer = lastState.players.find((p) => p.slot === 1);
      assert.equal(deadPlayer.alive, false, `${name}: turn:state reports the mobile dead`);
      assert.equal(deadPlayer.y, 720, `${name}: turn:state carries the fall-out y`);
      assert.deepEqual(lastState.order, [], `${name}: the dead mobile is out of the order`);
    }
    assert.equal(game.terrain.heights[76], game.terrain.rows, "the crater removed the last ground");
  } finally {
    try {
      a?.ws.close();
      b?.ws.close();
    } catch {
      /* already closed */
    }
    await stopHost(server);
  }
});

// ── 4. the fall is animated in the frame the player is watching ────────────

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
  await Promise.race([exited, sleep(2000)]);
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
      reject(new Error(`b84 browser probe timed out\n${stdout}\n${stderr}`));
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
    `b84 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
  );
  const line = probe.stdout.trim().split("\n").filter(Boolean).pop();
  try {
    return JSON.parse(line);
  } catch {
    assert.fail(`b84 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
  }
}

test("B84.4 the fall is animated in the frame the player is watching, in a real headless browser", async () => {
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

    // Both clients received the server's fall event. B87.3: the placement's
    // y IS the surface row (no 12 px standing offset), so slot 1 starts at
    // its slot's surface row — 460 on Hollow, not the old offset 448.
    const slotOneY = assignSpawnPositions("hollow", 2, "ordered", 0).placements[1].y;
    for (const key of ["page1", "page2"]) {
      const fall = report.fall_events[key];
      assert.ok(fall, `${key}: received the fall event`);
      assert.equal(fall.dead, false, `${key}: slot 1 fell onto solid ground`);
      assert.equal(fall.fromY, slotOneY);
      assert.ok(fall.toY > fall.fromY, `${key}: the fall is downward`);
    }
    // The frame the player is watching animates the mobile down to the new
    // surface — at least two distinct intermediate y values, then the final y.
    for (const key of ["page1", "page2"]) {
      const samples = report.fall_samples[key];
      const ys = samples.map((s) => s.y).filter((y) => Number.isFinite(y));
      assert.ok(ys.length > 0, `${key}: the probe rendered frames`);
      const fromY = report.fall_events[key].fromY;
      const toY = report.fall_events[key].toY;
      const intermediate = new Set(
        ys.filter((y) => y > fromY + 0.5 && y < toY - 0.5).map((y) => Math.round(y * 100) / 100),
      );
      assert.ok(
        intermediate.size >= 2,
        `${key}: the fall is animated (intermediate y values: ${[...intermediate].join(", ")})`,
      );
      assert.ok(
        Math.max(...ys) >= toY - 0.5,
        `${key}: the animation reaches the new surface (${Math.max(...ys)} vs ${toY})`,
      );
      const finalY = report.final_y[key];
      assert.equal(finalY, toY, `${key}: the rendered mobile settles on the new surface`);
      assert.equal(report.alive[key], true, `${key}: the mobile is alive on solid ground`);
    }
  } finally {
    await stopHost(gameServer);
    await stopStaticServer(staticServer);
  }
});
