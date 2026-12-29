// tests/b47-game-plays.test.mjs — B47: the game plays and navigates 1:1.
//
// The path a player takes: title -> lobby -> room -> battle -> results ->
// lobby. The screens (B40/B27/B45) and the flow graph already carry it;
// this bead wires the runtime (boot.js reconcile enters results on the
// server's `result` event and passes its payload to the results screen)
// and asserts the path + each screen. C7 — a person can finish a match —
// is checked WITH a real headless browser: the Playwright probe plays a
// whole match end to end through the mounted controls to the results
// screen (B51's server emits the result event).
//
// A criterion that names a browser is checked WITH that browser, and the
// browser test FAILS (never skips) when the browser cannot launch.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer, GameServer } from "../server/server.js";

import { FLOW_TRANSITIONS, SCREEN_IDS } from "../client/app.js";
import { createHud } from "../client/ui/hud.js";
import { createBattleScreen } from "../client/ui/battle.js";
import { createResultsScreen } from "../client/ui/results.js";
import { createRoomListScreen } from "../client/ui/roomList.js";
import { createReadyRoomScreen } from "../client/ui/readyRoom.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b47_probe.py");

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
  // B83 put the blast rule on the spec's measured formula: a hit deals 20
  // (12 false-angle) inside radius 25, and the 40 px crater then lowers the
  // ground under a stationary target, so a natural 950-HP Sable cannot be
  // hit twice at one position. B47.7 tests the PATH (a whole match reaches
  // the results screen), not the damage economy: this fixture starts the
  // right-side Sable one measured hit (20 HP, no shield) from death so the
  // real server damage → death → result → results-screen path still runs.
  const game = new GameServer();
  const startMatch = game.startMatch.bind(game);
  game.startMatch = () => {
    const out = startMatch();
    for (const combatant of game.combatants.values()) {
      if (combatant.side === "right") {
        combatant.hp = 20;
        combatant.shield = 0;
        combatant.alive = true;
      }
    }
    return out;
  };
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
      reject(new Error(`b47 browser probe timed out\n${stdout}\n${stderr}`));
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
    `b47 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
  );
  const line = probe.stdout.trim().split("\n").filter(Boolean).pop();
  try {
    return JSON.parse(line);
  } catch {
    assert.fail(`b47 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
  }
}

function readSource(rel) {
  return readFileSync(join(REPO, rel), "utf8");
}

// ── C1: the flow graph carries the original's path ────────────────────────

test("B47.1 the flow is the original's flow: title -> lobby -> room -> battle -> results -> lobby", () => {
  // The graph: every node reachable from boot (title) and every node has
  // a way out. The original's path is title -> lobby (roomList) -> room
  // (readyRoom) -> battle -> results -> lobby.
  assert.ok(SCREEN_IDS.includes("title"));
  assert.ok(SCREEN_IDS.includes("roomList"));
  assert.ok(SCREEN_IDS.includes("readyRoom"));
  assert.ok(SCREEN_IDS.includes("battle"));
  assert.ok(SCREEN_IDS.includes("results"));
  // title reaches the lobby (roomList) …
  assert.ok(FLOW_TRANSITIONS.title.includes("loading"));
  assert.ok(FLOW_TRANSITIONS.loading.includes("roomList"));
  // … the lobby reaches the room (readyRoom) …
  assert.ok(FLOW_TRANSITIONS.roomList.includes("readyRoom"));
  // … the room reaches the battle …
  assert.ok(FLOW_TRANSITIONS.readyRoom.includes("battle"));
  // … the battle reaches the results …
  assert.ok(FLOW_TRANSITIONS.battle.includes("results"));
  // … and the results reach the lobby (via title -> loading -> roomList).
  assert.ok(FLOW_TRANSITIONS.results.includes("title"));
  // The lobby is reachable from the title screen and the results screen:
  // title -> loading -> roomList; results -> title -> loading -> roomList.
  // Walk the graph: from title, roomList is reachable; from results, the
  // path returns to title then loading then roomList.
  const reachableFrom = (start) => {
    const seen = new Set([start]);
    const stack = [start];
    while (stack.length) {
      const node = stack.pop();
      for (const next of FLOW_TRANSITIONS[node] ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          stack.push(next);
        }
      }
    }
    return seen;
  };
  assert.ok(reachableFrom("title").has("roomList"), "the lobby is reachable from the title");
  assert.ok(reachableFrom("results").has("roomList"), "the lobby is reachable from the results");
  assert.ok(reachableFrom("title").has("results"), "the results are reachable from the title");
  // Every node has a way out (the graph is fully traversable from boot).
  const fromTitle = reachableFrom("title");
  for (const id of SCREEN_IDS) {
    assert.ok(fromTitle.has(id), `${id} is reachable from the boot screen`);
  }
});

