// tests/b116-original-keys.test.mjs — B116: the in-match keys are the original's.
//
// Criterion 1: the default bindings are the original's — Space charges and
//   shoots, ↑/↓ the angle, ←/→ the facing and movement, F1–F6 the six items,
//   Esc the option menu/pause — with chat/help/pause still ours.
// Criterion 2: the bindings stay rebindable; Help, Settings and the keyboard
//   dispatcher read the ONE binding list (B97's rule untouched).
// Criterion 3: ↑ and ↓ move the angle by 1° (ours), clamped by the mobile's
//   clamp, with the true-angle band still shown.
// Criterion 4: ← and → face the mobile and move it within the movement bar;
//   they are not an aim nudge.
// Criterion 5: F1–F6 use the six item slots; F11 is left to the browser and
//   labelled as such.
// Criterion 6: Esc opens the option menu/pause overlay in battle and still
//   closes overlays and goes back on the menus.
// Criterion 7: chat/help/pause keep their own keys and the mouse path is
//   untouched.
// Criterion 8: the Help list and the Settings screen show the original's
//   defaults and are still the truth.
// Criterion 9: a whole match is still playable with the keyboard alone, with
//   no mouse events in the probe (tests/browser/b97_probe.py — real headless
//   Chromium, fail-closed).
// Criterion 10: the gate is green (the scorecard records it).

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CONTROL_DEFS,
  DEFAULT_SETTINGS,
  ITEM_ACTIONS,
  bindingList,
  createMemoryStorage,
  createSettingsStore,
  normalizeSettings,
} from "../art/src/ui/preferences.js";
import {
  KEY_BINDING_ACTIONS,
  createHelpScreen,
} from "../client/ui/help.js";
import { createSettingsScreen } from "../client/ui/settings.js";
import { createKeyDispatcher, matchBinding } from "../client/ui/keyboard.js";
import { GameServer, createHostServer } from "../server/server.js";
import { createMessage } from "../shared/protocol.js";
import { surfaceYAtColumn } from "../shared/terrain.js";
import {
  applyServerMessage,
  buildRenderState,
  createShellState,
} from "../client/app.js";
import {
  groundTiltRadians,
  worldThetaWithTilt,
} from "../shared/tilt.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b97_probe.py");
const PROBE_SRC = join(ROOT, "tests", "browser", "b97_probe.py");

const EXPECTED_DEFAULTS = [
  ["fire", "Space"],
  ["angleUp", "ArrowUp"],
  ["angleDown", "ArrowDown"],
  ["moveLeft", "ArrowLeft"],
  ["moveRight", "ArrowRight"],
  ["item1", "F1"],
  ["item2", "F2"],
  ["item3", "F3"],
  ["item4", "F4"],
  ["item5", "F5"],
  ["item6", "F6"],
  ["chat", "T"],
  ["help", "H"],
  ["pause", "Escape"],
];

const EXPECTED_LABELS = [
  "Fire",
  "Angle up",
  "Angle down",
  "Face / move left",
  "Face / move right",
  "Item slot 1",
  "Item slot 2",
  "Item slot 3",
  "Item slot 4",
  "Item slot 5",
  "Item slot 6",
  "Chat",
  "Help",
  "Option menu / pause",
];

function readSource(rel) {
  return readFileSync(join(ROOT, rel), "utf8");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeFakeDocument() {
  function node(tag) {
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
      checked: false,
      setAttribute(name, value) {
        this.attributes[name] = String(value);
        if (name === "id") this.id = String(value);
      },
      getAttribute(name) {
        return this.attributes[name];
      },
      addEventListener(type, fn) {
        (this.listeners[type] ||= []).push(fn);
      },
      appendChild(child) {
        this.children.push(child);
        return child;
      },
      replaceChildren() {
        this.children.length = 0;
      },
    };
  }
  return { createElement: node, createElementNS: (_ns, tag) => node(tag), documentElement: node("html") };
}

function allNodes(node, out = []) {
  out.push(node);
  for (const child of node.children || []) allNodes(child, out);
  return out;
}

