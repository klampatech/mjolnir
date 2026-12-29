// tests/b80-shot-type-buttons.test.mjs — B80: the shot-type buttons work.
//
// Criteria 1-6 are proven at the runtime surface: the HUD's shot buttons
// call the selection handler (click + keyboard), show the mobile's table
// delay cost, mark the selected shot, and the aim widget's data-shot, clamp,
// true-angle band and false-angle penalty follow the selected shot. The live
// match proof (criterion 7) runs in headless Chromium through the mounted
// buttons and pointer/Fire controls via tests/browser/b80_probe.py; the
// probe fails closed when Chromium cannot launch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { createHud } from "../client/ui/hud.js";
import { createAimWidget, createShotIntent } from "../client/ui/aim.js";
import {
  PENALTY_FALSE_ANGLE,
  PENALTY_NONE,
  getAimClamp,
  getTrueAngleBand,
  penaltyFor,
} from "../shared/aim.js";
import { shotDelayCost } from "../shared/delay.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b80_probe.py");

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

function fire(node, type, event = {}) {
  for (const fn of node.listeners?.[type] ?? []) fn(event);
}

// ── 1. buttons call the handler, show cost, mark the selection ─────────────

test("B80.1 the shot-type buttons call onShotSelect by click and keyboard, show their cost, and mark the selected shot", () => {
  const selected = [];
  const root = createHud(
    {
      source: "server",
      mobile: 0, // Bastion: S1 250, S2 440, SS 800
      shot: "S2",
      angle: 12,
      power: 50,
      shotDelays: {
        S1: shotDelayCost(0, "S1"),
        S2: shotDelayCost(0, "S2"),
        SS: shotDelayCost(0, "SS"),
      },
      players: [],
    },
    { onShotSelect: (shot) => selected.push(shot) },
  ).render(makeFakeDocument());

  const buttons = findAllByAttr(root, "data-role", "shot-type");
  assert.deepEqual(buttons.map((b) => attrOf(b, "data-shot")), ["S1", "S2", "SS"]);
  // Each button is a keyboard-reachable native button showing the table cost.
  for (const shot of ["S1", "S2", "SS"]) {
    const btn = buttons.find((b) => attrOf(b, "data-shot") === shot);
    const cost = shotDelayCost(0, shot);
    assert.equal(btn.tagName, "BUTTON", `${shot} button is a button`);
    assert.equal(attrOf(btn, "tabindex"), "0", `${shot} button is tabbable`);
    assert.equal(attrOf(btn, "data-cost"), String(cost), `${shot} carries its cost`);
    assert.ok(
      btn.textContent.includes(String(cost)),
      `${shot} label shows its cost ${cost} (got ${JSON.stringify(btn.textContent)})`,
    );
  }
  // The selected shot is shown as selected on exactly one button.
  const active = buttons.filter((b) => attrOf(b, "data-active") === "true");
  assert.deepEqual(active.map((b) => attrOf(b, "data-shot")), ["S2"]);
  assert.equal(attrOf(active[0], "aria-pressed"), "true");
  assert.equal(attrOf(buttons.find((b) => attrOf(b, "data-shot") === "S1"), "aria-pressed"), "false");

  // Clicking S2 calls the handler, and Enter/Space on a focused button too.
  const byShot = (shot) => buttons.find((b) => attrOf(b, "data-shot") === shot);
  fire(byShot("S2"), "click", { preventDefault() {} });
  fire(byShot("SS"), "keydown", { key: "Enter", preventDefault() {} });
  fire(byShot("S1"), "keydown", { key: " ", preventDefault() {} });
  assert.deepEqual(selected, ["S2", "SS", "S1"]);
});

// ── 2. the aim widget follows the selected shot ────────────────────────────