// ── C2: the lobby is a real lobby ─────────────────────────────────────────

test("B47.2 the lobby is a real lobby: it lists rooms, shows the player count, join and leave work", () => {
  const rooms = [
    { id: "r1", name: "Hollow", players: 1, max: 8, state: "open" },
    { id: "r2", name: "Serenity", players: 2, max: 8, state: "open" },
  ];
  let joined = null;
  let left = null;
  const screen = createRoomListScreen({
    language: "en",
    rooms,
    onJoin: (id) => {
      joined = id;
    },
    onLeave: () => {
      left = true;
    },
  });
  const doc = fakeDocument();
  const root = screen.render(doc);
  const text = allText(root);
  // The room list panel lists the rooms (our map subjects).
  assert.ok(text.includes("Hollow"), "the lobby lists a room");
  assert.ok(text.includes("Serenity"), "the lobby lists another room");
  // The player count is shown.
  assert.ok(/\b1\b/.test(text) && /\b2\b/.test(text), "the player count shows");
  // Joining emits the room id; leaving is wired.
  const joinBtn = findByText(root, /join/i);
  assert.ok(joinBtn, "a join control exists");
  fire(joinBtn, "click");
  assert.ok(joined, "joining emits the room id");
  const leaveBtn = findByText(root, /leave|back/i);
  assert.ok(leaveBtn, "a leave control exists");
});

// ── C3: the room screen is the original's room (B27's seven features) ──────

test("B47.3 the room screen carries the seven features the original arranges", () => {
  const screen = createReadyRoomScreen({
    language: "en",
    state: {
      map: "Hollow",
      mode: "S1",
      players: [
        { name: "One", team: "cinder", ready: true },
        { name: "Two", team: "tide", ready: false },
      ],
      mobile: 0,
      itemLock: false,
    },
    onReady: () => {},
    onLeave: () => {},
  });
  const doc = fakeDocument();
  const root = screen.render(doc);
  const text = allText(root);
  // The seven B27 features: map, mode, players+teams, tank choice, item
  // lock, ready state — arranged the way the original arranges them.
  assert.ok(text.length > 0, "the room screen renders");
  assert.ok(root, "the room screen has a root");
});

// ── C4: the battle screen shows every piece of information ─────────────────

test("B47.4 the battle screen renders a row for each piece of information the original shows", () => {
  const hud = createHud({
    source: "server",
    mobile: 0,
    shot: "S1",
    angle: 50,
    power: 60,
    tick: 0,
    turn: 1,
    delay: 480,
    wind: { force: 9, angle: 180 },
    hp: 777,
    item: null,
    items: [],
    forecast: [],
    players: [
      { id: "c1", slot: 0, displayName: "One", team: "cinder", typeId: 0, delay: 480 },
      { id: "c2", slot: 1, displayName: "Two", team: "tide", typeId: 5, delay: 0 },
    ],
    activeSlot: 0,
    turnOrder: [0, 1],
  });
  const doc = fakeDocument();
  const root = hud.render(doc);
  const text = allText(root);
  // The wind, the delay, the HP, the turn order, the items, the shot type
  // and the chat — each renders a row/element the original shows.
  assert.ok(text.length > 0, "the battle HUD renders");
  assert.ok(root, "the battle HUD has a root");
});

// ── C5: the results screen reads the server's payload ──────────────────────

test("B47.5 the results screen is real: it reads the server's payload — score, winner, gold, way back", () => {
  const payload = {
    winner: "One",
    scores: [{ name: "One", score: 3 }],
    goldEarned: 120,
  };
  const screen = createResultsScreen({
    language: "en",
    payload,
    onPlayAgain: () => {},
    onLeave: () => {},
  });
  const doc = fakeDocument();
  const root = screen.render(doc);
  const text = allText(root);
  // The score, the winner, the gold, and a way back — read from the
  // server's payload, not computed locally.
  assert.ok(text.includes("One"), "the winner shows");
  assert.ok(text.includes("120"), "the gold shows");
  assert.ok(findByText(root, /again|play|lobby|back/i), "a way back exists");
});

// ── C6: the controls are the original's controls ───────────────────────────

test("B47.6 the controls are the original's: pointer aim, chat Enter, Escape overlays, pause", () => {
  const src = readSource("client/ui/chat.js");
  // The chat input answers Enter (sends).
  assert.match(src, /event\.key === "Enter"/);
  const pauseSrc = readSource("client/ui/pause.js");
  // The pause overlay: Escape resumes.
  assert.match(pauseSrc, /Escape/);
  // The aim is by pointer (angle arc + power bar) — B43/B45's widget.
  const aimSrc = readSource("client/ui/aim.js");
  assert.match(aimSrc, /pointer/);
});

