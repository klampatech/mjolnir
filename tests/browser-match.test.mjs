// tests/browser-match.test.mjs
//
// B33 — a match plays in a browser.
//
// Proves the whole vertical slice: a headless Chromium loads the served page
// (scripts/serve.mjs), connects over a real WebSocket to the game server
// (server/server.js), two clients select tanks and ready up, the server sends
// turn:order in delay order, the active client fires through its own aim path
// (emitAim -> protocol -> NetClient intent), the server launches/flies/lands
// the projectile and carves the terrain, the client receives the crater
// operation and renders the server's exact grid, the canvas has drawn pixels,
// and the whole scenario runs twice with identical results.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { createTerrain, serializeTerrain } from "../shared/terrain.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "match_probe.py");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Start scripts/serve.mjs and resolve its printed base URL. */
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

/** Start a fresh, in-process game server (real HTTP + WebSocket over TCP). */
async function startGameServer() {
  const server = createHostServer({ host: "127.0.0.1", port: 0, turnClock: false });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return server;
}

/** Run the browser probe WITHOUT blocking this event loop — the in-process
 * game servers must keep accepting connections while the browser plays. */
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
      reject(new Error(`browser probe timed out\n${stdout}\n${stderr}`));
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

async function stopGameServer(server) {
  await new Promise((resolve) => {
    server.closeAllConnections?.();
    server.close(() => resolve());
  });
}

