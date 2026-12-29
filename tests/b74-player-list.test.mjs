// tests/b74-player-list.test.mjs — B74: the player list is the original's list.
//
// Criteria 1-5 and 7 are checked on the rendered DOM (fake DOM): the
// two-player roster text (own delay ABSOLUTE, the other player's SIGNED
// RELATIVE value against it — the reference's §4.3 "%5d" vs "%+5d" row,
// read as "how much earlier or later than me is this person"), the signed
// coloured ahead/behind/even states, the row structure (portrait, name,
// team plate, HP bar, delay cells, number) and the acting mark.
// Criterion 6's live legibility runs the real booted client with two live
// players and an eight-player mount of the real HUD module in headless
// Chromium (tests/browser/b74_probe.py, fail-closed — never skips).

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { createHud } from "../client/ui/hud.js";
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { resolve as resolveToken } from "../art/src/palette.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const PROBE_PATH = join(REPO, "tests", "browser", "b74_probe.py");
const SHOT_PATH = join(REPO, "docs", "playtest", "battle.png");

// The reference's §4.3 row: "%5d" for your own row, "%+5d" for every
// other row — "how much earlier or later than me is this person". The
// turn order sorts by delay ascending, so a NEGATIVE relative (earlier
// than you) is AHEAD (cool signal) and a POSITIVE one (later than you)
// is BEHIND (warm ember); zero is EVEN.
const COOL_SIGNAL = resolveToken("ui.battleSignal"); // #7ee7ff — ahead
const WARM_EMBER = resolveToken("design.ember"); // #ee7a2a — behind
const NEUTRAL = resolveToken("ui.battlePaper"); // self / even / no-self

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

const numberOf = (row) => findByAttr(row, "data-role", "delay-number");
const rowBySlot = (root, slot) =>
  findAllByAttr(root, "data-role", "roster-player").find(
    (r) => r.attributes["data-player-slot"] === String(slot),
  );

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

function rosterState(overrides = {}) {
  return {
    source: "server",
    mobile: 0,
    players: [
      {
        id: "c1",
        slot: 0,
        displayName: "One",
        team: "cinder",
        typeId: 0,
        delay: 520,
        ready: true,
        hp: 1000,
      },
      {
        id: "c2",
        slot: 1,
        displayName: "Two",
        team: "tide",
        typeId: 5,
        delay: 480,
        ready: true,
        hp: 777,
      },
    ],
    activeSlot: 1,
    selfSlot: 0,
    ...overrides,
  };
}

// ── 1. the two-player text: own absolute, other signed relative ─────────

test("B74.1 the two-player roster reads: own delay absolute, the other player's signed relative", () => {
  // Own 520, other 480: the other acts 40 earlier than you — AHEAD.
  const root = createHud(rosterState()).render(makeFakeDocument());
  const self = rowBySlot(root, 0);
  const other = rowBySlot(root, 1);
  assert.ok(self && other, "both rows render");
  assert.equal(numberOf(self).textContent, "520", "own delay is absolute");
  assert.equal(numberOf(self).attributes["data-delay-state"], "self");
  assert.equal(numberOf(other).textContent, "-40", "other is the signed relative");
  assert.equal(numberOf(other).attributes["data-delay-state"], "ahead");
  // The row text carries the number beside the cells — no "Delay" label.
  assert.match(self.textContent, /HP 1000 · 520/);
  assert.match(other.textContent, /HP 777 · -40/);

  // Own 480, other 520: the other acts 40 later than you — BEHIND.
  const flip = createHud(
    rosterState({
      players: [
        {
          id: "c1",
          slot: 0,
          displayName: "One",
          team: "cinder",
          typeId: 0,
          delay: 480,
          ready: true,
          hp: 1000,
        },
        {
          id: "c2",
          slot: 1,
          displayName: "Two",
          team: "tide",
          typeId: 5,
          delay: 520,
          ready: true,
          hp: 777,
        },
      ],
    }),
  ).render(makeFakeDocument());
  const flipOther = rowBySlot(flip, 1);
  assert.equal(numberOf(flipOther).textContent, "+40");
  assert.equal(numberOf(flipOther).attributes["data-delay-state"], "behind");
  assert.match(flipOther.textContent, /HP 777 · \+40/);

  // Equal delays: the number is "0" and the state is EVEN.
  const even = createHud(
    rosterState({
      players: [
        {
          id: "c1",
          slot: 0,
          displayName: "One",
          team: "cinder",
          typeId: 0,
          delay: 500,
          ready: true,
          hp: 1000,
        },
        {
          id: "c2",
          slot: 1,
          displayName: "Two",
          team: "tide",
          typeId: 5,
          delay: 500,
          ready: true,
          hp: 777,
        },
      ],
    }),
  ).render(makeFakeDocument());
  assert.equal(numberOf(rowBySlot(even, 1)).textContent, "0");
  assert.equal(numberOf(rowBySlot(even, 1)).attributes["data-delay-state"], "even");

  // With no local slot tracked there is no "you" to compare against:
  // every row renders its own absolute delay, as before.
  const bare = createHud(rosterState({ selfSlot: null })).render(makeFakeDocument());
  assert.equal(numberOf(rowBySlot(bare, 0)).textContent, "520");
  assert.equal(numberOf(rowBySlot(bare, 0)).attributes["data-delay-state"], "absolute");
  assert.equal(numberOf(rowBySlot(bare, 1)).textContent, "480");
  assert.equal(numberOf(rowBySlot(bare, 1)).attributes["data-delay-state"], "absolute");
});

