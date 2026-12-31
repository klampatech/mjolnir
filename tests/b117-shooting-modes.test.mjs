// tests/b117-shooting-modes.test.mjs — B117: the shooting mode is a setting,
// and you change it mid-battle.
//
// Criterion 1: Esc — or the top-left Options button — opens the option menu
//   mid-battle, carrying the shooting mode, the mouse's aim speed, the two
//   volumes, the background toggle and a gated quit.
// Criterion 2: the shooting mode persists across battles/restarts and applies
//   to the next shot at once.
// Criterion 3: Slice (the default) = hold, charge, release fires.
// Criterion 4: Sniper = drag the grey slider mark to centre the shot; the
//   power still charges while the shot key is held (the mark does not set it).
// Criterion 5: Dragshot = press-drag-right, the power follows the drag, the
//   release fires, and a full drag fires by itself at full power.
// Criterion 6: the mouse's aim speed changes how fast the angle follows the
//   pointer and takes effect at once.
// Criterion 7: the selected mode is visible during the battle.
// Criterion 8: the three modes are mutually exclusive; a charge in progress
//   ends when the mode changes.
// Criterion 9: the server is unaffected — it still receives an angle + power.
// Criterion 10: the gate is green (the scorecard records it).

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_MOUSE_SPEED,
  DEFAULT_SETTINGS,
  DEFAULT_SHOOTING_MODE,
  MOUSE_SPEED_RANGE,
  SHOOTING_MODE_LABELS,
  SHOOTING_MODES,
  createMemoryStorage,
  createSettingsStore,
  normalizeSettings,
} from "../art/src/ui/preferences.js";
import {
  createAimWidget,
  pointerAngleWithSpeed,
} from "../client/ui/aim.js";
import { createHud } from "../client/ui/hud.js";
import {
  QUIT_RULES,
  createPauseOverlay,
} from "../client/ui/pause.js";
import { createHostServer } from "../server/server.js";
import { resolve } from "../art/src/palette.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b117_probe.py");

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
      disabled: false,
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
  return {
    createElement: node,
    createElementNS: (_ns, tag) => node(tag),
    documentElement: node("html"),
  };
}

function allNodes(node, out = []) {
  out.push(node);
  for (const child of node.children || []) allNodes(child, out);
  return out;
}

function findByAttr(root, name, value) {
  return allNodes(root).find((n) => n.attributes?.[name] === value);
}

function findAllByAttr(root, name, value) {
  return allNodes(root).filter((n) => n.attributes?.[name] === value);
}

function fire(node, type, event = {}) {
  for (const fn of node.listeners?.[type] ?? []) fn(event);
}

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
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
      reject(new Error(`b117 browser probe timed out\n${stdout}\n${stderr}`));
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

// ── 2+6+8. the settings: mode and mouse speed persist ──────────────────────

test("B117.1 the shooting mode and mouse aim speed are persisted settings (defaults Slice / 10) and normalize invalid values", () => {
  assert.deepEqual([...SHOOTING_MODES], ["slice", "sniper", "dragshot"]);
  assert.equal(DEFAULT_SHOOTING_MODE, "slice");
  assert.equal(DEFAULT_SETTINGS.shootingMode, "slice");
  assert.equal(DEFAULT_SETTINGS.mouseSpeed, DEFAULT_MOUSE_SPEED);
  assert.equal(DEFAULT_MOUSE_SPEED, 10);
  assert.deepEqual({ ...MOUSE_SPEED_RANGE }, { min: 1, max: 10 });
  assert.deepEqual({ ...SHOOTING_MODE_LABELS }, {
    slice: "Slice",
    sniper: "Sniper",
    dragshot: "Dragshot",
  });

  const storage = createMemoryStorage();
  const store = createSettingsStore(storage);
  assert.equal(store.getSettings().shootingMode, "slice");
  assert.equal(store.getSettings().mouseSpeed, 10);
  store.setShootingMode("sniper");
  store.setMouseSpeed(3);
  assert.equal(store.getSettings().shootingMode, "sniper");
  assert.equal(store.getSettings().mouseSpeed, 3);

  // A fresh store over the same storage ("a restart") reads them back.
  const reloaded = createSettingsStore(storage);
  assert.equal(reloaded.getSettings().shootingMode, "sniper");
  assert.equal(reloaded.getSettings().mouseSpeed, 3);

  reloaded.setShootingMode("bogus");
  assert.equal(reloaded.getSettings().shootingMode, "slice", "unknown mode falls to Slice");
  reloaded.setMouseSpeed(99);
  assert.equal(reloaded.getSettings().mouseSpeed, 10, "speed clamps to the range");
  reloaded.setMouseSpeed(-4);
  assert.equal(reloaded.getSettings().mouseSpeed, 1);
  const normalized = normalizeSettings({
    shootingMode: "dragshot",
    mouseSpeed: 7,
  });
  assert.equal(normalized.shootingMode, "dragshot");
  assert.equal(normalized.mouseSpeed, 7);
  const invalid = normalizeSettings({ shootingMode: "wat", mouseSpeed: "x" });
  assert.equal(invalid.shootingMode, "slice");
  assert.equal(invalid.mouseSpeed, 10);
});

