// tests/b67-battle-hud.test.mjs — B67: the battle HUD's panels do not collide.
//
// Criteria 1-6 name a real headless browser and a screenshot: this runs the
// LIVE battle in headless Chromium (tests/browser/b67_probe.py) at 1280×720,
// computes every HUD text rect in every panel, asserts the pairwise overlap
// list is empty, every rect is inside its own panel and hit-tests to its own
// text (nothing under another element), and checks the power panel, wind
// panel and chat line. The probe FAILS (non-zero, no JSON) when Chromium
// cannot launch; it never skips.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { createHud } from "../client/ui/hud.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b67_probe.py");
const SHOT = join(REPO, "docs", "playtest", "battle.png");
const VERDICTS = join(REPO, "docs", "playtest", "screenshot-verdicts.md");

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
      reject(new Error(`b67 browser probe timed out\n${stdout}\n${stderr}`));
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

function pngSize(path) {
  const buf = readFileSync(path);
  assert.ok(buf.length > 24, "PNG has a header");
  assert.equal(buf.toString("ascii", 1, 4), "PNG", "file is a PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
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

function findByAttr(root, name, value) {
  return allNodes(root).find((n) => n.attributes?.[name] === value);
}

test("B67.1 real browser: no HUD text overlaps, every text is inside its panel, and the power/wind/chat panels read", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  const dir = mkdtempSync(join(tmpdir(), "b67-hud-"));
  const shot = join(dir, "battle.png");
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url, shot], 60000);
    assert.equal(
      probe.status,
      0,
      `b67 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());

    assert.deepEqual(report.events.console_errors, [], "zero console errors");
    assert.deepEqual(report.events.page_errors, [], "zero page errors");
    assert.deepEqual(report.events.bad_responses, [], "no failed asset requests");
    assert.deepEqual(report.events.failed_requests, [], "no failed requests");

    // Criterion 1: no two pieces of text in the HUD overlap.
    assert.ok(report.texts.length >= 30, `the HUD rendered its text (${report.texts.length} rects)`);
    assert.deepEqual(
      report.overlaps,
      [],
      `the pairwise HUD text overlap list is empty (${JSON.stringify(report.overlaps)})`,
    );

    // Criterion 2: every text rect is inside its own panel and hit-tests to
    // its own text — nothing clipped and nothing under another element.
    assert.deepEqual(report.outside, [], "every HUD text rect is inside its own panel");
    assert.deepEqual(
      report.hitFailures,
      [],
      `every HUD text centre hit-tests to its own text (${JSON.stringify(report.hitFailures)})`,
    );

    // Criterion 6: the HUD's panels still sit on B57's design boxes.
    const box = (name, x, y, w, h) => {
      const panel = report.panels[name];
      assert.ok(panel, `${name} panel rendered`);
      const near = (actual, expected, label) =>
        assert.ok(Math.abs(actual - expected) <= 2, `${name} ${label}: ${actual} vs ${expected}`);
      near(panel.x - report.canvas.x, x, "x");
      near(panel.y - report.canvas.y, y, "y");
      near(panel.w, w, "w");
      near(panel.h, h, "h");
    };
    box("moon", 24, 16, 220, 90);
    box("wind", 540, 16, 200, 90);
    box("timer", 1100, 16, 156, 90);
    box("turn-order", 24, 536, 250, 166);
    // B77: the angle gauge is 344px wide and the power panel moved to 640.
    box("angle-gauge", 286, 536, 344, 166);
    box("power", 640, 536, 610, 166);

    // Criterion 3: the power panel reads, in the design's order.
    const power = report.power;
    for (const key of [
      "powerLabel",
      "itemsLabel",
      "powerTrack",
      "powerScale",
      "shotTypes",
      "itemButtons",
      "skip",
      "fire",
    ]) {
      assert.ok(power.controls[key], `power panel ${key} exists`);
      assert.equal(power.controls[key].inside, true, `power panel ${key} is inside the panel`);
    }
    assert.equal(power.controls.powerLabel.text, "Power", "Power heading");
    assert.equal(power.controls.itemsLabel.text, "Items", "Items heading");
    // B76: the power readout is just the number (the heading carries the label).
    assert.ok(
      report.texts.some((t) => t.panel === "power" && /^\d+$/.test(t.text)),
      "the power readout (just the number) is in the power panel",
    );
    // B115: the original's bar — three section marks at 25/50/75 and the
    // last-power slit (the initial power, 60).
    assert.equal(power.sections, 3, "the bar carries the original's three section marks");
    assert.equal(power.powerSlit, "60", "the slit marks the last power");
    assert.deepEqual(
      power.scaleLabels.map((s) => s.text),
      ["0", "25", "50", "75", "100"],
      "the scale labels are the game's own range (B136)",
    );
    for (let i = 1; i < power.scaleLabels.length; i += 1) {
      assert.ok(
        power.scaleLabels[i - 1].rect.right <= power.scaleLabels[i].rect.x + 0.5,
        `scale label ${power.scaleLabels[i].text} is clear of the previous one`,
      );
    }
    assert.deepEqual(power.scaleSeparators, ["·", "·", "·", "·"], "four scale separators between the labels");
    assert.deepEqual(
      power.shotButtons.map((b) => b.text),
      ["1 · 250", "2 · 400", "SS · 800"],
      "the shot buttons show their label and delay cost",
    );
    assert.ok(power.shotButtons.every((b) => b.inside), "shot buttons inside the panel");
    assert.ok(power.itemButtons.length >= 1, "the live item buttons render");
    assert.ok(power.itemButtons.every((b) => b.inside), "item buttons inside the panel");
    // B136: Skip is an icon — its accessible name rides on aria-label.
    assert.equal(power.controls.skip.text, "", "Skip prints no words");
    // B136: Fire is an icon — its accessible name rides on aria-label.
    assert.equal(power.controls.fire.text, "", "Fire prints no words");

    // Visual order: Items heading, Power heading, bar, scale, buttons.
    assert.ok(
      power.controls.itemsLabel.rect.y < power.controls.powerLabel.rect.y,
      "Items heading sits above the Power heading",
    );
    assert.ok(
      power.controls.powerLabel.rect.bottom <= power.controls.powerTrack.rect.y + 0.5,
      "Power heading sits above the bar",
    );
    assert.ok(
      power.controls.powerTrack.rect.bottom <= power.controls.powerScale.rect.y + 0.5,
      "the bar sits above the scale",
    );
    assert.ok(
      power.controls.powerScale.rect.bottom <= power.controls.shotTypes.rect.y + 0.5,
      "the scale sits above the buttons",
    );
    assert.ok(
      power.controls.shotTypes.rect.right <= power.controls.itemButtons.rect.x + 0.5,
      "shot buttons come before the item buttons",
    );
    assert.ok(
      power.controls.itemButtons.rect.right <= power.controls.skip.rect.x + 0.5,
      "item buttons come before Skip",
    );
    assert.ok(
      power.controls.skip.rect.right <= power.controls.fire.rect.x + 0.5,
      "Skip comes before Fire",
    );

    // Criterion 4: the wind panel reads and the dial stays off the text.
    // B76: the wind heading is just "Wind" (the bar carries the signed force).
    const wind = report.wind;
    assert.equal(wind.heading, "Wind", "Wind heading");
    assert.equal(wind.phrase, "Blowing east", "Blowing east");
    assert.equal(wind.direction, "right", "direction right");
    assert.ok(wind.bar, "the force bar is rendered");
    assert.equal(wind.bar.value, "5", "the force bar reads the server's force");
    assert.equal(wind.bar.inside, true, "the force bar is inside the wind panel");
    assert.ok(
      report.texts.some((t) => t.panel === "wind" && t.text === "+5"),
      "the force bar shows its signed value +5",
    );
    assert.ok(wind.dial, "the wind dial is rendered");
    assert.equal(wind.dial.inside, true, "the wind dial is inside the wind panel");
    assert.deepEqual(wind.dial.overlapsText, [], "the dial does not sit on any wind text");

    // Criterion 5: the chat line is never a lone dash in an empty box.
    assert.ok(report.chat.rect, "the chat line panel exists");
    assert.ok(report.chat.text && report.chat.text.length >= 3, "the chat line has legible text");
    assert.notEqual(report.chat.text, "—", "the chat line is never a lone dash");
    assert.ok(
      report.chat.text === "No chat yet" || /^[^:]+: .+/.test(report.chat.text),
      `the chat line shows the server's last line or the legible placeholder (got ${JSON.stringify(report.chat.text)})`,
    );

    // Criterion 6: a real screenshot of the live battle.
    assert.ok(report.screenshot_bytes > 10000, "a real 1280×720 battle frame was captured");
    assert.deepEqual(pngSize(shot), { width: 1280, height: 720 }, "screenshot is 1280×720");
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});

