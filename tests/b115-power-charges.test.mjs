// tests/b115-power-charges.test.mjs — B115: the power charges while you hold,
// and the release fires.
//
// Criterion 1: the charge fills the bar from 0 at spec.md §4.1's rate
//   (CHARGE_RATE 50 %/s), the readout counts with it, and the bar carries
//   the original's section marks at 25 %, 50 % and 75 %.
// Criterion 2: the release fires at the power the bar displayed that frame
//   (the frame's value, not a re-read); a real headless-Chromium probe holds
//   the key to a known power, releases, and observes a turn:shot intent with
//   that power which the server accepts.
// Criterion 3: the charge is smooth (one tick per 16 ms frame, no jumps),
//   the turn timer keeps running while it charges, and the bar never passes
//   100 %.
// Criterion 4: the bar carries a slit at the previous shot's power (the
//   original's yellow slit, accent.neutral); the slit moves to the power just
//   fired so the same shot can be repeated.
// Criterion 5: the charge rate lives in one named constant (CHARGE_RATE) the
//   client reads, and spec.md §4.1 labels it `ours`.
// Criterion 6: the server still owns the shot: it clamps an over-maximum or
//   negative power to the mobile's legal native range (nativePower, untouched).
// Criterion 7: no click-a-spot-on-the-power-track gesture is left, in the
//   widget or in any browser probe; the probes charge instead.
// Criterion 8: the mouse path still works (the browser probe sets the angle
//   with the pointer and fires by pressing and releasing the Fire button);
//   the existing mouse playtest (B45.7) stays green.
// Criterion 9: the gate is green (the scorecard records it).

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer, createHostServer } from "../server/server.js";
import { createMessage } from "../shared/protocol.js";
import { forceMaxFor, nativePower } from "../shared/ballistics.js";
import {
  CHARGE_RATE,
  POWER_RANGE,
  chargePowerAfter,
  createAimWidget,
} from "../client/ui/aim.js";
import { createKeyDispatcher } from "../client/ui/keyboard.js";
import { resolve } from "../art/src/palette.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b115_probe.py");

function readSource(rel) {
  return readFileSync(join(ROOT, rel), "utf8");
}

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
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
    createElementNS(_ns, tag) {
      return this.createElement(tag);
    },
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
      resolvePromise({ status, stdout, stderr });
    });
  });
}