function attrOf(node, name) {
  return node && typeof node.getAttribute === "function"
    ? node.getAttribute(name)
    : node?.attributes?.[name];
}

function textOf(node) {
  return allNodes(node)
    .map((n) => String(n.textContent || ""))
    .filter(Boolean)
    .join(" ");
}

function keyEvent(key, extra = {}) {
  return {
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    target: null,
    ...extra,
  };
}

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

function startStaticServer() {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [SERVE, "--port", "0"], {
      cwd: ROOT,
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
        resolvePromise({ child, port: Number(m[1]), base: `http://127.0.0.1:${m[1]}` });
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
  const exited = new Promise((resolvePromise) => child.once("exit", resolvePromise));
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
  await new Promise((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolvePromise);
  });
  return server;
}

async function stopGameServer(server) {
  await new Promise((resolvePromise) => {
    server.closeAllConnections?.();
    server.close(() => resolvePromise());
  });
}

function runProbe(args, timeoutMs, env = process.env) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("python3", args, {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      env,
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
      reject(new Error(`b116 browser probe timed out\n${stdout}\n${stderr}`));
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
      resolvePromise({ status, stdout, stderr });
    });
  });
}

// ── 1. the original's defaults ─────────────────────────────────────────────

test("B116.1 the default bindings are the original's: Space/↑↓/←→/F1–F6/Esc, with chat, help and pause kept ours", () => {
  assert.deepEqual(
    CONTROL_DEFS.map((def) => [def.action, def.defaultKey]),
    EXPECTED_DEFAULTS,
    "CONTROL_DEFS is the one binding list, in display order",
  );
  assert.deepEqual(
    Object.entries(DEFAULT_SETTINGS.controls),
    EXPECTED_DEFAULTS,
    "the default settings carry the same keys",
  );
  assert.deepEqual([...ITEM_ACTIONS], ["item1", "item2", "item3", "item4", "item5", "item6"]);
  assert.equal(bindingList().length, EXPECTED_DEFAULTS.length);

  // The old ours-only actions are gone (no aim-left/right or power keys).
  for (const old of ["aimLeft", "aimRight", "powerUp", "powerDown"]) {
    assert.equal(Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS.controls, old), false);
  }
  // Every default matches through the dispatcher's own matcher.
  for (const [action, key] of EXPECTED_DEFAULTS) {
    assert.equal(
      matchBinding(key === "Space" ? keyEvent(" ") : keyEvent(key), key),
      true,
      `${action}: ${key} matches`,
    );
  }
  // No binding owns F11 — a browser page cannot take the browser's F11.
  assert.equal(
    CONTROL_DEFS.some((def) => def.defaultKey.toUpperCase() === "F11"),
    false,
    "F11 is not a game binding",
  );

  // normalizeSettings fills every new action with its default and keeps a
  // stored rebind.
  const normalized = normalizeSettings({ controls: { fire: "F", angleUp: "J" } });
  assert.equal(normalized.controls.fire, "F");
  assert.equal(normalized.controls.angleUp, "J");
  assert.equal(normalized.controls.moveLeft, "ArrowLeft");
  assert.equal(normalized.controls.item6, "F6");
  assert.equal(normalized.controls.pause, "Escape");

  // The dispatcher fires each default action from a body-targeted keydown.
  const fired = [];
  const dispatcher = createKeyDispatcher({
    settings: DEFAULT_SETTINGS,
    handlers: Object.fromEntries(
      EXPECTED_DEFAULTS.map(([action]) => [action, () => fired.push(action)]),
    ),
  });
  for (const [action, key] of EXPECTED_DEFAULTS) {
    const event = keyEvent(key === "Space" ? " " : key);
    assert.equal(dispatcher.handleKeyDown(event), action, `${action} dispatches on ${key}`);
    assert.equal(event.defaultPrevented, true);
  }
  assert.deepEqual(fired, EXPECTED_DEFAULTS.map(([action]) => action));

  // Spec §4.1 carries the keys, the 1° angle step and the F11 resolution,
  // each with its provenance/verdict.
  const spec = readSource("docs/thors-hammer-1to1/spec.md");
  const lines = spec.split("\n");
  const keysRow = lines.find((line) => /\| the in-match keys \|/.test(line));
  assert.ok(keysRow, "spec §4.1 has the in-match keys row");
  for (const token of ["Space", "F1–F6", "Esc"]) {
    assert.ok(keysRow.includes(token), `keys row mentions ${token}`);
  }
  const stepRow = lines.find((line) => /\| the angle's step \|/.test(line));
  assert.ok(stepRow, "spec §4.1 has the angle's step row");
  assert.match(stepRow, /1° per press/);
  assert.match(stepRow, /\| ours \| ours \|/);
  const shotRow = lines.find((line) => /\| the screenshot key \|/.test(line));
  assert.ok(shotRow, "spec §4.1 has the screenshot-key row");
  assert.match(shotRow, /F11/);
  assert.match(shotRow, /browser/);
  assert.match(shotRow, /\| ours \| ours \|/);
});