// ── 2. the relative value is signed and coloured ─────────────────────────

test("B74.2 the relative value is signed and coloured: ahead cool signal, behind warm ember", () => {
  const ahead = createHud(rosterState()).render(makeFakeDocument());
  assert.equal(numberOf(rowBySlot(ahead, 1)).style.color, COOL_SIGNAL);
  const behind = createHud(
    rosterState({
      players: [
        {
          id: "c1",
          slot: 0,
          displayName: "One",
          team: "cinder",
          typeId: 0,
          delay: 480,
          ready: true,
          hp: 1000,
        },
        {
          id: "c2",
          slot: 1,
          displayName: "Two",
          team: "tide",
          typeId: 5,
          delay: 520,
          ready: true,
          hp: 777,
        },
      ],
    }),
  ).render(makeFakeDocument());
  assert.equal(numberOf(rowBySlot(behind, 1)).style.color, WARM_EMBER);
  const even = createHud(
    rosterState({
      players: [
        {
          id: "c1",
          slot: 0,
          displayName: "One",
          team: "cinder",
          typeId: 0,
          delay: 500,
          ready: true,
          hp: 1000,
        },
        {
          id: "c2",
          slot: 1,
          displayName: "Two",
          team: "tide",
          typeId: 5,
          delay: 500,
          ready: true,
          hp: 777,
        },
      ],
    }),
  ).render(makeFakeDocument());
  assert.equal(numberOf(rowBySlot(even, 1)).style.color, NEUTRAL);
  // Your own row is always the neutral text colour — it is the baseline.
  assert.equal(numberOf(rowBySlot(ahead, 0)).style.color, NEUTRAL);
});

// ── 3. each player is a row ──────────────────────────────────────────────

test("B74.3 each player is a row: portrait, name, team plate, HP bar, delay cells and the number", () => {
  const root = createHud(rosterState()).render(makeFakeDocument());
  const rows = findAllByAttr(root, "data-role", "roster-player");
  assert.equal(rows.length, 2);
  for (const row of rows) {
    const slot = row.attributes["data-player-slot"];
    // The portrait: the mobile's own silhouette, body shapes only — the
    // accent shapes stay out of the roster so eight rows cannot burn the
    // accent budget.
    const portrait = findByAttr(row, "data-role", "roster-portrait");
    assert.ok(portrait, `slot ${slot}: portrait`);
    const art = findByAttr(row, "data-role", "roster-portrait-art");
    assert.ok(art, `slot ${slot}: portrait art`);
    const bodies = findAllByAttr(row, "data-role", "roster-portrait-body");
    const expected = BY_TYPE_ID[row.attributes["data-player-type-id"]]
      ? BY_TYPE_ID[row.attributes["data-player-type-id"]].shapes.filter(
          (s) => s.role !== "accent",
        ).length
      : 0;
    assert.equal(bodies.length, expected, `slot ${slot}: body shapes only`);
    // The name plate carries the name and the team plate.
    const namePlate = findByAttr(row, "data-role", "name-plate");
    assert.ok(namePlate, `slot ${slot}: name plate`);
    const teamPlate = findByAttr(row, "data-role", "team-plate");
    assert.ok(teamPlate, `slot ${slot}: team plate`);
    assert.equal(
      teamPlate.textContent,
      row.attributes["data-player-team"] === "cinder" ? "Cinder" : "Tide",
      `slot ${slot}: team plate label`,
    );
    // The HP bar and its fill.
    assert.ok(findByAttr(row, "data-role", "roster-bar"), `slot ${slot}: HP bar`);
    assert.ok(findByAttr(row, "data-role", "roster-fill"), `slot ${slot}: HP fill`);
    // The delay cells and the number beside them.
    assert.equal(
      findAllByAttr(row, "data-role", "row-delay-cell").length,
      5,
      `slot ${slot}: five delay cells`,
    );
    assert.ok(numberOf(row), `slot ${slot}: the number beside the cells`);
  }
  // The roster is a list: one column of rows with a gap (the label is
  // the first child; the player rows follow it).
  const roster = findByAttr(root, "data-role", "roster");
  assert.equal(roster.style.display, "flex");
  assert.equal(roster.style.flexDirection, "column");
  assert.equal(roster.style.gap, "2px");
  assert.equal(
    roster.children.filter((c) => c.attributes["data-role"] === "roster-player").length,
    2,
  );
});