function parseProbe(probe) {
  assert.equal(
    probe.status,
    0,
    `b115 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
  );
  const line = probe.stdout.trim().split("\n").filter(Boolean).pop();
  try {
    return JSON.parse(line);
  } catch {
    assert.fail(`b115 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
  }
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

function fire(game, clientId, typeId, angle, power) {
  return game.handleIntent(
    clientId,
    createMessage("turn:shot", { typeId, shot: "S1", angle, power, itemId: null }),
  );
}

function shotEventOf(messages) {
  const battle = messages.find((m) => m.type === "battle:damage");
  assert.ok(battle, "the server sent battle:damage for the shot");
  return battle.events.find((e) => e.type === "shot");
}

// ── 5. the rate is ours, named once, and spec.md says so ──────────────────

test("B115.1 the charge rate is CHARGE_RATE = 50 %/s, one named constant the widget reads, and spec.md §4.1 labels it ours", () => {
  assert.equal(CHARGE_RATE, 50);
  assert.equal(POWER_RANGE.min, 0);
  assert.equal(POWER_RANGE.max, 100);

  // The pure charge function: 50 %/s means 20 ms per percent, clamped.
  assert.equal(CHARGE_RATE * 20, 1000, "50 %/s = 1 % per 20 ms");
  assert.equal(chargePowerAfter(0), 0);
  assert.equal(chargePowerAfter(20), 1);
  assert.equal(chargePowerAfter(500), 25);
  assert.equal(chargePowerAfter(1000), 50);
  assert.equal(chargePowerAfter(1500), 75);
  assert.equal(chargePowerAfter(2000), 100);
  assert.equal(chargePowerAfter(9000), 100, "never exceeds the legal maximum");
  assert.equal(chargePowerAfter(-500), 0);
  assert.equal(chargePowerAfter(NaN), 0);

  // One named constant in the client source; the loop calls chargePowerAfter,
  // never a magic number.
  const aimSrc = readSource("client/ui/aim.js");
  assert.match(aimSrc, /export const CHARGE_RATE = 50;/);
  assert.equal(
    (aimSrc.match(/\bCHARGE_RATE\s*=/g) ?? []).length,
    1,
    "CHARGE_RATE is defined exactly once",
  );
  assert.match(aimSrc, /function chargePowerAfter\(ms\)[\s\S]*?CHARGE_RATE \* ms/);
  assert.match(aimSrc, /function chargeTick\(\)[\s\S]*?chargePowerAfter\(Date\.now\(\) - holdStartMs\)/);
  assert.match(aimSrc, /setInterval\(chargeTick, 16\)/);
  assert.ok(!/Math\.random/.test(aimSrc), "no random source in the widget");

  // Spec §4.1 carries the rule and its provenance/verdict: the rate is ours,
  // and the hold/release behaviour is the original's adaptation.
  const spec = readSource("docs/thors-hammer-1to1/spec.md");
  const chargeRow = spec.split("\n").find((line) => /\| the charge rate \|/.test(line));
  assert.ok(chargeRow, "spec.md §4.1 has the charge-rate row");
  assert.match(chargeRow, /50 %\/s/, "the rate is 50 %/s");
  assert.match(chargeRow, /two seconds/, "a full charge in two seconds");
  assert.match(chargeRow, /\| ours \| ours \|/, "the rate is labelled ours");
  const holdRow = spec.split("\n").find((line) =>
    /\| the power is charged while the shot key is held \|/.test(line),
  );
  assert.ok(holdRow, "spec.md §4.1 has the hold/release row");
  assert.match(holdRow, /\| period \| adaptation \|/, "hold/release is the period adaptation");
});

// ── 1+4+7. the bar: marks, yellow last-power slit, no click gesture ───────

test("B115.2 the bar has the original's 25/50/75 section marks and a yellow last-power slit, and the power track has no pointer gesture", () => {
  const widget = createAimWidget({ mobile: 5, shot: "S1", angle: 50, power: 60 });
  const root = widget.render(makeFakeDocument());

  const sections = findAllByAttr(root, "data-role", "power-section");
  assert.equal(sections.length, 3, "three section marks");
  assert.deepEqual(
    sections.map((n) => n.attributes["data-mark"]),
    ["25", "50", "75"],
  );
  assert.deepEqual(
    sections.map((n) => n.attributes["data-left"]),
    ["25%", "50%", "75%"],
  );
  assert.deepEqual(
    sections.map((n) => n.style.left),
    ["25%", "50%", "75%"],
  );

  const slit = findByAttr(root, "data-role", "power-slit");
  assert.ok(slit, "the last-power slit exists");
  assert.equal(slit.attributes["data-power"], "60", "the slit starts at the previous power");
  assert.equal(slit.attributes["data-left"], "60%");
  assert.equal(slit.style.left, "60%");
  assert.equal(
    slit.style.backgroundColor,
    resolve("accent.neutral"),
    "the slit is the yellow accent (the original's yellow slit)",
  );

  // The fill/readout/root agree with the starting power.
  assert.equal(root.attributes["data-power"], "60");
  assert.equal(findByAttr(root, "data-role", "power-readout").textContent, "60");
  assert.equal(findByAttr(root, "data-role", "power-fill").style.width, "60%");

  // No click-a-spot gesture: the power track carries no pointer listener
  // (only the legacy arrow-key nudge remains).
  const powerTrack = findByAttr(root, "data-role", "power-track");
  assert.ok(powerTrack, "the power track exists as a display");
  assert.equal(powerTrack.listeners.pointermove, undefined, "no pointermove on the power track");
  assert.equal(powerTrack.listeners.pointerdown, undefined, "no pointerdown on the power track");
  assert.equal(powerTrack.listeners.click, undefined, "no click on the power track");
  assert.ok(Array.isArray(powerTrack.listeners.keydown), "the arrow-key nudge remains");

  // The removed mapping is gone from the module (and nothing imports it).
  assert.ok(
    !/pointerToPower/.test(readSource("client/ui/aim.js")),
    "client/ui/aim.js no longer offers pointerToPower",
  );
});

// ── 3+2+4. the loop: smooth frames, frame-value release, the slit moves ────

test("B115.3 the charge ticks smoothly at 16 ms from 0 to the cap, and the release fires at the power the bar displayed that frame (not a re-read)", () => {
  const realSetInterval = globalThis.setInterval;
  const realClearInterval = globalThis.clearInterval;
  const realNow = Date.now;
  const timers = { fn: null, ms: null, cleared: 0, unrefs: 0 };
  let now = 1000;

  globalThis.setInterval = (fn, ms) => {
    timers.fn = fn;
    timers.ms = ms;
    return {
      unref() {
        timers.unrefs += 1;
      },
    };
  };
  globalThis.clearInterval = () => {
    timers.cleared += 1;
  };
  Date.now = () => now;

  try {
    // ── smooth charge from 0 to 100 at the named rate ──────────────────
    const fired = [];
    const charging = createAimWidget({
      mobile: 5,
      shot: "S1",
      angle: 50,
      power: 60,
      holdStartMs: 1000,
      onFire: (message) => fired.push(message),
    });
    const root = charging.render(makeFakeDocument());
    assert.equal(timers.ms, 16, "the charge loop runs at 16 ms (60 fps)");
    assert.equal(timers.unrefs, 1, "the timer is unref'd so it never holds the process open");
    assert.equal(root.attributes["data-power"], "0", "a hold starts the bar from 0");

    const seen = [];
    for (let elapsed = 20; elapsed <= 2000; elapsed += 20) {
      now = 1000 + elapsed;
      timers.fn();
      const power = Number(root.attributes["data-power"]);
      const fill = findByAttr(root, "data-role", "power-fill");
      const readout = findByAttr(root, "data-role", "power-readout");
      const marker = findByAttr(root, "data-role", "power-marker");
      assert.ok(power >= 0 && power <= POWER_RANGE.max, `power ${power} is in range`);
      assert.equal(fill.attributes["data-power"], String(power), "the fill is the same frame");
      assert.equal(fill.style.width, `${power}%`, "the fill width is the power");
      assert.equal(readout.textContent, String(power), "the readout counts with the bar");
      assert.equal(marker.style.left, `${power}%`, "the marker follows the bar");
      seen.push(power);
    }
    assert.deepEqual(
      seen.slice(0, 50),
      Array.from({ length: 50 }, (_, index) => index + 1),
      "1..50 % one percent at a time (20 ms each) — no one-frame jumps",
    );
    assert.equal(seen[99], 100, "a full charge at 2000 ms is 100 %");
    assert.ok(seen.every((p) => p <= 100), "the bar never exceeds the mobile's maximum");
    now = 1000 + 9000;
    timers.fn();
    assert.equal(root.attributes["data-power"], "100", "a 9 s hold is still capped at 100");

    // ── the release fires at the frame's displayed value ───────────────
    // A second widget: mounted at 400 ms => the bar shows 20 %. Then the
    // clock moves to 1000 ms (which would compute 50 %) WITHOUT a tick: the
    // bar still shows 20 %, and endHold must fire 20 — the frame's value.
    now = 1400;
    const held = createAimWidget({
      mobile: 5,
      shot: "S1",
      angle: 50,
      power: 60,
      holdStartMs: 1000,
      onFire: (message) => fired.push(message),
    });
    const heldRoot = held.render(makeFakeDocument());
    assert.equal(heldRoot.attributes["data-power"], "20", "the bar shows 20 % at 400 ms");
    now = 2000; // clock says 50 %, but the bar has not been redrawn
    assert.equal(heldRoot.attributes["data-power"], "20", "the bar still displays 20 %");
    const message = held.endHold();
    assert.equal(message.type, "turn:shot");
    assert.equal(message.power, 20, "the release fires at the displayed frame value, not a re-read");
    assert.equal(fired.at(-1).power, 20, "onFire received the same intent");
    assert.ok(timers.cleared >= 1, "the release stops the charge loop");
    const heldSlit = findByAttr(heldRoot, "data-role", "power-slit");
    assert.equal(heldSlit.attributes["data-power"], "20", "the slit moves to the fired power");
    assert.equal(heldSlit.attributes["data-left"], "20%");
    assert.equal(heldSlit.style.left, "20%");

    // ── the last power is remembered: the next mount's slit sits on 20 ──
    const next = createAimWidget({ mobile: 5, shot: "S1", angle: 50, power: 20 });
    const nextRoot = next.render(makeFakeDocument());
    const nextSlit = findByAttr(nextRoot, "data-role", "power-slit");
    assert.equal(nextSlit.attributes["data-power"], "20", "the slit carries the previous shot's power");
    assert.equal(nextSlit.attributes["data-left"], "20%");
    // Charging to the slit again repeats the same shot.
    now = 2000;
    const repeat = createAimWidget({
      mobile: 5,
      shot: "S1",
      angle: 50,
      power: 20,
      holdStartMs: 2000,
      onFire: (message2) => fired.push(message2),
    });
    repeat.render(makeFakeDocument());
    now = 2000 + 400; // 400 ms => 20 %
    timers.fn();
    const repeated = repeat.endHold();
    assert.equal(repeated.power, 20, "holding to the slit repeats the previous power");
  } finally {
    Date.now = realNow;
    globalThis.setInterval = realSetInterval;
    globalThis.clearInterval = realClearInterval;
  }
});

// ── 2. the keyboard's keyup releases the hold ──────────────────────────────

test("B115.4 the keyboard dispatcher routes the fire key's keyup to fireRelease (keydown holds, keyup releases)", () => {
  const settings = {
    controls: {
      fire: "Enter",
      angleUp: "ArrowUp",
      angleDown: "ArrowDown",
      moveLeft: "ArrowLeft",
      moveRight: "ArrowRight",
      item1: "F1",
      item2: "F2",
      item3: "F3",
      item4: "F4",
      item5: "F5",
      item6: "F6",
      chat: "T",
      help: "H",
      pause: "Escape",
    },
  };
  const down = [];
  const up = [];
  const dispatcher = createKeyDispatcher({
    window: null,
    settings,
    handlers: {
      fire: (event) => {
        down.push(event.key);
        return true;
      },
      fireRelease: (event) => {
        up.push(event.key);
      },
    },
  });

  const downEvent = keyEvent("Enter");
  assert.equal(dispatcher.handleKeyDown(downEvent), "fire");
  assert.equal(downEvent.defaultPrevented, true, "the hold keydown is claimed");
  assert.deepEqual(down, ["Enter"]);
  assert.deepEqual(up, [], "keydown does not fire/release");

  const upEvent = keyEvent("Enter");
  assert.equal(dispatcher.handleKeyUp(upEvent), "fire");
  assert.equal(upEvent.defaultPrevented, true, "the release keyup is claimed");
  assert.deepEqual(up, ["Enter"], "keyup runs fireRelease");

  // A keyup another handler already claimed (or typing in a text box) is
  // not the shot's release.
  const claimed = keyEvent("Enter", { defaultPrevented: true });
  assert.equal(dispatcher.handleKeyUp(claimed), null);
  const typing = keyEvent("Enter", { target: { tagName: "INPUT" } });
  assert.equal(dispatcher.handleKeyUp(typing), null);
  assert.deepEqual(up, ["Enter"], "no spurious release");
});

// ── 6. the server still owns the shot and clamps the power ─────────────────

test("B115.5 the server accepts the charged intent unchanged and clamps an over-maximum or negative power to the mobile's legal native range", () => {
  // The charged shot in range: the server records the intent and resolves it.
  const game = startMatch();
  assert.equal(game.activeSlot(), 1, "slot 1 (Sweep) is active first");
  const charged = fire(game, "c2", 5, 45, 33);
  const chargedShot = shotEventOf(charged);
  assert.equal(game.room.lastShotIntent.power, 33, "the server keeps the charged power");
  assert.equal(chargedShot.power, 33, "the shot event carries the charged power");
  assert.equal(
    chargedShot.nativePower,
    nativePower(33, forceMaxFor(5)),
    "the server converts the charged percent to native P",
  );
  assert.equal(game.room.turn, 1, "the server resolved the shot and advanced the turn");

  // Over-maximum: the existing nativePower clamp holds it at 10 * forceMax.
  const overGame = startMatch();
  const overMessages = fire(overGame, "c2", 5, 45, 150);
  const overShot = shotEventOf(overMessages);
  const maxP = 10 * forceMaxFor(5);
  assert.equal(overGame.room.lastShotIntent.power, 150, "the intent arrived as sent");
  assert.equal(overShot.nativePower, maxP, "over-maximum power is clamped to the maximum");
  assert.equal(overShot.nativePower, nativePower(150, forceMaxFor(5)));
  assert.equal(overShot.nativePower, nativePower(100, forceMaxFor(5)), "same as 100 %");
  assert.equal(overGame.room.turn, 1, "the server accepted the shot and resolved it");

  // Negative: clamped to the legal minimum (native P 1).
  const underGame = startMatch();
  const underMessages = fire(underGame, "c2", 5, 45, -25);
  const underShot = shotEventOf(underMessages);
  assert.equal(underGame.room.lastShotIntent.power, -25, "the intent arrived as sent");
  assert.equal(underShot.nativePower, 1, "negative power is clamped to the legal minimum");
  assert.equal(underShot.nativePower, nativePower(-25, forceMaxFor(5)));
  assert.equal(underShot.nativePower, nativePower(0, forceMaxFor(5)), "same as 0 %");
  assert.equal(underGame.room.turn, 1, "the server accepted the shot and resolved it");
});

// ── 7. every browser probe charges instead of clicking the power track ─────

test("B115.6 no browser probe sets the power by clicking or dragging the power track — the probes charge to it", () => {
  const dir = join(ROOT, "tests", "browser");
  const probes = readdirSync(dir).filter((name) => name.endsWith(".py"));
  assert.ok(probes.length > 20, "found the browser probes");
  const forbidden = [
    [/point\(\s*[^,\n]+,\s*["']power-track["']/, "point() on the power track"],
    [/set_track\(\s*[^,\n]+,\s*["']power-track["']/, "set_track() on the power track"],
    [/drag\(\s*["']power-track["']/, "drag() on the power track"],
  ];
  for (const name of probes) {
    const src = readFileSync(join(dir, name), "utf8");
    for (const [pattern, label] of forbidden) {
      assert.ok(!pattern.test(src), `${name} still has ${label}`);
    }
  }

  // The probes that fire a real shot charge the bar through the shot key.
  for (const name of [
    "b43_probe.py",
    "b44_probe.py",
    "b45_probe.py",
    "b46_probe.py",
    "b47_probe.py",
    "b48_playtest_probe.py",
    "b49_probe.py",
    "b50_sweep_probe.py",
    "b53_probe.py",
    "b62_probe.py",
    "b64_probe.py",
    "b80_probe.py",
    "b81_probe.py",
    "b82_probe.py",
    "b84_probe.py",
    "b85_probe.py",
    "b97_probe.py",
    "b115_probe.py",
    "playtest_matrix.py",
  ]) {
    const src = readFileSync(join(dir, name), "utf8");
    assert.match(
      src,
      /keyboard\.down\(["']Space["']\)|keyboard\.down\(["']f["']\)/,
      `${name} charges with the shot key (B116 default: Space)`,
    );
    assert.match(src, /power-fill/, `${name} reads the bar it charged`);
  }
});

// ── 2+3+4+8. the whole charge in a real headless browser ──────────────────

test("B115.7 real browser: hold charges to a known power, release sends that power and the server accepts; smooth, capped, timer runs; slit and mouse path work", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 120000);
    const report = parseProbe(probe);

    assert.deepEqual(report.errors.console_errors, [], "zero console errors");
    assert.deepEqual(report.errors.page_errors, [], "zero page errors");
    assert.deepEqual(report.errors.unhandled_rejections, [], "zero unhandled rejections");
    assert.deepEqual(report.errors.bad_responses, [], "no failed responses");
    assert.deepEqual(report.errors.failed_requests, [], "no failed requests");

    // 1+4. the bar's marks and the yellow last-power slit.
    const initial = report.initial;
    assert.equal(initial.power, 60, "the initial power is the server-facing default");
    assert.equal(initial.readout, "60");
    assert.equal(initial.fillWidth, "60%");
    assert.equal(initial.sections.length, 3, "three section marks");
    assert.deepEqual(initial.sections.map((s) => s.mark), ["25", "50", "75"]);
    assert.deepEqual(initial.sections.map((s) => s.left), ["25%", "50%", "75%"]);
    for (const [index, mark] of [25, 50, 75].entries()) {
      assert.ok(
        Math.abs(initial.sections[index].ratio - mark / 100) < 0.04,
        `the ${mark}% mark sits at ${mark}% of the track (ratio ${initial.sections[index].ratio})`,
      );
    }
    assert.ok(initial.slit, "the last-power slit renders");
    assert.equal(initial.slit.power, "60");
    assert.equal(initial.slit.left, "60%");
    assert.equal(initial.slit.styleLeft, "60%");
    assert.equal(
      initial.slit.color,
      "rgb(255, 209, 102)",
      "the slit is the palette's yellow (accent.neutral #FFD166)",
    );

    // 7. clicking the power track does not set power (the gesture is gone).
    assert.equal(report.after_track_click.power, 60, "a click on the power track changes nothing");
    assert.equal(report.after_track_click.fillWidth, "60%");

    // 3. the charge: starts at 0, climbs one frame at a time, stops at 100.
    assert.equal(report.charge_start.power, 0, "the hold starts the bar from 0");
    assert.equal(report.charge_start.fillWidth, "0%");
    assert.equal(report.charge_start.readout, "0");
    const samples = report.samples;
    assert.ok(samples.length >= 20, `sampled ${samples.length} animation frames while charging`);
    let previous = -1;
    let distinct = 0;
    let maxStep = 0;
    for (const sample of samples) {
      assert.ok(
        Number.isInteger(sample.power) && sample.power >= 0 && sample.power <= 100,
        `power ${sample.power} is a legal integer`,
      );
      assert.ok(sample.power >= previous, "power never goes backwards while held");
      if (sample.power !== previous) {
        distinct += 1;
        maxStep = Math.max(maxStep, sample.power - previous);
      }
      previous = sample.power;
      assert.equal(sample.fill, String(sample.power), "each frame's fill matches data-power");
      assert.equal(sample.width, `${sample.power}%`, "each frame's fill width matches");
      assert.equal(sample.readout, String(sample.power), "each frame's readout matches");
      assert.equal(sample.markerLeft, `${sample.power}%`, "each frame's marker matches");
    }
    assert.ok(distinct >= 15, `the bar filled smoothly (${distinct} distinct values)`);
    assert.ok(maxStep <= 2, `no one-frame jump bigger than 2 % (max step ${maxStep})`);
    assert.equal(report.at_max.power, 100, "a full charge reaches 100 %");
    assert.equal(report.at_max.fillWidth, "100%");
    assert.equal(report.at_max.readout, "100");
    assert.equal(report.over_max.power, 100, "a longer hold never exceeds 100 %");
    assert.equal(report.over_max.fillWidth, "100%");

    // 3. the turn clock kept running while the key was held (~2 s real).
    assert.ok(report.timer_before && report.timer_during, "the turn timer was mounted");
    assert.ok(
      report.timer_during.remainingTicks <= report.timer_before.remainingTicks - 20,
      `the turn timer ran down while charging (${report.timer_before.remainingTicks} -> ${report.timer_during.remainingTicks})`,
    );
    assert.equal(
      report.timer_during.turn,
      report.timer_before.turn,
      "the turn did not advance while charging",
    );

    // 2+3. the release fires at the power the bar displayed (100 % here).
    const shot1 = report.shot1;
    assert.ok(shot1.sent, "the release sent a turn:shot intent");
    assert.equal(shot1.sent.type, "turn:shot");
    assert.equal(shot1.sent.typeId, 5);
    assert.equal(shot1.sent.shot, "S1");
    assert.equal(shot1.sent.power, 100, "the intent carries the displayed power");
    assert.equal(shot1.turn, 1, "the server accepted the shot and advanced the turn");
    assert.ok(shot1.server, "the server's shot event reached the client");
    assert.equal(shot1.server.typeId, 5);
    assert.equal(shot1.server.shot, "S1");
    assert.equal(shot1.server.power, 100, "the server resolved the charged power");
    assert.equal(shot1.server.nativePower, nativePower(100, forceMaxFor(5)));
    assert.equal(shot1.after.slit.power, "100", "the slit moved to the fired power");

    // 4+8. the mouse path: pointer sets the angle, pressing Fire charges,
    // releasing Fire fires at the bar's value (50 %).
    const mouse = report.mouse;
    assert.equal(mouse.aimed.angle, 30, "the pointer set the angle on the clamp track");
    assert.equal(mouse.at_fire.power, 50, "the Fire hold charged to 50 %");
    assert.equal(mouse.at_fire.readout, "50");
    assert.equal(mouse.at_fire.fillWidth, "50%");
    assert.ok(mouse.sent, "releasing the Fire button sent a turn:shot intent");
    assert.equal(mouse.sent.type, "turn:shot");
    assert.equal(mouse.sent.typeId, 0);
    assert.equal(mouse.sent.power, 50, "the pointer release fired at the bar's value");
    assert.equal(mouse.sent.angle, 30, "the pointer angle reached the intent");
    assert.equal(mouse.turn, 2, "the server accepted the mouse shot");
    assert.ok(mouse.server, "the server's shot event reached the client");
    assert.equal(mouse.server.typeId, 0);
    assert.equal(mouse.server.angle, 30, "the server resolved the pointer angle");
    assert.equal(mouse.server.power, 50, "the server resolved the charged power");
    assert.equal(mouse.server.nativePower, nativePower(50, forceMaxFor(0)));

    // 2+4. the keyboard gives a known non-trivial power (33 %): the release
    // fires at the displayed value and the server accepts it; the slit then
    // carries 33 for the next shot.
    const third = report.shot3;
    assert.equal(third.aim.power, 33, "the bar showed 33 % at release");
    assert.equal(third.aim.readout, "33");
    assert.equal(third.aim.fillWidth, "33%");
    assert.equal(third.aim.markerLeft, "33%");
    assert.ok(third.sent, "the release sent a turn:shot intent");
    assert.equal(third.sent.type, "turn:shot");
    assert.equal(third.sent.typeId, 5);
    assert.equal(third.sent.shot, "S1");
    assert.equal(third.sent.power, 33, "the intent's power is the power the bar displayed");
    assert.equal(third.sent.angle, third.aim.angle, "the intent carries the displayed angle");
    assert.equal(third.turn, 3, "the server accepted the charged shot");
    assert.ok(third.server, "the server's shot event reached the client");
    assert.equal(third.server.typeId, 5);
    assert.equal(third.server.power, 33, "the server resolved the charged power");
    assert.equal(third.server.angle, third.sent.angle);
    assert.equal(third.server.nativePower, nativePower(33, forceMaxFor(5)));
    assert.equal(third.after.slit.power, "33", "the slit now marks the last shot's power");
    // The live server's own record agrees with the final shot.
    assert.equal(gameServer.game.room.lastShotIntent.typeId, 5);
    assert.equal(gameServer.game.room.lastShotIntent.power, 33);
    assert.equal(gameServer.game.room.lastShotIntent.angle, third.sent.angle);
    assert.equal(gameServer.game.lastShot.power, 33);
    assert.equal(gameServer.game.lastShot.nativePower, nativePower(33, forceMaxFor(5)));
    assert.equal(gameServer.game.room.turn, 3, "the server resolved all three charged shots");
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});