// ── 2+5+8. one list, the Help list, the Settings screen ─────────────────────

test("B116.2 Help and Settings show the original's fourteen defaults from one list, label F11 as the browser's, and stay rebindable", () => {
  assert.deepEqual(
    [...KEY_BINDING_ACTIONS],
    CONTROL_DEFS.map((def) => def.action),
    "Help's action list is derived from CONTROL_DEFS",
  );

  const doc = makeFakeDocument();
  const helpRoot = createHelpScreen({ language: "en" }).render(doc);
  assert.equal(helpRoot.attributes["data-binding-count"], "14");
  const helpRows = allNodes(helpRoot)
    .filter((n) => attrOf(n, "data-keybinding") !== undefined)
    .map((n) => ({
      action: attrOf(n, "data-keybinding"),
      key: attrOf(n, "data-key"),
      text: textOf(n),
    }));
  assert.deepEqual(
    helpRows.map((r) => [r.action, r.key]),
    EXPECTED_DEFAULTS,
    "Help lists the original's defaults in order",
  );
  for (const row of helpRows) {
    assert.ok(row.text.includes(row.key), `Help shows ${row.action}'s key ${row.key}`);
  }
  const note = allNodes(helpRoot).find((n) => attrOf(n, "data-role") === "screenshot-note");
  assert.ok(note, "the Help list labels the screenshot key");
  assert.match(textOf(note), /F11/);
  assert.match(textOf(note), /browser/i);

  const settingsRoot = createSettingsScreen({ language: "en" }).render(doc);
  const settingRows = allNodes(settingsRoot)
    .filter((n) => attrOf(n, "data-control-action") !== undefined)
    .map((n) => {
      const input = allNodes(n).find(
        (c) => attrOf(c, "data-setting") === `controls.${attrOf(n, "data-control-action")}`,
      );
      return {
        action: attrOf(n, "data-control-action"),
        key: attrOf(n, "data-key"),
        input: input ? input.value : null,
        text: textOf(n),
      };
    });
  assert.deepEqual(
    settingRows.map((r) => [r.action, r.key]),
    EXPECTED_DEFAULTS,
    "Settings lists the same fourteen defaults",
  );
  for (const [index, row] of settingRows.entries()) {
    assert.ok(
      row.text.includes(EXPECTED_LABELS[index]),
      `${row.action} shows its label ${EXPECTED_LABELS[index]}`,
    );
    assert.equal(row.input, row.key, `${row.action} input shows its key`);
  }

  // All three readers agree, and an edit through Settings drives Help and
  // the dispatcher at once.
  const storage = createMemoryStorage();
  const store = createSettingsStore(storage);
  store.setControl("angleUp", "J");
  store.setControl("item1", "Q");
  const reboundHelp = createHelpScreen({
    language: "en",
    settings: store.getSettings(),
  }).render(makeFakeDocument());
  const reboundRows = Object.fromEntries(
    allNodes(reboundHelp)
      .filter((n) => attrOf(n, "data-keybinding") !== undefined)
      .map((n) => [attrOf(n, "data-keybinding"), attrOf(n, "data-key")]),
  );
  assert.equal(reboundRows.angleUp, "J");
  assert.equal(reboundRows.item1, "Q");
  assert.equal(reboundRows.fire, "Space", "unrebound keys keep the original's default");
  const dispatcher = createKeyDispatcher({ storage, handlers: {} });
  assert.deepEqual(
    dispatcher.getBindings().map((b) => [b.action, b.key]),
    Object.entries(reboundRows),
  );
  assert.match(readSource("client/ui/help.js"), /bindingList/);
  assert.match(readSource("client/ui/settings.js"), /bindingList/);
});

