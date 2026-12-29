// tests/b59-title-menu.test.mjs — B59: the title menu fits its panel.
//
// Criterion 1 names a real pointer click at 1280 × 720 and criterion 2 names
// the committed title screenshot: this runs the real booted client in
// headless Chromium (tests/browser/b59_probe.py), measures the title-menu
// panel and the six items, hit-tests each centre with elementFromPoint, and
// clicks every item with a real pointer. The probe FAILS (non-zero, no JSON)
// when Chromium cannot launch; it never skips.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { createTitleScreen, TITLE_MENU } from "../client/ui/title.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const PROBE = join(REPO, "tests", "browser", "b59_probe.py");
const SHOT = join(REPO, "docs", "playtest", "title.png");
const VERDICTS = join(REPO, "docs", "playtest", "screenshot-verdicts.md");
const LABELS = ["Play", "Store", "Settings", "Help", "Credits", "Exit"];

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
      reject(new Error(`b59 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B59.1 real browser: all six title menu items fit inside the panel and a real pointer click reaches each one", async () => {
  const server = await startGameServer();
  const dir = mkdtempSync(join(tmpdir(), "b59-title-"));
  const shot = join(dir, "title.png");
  try {
    const port = server.address().port;
    const url = `http://127.0.0.1:${port}/`;
    const probe = await runProbe([PROBE, url, shot], 60000);
    assert.equal(
      probe.status,
      0,
      `b59 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());

    assert.deepEqual(report.events.console_errors, [], "zero console errors");
    assert.deepEqual(report.events.page_errors, [], "zero page errors");
    assert.deepEqual(report.events.bad_responses, [], "no failed asset requests");

    const m = report.measure;
    assert.equal(m.missing, false, "title menu panel and screen rendered");
    assert.ok(Math.abs(m.panel.w - 780) <= 2, `panel width 780 ±2, got ${m.panel.w}`);
    assert.ok(Math.abs(m.panel.h - 84) <= 2, `panel height 84 ±2, got ${m.panel.h}`);
    assert.ok(m.panel.x >= -0.5 && m.panel.y >= -0.5, "panel inside viewport origin");
    assert.ok(m.panel.x + m.panel.w <= 1280.5, "panel inside viewport width");
    assert.ok(m.panel.y + m.panel.h <= 720.5, "panel inside viewport height");
    assert.ok(m.nav, "nav inside the menu panel");
    assert.ok(m.nav.x >= m.panel.x - 0.5 && m.nav.x + m.nav.w <= m.panel.x + m.panel.w + 0.5,
      "nav inside the panel horizontally");
    assert.ok(m.nav.y >= m.panel.y - 0.5 && m.nav.y + m.nav.h <= m.panel.y + m.panel.h + 0.5,
      "nav inside the panel vertically");

    assert.deepEqual(m.items.map((i) => i.item), TITLE_MENU, "all six title menu items rendered");
    m.items.forEach((item, i) => {
      assert.equal(item.missing, undefined, `${item.item} exists`);
      assert.equal(item.text, LABELS[i], `${item.item} label`);
      assert.ok(item.rect.w > 20 && item.rect.h > 20, `${item.item} has a real box`);
      assert.equal(item.insidePanel, true, `${item.item} is fully inside the menu panel`);
      assert.equal(item.insideViewport, true, `${item.item} is fully inside 1280×720`);
      assert.equal(item.hitItem, item.item, `elementFromPoint at ${item.item}'s centre is ${item.item}`);
    });
    for (let i = 0; i < m.items.length; i += 1) {
      for (let j = i + 1; j < m.items.length; j += 1) {
        const a = m.items[i].rect;
        const b = m.items[j].rect;
        const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        assert.equal(overlap, false, `${m.items[i].item} and ${m.items[j].item} do not overlap`);
      }
    }

    assert.ok(report.screenshot.bytes > 10000, "fresh 1280×720 title screenshot rendered");
    assert.deepEqual(pngSize(shot), { width: 1280, height: 720 }, "screenshot is 1280×720");

    const clicks = new Map(report.clicks.map((c) => [c.item, c]));
    for (const item of TITLE_MENU) {
      const c = clicks.get(item);
      assert.ok(c && !c.missing, `${item} menu item exists to click`);
      assert.equal(c.clicked, 1, `a real pointer click at ${item}'s centre was delivered to ${item}`);
    }
    assert.equal(clicks.get("store").screen, "store", "Store opens from the title");
    assert.equal(clicks.get("settings").screen, "settings", "Settings opens from the title");
    assert.equal(clicks.get("help").screen, "help", "Help opens from the title");
    assert.notEqual(clicks.get("play").screen, "title", "Play leaves the title");
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await stopGameServer(server);
  }
});

test("B59.2 title activates every menu item including Credits (panel re-render is B61)", () => {
  const events = [];
  const screen = createTitleScreen({
    language: "en",
    onPlay: () => events.push("play"),
    onStore: () => events.push("store"),
    onSettings: () => events.push("settings"),
    onHelp: () => events.push("help"),
    onCredits: () => events.push("credits"),
    onExit: () => events.push("exit"),
  });
  for (const item of TITLE_MENU) {
    assert.equal(screen.activate(item), true, `activate(${item}) is handled`);
  }
  assert.deepEqual(events, ["play", "store", "settings", "help", "credits", "exit"]);
  assert.equal(screen.isCreditsOpen(), true, "Credits activation enters the credits state");
});

test("B59.3 the committed title screenshot is the fixed 1280×720 frame and its verdict is YES", () => {
  assert.ok(existsSync(SHOT), "docs/playtest/title.png exists");
  assert.ok(statSync(SHOT).size > 10000, "docs/playtest/title.png is a real screenshot");
  assert.deepEqual(pngSize(SHOT), { width: 1280, height: 720 }, "committed screenshot is 1280×720");
  const verdicts = readFileSync(VERDICTS, "utf8");
  assert.match(verdicts, /^\s*-\s*title\.png:\s*YES\b/m, "the examined title verdict is YES");
});
