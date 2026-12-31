// tests/b81-roster-server-hp.test.mjs — B81: the roster shows the server's
// HP and delay (not the mobile's table HP, not zero).
//
// Criteria 1-4 are proven at the runtime surface: the HUD's roster binds a
// fractional server HP (exact value in data-hp, whole number for the text /
// accessible label, exact fraction for the bar), binds the server's delay,
// and the client shell applies both turn:state and battle:damage to the
// players the roster renders. Criterion 5 runs a real hit in a live
// headless-Chromium match through tests/browser/b81_probe.py (fail-closed
// when Chromium cannot launch) and asserts the rendered roster falls to the
// server's value.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer, createHostServer } from "../server/server.js";
import { createMessage } from "../shared/protocol.js";
import { createHud } from "../client/ui/hud.js";
import { applyServerMessage, createShellState } from "../client/app.js";
import { shotDelayCost } from "../shared/delay.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b81_probe.py");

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

function allNodes(root, out = []) {
  out.push(root);
  for (const child of root.children || []) allNodes(child, out);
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

function rosterRow(root, slot) {
  return findAllByAttr(root, "data-role", "roster-player").find(
    (row) => attrOf(row, "data-player-slot") === String(slot),
  );
}

function hudState(overrides = {}) {
  return {
    source: "server",
    mobile: 0,
    shot: "S1",
    angle: 32,
    power: 60,
    tick: 0,
    turn: 0,
    delay: 520,
    wind: { force: 0, angle: 90 },
    players: [
      { id: "c1", slot: 0, displayName: "One", team: "cinder", typeId: 0, delay: 520, ready: true, hp: 1000, maxHp: 1000, alive: true },
      { id: "c2", slot: 1, displayName: "Two", team: "tide", typeId: 5, delay: 480, ready: true, hp: 1000, maxHp: 1000, alive: true },
    ],
    activeSlot: 0,
    selfSlot: 0,
    shotDelays: {
      S1: shotDelayCost(0, "S1"),
      S2: shotDelayCost(0, "S2"),
      SS: shotDelayCost(0, "SS"),
    },
    ...overrides,
  };
}

// ── 1+2. fractional HP: exact data-hp, whole text, fractional bar ──────────

test("B81.1 the roster binds the server's fractional HP: exact value in data-hp, whole number in the text, exact fraction in the bar", () => {
  const state = hudState({
    players: [
      { id: "c1", slot: 0, displayName: "One", team: "cinder", typeId: 0, delay: 520, hp: 734.7, maxHp: 1000, alive: true },
      { id: "c2", slot: 1, displayName: "Two", team: "tide", typeId: 5, delay: 480, hp: 512.25, maxHp: 1000, alive: true },
    ],
  });
  const root = createHud(state).render(makeFakeDocument());
  const row0 = rosterRow(root, 0);
  const row1 = rosterRow(root, 1);

  // Exact server HP is bound — never the table HP (1000) fallback.
  assert.equal(attrOf(row0, "data-hp"), "734.7");
  assert.equal(attrOf(row0, "data-hp-max"), "1000");
  assert.equal(attrOf(row1, "data-hp"), "512.25");

  // The text is a whole number (rounded), never the fractional value.
  assert.equal(attrOf(row0, "data-hp-display"), "735");
  assert.equal(attrOf(row1, "data-hp-display"), "512");
  assert.ok(row0.attributes["aria-label"].includes("HP 735"), "row text says HP 735");
  assert.ok(!row0.attributes["aria-label"].includes("734.7"), "row text has no fraction");
  assert.ok(row0.textContent.includes("HP 735"), "fake-DOM full text says HP 735");
  assert.ok(row1.attributes["aria-label"].includes("HP 512"), "row text says HP 512");

  // The bar shows the exact fraction and its fill moves with it.
  const bar0 = findByAttr(row0, "data-role", "roster-bar");
  const fill0 = findByAttr(row0, "data-role", "roster-fill");
  assert.equal(attrOf(bar0, "data-fraction"), (734.7 / 1000).toFixed(6));
  assert.equal(attrOf(fill0, "data-width"), `${(734.7 / 1000 * 100).toFixed(4)}%`);
  assert.equal(fill0.style.width, `${(734.7 / 1000 * 100).toFixed(4)}%`);
  const bar1 = findByAttr(row1, "data-role", "roster-bar");
  assert.equal(attrOf(bar1, "data-fraction"), (512.25 / 1000).toFixed(6));

  // A new server value re-renders the row: the HP text and the bar fall.
  const next = createHud(
    hudState({
      players: [
        { id: "c1", slot: 0, displayName: "One", team: "cinder", typeId: 0, delay: 520, hp: 100.4, maxHp: 1000, alive: true },
        { id: "c2", slot: 1, displayName: "Two", team: "tide", typeId: 5, delay: 480, hp: 512.25, maxHp: 1000, alive: true },
      ],
    }),
  ).render(makeFakeDocument());
  const row0Next = rosterRow(next, 0);
  assert.equal(attrOf(row0Next, "data-hp"), "100.4");
  assert.equal(attrOf(row0Next, "data-hp-display"), "100");
  assert.equal(
    attrOf(findByAttr(row0Next, "data-role", "roster-bar"), "data-fraction"),
    (100.4 / 1000).toFixed(6),
  );

  // With no server HP at all the row falls back to the table HP (its own row).
  const fallback = createHud(
    hudState({
      players: [
        { id: "c1", slot: 0, displayName: "One", team: "cinder", typeId: 0, delay: 520 },
      ],
      activeSlot: 0,
    }),
  ).render(makeFakeDocument());
  assert.equal(attrOf(rosterRow(fallback, 0), "data-hp"), "1000");
});

// ── 3. delay is the server's delay ─────────────────────────────────────────

test("B81.2 the roster's delay is the server's delay — not zero and not a table default", () => {
  const root = createHud(
    hudState({
      players: [
        { id: "c1", slot: 0, displayName: "One", team: "cinder", typeId: 0, delay: 678, hp: 1000, maxHp: 1000 },
        { id: "c2", slot: 1, displayName: "Two", team: "tide", typeId: 5, delay: 542, hp: 1000, maxHp: 1000 },
      ],
    }),
  ).render(makeFakeDocument());
  const row0 = rosterRow(root, 0);
  const row1 = rosterRow(root, 1);
  assert.equal(attrOf(row0, "data-delay"), "678");
  assert.equal(attrOf(row1, "data-delay"), "542");
  // Own delay absolute; other signed relative; neither a bare "0".
  const selfNumber = findByAttr(row0, "data-role", "delay-number");
  const otherNumber = findByAttr(row1, "data-role", "delay-number");
  assert.equal(selfNumber.textContent, "678");
  assert.equal(otherNumber.textContent, "-136");
  assert.notEqual(attrOf(row0, "data-delay"), "0");
  assert.notEqual(attrOf(row1, "data-delay"), "0");
  // A missing server delay shows empty/—, never the mobile's table default.
  const missing = createHud(
    hudState({
      players: [{ id: "c1", slot: 0, displayName: "One", team: "cinder", typeId: 0, hp: 1000 }],
    }),
  ).render(makeFakeDocument());
  assert.equal(attrOf(rosterRow(missing, 0), "data-delay"), "");
  assert.equal(findByAttr(rosterRow(missing, 0), "data-role", "delay-number").textContent, "—");
});

// ── 4. the roster updates on turn:state and battle:damage ──────────────────

function renderFromShell(shell) {
  const active =
    shell.players.find((player) => player.slot === shell.activeSlot) ??
    shell.players[0] ??
    null;
  const mobile = Number.isInteger(active?.typeId) ? active.typeId : 0;
  return createHud(
    {
      source: "server",
      mobile,
      shot: "S1",
      angle: 32,
      power: 60,
      tick: 0,
      turn: shell.turn,
      delay: active?.delay ?? 0,
      wind: shell.wind,
      item: active?.item ?? null,
      items: active?.items ?? null,
      itemId: null,
      shotDelays: {
        S1: shotDelayCost(mobile, "S1"),
        S2: shotDelayCost(mobile, "S2"),
        SS: shotDelayCost(mobile, "SS"),
      },
      forecast: active?.forecast ?? null,
      players: shell.players,
      activeSlot: shell.activeSlot,
      selfSlot: 0,
    },
  ).render(makeFakeDocument());
}

test("B81.3 the roster updates on every turn:state and on every battle:damage", () => {
  const game = new GameServer();
  game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
  game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 })); // Bastion
  game.receive("c2", createMessage("room:tankSelect", { typeId: 5 })); // Sweep
  game.receive("c1", createMessage("room:ready", { ready: true }));
  game.handleIntent("c2", createMessage("room:ready", { ready: true }));

  // turn:state binds the opening HP and delay.
  let shell = applyServerMessage(createShellState(), game.stateMessage());
  assert.equal(shell.players.find((p) => p.slot === 0).hp, 1000);
  assert.equal(shell.players.find((p) => p.slot === 1).hp, 1000);
  let root = renderFromShell(shell);
  assert.equal(attrOf(rosterRow(root, 0), "data-hp"), "1000");
  assert.equal(attrOf(rosterRow(root, 0), "data-delay"), "520");
  assert.equal(attrOf(rosterRow(root, 1), "data-delay"), "480");

  // Slot 1 passes with a harmless off-map shot, handing the turn to slot 0.
  const pass = game.handleIntent(
    "c2",
    createMessage("turn:shot", { typeId: 5, shot: "S1", angle: 45, power: 60, itemId: null }),
  );
  for (const message of pass) shell = applyServerMessage(shell, message);
  assert.equal(shell.activeSlot, 0);

  // Slot 0 fires a real hit at slot 1 (25°, 48% under B91's muzzle launch
  // and B102's ground tilt — inside B83's measured 25 px blast radius).
  // Apply battle:damage FIRST (before turn:state) and
  // prove the roster already shows the hit HP. (The measured formula deals
  // 20 damage here, so this live HP is whole; fractional rendering is still
  // covered by B81.1/B81.2 and the later synthetic 700.4 turn:state.)
  const hitMessages = game.handleIntent(
    "c1",
    createMessage("turn:shot", { typeId: 0, shot: "S1", angle: 25, power: 48, itemId: null }),
  );
  const battle = hitMessages.find((m) => m.type === "battle:damage");
  const stateAfter = hitMessages.find((m) => m.type === "turn:state");
  const damage = battle.events.find((e) => e.type === "damage");
  const hit = damage.hits.find((h) => h.slot === 1);
  assert.ok(hit, "the hit damaged slot 1");
  assert.ok(Number.isFinite(hit.hpAfter) && hit.hpAfter < 1000, "a real non-lethal hit");

  let afterDamage = applyServerMessage(shell, battle);
  let slot1 = afterDamage.players.find((p) => p.slot === 1);
  assert.equal(slot1.hp, hit.hpAfter, "battle:damage binds the hit HP onto the shell player");
  root = renderFromShell(afterDamage);
  let row1 = rosterRow(root, 1);
  assert.equal(attrOf(row1, "data-hp"), String(hit.hpAfter), "roster data-hp falls to server HP");
  assert.equal(attrOf(row1, "data-hp-display"), String(Math.round(hit.hpAfter)));
  assert.equal(
    attrOf(findByAttr(row1, "data-role", "roster-bar"), "data-fraction"),
    (hit.hpAfter / 1000).toFixed(6),
    "roster bar fraction follows the hit HP",
  );
  assert.ok(
    attrOf(row1, "aria-label").includes(`HP ${Math.round(hit.hpAfter)}`),
    "the roster text shows the whole-number HP",
  );

  shell = applyServerMessage(afterDamage, stateAfter);
  slot1 = shell.players.find((p) => p.slot === 1);
  assert.equal(slot1.hp, stateAfter.players.find((p) => p.slot === 1).hp, "turn:state carries the same HP");
  assert.equal(slot1.delay, stateAfter.players.find((p) => p.slot === 1).delay, "turn:state carries the delay");
  root = renderFromShell(shell);
  assert.equal(attrOf(rosterRow(root, 1), "data-hp"), String(hit.hpAfter));
  assert.equal(attrOf(rosterRow(root, 0), "data-delay"), String(stateAfter.players.find((p) => p.slot === 0).delay));
  assert.equal(attrOf(rosterRow(root, 1), "data-delay"), String(stateAfter.players.find((p) => p.slot === 1).delay));

  // A later turn:state with a new HP re-renders the roster again.
  const later = { ...stateAfter, turn: stateAfter.turn + 5, players: stateAfter.players.map((p) => (p.slot === 1 ? { ...p, hp: 700.4 } : p)) };
  shell = applyServerMessage(shell, later);
  root = renderFromShell(shell);
  assert.equal(attrOf(rosterRow(root, 1), "data-hp"), "700.4");
  assert.equal(attrOf(rosterRow(root, 1), "data-hp-display"), "700");
});