// ── 4. the acting row is marked ───────────────────────────────────────────

test("B74.4 the row for the player whose turn it is is marked as acting", () => {
  const root = createHud(rosterState({ activeSlot: 1 })).render(makeFakeDocument());
  const active = rowBySlot(root, 1);
  assert.equal(active.attributes["data-active"], "true");
  assert.equal(active.attributes["data-now"], "true");
  assert.equal(findByAttr(active, "data-role", "now-tag").textContent, "now");
  const idle = rowBySlot(root, 0);
  assert.equal(idle.attributes["data-active"], "false");
  assert.ok(!findByAttr(idle, "data-role", "now-tag"));
  assert.doesNotMatch(idle.textContent, /now/);
});

// ── 5. eight players ──────────────────────────────────────────────────────

test("B74.5 eight players: every row renders with the full structure and the stack fits the panel", () => {
  const players = Array.from({ length: 8 }, (_, i) => ({
    id: `m${i}`,
    slot: i,
    displayName: `P${i}`,
    team: i % 2 === 0 ? "cinder" : "tide",
    typeId: i,
    delay: 500 + i * 13,
    ready: true,
    hp: 900 - i * 50,
  }));
  const root = createHud(
    rosterState({ players, selfSlot: 0, activeSlot: 3 }),
  ).render(makeFakeDocument());
  const rows = findAllByAttr(root, "data-role", "roster-player");
  assert.equal(rows.length, 8);
  for (const row of rows) {
    assert.ok(findByAttr(row, "data-role", "roster-portrait"), "portrait");
    assert.ok(findByAttr(row, "data-role", "name-plate"), "name plate");
    assert.ok(findByAttr(row, "data-role", "team-plate"), "team plate");
    assert.ok(findByAttr(row, "data-role", "roster-bar"), "HP bar");
    assert.equal(findAllByAttr(row, "data-role", "row-delay-cell").length, 5);
    assert.ok(numberOf(row), "the number");
  }
  // The stack: eight rows plus seven 2px gaps fit the 250x166 turn-order
  // panel (the row's content is the 12px portrait; the real-browser
  // geometry is measured by B74.6's eight-player mount).
  const roster = findByAttr(root, "data-role", "roster");
  assert.equal(
    roster.children.filter((c) => c.attributes["data-role"] === "roster-player").length,
    8,
  );
  assert.equal(roster.style.gap, "2px");
  // The label (10px) plus eight 12px rows and seven 2px gaps = 120px,
  // inside the panel's 147px padded content box (166 − 11 − 8). The
  // real-browser geometry is measured by B74.6's eight-player mount.
  assert.ok(10 + 8 * 12 + 7 * 2 <= 147, "eight rows fit the panel content");
  // The panel box is unchanged from B57's design.
  const order = findByAttr(root, "data-panel", "turn-order");
  assert.equal(parseFloat(order.style.left), 24);
  assert.equal(parseFloat(order.style.top), 536);
  assert.equal(parseFloat(order.style.width), 250);
  assert.equal(parseFloat(order.style.height), 166);
});

