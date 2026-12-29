// tests/b73-team.test.mjs — B73: the room lets you pick a team.
//
// Criteria 1-4 are checked on the rendered DOM surfaces (ready room team
// controls and team line, battle frame name plate, results screen). Criterion
// 5 drives two real clients into a room through a live host in headless
// Chromium (tests/browser/b73_probe.py, fail-closed — never skips), picks a
// team on one of them and asserts the server put them on different teams; a
// node test also drives two GameServer clients and asserts the server's own
// room:team applies the pick.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer, createHostServer } from "../server/server.js";
import { createMessage } from "../shared/protocol.js";
import { createReadyRoomScreen } from "../client/ui/readyRoom.js";
import { createHud } from "../client/ui/hud.js";
import { createResultsScreen } from "../client/ui/results.js";
import { resolve as resolveToken } from "../art/src/palette.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const PROBE_PATH = join(REPO, "tests", "browser", "b73_probe.py");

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
        value: "",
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

function attrOf(node, name) {
  if (!node) return undefined;
  if (typeof node.getAttribute === "function") {
    const v = node.getAttribute(name);
    if (v !== undefined && v !== null) return v;
  }
  return node.attributes?.[name];
}

function findByAttr(root, name, value) {
  return allNodes(root).find((n) => attrOf(n, name) === value);
}

function findAllByAttr(root, name, value) {
  return allNodes(root).filter((n) => attrOf(n, name) === value);
}

function allText(root) {
  return allNodes(root)
    .map((n) => n.textContent || "")
    .filter(Boolean)
    .join(" ");
}

function fire(node, type, event = {}) {
  for (const fn of node.listeners?.[type] ?? []) fn(event);
}

const ROOM_STATE = {
  roomId: "room-1",
  players: [
    { slot: 0, name: "Kiko", team: "cinder", ready: false, typeId: 0 },
    { slot: 1, name: "Mako", team: "tide", ready: false, typeId: 5 },
  ],
  localSlot: 1,
  itemLock: false,
  selectedTank: 5,
  mapId: "serenity",
  turnTime: 20,
  items: [],
  chat: [],
};