test("B80.2 the aim widget's data-shot, clamp, true-angle band and false-angle penalty follow the selected shot", () => {
  const doc = makeFakeDocument();
  for (const shot of ["S1", "S2", "SS"]) {
    const clamp = getAimClamp(0, shot);
    const band = getTrueAngleBand(0, shot);
    const root = createHud({ source: "server", mobile: 0, shot, angle: 12, power: 50 }).render(doc);
    const aim = findByAttr(root, "data-family", "aimWidget");
    assert.equal(attrOf(aim, "data-shot"), shot, `data-shot is ${shot}`);
    assert.equal(attrOf(aim, "data-clamp-min"), String(clamp.min), `${shot} clamp min`);
    assert.equal(attrOf(aim, "data-clamp-max"), String(clamp.max), `${shot} clamp max`);
    assert.equal(attrOf(aim, "data-band-min"), String(band.min), `${shot} band min`);
    assert.equal(attrOf(aim, "data-band-max"), String(band.max), `${shot} band max`);
    const expectedPenalty = penaltyFor(0, shot, 12);
    assert.equal(attrOf(aim, "data-penalty"), expectedPenalty, `${shot} penalty at 12°`);
    const expectedInBand = expectedPenalty === PENALTY_NONE;
    assert.equal(attrOf(aim, "data-in-band"), String(expectedInBand), `${shot} in-band at 12°`);
    assert.equal(
      attrOf(aim, "data-state"),
      expectedInBand ? "in-band" : "out-of-band",
      `${shot} state at 12°`,
    );
    const bandState = findByAttr(root, "data-role", "band-state");
    assert.equal(
      bandState.textContent,
      expectedInBand ? "full damage" : "outside true band",
      `${shot} band-state text at 12°`,
    );
  }
  // Switching S1 -> S2 tightens the clamp from 55 to 50; switching to SS
  // widens the band to the whole clamp so the penalty disappears.
  assert.equal(getAimClamp(0, "S1").max, 55);
  assert.equal(getAimClamp(0, "S2").max, 50);
  assert.equal(penaltyFor(0, "S1", 12), PENALTY_FALSE_ANGLE);
  assert.equal(penaltyFor(0, "S2", 12), PENALTY_FALSE_ANGLE);
  assert.equal(penaltyFor(0, "SS", 12), PENALTY_NONE);
});

test("B80.3 the shot intent the client sends carries the selected shot", () => {
  const widget = createAimWidget({ mobile: 0, shot: "S2", angle: 12, power: 50 });
  const message = widget.fire();
  assert.equal(message.type, "turn:shot");
  assert.equal(message.typeId, 0);
  assert.equal(message.shot, "S2");
  assert.equal(message.angle, 12);
  assert.equal(message.power, 50);
  // The standalone intent builder does the same for each shot.
  for (const shot of ["S1", "S2", "SS"]) {
    const intent = createShotIntent({ mobile: 0, shot, angle: 12, power: 50 });
    assert.equal(intent.shot, shot);
    assert.equal(intent.type, "turn:shot");
  }
});

// ── 3. live match: click each button, server resolves that shot ─────────────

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
      reject(new Error(`b80 browser probe timed out\n${stdout}\n${stderr}`));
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
    `b80 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
  );
  const line = probe.stdout.trim().split("\n").filter(Boolean).pop();
  try {
    return JSON.parse(line);
  } catch {
    assert.fail(`b80 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
  }
}

function assertAim(state, shot, angle, typeId = state.typeId ?? 0) {
  const clamp = getAimClamp(typeId, shot);
  const band = getTrueAngleBand(typeId, shot);
  assert.equal(state.shot, shot, `aim widget data-shot is ${shot}`);
  assert.equal(state.clampMin, clamp.min, `${shot} clamp min`);
  assert.equal(state.clampMax, clamp.max, `${shot} clamp max`);
  assert.equal(state.bandMin, band.min, `${shot} band min`);
  assert.equal(state.bandMax, band.max, `${shot} band max`);
  assert.equal(state.angle, angle, `${shot} aim angle is ${angle}`);
  const penalty = penaltyFor(typeId, shot, angle);
  assert.equal(state.penalty, penalty, `${shot} penalty at ${angle}°`);
  const inBand = penalty === PENALTY_NONE;
  assert.equal(state.inBand, String(inBand), `${shot} in-band at ${angle}°`);
  assert.equal(
    state.bandStateText,
    inBand ? "full damage" : "outside true band",
    `${shot} band-state text at ${angle}°`,
  );
}

function assertButtons(state, selectedShot, typeId = state.typeId ?? 0) {
  assert.deepEqual(
    state.buttons.map((b) => b.shot),
    ["S1", "S2", "SS"],
    "three shot buttons",
  );
  for (const btn of state.buttons) {
    const cost = shotDelayCost(typeId, btn.shot);
    assert.equal(btn.tag, "BUTTON", `${btn.shot} is a button`);
    assert.equal(btn.tabindex, "0", `${btn.shot} is tabbable`);
    assert.equal(btn.cost, String(cost), `${btn.shot} data-cost is the table cost`);
    assert.ok(btn.text.includes(String(cost)), `${btn.shot} shows its cost ${cost}`);
  }
  const active = state.buttons.filter((b) => b.active === "true");
  assert.deepEqual(
    active.map((b) => b.shot),
    [selectedShot],
    `the selected shot ${selectedShot} is the one active button`,
  );
  for (const btn of state.buttons) {
    assert.equal(
      btn.pressed,
      String(btn.shot === selectedShot),
      `${btn.shot} aria-pressed reflects selection`,
    );
  }
}