// ── 3+4+5+6+7+8. the widgets / HUD ─────────────────────────────────────────

test("B117.2 Slice/Sniper/Dragshot widgets: a visible mode label, the draggable grey Sniper mark, Dragshot's drag-to-fire, and the mouse speed", () => {
  const angleRect = { left: 0, width: 180 };
  const powerRect = { left: 0, width: 200 };
  const measure = (kind) => (kind === "angle" ? angleRect : powerRect);

  // Slice (default): the mode label is visible; the Sniper mark is hidden;
  // the power track has no pointer gesture (B115's display-only track).
  const slice = createAimWidget({ mobile: 5, shot: "S1", angle: 50, power: 60 });
  const sliceRoot = slice.render(makeFakeDocument());
  assert.equal(sliceRoot.attributes["data-shooting-mode"], "slice");
  const sliceMode = findByAttr(sliceRoot, "data-role", "shooting-mode");
  assert.equal(sliceMode.textContent, "Slice");
  assert.equal(sliceMode.attributes["data-mode"], "slice");
  const sliceMark = findByAttr(sliceRoot, "data-role", "sniper-mark");
  assert.equal(sliceMark.attributes["data-visible"], "false");
  assert.equal(sliceMark.style.display, "none");
  const slicePower = findByAttr(sliceRoot, "data-role", "power-track");
  assert.equal(slicePower.listeners.pointerdown, undefined);

  // Sniper: the grey slider mark is visible; dragging it centres the aim on
  // the mark and leaves the power alone.
  const sniperChanges = [];
  const sniper = createAimWidget({
    mobile: 5,
    shot: "S1",
    angle: 50,
    power: 60,
    shootingMode: "sniper",
    onAimChange: (aim) => sniperChanges.push(aim),
    measure,
  });
  const sniperRoot = sniper.render(makeFakeDocument());
  assert.equal(sniperRoot.attributes["data-shooting-mode"], "sniper");
  assert.equal(findByAttr(sniperRoot, "data-role", "shooting-mode").textContent, "Sniper");
  const sniperMark = findByAttr(sniperRoot, "data-role", "sniper-mark");
  assert.equal(sniperMark.attributes["data-visible"], "true");
  assert.equal(sniperMark.style.display, "block");
  assert.equal(sniperMark.style.backgroundColor, resolve("scene.weatheredLight"));
  assert.equal(sniperMark.attributes["data-left"], `${((50 / 180) * 100).toFixed(4)}%`);
  const stop = { called: false, stopPropagation() { this.called = true; } };
  fire(sniperMark, "pointerdown", { clientX: 60, stopPropagation: () => stop.stopPropagation() });
  assert.equal(stop.called, true, "the mark claims its own pointer event");
  assert.equal(sniperRoot.attributes["data-angle"], "60", "dragging the mark centres the aim at 60°");
  assert.equal(sniperRoot.attributes["data-power"], "60", "the mark does not set the power");
  assert.equal(sniperChanges.at(-1).angle, 60);
  assert.equal(sniperMark.attributes["data-left"], `${((60 / 180) * 100).toFixed(4)}%`);

  // Dragshot: press-drag-right; the power follows the drag; the release
  // fires at the displayed power; a full drag fires by itself at 100 %.
  const fired = [];
  const dragshot = createAimWidget({
    mobile: 5,
    shot: "S1",
    angle: 45,
    power: 60,
    shootingMode: "dragshot",
    onFire: (message) => fired.push(message),
    measure,
  });
  const dragRoot = dragshot.render(makeFakeDocument());
  assert.equal(dragRoot.attributes["data-shooting-mode"], "dragshot");
  assert.equal(findByAttr(dragRoot, "data-role", "shooting-mode").textContent, "Dragshot");
  const dragTrack = findByAttr(dragRoot, "data-role", "power-track");
  assert.ok(Array.isArray(dragTrack.listeners.pointerdown), "Dragshot gives the track a drag gesture");
  assert.ok(Array.isArray(dragTrack.listeners.pointermove));
  assert.ok(Array.isArray(dragTrack.listeners.pointerup));
  fire(dragTrack, "pointerdown", { clientX: 0, pointerId: 1 });
  assert.equal(dragRoot.attributes["data-power"], "0", "the drag starts the power at 0");
  fire(dragTrack, "pointermove", { clientX: 100 });
  assert.equal(dragRoot.attributes["data-power"], "50", "half the track is 50 %");
  assert.equal(fired.length, 0, "moving does not fire");
  fire(dragTrack, "pointerup", { clientX: 100 });
  assert.equal(fired.length, 1, "the release fires");
  assert.equal(fired[0].power, 50);
  assert.equal(fired[0].angle, 45);
  assert.equal(
    findByAttr(dragRoot, "data-role", "power-slit").attributes["data-power"],
    "50",
    "the slit moves to the fired power",
  );

  const autoFired = [];
  const auto = createAimWidget({
    mobile: 5,
    shot: "S1",
    angle: 45,
    power: 60,
    shootingMode: "dragshot",
    onFire: (message) => autoFired.push(message),
    measure,
  });
  const autoRoot = auto.render(makeFakeDocument());
  const autoTrack = findByAttr(autoRoot, "data-role", "power-track");
  fire(autoTrack, "pointerdown", { clientX: 0, pointerId: 2 });
  fire(autoTrack, "pointermove", { clientX: 200 });
  assert.equal(autoRoot.attributes["data-power"], "100");
  assert.equal(autoFired.length, 1, "a full drag fires by itself");
  assert.equal(autoFired[0].power, 100);
  fire(autoTrack, "pointerup", { clientX: 200 });
  assert.equal(autoFired.length, 1, "the later pointerup does not double-fire");

  // Mouse aim speed: 10 is the 1:1 mapping; lower speeds follow slower.
  assert.equal(pointerAngleWithSpeed(50, 100, 10), 100);
  assert.equal(pointerAngleWithSpeed(50, 100, 5), 75);
  assert.equal(pointerAngleWithSpeed(50, 100, 1), 55);
  assert.equal(pointerAngleWithSpeed(50, 100, 99), 100, "speed clamps to the range");
  const slow = createAimWidget({
    mobile: 5,
    shot: "S1",
    angle: 50,
    power: 60,
    mouseSpeed: 1,
    measure,
  });
  const slowRoot = slow.render(makeFakeDocument());
  assert.equal(slowRoot.attributes["data-mouse-speed"], "1");
  fire(findByAttr(slowRoot, "data-role", "clamp-track"), "pointermove", { clientX: 90 });
  assert.equal(slowRoot.attributes["data-angle"], "54", "speed 1 follows 10% of the gap (50 -> 54)");
  const fast = createAimWidget({
    mobile: 5,
    shot: "S1",
    angle: 50,
    power: 60,
    mouseSpeed: 10,
    measure,
  });
  const fastRoot = fast.render(makeFakeDocument());
  fire(findByAttr(fastRoot, "data-role", "clamp-track"), "pointermove", { clientX: 90 });
  assert.equal(fastRoot.attributes["data-angle"], "90", "speed 10 reaches the pointer's angle (clamped)");
});