// ── 5. live browser: take a hit, roster falls to server HP ──────────────────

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
        /* gone */
      }
      reject(new Error(`b81 browser probe timed out\n${stdout}\n${stderr}`));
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
    `b81 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
  );
  const line = probe.stdout.trim().split("\n").filter(Boolean).pop();
  try {
    return JSON.parse(line);
  } catch {
    assert.fail(`b81 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
  }
}

test("B81.4 a real browser: a hit in a live match drops the roster's rendered HP to the server's value (bar fraction, whole-number text, server delay)", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 60000);
    const report = parseProbe(probe);

    assert.deepEqual(report.errors.console_errors, [], "zero console errors");
    assert.deepEqual(report.errors.page_errors, [], "zero page errors");
    assert.deepEqual(report.errors.unhandled_rejections, [], "zero unhandled rejections");
    assert.deepEqual(report.errors.bad_responses, [], "no failed asset requests");
    assert.deepEqual(report.errors.failed_requests, [], "no failed requests");

    for (const key of ["page1", "page2"]) {
      const before = report.before[key];
      const rows = new Map(before.rows.map((r) => [r.slot, r]));
      assert.equal(rows.size, 2, `${key}: two roster rows`);
      for (const player of before.statePlayers) {
        const row = rows.get(String(player.slot));
        assert.ok(row, `${key}: row for slot ${player.slot}`);
        assert.equal(row.hp, String(player.hp), `${key} slot ${player.slot}: roster HP is server HP`);
        assert.equal(row.delay, String(player.delay), `${key} slot ${player.slot}: roster delay is server delay`);
        assert.notEqual(row.delay, "0", `${key} slot ${player.slot}: delay is not zero`);
        assert.notEqual(row.delay, "", `${key} slot ${player.slot}: delay is not blank`);
        assert.ok(row.delayNumber && row.delayNumber.length > 0, `${key} slot ${player.slot}: delay is rendered`);
        if (row.delayState === "self") {
          assert.equal(row.delayNumber, String(player.delay), `${key} slot ${player.slot}: own delay is absolute`);
        }
      }
      const openingDelays = before.statePlayers.map((p) => p.delay).sort();
      assert.deepEqual(openingDelays, [480, 520], `${key}: live opening delays are the server's 480/520`);
    }

    const hit = report.hit;
    assert.ok(Number.isFinite(hit.hpAfter) && hit.hpAfter < 1000, "the live hit damaged slot 1");
    const expectedFraction = (hit.hpAfter / 1000).toFixed(6);

    for (const key of ["page1", "page2"]) {
      const after = report.after[key];
      const rows = new Map(after.rows.map((r) => [r.slot, r]));
      const row1 = rows.get("1");
      assert.ok(row1, `${key}: slot 1 roster row`);
      assert.equal(row1.hp, String(hit.hpAfter), `${key}: roster data-hp is the exact server post-hit HP`);
      assert.equal(row1.hpDisplay, String(Math.round(hit.hpAfter)), `${key}: roster HP text is a whole number`);
      assert.equal(row1.fraction, expectedFraction, `${key}: roster bar fraction is the exact HP fraction`);
      // The browser normalises a CSS percentage's trailing zeros, so compare
      // the rendered width numerically against the exact fraction.
      assert.ok(
        Math.abs(parseFloat(row1.fillStyle) - (hit.hpAfter / 1000) * 100) < 0.001,
        `${key}: roster bar fill width matches the fraction (${row1.fillStyle})`,
      );
      assert.ok(
        row1.aria.includes(`HP ${Math.round(hit.hpAfter)}`),
        `${key}: roster text shows HP ${Math.round(hit.hpAfter)} (${row1.aria})`,
      );
      assert.ok(!row1.aria.includes(hit.hpAfter.toFixed(2)), `${key}: roster text has no fraction`);
      // The bar is ~22 CSS px wide, so the measured 20-damage hit's 2 % loss
      // is ~0.44 px; the exact fraction is asserted above, and this checks
      // the rendered bar actually moved off full.
      assert.ok(
        row1.barWidth > 0 && row1.fillWidth < row1.barWidth - 0.2,
        `${key}: the rendered bar moved (${row1.fillWidth}/${row1.barWidth})`,
      );
      // The bar really shrank compared with the opening full bar.
      const beforeRow1 = report.before[key].rows.find((r) => r.slot === "1");
      assert.ok(
        row1.fillWidth < beforeRow1.fillWidth - 0.2,
        `${key}: the bar is narrower than at full health`,
      );
      // Delay follows the server's post-shot turn:state (not zero).
      for (const player of after.statePlayers) {
        const row = rows.get(String(player.slot));
        assert.ok(row, `${key}: row for slot ${player.slot} after the hit`);
        assert.equal(row.delay, String(player.delay), `${key} slot ${player.slot}: delay follows turn:state`);
        assert.notEqual(row.delay, "0", `${key} slot ${player.slot}: delay is not zero`);
      }
    }
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});
