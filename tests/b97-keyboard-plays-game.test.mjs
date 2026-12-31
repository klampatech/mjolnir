// tests/b97-keyboard-plays-game.test.mjs — B97: the keyboard plays the game.
//
// The advertised bindings (B116: the original's in-match defaults — Space,
// ↑/↓, ←/→, F1–F6, Esc — plus chat, help and pause) act from anywhere without
// clicking first, read from the player's own settings (a rebind takes effect
// at once), never fire while typing in a text field, ignore Ctrl/⌘/Alt, and
// come from the ONE binding list that the Help screen lists and the Settings
// screen edits. The battle
// controls show their key hints, and Help is reachable by its own binding
// from anywhere.
//
// The browser probe (tests/browser/b97_probe.py) sends NO mouse events at
// all: it walks title → Play → ready room → Ready → battle with Tab/Enter/
// Space, aims with the arrow bindings, fires with Enter and asserts the
// server resolves the shot. It FAILS (non-zero, no JSON) when Chromium
// cannot launch — never skips.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import {
  CONTROL_DEFS,
  DEFAULT_SETTINGS,
  bindingList,
  createMemoryStorage,
  createSettingsStore,
} from "../art/src/ui/preferences.js";
import {
  createKeyDispatcher,
  isModifiedEvent,
  isTypingTarget,
  matchBinding,
  parseBinding,
} from "../client/ui/keyboard.js";
import { createHelpScreen, KEY_BINDING_ACTIONS } from "../client/ui/help.js";
import { createSettingsScreen } from "../client/ui/settings.js";
import { createBattleScreen } from "../client/ui/battle.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b97_probe.py");
const PROBE_SRC = join(REPO, "tests", "browser", "b97_probe.py");

// B116: the original's in-match defaults (period documentation).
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
  return { createElement: node, createElementNS: (ns, tag) => node(tag), documentElement: node("html") };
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
  const event = {
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    defaultPrevented: false,
    target: { tagName: "BODY" },
    preventDefault() {
      this.defaultPrevented = true;
    },
    ...extra,
  };
  return event;
}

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