test("B117.3 Sniper still charges while the shot key is held (the mark never sets power); Dragshot never charges; cancelHold ends a charge without firing", () => {
  const realSetInterval = globalThis.setInterval;
  const realClearInterval = globalThis.clearInterval;
  const realNow = Date.now;
  let now = 1000;
  let intervalFn = null;
  let intervalMs = null;
  let cleared = 0;
  let intervalsCreated = 0;
  globalThis.setInterval = (fn, ms) => {
    intervalsCreated += 1;
    intervalFn = fn;
    intervalMs = ms;
    return { unref() {} };
  };
  globalThis.clearInterval = () => {
    cleared += 1;
  };
  Date.now = () => now;
  try {
    const fired = [];
    const measure = (kind) => (kind === "angle" ? { left: 0, width: 180 } : { left: 0, width: 200 });
    const sniper = createAimWidget({
      mobile: 5,
      shot: "S1",
      angle: 50,
      power: 60,
      shootingMode: "sniper",
      holdStartMs: 1000,
      onFire: (message) => fired.push(message),
      measure,
    });
    const root = sniper.render(makeFakeDocument());
    assert.equal(intervalMs, 16, "Sniper uses the 16 ms charge loop");
    assert.equal(root.attributes["data-power"], "0", "the hold starts the bar from 0");
    fire(findByAttr(root, "data-role", "sniper-mark"), "pointerdown", { clientX: 60 });
    assert.equal(root.attributes["data-angle"], "60", "the mark centres the aim");
    now = 1400; // 400 ms => 20 %
    intervalFn();
    assert.equal(root.attributes["data-power"], "20", "the power still charges while the key is held");
    now = 2000; // 1000 ms => 50 %
    intervalFn();
    assert.equal(root.attributes["data-power"], "50");
    const message = sniper.endHold();
    assert.equal(message.angle, 60, "fires on the mark's centre");
    assert.equal(message.power, 50, "fires at the charged power");
    assert.equal(fired.length, 1);
    assert.ok(cleared >= 1, "the release stopped the charge loop");

    // Dragshot ignores a hold anchor (the mouse drag draws the power).
    const beforeIntervals = intervalsCreated;
    const drag = createAimWidget({
      mobile: 5,
      shot: "S1",
      angle: 50,
      power: 60,
      shootingMode: "dragshot",
      holdStartMs: 1000,
      measure,
    });
    const dragRoot = drag.render(makeFakeDocument());
    assert.equal(intervalsCreated, beforeIntervals, "Dragshot starts no charge timer");
    assert.equal(dragRoot.attributes["data-power"], "60", "a hold anchor does not charge in Dragshot");

    // cancelHold ends a hold without firing (B117 mode change / option menu).
    now = 1000;
    const cancelledFired = [];
    const charging = createAimWidget({
      mobile: 5,
      shot: "S1",
      angle: 50,
      power: 60,
      holdStartMs: 1000,
      onFire: (message) => cancelledFired.push(message),
      measure,
    });
    const chargingRoot = charging.render(makeFakeDocument());
    now = 1400;
    intervalFn();
    assert.equal(chargingRoot.attributes["data-power"], "20");
    const beforeCleared = cleared;
    charging.cancelHold();
    assert.ok(cleared > beforeCleared, "cancelHold clears the timer");
    assert.equal(cancelledFired.length, 0, "cancelHold never fires");
  } finally {
    Date.now = realNow;
    globalThis.setInterval = realSetInterval;
    globalThis.clearInterval = realClearInterval;
  }
});