// ── 3+4. angle step and movement/facing on the server ──────────────────────

test("B116.3 the server's movement faces the mobile with the direction, moves it within stamina, and the shot launches with that facing", () => {
  const game = startMatch();
  const slot = game.activeSlot();
  const clientId = slot === 0 ? "c1" : "c2";
  const typeId = slot === 0 ? 0 : 5;
  const combatant = game.combatants.get(clientId);
  const cell = game.terrain.cellSize;

  // Flat ground around the middle so both steps are legal.
  const centerCol = 40;
  const height = game.terrain.heights[centerCol];
  for (let c = centerCol - 4; c <= centerCol + 4; c += 1) {
    game.terrain.heights[c] = height;
  }
  combatant.x = centerCol * cell;
  combatant.y = surfaceYAtColumn(game.terrain.heights, centerCol);
  combatant.side = "right"; // facing left to start
  const startX = combatant.x;

  const right = game.handleIntent(
    clientId,
    createMessage("turn:move", { direction: "right" }),
  );
  assert.equal(right.length, 1, "a legal move returns turn:state");
  const rightRow = right[0].players.find((p) => p.id === clientId);
  assert.equal(rightRow.x, startX + 20, "→ moves the mobile 20 px right");
  assert.equal(rightRow.facing, "right", "→ faces the mobile right");
  assert.equal(rightRow.stamina, 90, "the movement bar spent 10 stamina");
  const shellRight = applyServerMessage(createShellState(), right[0]);
  const renderRight = buildRenderState(shellRight).mobiles.find((m) => m.id === clientId);
  assert.equal(renderRight.facing, "right", "the renderer draws the server's right facing");
  assert.equal(renderRight.x, rightRow.x);

  const left = game.handleIntent(
    clientId,
    createMessage("turn:move", { direction: "left" }),
  );
  assert.equal(left.length, 1);
  const leftRow = left[0].players.find((p) => p.id === clientId);
  assert.equal(leftRow.x, startX, "← moves it back 20 px");
  assert.equal(leftRow.facing, "left", "← faces the mobile left");
  assert.equal(leftRow.stamina, 80, "the movement bar spent 10 more stamina");
  const shellLeft = applyServerMessage(createShellState(), left[0]);
  const renderLeft = buildRenderState(shellLeft).mobiles.find((m) => m.id === clientId);
  assert.equal(renderLeft.facing, "left", "the renderer draws the server's left facing");

  // The movement bar bounds movement: at 0 stamina the step is refused and
  // the facing stays as it was.
  game.stamina.set(clientId, 0);
  const refused = game.handleIntent(
    clientId,
    createMessage("turn:move", { direction: "right" }),
  );
  assert.deepEqual(refused, [], "no stamina, no move");
  assert.equal(combatant.x, startX, "the refused move changed no position");
  assert.equal(combatant.side, "right", "the refused move kept the left facing");
  game.stamina.set(clientId, 80);

  // The server launches the shot with the facing the move set (left): the
  // world angle mirrors the aim (180 - aim) minus the ground tilt.
  const aim = 45;
  const messages = game.handleIntent(
    clientId,
    createMessage("turn:shot", { typeId, shot: "S1", angle: aim, power: 60, itemId: null }),
  );
  const battle = messages.find((m) => m.type === "battle:damage");
  const shot = battle.events.find((e) => e.type === "shot");
  const tilt = groundTiltRadians(game.terrain.heights, combatant.x);
  assert.equal(
    shot.worldAngle,
    worldThetaWithTilt(aim, false, tilt),
    "the shot uses the left facing set by ←",
  );
});