test("B80.4 a real browser: clicking each shot button in a live match changes the aim widget, its clamp/band, and the shot the server resolves", async () => {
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

    const [s1, s2, ss] = report.steps;

    // Step 1 — S1: at 12° S1 is out of its true band (false-angle). Clicking
    // SS widens the band to 10..50 (no penalty), clicking S2 brings back
    // the 25..40 band (false-angle again); clicking S2 at S1's max 55
    // clamps the angle into S2's 10..50; firing S1 resolves an S1 shot.
    assertAim(s1.aimed_s1_out, "S1", 12);
    assert.equal(s1.aimed_s1_out.penalty, PENALTY_FALSE_ANGLE, "S1 at 12° is a false angle");
    assert.equal(s1.aimed_s1_out.state, "out-of-band");
    assertButtons(s1.aimed_s1_out, "S1");
    assertAim(s1.ss_widens_band, "SS", 12);
    assertButtons(s1.ss_widens_band, "SS");
    assert.equal(s1.ss_widens_band.penalty, PENALTY_NONE, "SS at 12° has no penalty");
    assert.equal(s1.ss_widens_band.inBand, "true");
    assert.equal(s1.ss_widens_band.state, "in-band");
    assertAim(s1.s2_band, "S2", 12);
    assertButtons(s1.s2_band, "S2");
    assert.equal(s1.s2_band.penalty, PENALTY_FALSE_ANGLE, "S2 at 12° is a false angle");
    assertAim(s1.after_s1, "S1", 12);
    assertButtons(s1.after_s1, "S1");
    assert.equal(s1.aimed_s1_max.angle, 55, "S1 aimed to its clamp maximum");
    assertAim(s1.s2_clamps_angle, "S2", 50);
    assertButtons(s1.s2_clamps_angle, "S2");
    assertAim(s1.fired_aim, "S1", 12);
    assertButtons(s1.fired_aim, "S1");
    assert.equal(s1.fired_aim.penalty, PENALTY_FALSE_ANGLE, "S1 at 12° is a false angle");
    assert.equal(s1.fired_aim.state, "out-of-band");
    assert.equal(s1.server_shot.shot, "S1", "the server resolved the S1 shot");
    assert.equal(s1.server_shot.typeId, 0);
    assert.equal(s1.server_shot.angle, 12);
    assert.equal(s1.server_shot.power, s1.fired_aim.power);

    // Step 2 — S2: the clamp is now 10..50 (S2's table clamp) and the band
    // is 25..40; aiming at 12° reports the false-angle penalty from the
    // selected shot's band, and the server resolves S2.
    assertButtons(s2.after_click, "S2");
    assert.equal(s2.after_click.shot, "S2");
    assert.equal(s2.after_click.clampMax, 50, "S2 clamp max is the table's 50");
    assertAim(s2.fired_aim, "S2", 12);
    assert.equal(s2.fired_aim.penalty, PENALTY_FALSE_ANGLE, "S2 at 12° is a false angle");
    assert.equal(s2.fired_aim.state, "out-of-band");
    assert.equal(s2.server_shot.shot, "S2", "the server resolved the S2 shot");
    assert.equal(s2.server_shot.typeId, 0);
    assert.equal(s2.server_shot.angle, 12);
    assert.equal(s2.server_shot.power, s2.fired_aim.power);

    // Step 3 — SS: the band widens to the whole clamp (10..50), so 12° is
    // in-band with no false-angle penalty; the server resolves SS.
    assertButtons(ss.after_click, "SS");
    assertAim(ss.fired_aim, "SS", 12);
    assert.equal(ss.fired_aim.bandMin, 10, "SS band min is the table's 10");
    assert.equal(ss.fired_aim.bandMax, 50, "SS band max is the table's 50");
    assert.equal(ss.fired_aim.penalty, PENALTY_NONE, "SS at 12° has no penalty");
    assert.equal(ss.fired_aim.inBand, "true");
    assert.equal(ss.fired_aim.state, "in-band");
    assert.equal(ss.server_shot.shot, "SS", "the server resolved the SS shot");
    assert.equal(ss.server_shot.typeId, 0);
    assert.equal(ss.server_shot.angle, 12);
    assert.equal(ss.server_shot.power, ss.fired_aim.power);

    // Criterion 6 — keyboard: focus a shot button and press Enter / Space.
    assert.equal(report.keyboard.focus_s2.tag, "BUTTON", "the S2 button takes focus");
    assert.equal(report.keyboard.focus_s2.shot, "S2");
    assertAim(report.keyboard.after_enter_s2, "S2", report.keyboard.after_enter_s2.angle);
    assertButtons(report.keyboard.after_enter_s2, "S2");
    assertAim(report.keyboard.after_space_ss, "SS", report.keyboard.after_space_ss.angle);
    assertButtons(report.keyboard.after_space_ss, "SS");
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});