test("B117.4 the HUD shows the selected mode and the battle screen has the top-left Options button", () => {
  const root = createHud({
    source: "server",
    mobile: 5,
    shot: "S1",
    angle: 50,
    power: 60,
    shootingMode: "sniper",
    mouseSpeed: 3,
    tick: 0,
    turn: 1,
    delay: 0,
    wind: { force: 0, angle: 90 },
    players: [
      { id: "c1", slot: 0, displayName: "One", team: "cinder", typeId: 5, delay: 0 },
    ],
    activeSlot: 0,
    turnOrder: [0],
  }).render(makeFakeDocument());
  const modeLabel = findByAttr(root, "data-role", "shooting-mode");
  assert.ok(modeLabel, "the mode is visible in the battle HUD");
  assert.equal(modeLabel.textContent, "Sniper");
  assert.equal(modeLabel.attributes["data-mode"], "sniper");
  const aimRoot = findByAttr(root, "data-family", "aimWidget");
  assert.equal(aimRoot.attributes["data-shooting-mode"], "sniper");
  assert.equal(aimRoot.attributes["data-mouse-speed"], "3");
  const mark = findByAttr(root, "data-role", "sniper-mark");
  assert.equal(mark.attributes["data-visible"], "true");
});

// ── 1+2+8. the option menu overlay ─────────────────────────────────────────