// ── 9. real browser, keyboard only ─────────────────────────────────────────

test("B116.4 real browser (keyboard only, no mouse events): ↑/↓ angle, ←/→ facing+movement, F1 item, Space charge+fire, Esc overlay, rebind", async () => {
  const probeSrc = readFileSync(PROBE_SRC, "utf8");
  assert.equal(/page\.mouse/.test(probeSrc), false, "the probe sends no mouse events");
  assert.equal(/\.click\s*\(/.test(probeSrc), false, "the probe never clicks with a pointer");

  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 90000);
    assert.equal(
      probe.status,
      0,
      `b97/b116 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    assert.deepEqual(report.events.console_errors, [], "zero console errors");
    assert.deepEqual(report.events.page_errors, [], "zero page errors");
    assert.deepEqual(report.events.bad_responses, [], "no failed asset requests");

    // 1+8. Help and Settings show the original's defaults and the F11 note.
    assert.equal(report.help_from_title.help.count, 14);
    assert.deepEqual(
      report.help_from_title.help.bindings.map((b) => [b.action, b.key]),
      EXPECTED_DEFAULTS,
    );
    assert.match(report.help_from_title.screenshot_note, /F11/);
    assert.match(report.help_from_title.screenshot_note, /browser/i);
    assert.deepEqual(
      report.settings_from_title.controls.map((r) => [r.action, r.key]),
      EXPECTED_DEFAULTS,
    );
    assert.deepEqual(
      report.settings_from_title.controls.map((r) => r.label),
      EXPECTED_LABELS,
    );

    // Battle hints show the same bindings and stay inside the canvas.
    const hints = Object.fromEntries(
      report.battle_hints.kbd.map((h) => [h.binding, h.key]),
    );
    for (const [action, key] of EXPECTED_DEFAULTS) {
      assert.equal(hints[action], key, `battle hint for ${action} is ${key}`);
    }
    assert.ok(report.battle_hints.kbd.every((h) => h.visible), "every hint is visible");
    assert.equal(report.battle_hints.stripInsideCanvas, true);
    assert.match(report.battle_hints.stripText, /Angle/);
    assert.match(report.battle_hints.stripText, /Move/);
    assert.match(report.battle_hints.stripText, /Items/);
    assert.match(report.battle_hints.stripText, /Space/);

    // 3. ↑/↓ move the angle 1°, clamped by the mobile; band stays shown.
    const before = report.aim_before;
    assert.equal(report.angle_after_up.angle, before.angle + 1, "↑ raises the angle 1°");
    assert.equal(report.angle_after_down.angle, before.angle, "↓ lowers it 1°");
    assert.equal(report.angle_clamp.at, report.angle_clamp.clampMax, "↑ clamps at the mobile's max");
    assert.equal(report.angle_clamp.back, before.angle, "↓ returns to the start angle");
    // The aim widget still carries the clamp and true-angle band attributes
    // (the band shows where the shot does real damage).
    assert.ok(Number.isFinite(before.clampMin) && Number.isFinite(before.clampMax));
    assert.ok(Number.isFinite(before.bandMin) && Number.isFinite(before.bandMax));
    assert.ok(before.bandMin >= before.clampMin && before.bandMax <= before.clampMax);
    assert.equal(before.shot, "S1");

    // 4. ←/→ face and move the mobile, spend the movement bar, and are not
    // an aim nudge.
    const move = report.move;
    assert.equal(move.after_right.x, move.before.x + 20, "→ moves the mobile 20 px");
    assert.equal(move.after_right.facing, "right", "→ faces right");
    assert.equal(move.after_right.renderedFacing, "right", "the renderer shows right facing");
    assert.equal(move.after_right.stamina, move.before.stamina - 10, "→ spent 10 stamina");
    assert.equal(move.after_left.x, move.before.x, "← moves it back");
    assert.equal(move.after_left.facing, "left", "← faces left");
    assert.equal(move.after_left.renderedFacing, "left", "the renderer shows left facing");
    assert.equal(move.after_left.stamina, move.before.stamina - 20, "the movement bar dropped");
    assert.equal(move.angle_after, before.angle, "←/→ did not change the aim angle");

    // 5. F1 selects the first item slot (same path as the HUD item button).
    const item = report.item;
    assert.ok(item.active_items.includes("empower"), "the match issued the starter item");
    assert.equal(item.before, null, "no item selected initially");
    assert.equal(item.after_f1, "empower", "F1 selected the first item");
    assert.equal(item.widget_item_id, "empower", "the aim widget shows the selected item");
    assert.ok(
      item.selected_buttons.some((b) => b.id === "empower" && b.selected === "true"),
      "the HUD item button shows selected",
    );

    // Fire via Space (hold/release) carries the aimed angle/power and item,
    // and the server resolves it. No pointer events were sent.
    const fire = report.fire;
    assert.equal(fire.sent.length, 1, "one turn:shot intent sent");
    assert.equal(fire.sent[0].type, "turn:shot");
    assert.equal(fire.sent[0].shot, fire.aimed.shot);
    assert.equal(fire.sent[0].angle, fire.aimed.angle);
    assert.equal(fire.sent[0].power, fire.aimed.power);
    assert.equal(fire.sent[0].itemId, "empower", "the F1 item rode the Space shot");
    assert.equal(fire.server_shot.angle, fire.aimed.angle);
    assert.equal(fire.server_shot.power, fire.aimed.power);
    assert.equal(fire.server_shot.itemId, "empower");
    assert.equal(fire.turn_after.turn, fire.turn_before.turn + 1);
    assert.ok(fire.turn_after.shotResults >= fire.turn_before.shotResults + 1);

    // 7. Typing (including Space) in the chat box is text, not a command.
    assert.equal(report.chat_typing.focus.tag, "INPUT");
    assert.equal(report.chat_typing.value, "fh ", "typed text (with Space) lands in the field");
    assert.deepEqual(report.chat_typing.sent, [], "no shot or move from the chat box");
    assert.equal(report.chat_typing.flow.overlay, "chat");
    assert.deepEqual(report.chat_typing.turn_after, report.chat_typing.turn_before);

    // 6. Esc closes Help, then opens the battle option menu/pause overlay
    // (B117 builds the full option menu) and closes it again.
    assert.equal(report.help_in_battle.flow.overlay, "help");
    assert.equal(report.help_in_battle.help.count, 14);
    assert.equal(report.help_closed_in_battle.overlay, null);
    assert.equal(report.pause_opened.screen, "battle");
    assert.equal(report.pause_opened.overlay, "pause");
    assert.equal(report.pause_closed.overlay, null);
    assert.equal(report.pause_closed.screen, "battle");

    // 2. Rebound keys act at once and Help shows them.
    assert.equal(
      report.rebind_angle.after,
      report.rebind_angle.before + 1,
      "rebound angleUp (J) raises the angle",
    );
    assert.equal(report.rebind_fire.sent.length, 1, "rebound fire (F) fires");
    assert.equal(report.rebind_fire.sent[0].angle, report.rebind_fire.aimed.angle);
    assert.equal(report.rebind_fire.sent[0].power, report.rebind_fire.aimed.power);
    const reboundHelp = Object.fromEntries(
      report.help_after_rebind.bindings.map((b) => [b.action, b.key]),
    );
    assert.equal(report.help_after_rebind.count, 14);
    assert.equal(reboundHelp.angleUp, "J");
    assert.equal(reboundHelp.fire, "F");
    assert.equal(reboundHelp.pause, "Escape");
    assert.equal(report.final_flow.screen, "battle");
    assert.equal(report.final_flow.overlay, null);
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});