function resolveTokenHex(token) {
  return resolveToken(token);
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 0xff}, ${(n >> 8) & 0xff}, ${n & 0xff})`;
}

// ── Criterion 1 — team controls for every supported team, own selected ────

test("B73.1 the ready room offers a team control for each supported team and marks the player's own team selected", () => {
  const intents = [];
  const screen = createReadyRoomScreen({
    language: "en",
    roomState: ROOM_STATE,
    onIntent: (m) => intents.push(m),
  });
  const root = screen.render(makeFakeDocument());
  const controls = findAllByAttr(root, "data-team-control", "cinder").concat(
    findAllByAttr(root, "data-team-control", "tide"),
  );
  assert.equal(controls.length, 2, "one control per supported team (cinder, tide)");
  const byTeam = new Map(controls.map((c) => [attrOf(c, "data-team"), c]));
  assert.deepEqual([...byTeam.keys()].sort(), ["cinder", "tide"]);
  for (const [team, control] of byTeam) {
    assert.equal(attrOf(control, "data-team-control"), team);
    assert.equal(attrOf(control, "data-selected"), String(team === "tide"), `${team} selection`);
    assert.equal(attrOf(control, "aria-pressed"), String(team === "tide"));
  }
  assert.match(byTeam.get("tide").textContent, /Tide ✓/);
  assert.equal(byTeam.get("cinder").textContent, "Cinder");
  // The selected control wears the team's plate colour; the other is night.
  assert.equal(byTeam.get("tide").style.backgroundColor, resolveTokenHex("design.teamViolet"));
  assert.equal(byTeam.get("cinder").style.backgroundColor, resolveTokenHex("design.night"));

  // Choosing a team sends room:team; nothing mutates locally.
  fire(byTeam.get("cinder"), "click", {});
  assert.equal(intents.length, 1);
  assert.equal(intents[0].type, "room:team");
  assert.equal(intents[0].team, "cinder");
  assert.equal(ROOM_STATE.players[1].team, "tide", "no optimistic mutation");
  const again = screen.render(makeFakeDocument());
  assert.equal(
    attrOf(findByAttr(again, "data-team-control", "tide"), "data-selected"),
    "true",
    "the screen still shows the server's team until the reply",
  );

  // The other local player sees their own team selected.
  const asSlot0 = createReadyRoomScreen({
    language: "en",
    roomState: { ...ROOM_STATE, localSlot: 0 },
  }).render(makeFakeDocument());
  assert.equal(attrOf(findByAttr(asSlot0, "data-team-control", "cinder"), "data-selected"), "true");
  assert.equal(attrOf(findByAttr(asSlot0, "data-team-control", "tide"), "data-selected"), "false");
});

// ── Criterion 2 — room:team is sent and the SERVER decides ────────────────

test("B73.2 choosing a team sends room:team and the server decides the assignment", () => {
  const game = new GameServer();
  const join = (id, name) =>
    game.handleIntent(id, createMessage("room:join", { roomId: "lobby", displayName: name }));
  join("c1", "Kiko");
  join("c2", "Mako");
  // The server's default is cinder for both; the client never changes that
  // by itself — only a room:team intent does.
  assert.deepEqual(
    game.stateMessage().players.map((p) => p.team),
    ["cinder", "cinder"],
  );
  const out = game.handleIntent("c2", createMessage("room:team", { team: "tide" }));
  assert.ok(out.some((m) => m.type === "turn:state"), "the server broadcasts its new state");
  const state = game.stateMessage();
  assert.deepEqual(
    state.players.map((p) => p.team),
    ["cinder", "tide"],
    "the server applied room:team and put the two players on different teams",
  );
  assert.deepEqual(game.room.teams, { cinder: ["c1"], tide: ["c2"] });
  // A rejected team leaves the server state unchanged.
  const before = JSON.stringify(game.room.snapshot());
  assert.throws(() => game.handleIntent("c1", createMessage("room:team", { team: "ember" })));
  assert.equal(JSON.stringify(game.room.snapshot()), before);
});

// ── Criterion 3 — the two players' teams and the 'Team X vs team Y' line ──

test("B73.3 the ready room's Team X vs team Y line reflects the room's real teams", () => {
  const screen = createReadyRoomScreen({
    language: "en",
    roomState: ROOM_STATE,
  });
  const root = screen.render(makeFakeDocument());
  const line = findByAttr(root, "data-role", "team-vs");
  assert.ok(line, "the Team X vs team Y line exists");
  assert.equal(line.textContent, "Team Cinder vs Team Tide");
  assert.equal(attrOf(line, "data-team-a"), "cinder");
  assert.equal(attrOf(line, "data-team-b"), "tide");
  assert.doesNotMatch(line.textContent, /red|violet/i, "no static colour placeholder");

  // Both occupied slots show their server team on the name plate.
  const plates = findAllByAttr(root, "data-team-plate", "true");
  assert.equal(plates.length, 2);
  assert.deepEqual(
    plates.map((p) => [attrOf(p, "data-team"), p.style.backgroundColor]),
    [
      ["cinder", resolveTokenHex("design.teamRed")],
      ["tide", resolveTokenHex("design.teamViolet")],
    ],
  );

  // Spanish still names the real teams.
  const es = createReadyRoomScreen({
    language: "es",
    roomState: ROOM_STATE,
  }).render(makeFakeDocument());
  assert.equal(
    findByAttr(es, "data-role", "team-vs").textContent,
    "Equipo Cinder vs Equipo Tide",
  );
});

// ── Criterion 4 — team on the battle frame's name plate and the results ───

function hudState() {
  return {
    source: "server",
    mobile: 0,
    turn: 2,
    activeSlot: 0,
    delay: 520,
    wind: { force: 0, angle: 0 },
    weatherMask: 0,
    shot: "S1",
    angle: 45,
    power: 50,
    players: [
      { id: "c1", slot: 0, displayName: "One", team: "cinder", typeId: 0, delay: 520, ready: true, hp: 1000 },
      { id: "c2", slot: 1, displayName: "Two", team: "tide", typeId: 5, delay: 480, ready: true, hp: 777 },
    ],
    turnOrder: [0, 1],
  };
}

test("B73.4 the team is shown on the battle frame's name plate and on the results screen", () => {
  const hud = createHud(hudState()).render(makeFakeDocument());
  const rows = findAllByAttr(hud, "data-role", "roster-player");
  assert.equal(rows.length, 2);
  for (const [index, player] of hudState().players.entries()) {
    const row = rows.find((r) => attrOf(r, "data-player-slot") === String(player.slot));
    assert.ok(row, `roster row for slot ${player.slot}`);
    const plate = findByAttr(row, "data-role", "name-plate");
    assert.ok(plate, "the row carries a name plate");
    assert.equal(attrOf(plate, "data-player-team"), player.team);
    const teamPlate = findByAttr(row, "data-role", "team-plate");
    assert.ok(teamPlate, "the name plate carries a team plate");
    assert.equal(attrOf(teamPlate, "data-team"), player.team);
    assert.equal(
      teamPlate.textContent,
      player.team === "cinder" ? "Cinder" : "Tide",
    );
    assert.equal(
      teamPlate.style.backgroundColor,
      resolveTokenHex(player.team === "cinder" ? "design.teamRed" : "design.teamViolet"),
    );
    assert.match(row.textContent, new RegExp(player.displayName));
    assert.equal(
      row.textContent.includes("now"),
      player.slot === hudState().activeSlot,
      `row ${index} shows the acting marker only for the acting player`,
    );
  }

  // Results: the server payload supplies scores; the last server turn:state
  // (roomState) supplies the teams — the screen never invents one.
  const payload = {
    winner: "One",
    winnerId: "c1",
    scores: [
      { name: "One", score: 120 },
      { name: "Two", score: 40 },
    ],
    goldEarned: 25,
    rule: "last-standing",
  };
  const roomState = { players: hudState().players };
  const results = createResultsScreen({ language: "en", payload, roomState }).render(
    makeFakeDocument(),
  );
  const plates = findAllByAttr(results, "data-role", "result-team-plate");
  assert.equal(plates.length, 2);
  assert.deepEqual(
    plates.map((p) => [attrOf(p, "data-for-player"), attrOf(p, "data-team"), p.textContent]),
    [
      ["One", "cinder", "Cinder"],
      ["Two", "tide", "Tide"],
    ],
  );
  assert.equal(plates[0].style.backgroundColor, resolveTokenHex("design.teamRed"));
  assert.equal(plates[1].style.backgroundColor, resolveTokenHex("design.teamViolet"));
  const winnerTeam = findByAttr(results, "data-field", "winnerTeam");
  assert.equal(attrOf(winnerTeam, "data-team"), "cinder");
  assert.match(winnerTeam.textContent, /Team: Cinder/);

  // Two default clients share the name "Player": the score rows are in room
  // order, so the team still resolves from the server's players.
  const sameNamePayload = {
    winner: "Player",
    winnerId: "c1",
    scores: [
      { name: "Player", score: 80 },
      { name: "Player", score: 20 },
    ],
    goldEarned: 25,
  };
  const sameName = createResultsScreen({
    language: "en",
    payload: sameNamePayload,
    roomState: {
      players: [
        { id: "c1", displayName: "Player", team: "cinder" },
        { id: "c2", displayName: "Player", team: "tide" },
      ],
    },
  }).render(makeFakeDocument());
  assert.deepEqual(
    findAllByAttr(sameName, "data-role", "result-team-plate").map((p) => attrOf(p, "data-team")),
    ["cinder", "tide"],
  );
  assert.equal(attrOf(findByAttr(sameName, "data-field", "winnerTeam"), "data-team"), "cinder");

  // No room state and no explicit payload team: render the absence honestly.
  const bare = createResultsScreen({ language: "en", payload })
    .render(makeFakeDocument());
  assert.equal(findAllByAttr(bare, "data-role", "result-team-plate").length, 0);
  assert.match(allText(bare), /Team: —/);
});

// ── Criterion 5 — two real clients, a pick, the server's different teams ──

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
    const child = spawn("python3", args, { cwd: REPO, stdio: ["ignore", "pipe", "pipe"] });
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
      reject(new Error(`b73 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B73.5 real browser: two clients join, the room auto-balances, a team pick is decided by the server, and the battle name plate + results show the team", async () => {
  const server = await startGameServer();
  try {
    const port = server.address().port;
    const url = `http://127.0.0.1:${port}/`;
    const probe = await runProbe([PROBE_PATH, url], 60000);
    assert.equal(
      probe.status,
      0,
      `b73 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    assert.deepEqual(report.events.console_errors, [], "zero console errors");
    assert.deepEqual(report.events.page_errors, [], "zero page errors");
    assert.deepEqual(report.events.bad_responses, [], "no failed asset requests");

    const cinder = resolveToken("design.teamRed");
    const violet = resolveToken("design.teamViolet");
    const teamColour = (team) =>
      hexToRgb(team === "cinder" ? cinder : violet);

    // After both clients joined, the server's state has them on different
    // teams (the balance intent went through room:team and the server
    // applied it) — slot 0 cinder, slot 1 tide.
    const initial = report.initial;
    const initialPlayers = initial.page1.state.players;
    assert.deepEqual(initial.page2.state.players, initialPlayers, "both clients see the same server state");
    assert.equal(initialPlayers.length, 2);
    assert.deepEqual(
      initialPlayers.map((p) => p.team),
      ["cinder", "tide"],
      "the live server put the two players on different teams",
    );
    for (const page of ["page1", "page2"]) {
      const view = initial[page];
      assert.ok(view.readyRoom, `${page} is on the ready room`);
      assert.equal(view.controls.length, 2, `${page}: two team controls`);
      assert.deepEqual(
        view.controls.map((c) => c.team).sort(),
        ["cinder", "tide"],
      );
      const selected = view.controls.filter((c) => c.selected === "true");
      assert.equal(selected.length, 1, `${page}: exactly one selected control`);
      assert.equal(selected[0].pressed, "true");
      const expected =
        page === "page1" ? initialPlayers[0].team : initialPlayers[1].team;
      assert.equal(selected[0].team, expected, `${page}: own team is selected`);
      assert.equal(selected[0].background, teamColour(expected));
      assert.match(selected[0].text, /✓/);
      assert.equal(view.teamVs.text, "Team Cinder vs Team Tide");
      assert.equal(view.teamVs.teamA, "cinder");
      assert.equal(view.teamVs.teamB, "tide");
      assert.equal(view.plates.length, 2);
      for (const plate of view.plates) {
        const owner = initialPlayers.find((p) => String(p.slot) === plate.slot);
        assert.equal(plate.team, owner.team, `${page}: plate team matches server`);
        assert.equal(plate.background, teamColour(owner.team));
      }
    }

    // A team is picked on page 1; the server decides and the middle balance
    // intent leaves the room on two different teams.
    const afterPick = report.afterPick;
    assert.deepEqual(
      afterPick.page1.state.players.map((p) => p.team),
      ["tide", "cinder"],
      "the server put them on different teams after the pick",
    );
    assert.deepEqual(afterPick.page2.state.players, afterPick.page1.state.players);
    assert.equal(
      afterPick.page1.controls.find((c) => c.selected === "true").team,
      "tide",
      "page 1's own pick is selected",
    );
    assert.equal(
      afterPick.page2.controls.find((c) => c.selected === "true").team,
      "cinder",
      "page 2 is selected on its own (new) team",
    );

    // Battle frame: the name plate carries the team from the server state.
    const battle = report.battle;
    assert.equal(battle.state.players.length, 2);
    assert.equal(battle.rows.length, 2);
    for (const row of battle.rows) {
      const owner = battle.state.players.find((p) => String(p.slot) === row.slot);
      assert.ok(owner, `battle row slot ${row.slot} matches a server player`);
      assert.equal(row.team, owner.team);
      assert.ok(row.namePlate, "roster row has a name plate");
      assert.equal(row.namePlateTeam, owner.team);
      assert.ok(row.teamPlate, "name plate has a team plate");
      assert.equal(row.teamPlate.team, owner.team);
      assert.equal(row.teamPlate.text, owner.team === "cinder" ? "Cinder" : "Tide");
      assert.equal(row.teamPlate.background, teamColour(owner.team));
      assert.ok(row.text.includes(owner.team === "cinder" ? "Cinder" : "Tide"));
    }

    // Results screen mounted with the server's result payload and the last
    // turn:state (roomState): each row and the winner line show the team.
    const results = report.results;
    assert.equal(results.rows.length, 2);
    results.rows.forEach((row, index) => {
      const owner = battle.state.players[index];
      assert.ok(row.team, `results row ${index} has a team plate`);
      assert.equal(row.team, owner.team);
      assert.equal(row.text, owner.team === "cinder" ? "Cinder" : "Tide");
      assert.equal(row.background, teamColour(owner.team));
    });
    assert.equal(results.winnerTeam.team, battle.state.players[0].team);
    assert.match(results.winnerTeam.text, /Team: (Cinder|Tide)/);
    assert.equal(results.winnerTeam.background, teamColour(battle.state.players[0].team));
  } finally {
    await stopGameServer(server);
  }
});