test("B67.2 the committed live-battle screenshot is the fixed 1280×720 frame and its verdict is YES", () => {
  assert.ok(existsSync(SHOT), "docs/playtest/battle.png exists");
  assert.ok(statSync(SHOT).size > 10000, "docs/playtest/battle.png is a real screenshot");
  assert.deepEqual(pngSize(SHOT), { width: 1280, height: 720 }, "committed screenshot is 1280×720");
  const verdicts = readFileSync(VERDICTS, "utf8");
  assert.match(verdicts, /^\s*-\s*battle\.png:\s*YES\b/m, "the examined battle verdict is YES");
});

test("B67.3 the HUD renders the legible chat placeholder and the exact power scale in the DOM", () => {
  const doc = makeFakeDocument();
  const root = createHud({ mobile: 5, shot: "S1", angle: 50, power: 60 }).render(doc);
  const chatLine = findByAttr(root, "data-panel", "chat-line");
  assert.equal(chatLine.textContent, "No chat yet", "empty chat shows the legible placeholder");

  const withChat = createHud({
    mobile: 5,
    shot: "S1",
    angle: 50,
    power: 60,
    chat: [{ from: "Kiko", text: "gl hf" }],
  }).render(makeFakeDocument());
  assert.equal(
    findByAttr(withChat, "data-panel", "chat-line").textContent,
    "Kiko: gl hf",
    "the server's last line is shown",
  );

  const scale = findByAttr(root, "data-role", "power-scale");
  assert.equal(
    scale.children.map((c) => c.textContent).join(" "),
    "0 · 25 · 50 · 75 · 100",
    "the scale text (B136: the game's own range)",
  );
  assert.equal(
    allNodes(scale).filter((n) => n.attributes?.["data-role"] === "power-scale-label").length,
    5,
    "five scale labels",
  );
});