// ── 6. the live frame ─────────────────────────────────────────────────────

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
      reject(new Error(`b74 browser probe timed out\n${stdout}\n${stderr}`));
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

const stateColor = (state) =>
  state === "ahead" ? hexToRgb(COOL_SIGNAL)
    : state === "behind" ? hexToRgb(WARM_EMBER)
      : hexToRgb(NEUTRAL);

test("B74.6 real browser: the live two-player roster reads, and the eight-player mount renders the signed coloured relative", async () => {
  const server = await startGameServer();
  try {
    const port = server.address().port;
    const url = `http://127.0.0.1:${port}/`;
    const probe = await runProbe([PROBE_PATH, url, SHOT_PATH], 90000);
    assert.equal(
      probe.status,
      0,
      `b74 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    assert.deepEqual(report.events.console_errors, [], "zero console errors");
    assert.deepEqual(report.events.page_errors, [], "zero page errors");
    assert.deepEqual(report.events.bad_responses, [], "no failed asset requests");

    // The live two-player frame: one self row (absolute), the other a
    // signed relative, every row structured, inside the panel, no overlap.
    const live = report.live;
    assert.equal(live.rows.length, 2, "two live roster rows");
    const self = live.rows.find((r) => r.self);
    const other = live.rows.find((r) => !r.self);
    assert.ok(self, "exactly one row is the local player's");
    assert.ok(other, "the other row is the other player's");
    assert.match(self.number, /^\d+$/, "own delay is absolute, unsigned");
    assert.equal(self.state, "self");
    assert.equal(self.color, hexToRgb(NEUTRAL));
    assert.match(other.number, /^([+-]\d+|0)$/, "the other is the signed relative");
    assert.equal(other.color, stateColor(other.state));
    for (const row of live.rows) {
      assert.ok(row.portrait, `live slot ${row.slot}: portrait`);
      assert.equal(row.cells, 5, `live slot ${row.slot}: delay cells`);
      assert.ok(row.bar, `live slot ${row.slot}: HP bar`);
      assert.ok(row.namePlate, `live slot ${row.slot}: name plate`);
      assert.ok(row.teamPlate, `live slot ${row.slot}: team plate`);
      assert.ok(row.fontSize >= 10, `live slot ${row.slot}: legible font`);
      assert.ok(
        row.left >= live.panel.left &&
          row.right <= live.panel.left + live.panel.width &&
          row.top >= live.panel.top &&
          row.bottom <= live.panel.top + live.panel.height,
        `live slot ${row.slot}: inside the turn-order panel`,
      );
    }
    assert.ok(
      live.rows[0].top <= live.rows[1].top,
      "the rows stack as a list",
    );
    assert.equal(
      live.rows[0].bottom <= live.rows[1].top,
      true,
      "the live rows do not overlap",
    );
    assert.equal(live.rows.some((r) => r.nowTag === "now"), true, "the acting row is marked");
    assert.equal(live.overflow.scrollWidth, 1280, "no horizontal overflow");

    // The eight-player mount: the real HUD module, the signed coloured
    // relative and the eight-row stack — measured in the real browser.
    const eight = report.eight;
    assert.equal(eight.rows.length, 8, "eight rows render");
    const expect = [
      ["500", "self"],
      ["-37", "ahead"],
      ["+37", "behind"],
      ["0", "even"],
      ["-20", "ahead"],
      ["+20", "behind"],
      ["+55", "behind"],
      ["-30", "ahead"],
    ];
    eight.rows.forEach((row, i) => {
      assert.equal(row.number, expect[i][0], `mount row ${i}: number`);
      assert.equal(row.state, expect[i][1], `mount row ${i}: state`);
      assert.equal(row.color, stateColor(expect[i][1]), `mount row ${i}: colour`);
      assert.equal(row.cells, 5, `mount row ${i}: cells`);
      assert.ok(row.portrait, `mount row ${i}: portrait`);
      assert.ok(row.bar, `mount row ${i}: bar`);
    });
    assert.equal(eight.rows[3].nowTag, "now", "mount: the acting row is marked");
    assert.deepEqual(eight.overlaps, [], "mount: no two rows overlap");
    assert.equal(eight.inside, true, "mount: every row is inside the panel");
    assert.ok(eight.stack <= eight.panel.height, "mount: the stack fits the panel");
  } finally {
    await stopGameServer(server);
  }
});