test("B117.5 the pause overlay is the battle option menu: mode, mouse speed, both volumes, background, gated quit, and immediate option changes", () => {
  const storage = createMemoryStorage();
  const store = createSettingsStore(storage);
  store.setShootingMode("sniper");
  store.setMouseSpeed(4);
  store.setSound("masterVolume", 42);
  store.setSound("effectsVolume", 17);
  store.setVideo("parallax", false);
  const settings = store.getSettings();

  const changes = [];
  let resumed = 0;
  let left = 0;
  const screen = createPauseOverlay({
    language: "en",
    settings,
    matchTurn: 5,
    teamSize: 2,
    onOptionChange: (key, value) => changes.push([key, value]),
    onResume: () => {
      resumed += 1;
    },
    onLeave: () => {
      left += 1;
    },
  });
  const root = screen.render(makeFakeDocument());
  assert.equal(root.attributes["data-overlay"], "pause");
  assert.equal(root.attributes["data-role"], "option-menu");
  assert.equal(root.attributes["data-shooting-mode"], "sniper");
  assert.equal(root.attributes["data-mouse-speed"], "4");
  assert.ok(allNodes(root).some((n) => n.textContent === "Options"), "the option menu is titled Options");

  const modes = findAllByAttr(root, "data-role", "option-mode");
  assert.deepEqual(modes.map((b) => b.attributes["data-mode"]), ["slice", "sniper", "dragshot"]);
  assert.deepEqual(modes.map((b) => b.attributes["aria-pressed"]), ["false", "true", "false"]);
  assert.deepEqual(modes.map((b) => b.textContent), ["Slice", "Sniper", "Dragshot"]);
  fire(modes[2], "click", {});
  assert.deepEqual(changes.at(-1), ["shootingMode", "dragshot"]);

  const speed = findByAttr(root, "data-role", "option-mouse-speed");
  assert.equal(speed.attributes.type, "range");
  assert.equal(speed.value, "4");
  assert.equal(speed.attributes.min, "1");
  assert.equal(speed.attributes.max, "10");
  speed.value = "3";
  fire(speed, "change", { target: speed });
  assert.deepEqual(changes.at(-1), ["mouseSpeed", 3]);

  const music = findByAttr(root, "data-role", "option-music-volume");
  assert.equal(music.value, "42");
  music.value = "59";
  fire(music, "input", { target: music });
  assert.deepEqual(changes.at(-1), ["musicVolume", 59]);
  const effects = findByAttr(root, "data-role", "option-effects-volume");
  assert.equal(effects.value, "17");
  effects.value = "22";
  fire(effects, "change", { target: effects });
  assert.deepEqual(changes.at(-1), ["effectsVolume", 22]);

  const bg = findByAttr(root, "data-role", "option-background");
  assert.equal(bg.attributes["aria-pressed"], "false");
  assert.equal(bg.textContent, "Off");
  fire(bg, "click", {});
  assert.deepEqual(changes.at(-1), ["background", true]);

  // Turn 5 >= the 3-turn gate: quit is enabled, names the cost (100 × 2),
  // and clicking it leaves.
  const quit = findByAttr(root, "data-role", "option-quit");
  assert.equal(quit.attributes["data-gated"], "false");
  assert.equal(quit.attributes["data-min-turn"], String(QUIT_RULES.minTurn));
  assert.equal(quit.attributes["data-gold-cost"], "200");
  assert.equal(quit.attributes["aria-disabled"], "false");
  assert.match(quit.textContent, /Quit match/);
  assert.match(quit.textContent, /200/);
  assert.match(quit.textContent, /gold/);
  fire(quit, "click", {});
  assert.equal(left, 1, "the enabled quit leaves the match");

  // Before turn 3: the quit is gated (disabled) and clicking it does nothing.
  let leftGated = 0;
  const early = createPauseOverlay({
    language: "en",
    settings,
    matchTurn: 1,
    teamSize: 1,
    onOptionChange: () => {},
    onResume: () => {
      resumed += 1;
    },
    onLeave: () => {
      leftGated += 1;
    },
  });
  const earlyRoot = early.render(makeFakeDocument());
  const earlyQuit = findByAttr(earlyRoot, "data-role", "option-quit");
  assert.equal(earlyQuit.attributes["data-gated"], "true");
  assert.equal(earlyQuit.attributes["aria-disabled"], "true");
  assert.equal(earlyQuit.attributes.disabled, "true");
  assert.equal(earlyQuit.attributes["data-gold-cost"], "100");
  assert.match(earlyQuit.textContent, /turn 3/);
  assert.match(earlyQuit.textContent, /100/);
  fire(earlyQuit, "click", {});
  assert.equal(leftGated, 0, "the gated quit does not leave");

  // The overlay's existing actions remain and Escape still resumes.
  for (const action of ["resume", "settings", "help"]) {
    assert.ok(findAllByAttr(earlyRoot, "data-action", action).length >= 1, `${action} control exists`);
  }
  fire(earlyRoot, "keydown", { key: "Escape", preventDefault() {} });
  assert.equal(resumed, 1, "Escape resumes");
});

