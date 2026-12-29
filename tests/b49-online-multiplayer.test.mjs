// tests/b49-online-multiplayer.test.mjs — B49: online multiplayer.
//
// Two clients, one authoritative server, one room: the whole two-player
// path is asserted in a REAL browser (Python Playwright, headless
// Chromium, fail-closed — the probe exits non-zero if the browser cannot
// launch, and this test FAILS; it never skips). The node-level test
// proves the refusal arithmetic directly against the GameServer.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer, createHostServer } from "../server/server.js";
import { createMessage } from "../shared/protocol.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b49_probe.py");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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
      try {
        child.kill("SIGTERM");
      } catch {
        /* already gone */
      }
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

async function stopStaticServer(server) {
  const { child } = server;
  if (child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  try {
    child.kill("SIGTERM");
  } catch {
    /* already gone */
  }
  await Promise.race([exited, sleep(2000)]);
  if (child.exitCode === null) {
    try {
      child.kill("SIGKILL");
    } catch {
      /* already gone */
    }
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
      try {
        child.kill("SIGKILL");
      } catch {
        /* already gone */
      }
      reject(new Error(`b49 browser probe timed out\n${stdout}\n${stderr}`));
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
    `b49 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
  );
  const line = probe.stdout.trim().split("\n").filter(Boolean).pop();
  try {
    return JSON.parse(line);
  } catch {
    assert.fail(`b49 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
  }
}

// ---------------------------------------------------------------- node level
// The server owns the turn: only the player at the head of the queue may
// fire, and the aim must be legal. A forged intent changes nothing —
// not the room, not the last-shot record, not the broadcast.
test("B49: a forged shot (out of turn, illegal aim) is refused and changes nothing", () => {
  const game = new GameServer();
  return (async () => {
    game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
    game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
    game.receive("c1", createMessage("room:tankSelect", { typeId: 0 })); // 520 cells
    game.receive("c2", createMessage("room:tankSelect", { typeId: 5 })); // 480 cells
    game.receive("c1", createMessage("room:ready", { ready: true }));
    game.handleIntent("c2", createMessage("room:ready", { ready: true }));
    // The match started: slot 1 (480 cells) is the active player.
    assert.equal(game.activeSlot(), 1);
    const before = JSON.stringify(game.room.snapshot());

    // Out of turn: slot 0 fires while slot 1 is active — refused.
    const outOfTurn = game.handleIntent(
      "c1",
      createMessage("turn:shot", {
        typeId: 0, shot: "S1", angle: 45, power: 60, itemId: null,
      }),
    );
    assert.deepEqual(outOfTurn, [], "an out-of-turn shot broadcasts nothing");
    assert.equal(JSON.stringify(game.room.snapshot()), before, "the room is unchanged");

    // Illegal aim: 999 degrees — refused, socket stays alive, no mutation.
    const badAngle = game.handleIntent(
      "c2",
      createMessage("turn:shot", {
        typeId: 5, shot: "S1", angle: 999, power: 60, itemId: null,
      }),
    );
    assert.deepEqual(badAngle, [], "an illegal-aim shot broadcasts nothing");
    assert.equal(JSON.stringify(game.room.snapshot()), before, "the room is unchanged");
    assert.equal(game.room.lastShotIntent, null, "no shot intent was recorded");

    // The legal shot from the active player still resolves.
    const legal = game.handleIntent(
      "c2",
      createMessage("turn:shot", {
        typeId: 5, shot: "S1", angle: 45, power: 60, itemId: null,
      }),
    );
    assert.ok(legal.length >= 2, "the legal shot resolves and broadcasts");
    assert.equal(game.room.turn, 1);
    assert.equal(game.room.delays[1], 7300, "B79: the stored cell is charged 10 x (480 + 250)");
  })();
});

// ---------------------------------------------------------------- browser
test("B49: two clients share a room, alternate turns, share the shot, refuse forgery, survive reload and departure — in a real browser", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 90000);
    const report = parseProbe(probe);

    // Criterion 8: zero console errors (and nothing else) anywhere.
    assert.deepEqual(report.errors.console_errors, [], "console errors");
    assert.deepEqual(report.errors.page_errors, [], "page errors");
    assert.deepEqual(report.errors.unhandled_rejections, [], "unhandled rejections");
    assert.deepEqual(report.errors.bad_responses, [], "4xx/5xx responses");
    assert.deepEqual(report.errors.failed_requests, [], "failed requests");

    // Criterion 1: two clients share a room — each roster shows both.
    assert.equal(report.roster.page1.length, 2, "page 1 roster shows two players");
    assert.equal(report.roster.page2.length, 2, "page 2 roster shows two players");

    // Criterion 2: the turn alternates and belongs to the right player.
    assert.equal(report.steps.length, 4, "four real shots were played");
    const slots = report.steps.map((s) => s.active_slot);
    assert.deepEqual(slots, [1, 0, 1, 0], "the turns alternate between the two players");
    for (const step of report.steps) {
      assert.equal(step.fired_from_slot, step.active_slot, "the firing page is the active player");
    }

    // Criterion 3: the shot is shared — both browsers show the shot result
    // and the advanced turn from the server's messages; a crater is shared
    // when the shot landed in bounds (B75: an off-map shot carves none).
    let expectedCraters = 0;
    for (const step of report.steps) {
      for (const [key, state] of [
        ["page1", step.state_after_page1],
        ["page2", step.state_after_page2],
      ]) {
        assert.equal(state.turn, step.shot, `${key}: the server's turn counter advanced`);
        assert.equal(state.shotResults, step.shot, `${key}: the shot result is shared`);
        const shotEvent = state.lastDamage?.events?.find((e) => e.type === "shot");
        assert.ok(shotEvent, `${key}: the server's shot event arrived`);
        const crash = state.lastDamage.events.find((e) => e.type === "crater");
        if (shotEvent.landing.outOfBounds === true) {
          assert.ok(!crash, `${key}: an out-of-bounds shot carves no crater`);
        } else {
          assert.ok(crash, `${key}: the server's crater event arrived`);
        }
        assert.equal(state.connection, "connected", `${key}: still connected`);
      }
      const shotEvent = step.state_after_page1.lastDamage?.events?.find(
        (e) => e.type === "shot",
      );
      if (shotEvent.landing.outOfBounds !== true) expectedCraters += 1;
      for (const [key, state] of [
        ["page1", step.state_after_page1],
        ["page2", step.state_after_page2],
      ]) {
        assert.equal(state.craters, expectedCraters, `${key}: the craters are shared`);
      }
    }

    // Criterion 4: the forged shots were refused — state unchanged.
    const forged = report.forged;
    for (const [name, entry] of [
      ["out_of_turn", forged.out_of_turn],
      ["bad_angle", forged.bad_angle],
    ]) {
      for (const [key, before, after] of [
        ["page1", entry.before_page1, entry.after_page1],
        ["page2", entry.before_page2, entry.after_page2],
      ]) {
        assert.equal(after.turn, before.turn, `${name}: ${key} turn unchanged`);
        assert.equal(after.craters, before.craters, `${name}: ${key} craters unchanged`);
        assert.equal(after.shotResults, before.shotResults, `${name}: ${key} damage unchanged`);
        assert.equal(after.messages, before.messages, `${name}: ${key} no new server messages`);
        assert.equal(after.connection, "connected", `${name}: ${key} connection alive`);
      }
    }

    // Criterion 5: the client predicts nothing — the wrapped sendIntent
    // shows craters, damage, turn and HP unchanged synchronously, and
    // changed once the server's event committed.
    const wrap = report.authority.wrap;
    assert.ok(wrap, "sendIntent was wrapped");
    assert.deepEqual(wrap.before, wrap.sync, "nothing changed synchronously at send");
    assert.ok(
      report.authority.committed.turn > wrap.sync.turn,
      "the server's turn advanced after the commit",
    );
    assert.ok(
      report.authority.committed.shotResults > wrap.sync.shotResults,
      "the shot result appeared only after the server's event",
    );

    // Criterion 7: a reload is survivable — the reloaded client comes
    // back into the same match with its turn state intact, and play
    // continues on both sides.
    const reload = report.reload;
    assert.equal(
      reload.reloaded_state.turn,
      reload.turn_before_reload,
      "the reloaded client sees the same turn counter",
    );
    assert.equal(reload.reloaded_state.players.length, 2, "the reloaded client sees both players");
    assert.equal(reload.reloaded_state.screen, "readyRoom", "the reloaded client is back in the room");
    assert.equal(
      reload.after_two_shots.page1.turn,
      reload.turn_before_reload + 2,
      "play continued after the reload",
    );
    assert.equal(
      reload.after_two_shots.page2.turn,
      reload.turn_before_reload + 2,
      "the reloaded client took its turn",
    );

    // Criterion 6: a departure is survivable — one browser closed and
    // the other keeps a valid match with a repaired queue.
    const departure = report.departure;
    assert.deepEqual(departure.roster_after, [0], "the departed player's slot was released");
    assert.ok(
      departure.state_after.turn >= departure.turn_before + 1,
      "the surviving player's shot resolved",
    );
    assert.ok(departure.state_after.craters >= 1, "the surviving match still carves craters");
    assert.equal(departure.state_after.connection, "connected", "the surviving client is connected");
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});