test("B33: a match plays in a browser — headless Chromium, real server, twice", async (t) => {
  const staticServer = await startStaticServer();
  const gameServers = [];
  try {
    for (let i = 0; i < 2; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      gameServers.push(await startGameServer());
    }
    const urls = gameServers.map((server) => {
      const port = server.address().port;
      const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
      return `${staticServer.base}/?ws=${ws}`;
    });

    const probe = await runProbe([PROBE, urls[0], urls[1]], 45000);
    assert.equal(
      probe.status,
      0,
      `browser match probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    let parsed;
    try {
      parsed = JSON.parse(probe.stdout.trim().split("\n").pop());
    } catch {
      assert.fail(`match probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
    }
    assert.equal(parsed.runs.length, 2, "the probe must run the whole scenario twice");
    const runs = parsed.runs;

    await t.test("B33.1: a browser opens the game, reaches the room connected, with no errors", () => {
      for (const [i, run] of runs.entries()) {
        assert.deepEqual(
          run.errors.console_errors,
          [],
          `run ${i + 1}: console errors: ${JSON.stringify(run.errors.console_errors)}`,
        );
        assert.deepEqual(
          run.errors.page_errors,
          [],
          `run ${i + 1}: page errors: ${JSON.stringify(run.errors.page_errors)}`,
        );
        assert.deepEqual(
          run.errors.unhandled_rejections,
          [],
          `run ${i + 1}: unhandled rejections: ${JSON.stringify(run.errors.unhandled_rejections)}`,
        );
        assert.deepEqual(
          run.errors.bad_responses,
          [],
          `run ${i + 1}: 400+ responses: ${JSON.stringify(run.errors.bad_responses)}`,
        );
        assert.deepEqual(
          run.errors.failed_requests,
          [],
          `run ${i + 1}: failed requests: ${JSON.stringify(run.errors.failed_requests)}`,
        );
        assert.equal(run.connection, "connected", "the shell publishes connected");
        assert.equal(run.datasetConnection, "connected");
      }
    });

    await t.test("B33.2: the match starts and turn:order is the server's delay order, not join order", () => {
      for (const [i, run] of runs.entries()) {
        const orderMessage = run.start.orderMessage;
        assert.ok(orderMessage, "the server sent turn:order");
        assert.equal(orderMessage.type, "turn:order");
        // slot 0 joined first (typeId 0, baseDelay 520), slot 1 joined second
        // (typeId 5, baseDelay 480): join order [0, 1], delay order [1, 0].
        assert.deepEqual(
          orderMessage.order,
          [1, 0],
          `run ${i + 1}: server turn:order must be delay order`,
        );
        assert.notDeepEqual(orderMessage.order, [0, 1], "not join order");
        const players = run.start.state.players;
        const bySlot = Object.fromEntries(players.map((p) => [p.slot, p]));
        assert.equal(bySlot[0].typeId, 0);
        assert.equal(bySlot[1].typeId, 5);
        assert.equal(bySlot[0].delay, 520);
        assert.equal(bySlot[1].delay, 480);
        const delaysInOrder = orderMessage.order.map((slot) => bySlot[slot].delay);
        assert.deepEqual(delaysInOrder, [...delaysInOrder].sort((a, b) => a - b));
        assert.equal(orderMessage.activeSlot, orderMessage.order[0]);
        // The client shell applied the server's order.
        assert.deepEqual(run.after.turnOrderMessages[0], orderMessage);
      }
    });

    await t.test("B33.3: a shot fired through the client's aim path is the server's decision", () => {
      for (const [i, run] of runs.entries()) {
        const server = gameServers[i].game;
        // The client built the intent through emitAim -> shared/protocol.
        assert.equal(run.fired.type, "turn:shot");
        assert.equal(run.fired.angle, 60);
        assert.equal(run.fired.fields.angle, 60);
        assert.equal(run.fired.fields.power, 60);
        // The server received exactly that turn:shot intent.
        assert.ok(server.room.lastShotIntent, "server received the turn:shot intent");
        assert.equal(server.room.lastShotIntent.typeId, 5);
        assert.equal(server.room.lastShotIntent.shot, "S1");
        assert.equal(server.room.lastShotIntent.angle, 60);
        assert.equal(server.room.lastShotIntent.power, 60);
        // The server launched, flew and landed the projectile itself.
        assert.ok(server.lastShot, "server computed the projectile");
        assert.ok(server.lastShot.ticks > 0, "the projectile flew");
        assert.ok(server.lastShot.timeSeconds > 0);
        assert.ok(server.lastShot.launch && server.lastShot.landing);
        // The server answered with turn:state (and the shot outcome event).
        assert.ok(
          run.after.shotMessageTypes.includes("turn:state"),
          `server answer messages: ${JSON.stringify(run.after.shotMessageTypes)}`,
        );
        assert.equal(run.after.turn, 1, "the server's turn counter advanced");
        assert.equal(
          run.after.turnStateMessages.some((m) => m.turn === 1),
          true,
        );
        const shotEvent = run.after.shotResults[0];
        assert.ok(shotEvent, "client received the server's shot outcome");
        assert.equal(shotEvent.ticks, server.lastShot.ticks);
        assert.deepEqual(shotEvent.launch, server.lastShot.launch);
        assert.deepEqual(shotEvent.landing, server.lastShot.landing);
        assert.deepEqual(shotEvent.crater, server.lastShot.crater);
      }
    });

    await t.test("B33.4: the shot lands, a crater reaches the client, and its rendered terrain equals the server's grid", () => {
      for (const [i, run] of runs.entries()) {
        const server = gameServers[i].game;
        const crater = run.after.craters[0];
        assert.ok(crater, "a crater operation reached the client");
        assert.equal(crater.type, "crater");
        assert.equal(crater.col, server.lastShot.crater.col);
        assert.equal(crater.row, server.lastShot.crater.row);
        assert.equal(crater.radius, server.lastShot.crater.radius);
        assert.equal(crater.seed, server.lastShot.crater.seed);
        const clientHeights = run.rendered_terrain_heights;
        assert.ok(Array.isArray(clientHeights), "client rendered a terrain grid");
        assert.equal(clientHeights.length, 128);
        assert.deepEqual(
          clientHeights,
          server.terrain.heights,
          `run ${i + 1}: the client-rendered terrain must equal the server's grid`,
        );
        assert.equal(
          JSON.stringify(clientHeights),
          JSON.stringify(server.terrain.heights),
          "byte-for-byte grid equality after the shot",
        );
        // The terrain actually changed (the crater was carved on both sides).
        assert.notDeepEqual(server.terrain.heights, createTerrain().heights);
        assert.notEqual(
          serializeTerrain(server.terrain),
          serializeTerrain(createTerrain()),
        );
      }
    });

    await t.test("B33.5: the canvas is not blank and Canvas 2D is the default even behind ?renderer=three", () => {
      for (const [i, run] of runs.entries()) {
        assert.ok(run.canvas.width > 0 && run.canvas.height > 0);
        assert.ok(
          run.canvas.non_background > 0,
          `run ${i + 1}: the canvas drew no non-background pixels`,
        );
        assert.equal(run.default_renderer, "2d", "Canvas 2D is the default renderer");
        assert.equal(run.default_dataset_renderer, "2d");
        assert.equal(run.default_renderer_fallback, false);
        assert.equal(run.render_error, null, `render error: ${run.render_error}`);
        assert.equal(
          run.three_flag.renderer,
          "2d",
          "?renderer=three must not change the default",
        );
        assert.equal(run.three_flag.datasetRenderer, "2d");
        assert.equal(run.three_flag.renderError, null);
      }
    });

    await t.test("B33.6: the whole scenario run twice is identical (deterministic)", () => {
      assert.deepEqual(runs[0], runs[1], "the two runs must be identical");
      assert.deepEqual(
        gameServers[0].game.terrain.heights,
        gameServers[1].game.terrain.heights,
        "server terrain is deterministic",
      );
      assert.deepEqual(
        gameServers[0].game.lastShot,
        gameServers[1].game.lastShot,
        "the server's shot outcome is deterministic",
      );
      assert.deepEqual(
        gameServers[0].game.room.snapshot(),
        gameServers[1].game.room.snapshot(),
        "the room state is deterministic",
      );
    });

    await t.test("B33.7: the client module graph names no npm package, and every bare node: specifier is import-map-shimmed — loadable in a browser", () => {
      // B32's mechanism: scripts/serve.mjs injects an import map into the
      // served HTML, mapping the node: specifiers the client graph names
      // onto browser shims. A bare specifier is loadable in a browser
      // exactly when it is relative or import-map-shimmed; an npm package
      // is never loadable here (no dependencies, no build step).
      const serveSrc = readFileSync(join(REPO, "scripts", "serve.mjs"), "utf8");
      const importMap = Object.fromEntries(
        [...serveSrc.matchAll(/"(node:[a-z]+)":\s*"(\/__node\/[a-z]+\.js)"/g)].map(
          (m) => [m[1], m[2]],
        ),
      );
      assert.ok(Object.keys(importMap).length > 0, "serve.mjs carries an import map");

      // Walk the import graph from client/index.html's module script,
      // through client/ and shared/ as well. Static specifiers must
      // resolve to files and be followed; dynamic specifiers are followed
      // when present and recorded when the guarded dynamic import falls
      // back (the cache-poison contract — B33.5 proves the 2D fallback).
      const html = readFileSync(join(REPO, "client", "index.html"), "utf8");
      const entry = html.match(/<script[^>]+type="module"[^>]+src="([^"]+)"/);
      assert.ok(entry, "client/index.html loads a module script");
      const STATIC = /\b(?:import|export)\s+(?:[\w*\s{},]*?\sfrom\s*)?["']([^"']+)["']/g;
      const DYNAMIC = /\bimport\(\s*["']([^"']+)["']\s*\)/g;
      const queue = [["client", entry[1]]];
      const seen = new Set([`client|${entry[1]}`]);
      const walked = [];
      const bare = [];
      const guarded = [];
      while (queue.length > 0) {
        const [dir, spec] = queue.shift();
        if (spec.startsWith("./") || spec.startsWith("../")) {
          const file = resolve(REPO, dir, spec);
          const key = `${dirname(file)}|${spec}`;
          if (seen.has(key)) continue;
          seen.add(key);
          if (!existsSync(file)) {
            guarded.push(spec);
            continue;
          }
          walked.push(file);
          const src = readFileSync(file, "utf8");
          for (const m of src.matchAll(STATIC)) {
            const s = m[1];
            if (!seen.has(`${dirname(file)}|${s}`)) {
              queue.push([dirname(file), s]);
            }
          }
          for (const m of src.matchAll(DYNAMIC)) {
            const s = m[1];
            if (!seen.has(`${dirname(file)}|${s}`)) {
              queue.push([dirname(file), s]);
            }
          }
        } else {
          bare.push(spec);
        }
      }

      // No npm package: every bare specifier is a node: specifier, and
      // every node: specifier is mapped by the import map — so the browser
      // resolves it to a shim and the graph is loadable.
      for (const spec of bare) {
        assert.ok(
          spec.startsWith("node:"),
          `bare npm package specifier in the client graph: ${spec}`,
        );
        assert.ok(
          importMap[spec],
          `node: specifier ${spec} is not import-map-shimmed — a browser cannot load it`,
        );
      }
      // The walk goes through shared/ as well as client/: data.js is reached.
      assert.ok(
        walked.some((f) => f.endsWith("shared/data.js")),
        "the walk reaches shared/data.js",
      );
      // Snapshot: the client graph names NO bare specifier at all.
      //
      // This assertion used to be a snapshot OF THE DEFECT: it pinned
      // ["node:fs", "node:path", "node:url"] as the expected bare
      // specifiers, because shared/data.js read the tables from disk at
      // import time. The dev server shimmed them through an import map;
      // the production host did not, so the page died in a real browser
      // with "Access to script at 'node:fs' ... blocked by CORS policy".
      //
      // The tables are now COMPILED into shared/generated/tables.js, so
      // there is nothing to shim. A snapshot that pins a defect is worse
      // than no snapshot.
      assert.deepEqual(
        [...new Set(bare)],
        [],
        "the client's graph must name no node: specifier — the tables are compiled, not read",
      );
      // The guarded dynamic import of the absent three renderer is
      // recorded, not followed — B33.5 proves the Canvas 2D fallback.
      assert.ok(
        guarded.includes("./render/three.js"),
        `guarded dynamic import recorded: ${JSON.stringify(guarded)}`,
      );
    });
  } finally {
    await Promise.all(gameServers.map((server) => stopGameServer(server)));
    await stopStaticServer(staticServer);
  }
});