// ── 1..9. the real browser ─────────────────────────────────────────────────

test("B117.6 real browser: option menu (top-left button + Esc), Slice/Sniper/Dragshot, mouse speed, volumes/background, charge cancelled on mode change, persistence", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 120000);
    assert.equal(
      probe.status,
      0,
      `b117 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    assert.deepEqual(report.errors.console_errors, [], "zero console errors");
    assert.deepEqual(report.errors.page_errors, [], "zero page errors");
    assert.deepEqual(report.errors.unhandled_rejections, [], "zero unhandled rejections");
    assert.deepEqual(report.errors.bad_responses, [], "no failed responses");
    assert.deepEqual(report.errors.failed_requests, [], "no failed requests");

    // 1+7. Initial battle: Slice is visible and the top-left Options button
    // is in the top-left corner; clicking it opens the option menu.
    assert.equal(report.initial.mode, "slice");
    assert.equal(report.initial.modeText, "Slice");
    assert.ok(report.initial.optionsButton.visible, "the top-left Options button is visible");
    assert.ok(report.initial.optionsButton.x < 120, "the Options button is at the left");
    assert.ok(report.initial.optionsButton.y < 180, "the Options button is near the top");
    assert.equal(report.menuFromButton.overlay, "pause");
    assert.equal(report.menuFromButton.role, "option-menu");

    // 1. The menu carries every required option; at turn 0 the quit is gated.
    const menu = report.menuFromButton;
    assert.deepEqual(menu.modes.map((m) => m.mode), ["slice", "sniper", "dragshot"]);
    assert.deepEqual(menu.modes.map((m) => m.pressed), ["true", "false", "false"]);
    assert.equal(menu.mouseSpeed.min, "1");
    assert.equal(menu.mouseSpeed.max, "10");
    assert.equal(menu.mouseSpeed.value, "10");
    assert.equal(menu.musicVolume.value, "80");
    assert.equal(menu.effectsVolume.value, "80");
    assert.equal(menu.background.pressed, "true", "the background toggle starts on");
    assert.equal(menu.background.text, "On");
    assert.equal(menu.quit.gated, "true", "quit is gated at turn 0");
    assert.equal(menu.quit.disabled, true);

    // Esc opens the same option menu; selecting Sniper persists and applies.
    assert.equal(report.menuFromEsc.overlay, "pause");
    assert.equal(report.sniperSelected.selectedMode, "sniper");
    assert.equal(report.sniperSelected.persisted, "sniper");
    assert.equal(report.afterSniper.mode, "sniper");
    assert.equal(report.afterSniper.modeText, "Sniper");
    assert.equal(report.afterSniper.markVisible, true);

    // 4. Sniper: drag the grey mark to 50°, the power stays where it was;
    // then hold Space and charge to 40 % while the mark stays the centre;
    // the release sends angle 50 / power 40 and the server resolves it.
    assert.equal(report.sniperAim.angleBefore, 32);
    assert.equal(report.sniperAim.angleAfterMarkDrag, 50, "the grey mark centres the aim at 50°");
    assert.equal(report.sniperAim.powerAfterMarkDrag, report.sniperAim.powerBefore, "the mark does not set power");
    assert.equal(report.sniperShot.aimed.angle, 50);
    assert.equal(report.sniperShot.aimed.power, 40);
    assert.equal(report.sniperShot.sent.type, "turn:shot");
    assert.equal(report.sniperShot.sent.angle, 50);
    assert.equal(report.sniperShot.sent.power, 40);
    assert.equal("mode" in report.sniperShot.sent, false, "the mode never reaches the server");
    assert.equal(report.sniperShot.serverShot.angle, 50);
    assert.equal(report.sniperShot.serverShot.power, 40);
    assert.equal(report.sniperShot.turnAfter, report.sniperShot.turnBefore + 1);

    // 5. Dragshot: press-drag-right to ~50 %, release fires at the displayed
    // power; a full drag fires by itself at 100 %; Space does not charge.
    assert.equal(report.afterDragshot.mode, "dragshot");
    assert.equal(report.afterDragshot.modeText, "Dragshot");
    assert.equal(report.dragshotSpace.noHold, true, "Space does not start a charge in Dragshot");
    assert.deepEqual(report.dragshotSpace.sent, [], "Space sends nothing in Dragshot");
    const drag = report.dragshotDrag;
    assert.ok(drag.powerAtRelease >= 40 && drag.powerAtRelease <= 60, `drag reached ${drag.powerAtRelease}%`);
    assert.equal(drag.sent.power, drag.powerAtRelease, "release fires at the displayed power");
    assert.equal(drag.serverShot.power, drag.powerAtRelease);
    assert.equal(drag.turnAfter, drag.turnBefore + 1);
    const auto = report.dragshotAuto;
    assert.equal(auto.firedBeforeRelease, true, "a full drag fires by itself at 100 %");
    assert.equal(auto.sent.power, 100);
    assert.equal(auto.serverShot.power, 100);
    assert.equal(auto.doubleFired, false, "the later mouseup does not fire again");

    // 6. Mouse aim speed: setting 1 follows slowly; setting 10 is 1:1;
    // both persist; an option change takes effect at once.
    assert.equal(report.mouseSpeed.slowPersisted, 1);
    assert.ok(
      report.mouseSpeed.slowAngle < 50 && report.mouseSpeed.slowAngle > 10,
      `speed 1 moved part of the way (50 -> ${report.mouseSpeed.slowAngle})`,
    );
    assert.equal(report.mouseSpeed.fastPersisted, 10);
    assert.equal(report.mouseSpeed.fastAngle, report.mouseSpeed.targetAngle, "speed 10 reaches the pointer angle");

    // 1. Volumes and the background toggle persist through the same store.
    assert.equal(report.volumes.music, 31);
    assert.equal(report.volumes.effects, 23);
    assert.equal(report.volumes.background, false);
    assert.equal(report.volumes.musicPersisted, 31);
    assert.equal(report.volumes.effectsPersisted, 23);
    assert.equal(report.volumes.backgroundPersisted, false);

    // 8. A charge in progress is ended when the mode changes (via the menu).
    assert.equal(report.chargeCancelled.holdStartMs, null, "the hold anchor is cleared");
    assert.equal(report.chargeCancelled.powerBefore, report.chargeCancelled.powerAfter);
    assert.equal(report.chargeCancelled.sentAfter, 0, "cancelling never fires");

    // 2. The mode persists across a reload/restart and the next battle shows it.
    assert.equal(report.persistence.afterReload, "sniper");
    assert.equal(report.persistence.newBattleMode, "sniper");
    assert.equal(report.persistence.newBattleModeText, "Sniper");
    assert.equal(report.persistence.newBattleMarkVisible, true);
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});