function runProbe(args, timeoutMs, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", args, {
      cwd: REPO,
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
      reject(new Error(`b97 browser probe timed out\n${stdout}\n${stderr}`));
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

// ───────────────────────────── 1. the dispatcher ─────────────────────────────

test("B97.1 all fourteen bindings dispatch from anywhere, without focus, and a rebind takes effect at once", () => {
  // Matching: defaults from CONTROL_DEFS, case-insensitive letters, named keys.
  for (const [action, key] of EXPECTED_DEFAULTS) {
    assert.equal(DEFAULT_SETTINGS.controls[action], key, `default for ${action}`);
    const event = key.length === 1 ? keyEvent(key.toLowerCase()) : keyEvent(key);
    assert.equal(matchBinding(event, key), true, `${action}: ${key} matches`);
  }
  assert.equal(matchBinding(keyEvent("f"), "F"), true, "letters match case-insensitively");
  assert.equal(matchBinding(keyEvent(" "), "Space"), true, "Space matches the space bar");
  assert.equal(matchBinding(keyEvent("Enter", { ctrlKey: true }), "Enter"), false, "ctrl is not a match");
  assert.deepEqual(parseBinding("T"), { key: "t", ctrl: false, meta: false, alt: false, shift: false });
  assert.equal(parseBinding("ArrowLeft").key, "ArrowLeft");

  const calls = [];
  const storage = createMemoryStorage();
  const dispatcher = createKeyDispatcher({
    storage,
    handlers: Object.fromEntries(
      EXPECTED_DEFAULTS.map(([action]) => [action, () => calls.push(action)]),
    ),
  });

  for (const [action, key] of EXPECTED_DEFAULTS) {
    const event = key.length === 1 ? keyEvent(key) : keyEvent(key);
    const hit = dispatcher.handleKeyDown(event);
    assert.equal(hit, action, `${action} dispatched from a body-targeted keydown`);
    assert.equal(event.defaultPrevented, true, `${action} prevents the browser default`);
  }
  assert.deepEqual(calls, EXPECTED_DEFAULTS.map(([a]) => a));

  // A rebind written to the same storage takes effect immediately: Space no
  // longer fires, F does; ↑ no longer moves the angle, J does.
  const store = createSettingsStore(storage);
  store.setControl("fire", "F");
  store.setControl("angleUp", "J");
  calls.length = 0;
  assert.equal(dispatcher.handleKeyDown(keyEvent(" ")), null, "old key is released");
  assert.equal(dispatcher.handleKeyDown(keyEvent("f")), "fire", "rebound fire acts at once");
  assert.equal(dispatcher.handleKeyDown(keyEvent("j")), "angleUp", "rebound angleUp acts at once");
  assert.deepEqual(calls, ["fire", "angleUp"]);
  assert.deepEqual(
    dispatcher.getBindings().map((b) => [b.action, b.key]),
    bindingList(store.getSettings()).map((b) => [b.action, b.key]),
    "the dispatcher reports the same binding list as the store",
  );

  // A handler may decline (return false): no preventDefault, no action.
  const declining = createKeyDispatcher({
    storage,
    handlers: { fire: () => false },
  });
  const declined = keyEvent("f");
  assert.equal(declining.handleKeyDown(declined), null);
  assert.equal(declined.defaultPrevented, false);

  // attach/detach on a window-like target.
  const listeners = {};
  const fakeWin = {
    addEventListener(type, fn) {
      (listeners[type] ||= []).push(fn);
    },
    removeEventListener(type, fn) {
      listeners[type] = (listeners[type] || []).filter((f) => f !== fn);
    },
  };
  const attached = createKeyDispatcher({ window: fakeWin, storage, handlers: { fire: () => {} } });
  assert.equal(attached.attach(), true);
  assert.equal(attached.isAttached(), true);
  assert.equal(listeners.keydown.length, 1);
  assert.equal(attached.detach(), true);
  assert.equal(attached.isAttached(), false);
  assert.equal(listeners.keydown.length, 0);
});

test("B97.3 a key pressed in a text input is a letter, not a command — a typed f does not fire", () => {
  for (const target of [
    { tagName: "INPUT" },
    { tagName: "TEXTAREA" },
    { tagName: "SELECT" },
    { tagName: "DIV", isContentEditable: true },
    { tagName: "DIV", getAttribute: (n) => (n === "role" ? "textbox" : null) },
    { tagName: "DIV", getAttribute: (n) => (n === "contenteditable" ? "" : null) },
  ]) {
    assert.equal(isTypingTarget(target), true, `${target.tagName} is a typing target`);
  }
  for (const target of [{ tagName: "BODY" }, { tagName: "BUTTON" }, { tagName: "DIV" }, null]) {
    assert.equal(isTypingTarget(target), false, "not a typing target");
  }

  const fired = [];
  const dispatcher = createKeyDispatcher({
    settings: DEFAULT_SETTINGS,
    handlers: { fire: () => fired.push("fire"), chat: () => fired.push("chat") },
  });
  // Default fire is Space (B116); a typed Space (or f) in a field is a
  // character, never a command.
  const typedInChat = keyEvent(" ", { target: { tagName: "INPUT" } });
  assert.equal(dispatcher.handleKeyDown(typedInChat), null);
  assert.equal(typedInChat.defaultPrevented, false);
  const typedInName = keyEvent("f", {
    target: { tagName: "INPUT", getAttribute: () => null },
  });
  assert.equal(dispatcher.handleKeyDown(typedInName), null);
  assert.equal(dispatcher.handleKeyDown(keyEvent("t", { target: { tagName: "TEXTAREA" } })), null);
  assert.deepEqual(fired, [], "nothing fired from a text input");
  // With the event aimed at the page (not a field) the same keys act.
  assert.equal(dispatcher.handleKeyDown(keyEvent(" ")), "fire");
  assert.deepEqual(fired, ["fire"]);

  // With fire rebound to F, a typed "f" inside a text box is still a letter.
  const rebound = createKeyDispatcher({
    settings: {
      ...DEFAULT_SETTINGS,
      controls: { ...DEFAULT_SETTINGS.controls, fire: "F" },
    },
    handlers: { fire: () => fired.push("fire-f") },
  });
  assert.equal(
    rebound.handleKeyDown(keyEvent("f", { target: { tagName: "INPUT" } })),
    null,
    'a typed "f" does not fire even when F is the fire binding',
  );
  assert.deepEqual(fired, ["fire"], "still nothing from the text box");
});

test("B97.4 Ctrl/⌘/Alt combinations and already-claimed events are left alone", () => {
  assert.equal(isModifiedEvent(keyEvent("Enter")), false);
  assert.equal(isModifiedEvent(keyEvent("Enter", { ctrlKey: true })), true);
  assert.equal(isModifiedEvent(keyEvent("Enter", { metaKey: true })), true);
  assert.equal(isModifiedEvent(keyEvent("Enter", { altKey: true })), true);

  const fired = [];
  const dispatcher = createKeyDispatcher({
    settings: DEFAULT_SETTINGS,
    handlers: {
      fire: () => fired.push("fire"),
      angleUp: () => fired.push("angleUp"),
      help: () => fired.push("help"),
      pause: () => fired.push("pause"),
    },
  });
  for (const mod of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
    for (const key of [" ", "ArrowUp", "h", "Escape"]) {
      const event = keyEvent(key, mod);
      assert.equal(dispatcher.handleKeyDown(event), null, `${key} with ${JSON.stringify(mod)} ignored`);
      assert.equal(event.defaultPrevented, false);
    }
  }
  // An event another handler already claimed (e.g. the focused aim widget's
  // arrow key, or a focused button's Enter/Space) is not dispatched twice.
  const claimed = keyEvent(" ", { defaultPrevented: true });
  assert.equal(dispatcher.handleKeyDown(claimed), null);
  assert.deepEqual(fired, [], "no command fired for modified or claimed events");
});

// ───────────────────────────── 2. one source of truth ─────────────────────────────

test("B97.5 one source of truth: Help, Settings and the dispatcher all read the same binding list", () => {
  const actionOrder = EXPECTED_DEFAULTS.map(([a]) => a);
  assert.deepEqual(
    CONTROL_DEFS.map((d) => d.action),
    actionOrder,
    "CONTROL_DEFS is the fourteen advertised bindings",
  );
  assert.deepEqual([...KEY_BINDING_ACTIONS], actionOrder, "Help's actions are the control list");

  // A rebound store drives all three: Help, Settings and the dispatcher.
  const storage = createMemoryStorage();
  const store = createSettingsStore(storage);
  store.setControl("fire", "F");
  store.setControl("help", "G");
  const settings = store.getSettings();

  const helpRoot = createHelpScreen({ language: "en", settings }).render(makeFakeDocument());
  const helpRows = allNodes(helpRoot)
    .filter((n) => attrOf(n, "data-keybinding") !== undefined)
    .map((n) => ({
      action: attrOf(n, "data-keybinding"),
      key: attrOf(n, "data-key"),
      text: textOf(n),
    }));
  assert.deepEqual(helpRows.map((r) => r.action), actionOrder);
  for (const row of helpRows) {
    assert.equal(row.key, settings.controls[row.action], `Help ${row.action} shows the stored key`);
    assert.ok(row.text.includes(settings.controls[row.action]), `Help prints ${row.action}'s key`);
  }
  assert.equal(helpRows.find((r) => r.action === "fire").key, "F");
  assert.equal(helpRows.find((r) => r.action === "help").key, "G");

  const settingsRoot = createSettingsScreen({ storage, language: "en" }).render(makeFakeDocument());
  const settingRows = allNodes(settingsRoot)
    .filter((n) => attrOf(n, "data-control-action") !== undefined)
    .map((n) => {
      const input = allNodes(n).find((c) => attrOf(c, "data-setting") === `controls.${attrOf(n, "data-control-action")}`);
      return {
        action: attrOf(n, "data-control-action"),
        key: attrOf(n, "data-key"),
        input: input ? input.value : null,
        text: textOf(n),
      };
    });
  assert.deepEqual(settingRows.map((r) => r.action), actionOrder);
  for (const row of settingRows) {
    const helpRow = helpRows.find((h) => h.action === row.action);
    assert.equal(row.key, helpRow.key, `${row.action}: Settings and Help agree on the key`);
    assert.equal(row.input, helpRow.key, `${row.action}: Settings input is the stored key`);
    assert.equal(row.key, settings.controls[row.action]);
  }
  assert.equal(settingRows.find((r) => r.action === "fire").key, "F");
  assert.equal(settingRows.find((r) => r.action === "fire").input, "F");

  const dispatcher = createKeyDispatcher({ storage, handlers: {} });
  assert.deepEqual(
    dispatcher.getBindings().map((b) => [b.action, b.key]),
    helpRows.map((r) => [r.action, r.key]),
    "the dispatcher reads the same list as Help",
  );

  // Editing a key through the Settings screen writes the store that Help
  // and the dispatcher read.
  const fireRow = allNodes(settingsRoot).find(
    (n) => attrOf(n, "data-control-action") === "fire",
  );
  const fireInput = allNodes(fireRow).find(
    (n) => attrOf(n, "data-setting") === "controls.fire",
  );
  fireInput.value = "Space";
  for (const fn of fireInput.listeners.change || []) fn({ target: fireInput });
  assert.equal(store.reload().controls.fire, "Space");
  assert.equal(dispatcher.getBindings().find((b) => b.action === "fire").key, "Space");

  // No screen keeps a private copy of the binding list.
  const settingsSrc = readFileSync(join(REPO, "client", "ui", "settings.js"), "utf8");
  const helpSrc = readFileSync(join(REPO, "client", "ui", "help.js"), "utf8");
  const keyboardSrc = readFileSync(join(REPO, "client", "ui", "keyboard.js"), "utf8");
  assert.match(settingsSrc, /bindingList/);
  assert.doesNotMatch(settingsSrc, /CONTROL_ROWS/);
  assert.match(helpSrc, /bindingList/);
  assert.match(keyboardSrc, /CONTROL_DEFS|bindingList/);
});

// ───────────────────────────── 3. the battle's key hints ─────────────────────────────

test("B97.6 the battle's controls show their key hints from the same binding list", () => {
  const state = {
    source: "server",
    mobile: 0,
    shot: "S1",
    angle: 32,
    power: 60,
    tick: 0,
    turn: 1,
    delay: 480,
    wind: { force: 0, angle: 90 },
    hp: 1000,
    items: [],
    players: [
      { id: "c1", slot: 0, displayName: "One", team: "cinder", typeId: 0, delay: 480 },
    ],
    activeSlot: 0,
    turnOrder: [0],
  };
  const rebound = {
    ...DEFAULT_SETTINGS,
    controls: {
      ...DEFAULT_SETTINGS.controls,
      angleUp: "J",
      fire: "F",
      help: "G",
      chat: "K",
      pause: "Esc",
    },
  };
  const screen = createBattleScreen({ state, settings: rebound });
  const root = screen.render(makeFakeDocument());

  const hints = allNodes(root)
    .filter((n) => attrOf(n, "data-role") === "key-hint")
    .map((n) => ({ binding: attrOf(n, "data-binding"), key: String(n.textContent || "") }));
  const byBinding = Object.fromEntries(hints.map((h) => [h.binding, h.key]));
  for (const [action, key] of EXPECTED_DEFAULTS) {
    assert.ok(Object.prototype.hasOwnProperty.call(byBinding, action), `hint for ${action}`);
  }
  assert.equal(byBinding.angleUp, "J");
  assert.equal(byBinding.angleDown, "ArrowDown");
  assert.equal(byBinding.moveLeft, "ArrowLeft");
  assert.equal(byBinding.moveRight, "ArrowRight");
  assert.equal(byBinding.fire, "F");
  assert.equal(byBinding.item1, "F1");
  assert.equal(byBinding.item6, "F6");
  assert.equal(byBinding.chat, "K");
  assert.equal(byBinding.help, "G");
  assert.equal(byBinding.pause, "Esc");

  // The controls row's buttons carry aria-keyshortcuts and their hint.
  const controls = allNodes(root).find((n) => attrOf(n, "data-action") === "help");
  assert.ok(controls, "the help control exists");
  assert.equal(attrOf(controls, "aria-keyshortcuts"), "G");
  const strip = allNodes(root).find((n) => attrOf(n, "data-role") === "battle-key-hints");
  assert.ok(strip, "the aim/power/fire hint strip exists");
  const stripText = textOf(strip);
  assert.ok(stripText.includes("J"), "the hint strip shows the rebound angleUp key");
  assert.ok(stripText.includes("F"), "the hint strip shows the rebound fire key");
});

// ───────────────────────────── 4. the real browser: keyboard only ─────────────────────────────

test("B97.2 real browser: NO mouse events — Tab/Enter/Space walk title → ready → battle, the bindings aim and fire, the server resolves the shot, typing/modifiers are safe, Help opens from anywhere, and a rebind acts at once", async () => {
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
      `b97 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());

    assert.deepEqual(report.events.console_errors, [], "zero console errors");
    assert.deepEqual(report.events.page_errors, [], "zero page errors");
    assert.deepEqual(report.events.bad_responses, [], "no failed asset requests");

    const defaultBindings = EXPECTED_DEFAULTS.map(([action, key]) => ({ action, key }));

    // Help reachable by its own binding from the title; Escape goes back.
    assert.equal(report.help_from_title.flow.screen, "help");
    assert.equal(report.help_from_title.flow.overlay, null);
    assert.equal(report.help_from_title.help.count, 14, "Help lists the fourteen bindings");
    assert.deepEqual(
      report.help_from_title.help.bindings.map((b) => ({ action: b.action, key: b.key })),
      defaultBindings,
    );
    assert.equal(report.escape_from_help.screen, "title", "Escape returns to the title");

    // Settings reached by Tab/Enter; its Controls panel is the same list;
    // Escape goes back.
    assert.ok(report.settings_from_title.tabs >= 1, "Settings reached by Tab");
    assert.equal(report.settings_from_title.focus.menuItem, "settings");
    assert.deepEqual(
      report.settings_from_title.controls.map((r) => ({
        action: r.action,
        key: r.key,
        input: r.input,
      })),
      defaultBindings.map(({ action, key }) => ({ action, key, input: key })),
      "Settings renders the same fourteen bindings",
    );
    assert.deepEqual(
      report.settings_from_title.controls.map((r) => r.label),
      [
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
      ],
    );
    assert.equal(report.escape_from_settings.screen, "title");

    // Typing in the title name field is a letter, not a command.
    assert.match(report.title_name_field.focus.id, /player-id-input/);
    assert.equal(report.title_name_field.value, "f", "a typed f lands in the field");
    assert.equal(report.title_name_field.flow.screen, "title", "no command / screen change");

    // Title → Play with Tab/Enter only.
    assert.ok(report.title_to_ready_room.tabs >= 1, "Play reached by Tab");
    assert.equal(report.title_to_ready_room.focus.menuItem, "play");

    // Ready room → Ready with Tab/Space only.
    assert.ok(report.ready_room_to_battle.tabs >= 1, "Ready reached by Tab");
    assert.equal(report.ready_room_to_battle.focus.text, "Ready");

    // Battle controls show all fourteen key hints, visible inside the frame.
    const hints = Object.fromEntries(
      report.battle_hints.kbd.map((h) => [h.binding, h.key]),
    );
    for (const [action, key] of EXPECTED_DEFAULTS) {
      assert.equal(hints[action], key, `battle hint for ${action} is ${key}`);
    }
    assert.ok(
      report.battle_hints.kbd.every((h) => h.visible),
      "every battle key hint is visibly rendered",
    );
    assert.equal(report.battle_hints.stripInsideCanvas, true, "the hint strip is inside the canvas");
    assert.match(report.battle_hints.stripText, /Angle/);
    assert.match(report.battle_hints.stripText, /ArrowUp/);
    assert.match(report.battle_hints.stripText, /Space/);

    // The angle is the up/down arrows, ±1° per press; ←/→ are not an aim
    // nudge (B116) — they move/facing the mobile.
    const before = report.aim_before;
    assert.ok(Number.isInteger(before.angle) && Number.isInteger(before.power));
    assert.equal(report.angle_after_up.angle, before.angle + 1, "ArrowUp moves the angle up 1°");
    assert.equal(report.angle_after_up.power, before.power, "↑ does not touch the power");
    assert.equal(report.angle_after_down.angle, before.angle, "ArrowDown moves the angle back 1°");
    assert.equal(report.angle_after_down.power, before.power, "↓ does not touch the power");
    assert.equal(report.move.angle_after, before.angle, "←/→ do not nudge the angle");

    // Space fires the turn:shot intent with the aimed values; the server
    // resolved it (turn advanced, shotResults grew, shot event matches).
    const fire = report.fire;
    assert.equal(fire.sent.length, 1, "one turn:shot intent sent");
    assert.equal(fire.sent[0].type, "turn:shot");
    assert.equal(fire.sent[0].shot, fire.aimed.shot);
    assert.equal(fire.sent[0].angle, fire.aimed.angle);
    assert.equal(fire.sent[0].power, fire.aimed.power);
    assert.equal(fire.server_shot.angle, fire.aimed.angle, "server resolved the same angle");
    assert.equal(fire.server_shot.power, fire.aimed.power, "server resolved the same power");
    assert.equal(fire.turn_after.turn, fire.turn_before.turn + 1, "the server advanced the turn");
    assert.ok(fire.turn_after.shotResults >= fire.turn_before.shotResults + 1);

    // Modified keys do nothing.
    assert.deepEqual(report.modified.sent, [], "no intent from Ctrl/⌘/Alt chords");
    assert.equal(report.modified.flow.screen, "battle");
    assert.equal(report.modified.flow.overlay, null);
    assert.deepEqual(report.modified.turn_after, report.modified.turn_before);

    // Typing f (and h) in the chat box is text, not a command; chat closes
    // with Escape.
    assert.equal(report.chat_typing.focus.tag, "INPUT", "chat binding focuses the text box");
    assert.equal(report.chat_typing.focus.role, "textbox");
    assert.equal(
      report.chat_typing.value,
      "fh ",
      "the typed letters and Space land in the chat box (Space is not fire there)",
    );
    assert.deepEqual(report.chat_typing.sent, [], "a typed f does not fire");
    assert.equal(report.chat_typing.flow.overlay, "chat");
    assert.deepEqual(report.chat_typing.turn_after, report.chat_typing.turn_before);
    assert.equal(report.chat_closed.overlay, null);
    assert.equal(report.chat_closed.screen, "battle");

    // Help by its own binding over the battle; Escape closes it (not pause).
    assert.equal(report.help_in_battle.flow.screen, "battle", "Help does not leave the battle");
    assert.equal(report.help_in_battle.flow.overlay, "help");
    assert.equal(report.help_in_battle.help.count, 14);
    assert.equal(report.help_closed_in_battle.overlay, null);
    assert.equal(report.help_closed_in_battle.screen, "battle");

    // Pause binding: Escape opens pause in battle and Escape closes it.
    assert.equal(report.pause_opened.screen, "battle");
    assert.equal(report.pause_opened.overlay, "pause");
    assert.equal(report.pause_closed.overlay, null);
    assert.equal(report.pause_closed.screen, "battle");

    // Rebind takes effect at once: J raises the angle, F fires; Help shows them.
    assert.equal(report.rebind_angle.after, report.rebind_angle.before + 1, "rebound angleUp (J) acts");
    assert.equal(report.rebind_fire.sent.length, 1, "rebound fire (F) sends the shot");
    assert.equal(report.rebind_fire.sent[0].angle, report.rebind_fire.aimed.angle);
    assert.equal(report.rebind_fire.sent[0].power, report.rebind_fire.aimed.power);
    assert.equal(
      report.rebind_fire.turn_after.turn,
      report.rebind_fire.turn_before.turn + 1,
      "the rebound fire shot resolved on the server",
    );
    const reboundHelp = Object.fromEntries(
      report.help_after_rebind.bindings.map((b) => [b.action, b.key]),
    );
    assert.equal(report.help_after_rebind.count, 14);
    assert.equal(reboundHelp.angleUp, "J", "Help lists the rebound angleUp");
    assert.equal(reboundHelp.fire, "F", "Help lists the rebound fire");
    assert.equal(reboundHelp.pause, "Escape", "unrebound keys stay");

    assert.equal(report.final_flow.screen, "battle");
    assert.equal(report.final_flow.overlay, null);
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});

test("B97.2b the browser probe FAILS when the browser cannot launch (never skips)", async () => {
  const probe = await runProbe([PROBE, "http://127.0.0.1:1/"], 15000, {
    ...process.env,
    PLAYWRIGHT_BROWSERS_PATH: "/nonexistent-browser-path",
  });
  assert.notEqual(
    probe.status,
    0,
    `probe must fail when Chromium cannot launch:\n${probe.stdout}\n${probe.stderr}`,
  );
  assert.equal(probe.stdout.trim(), "", "no JSON report is produced without a browser");
});