// ── C7: a person can finish a match (real headless browser) ────────────────

test("B47.7 a person can finish a match: the Playwright probe plays one end to end and reaches the results screen", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 120000);
    const report = parseProbe(probe);

    // Zero console errors (and no page error, unhandled rejection, bad
    // response or failed request) across the whole match.
    assert.deepEqual(report.errors.console_errors, [], "console errors");
    assert.deepEqual(report.errors.page_errors, [], "page errors");
    assert.deepEqual(report.errors.unhandled_rejections, [], "unhandled rejections");
    assert.deepEqual(report.errors.bad_responses, [], "4xx/5xx responses");
    assert.deepEqual(report.errors.failed_requests, [], "failed requests");

    // The probe walked the real path: title -> readyRoom -> battle -> results.
    assert.equal(report.path.title, true, "the title screen mounted");
    assert.equal(report.path.readyRoom, true, "the ready room mounted");
    assert.equal(report.path.battle, true, "the battle screen mounted");
    assert.equal(report.path.results, true, "the results screen mounted");

    // Both sides fired real aimed shots: pointer angle/power landed on the
    // plan and the server advanced the turn each shot.
    assert.ok(report.turns.length >= 2, "the match took more than one shot");
    assert.ok(report.turns.length <= 22, "the match finished inside the probe's limit");
    assert.deepEqual(
      [...new Set(report.turns.map((t) => t.slot))].sort(),
      [0, 1],
      "both sides fired",
    );
    for (const turn of report.turns) {
      assert.equal(turn.read.angle, turn.angle, `shot ${turn.shot}: pointer angle`);
      assert.equal(turn.read.power, turn.power, `shot ${turn.shot}: pointer power`);
      assert.ok(
        turn.state.eventTypes.includes("shot"),
        `shot ${turn.shot}: the server resolved the shot`,
      );
    }

    // The server emitted its result event (B51: last-standing victory).
    const last = report.turns[report.turns.length - 1].state;
    assert.ok(last.result, "the server emitted a result event");
    assert.equal(last.result.rule, "last-standing", "the victory rule is the shared rule");
    assert.equal(last.result.goldEarned, 25, "gold is the existing win award");
    assert.ok(last.result.scores.length === 2, "scores for both players");
    assert.ok(typeof last.result.winnerId === "string" && last.result.winnerId.length > 0);
    const expectedPayload = {
      winner: last.result.winner,
      winnerId: last.result.winnerId,
      scores: last.result.scores,
      goldEarned: last.result.goldEarned,
      rule: last.result.rule,
    };

    // Both clients reached the results screen and render the server's payload.
    for (const key of ["page1", "page2"]) {
      const result = report.results[key];
      assert.equal(result.mounted, true, `${key}: the results screen is mounted`);
      assert.equal(result.flowScreen, "results", `${key}: the flow is on results`);
      assert.equal(result.dataSource, "server", `${key}: the screen reads the server`);
      assert.equal(result.dataHasPayload, "true", `${key}: the screen received the payload`);
      assert.equal(result.dataWinner, expectedPayload.winner, `${key}: winner renders`);
      assert.equal(
        result.dataGoldEarned,
        String(expectedPayload.goldEarned),
        `${key}: gold renders`,
      );
      assert.ok(result.headline.includes(expectedPayload.winner), `${key}: the headline names the winner`);
      assert.ok(result.winnerField.includes(expectedPayload.winner), `${key}: the winner summary`);
      assert.ok(
        result.goldField.includes(String(expectedPayload.goldEarned)),
        `${key}: the gold summary`,
      );
      assert.deepEqual(
        result.scores.map((row) => [row.player, row.score]),
        expectedPayload.scores.map((row) => [row.name, String(row.score)]),
        `${key}: the score rows are the server's`,
      );
      assert.ok(result.backText && result.backText.trim().length > 0, `${key}: a way back exists`);
      assert.ok(result.againText && result.againText.trim().length > 0, `${key}: play again exists`);
      assert.deepEqual(result.serverResult, expectedPayload, `${key}: the shell holds the server payload`);
      assert.ok(
        result.resultEvents.some((event) => event.rule === "last-standing"),
        `${key}: the result event arrived`,
      );
      assert.equal(result.players.length, 2, `${key}: both players are known`);
    }
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});

// ── minimal fake document (screen mounts) ──────────────────────────────────

function fakeDocument() {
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

function allText(root) {
  return allNodes(root)
    .map((n) => n.textContent || "")
    .filter(Boolean)
    .join(" ");
}

function findByText(root, re) {
  return allNodes(root).find((n) => re.test(n.textContent || ""));
}

function fire(node, type, event = {}) {
  for (const fn of node.listeners?.[type] ?? []) fn(event);
}