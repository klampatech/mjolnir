// tests/b56-browser.test.mjs — B56: the shop, results and settings in a real browser.
//
// Criterion 1/4/6 name screenshots and positions: this runs the three
// screens in headless Chromium (tests/browser/b56_probe.py), takes a real
// 1280 × 720 screenshot of each, and asserts the computed type, colours and
// bounding boxes. The probe FAILS (non-zero) when Chromium cannot launch.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b56_probe.py");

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
      reject(new Error(`b56 browser probe timed out\n${stdout}\n${stderr}`));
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

function near(actual, expected, label, tolerance = 2) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected} ±${tolerance}, got ${actual}`,
  );
}

function boxNear(rect, x, y, w, h, label, tolerance = 2) {
  assert.ok(rect, `${label} exists`);
  near(rect.x, x, `${label}.x`, tolerance);
  near(rect.y, y, `${label}.y`, tolerance);
  near(rect.w, w, `${label}.w`, tolerance);
  near(rect.h, h, `${label}.h`, tolerance);
}

test("B56 real browser: shop, results and settings render the design with real fonts, colours, boxes and the Reduce-motion mechanism, zero errors", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url, "/tmp"], 60000);
    assert.equal(
      probe.status,
      0,
      `b56 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());

    assert.deepEqual(report.events.console_errors, [], "zero console errors");
    assert.deepEqual(report.events.page_errors, [], "zero page errors");
    assert.deepEqual(report.events.bad_responses, [], "no failed asset requests");

    // ── avatar shop ───────────────────────────────────────────────────────
    const store = report.screens.store;
    assert.equal(store.screen, "store");
    assert.equal(store.backgroundIcon, "hat");
    assert.equal(store.backgroundModeIcon, "hat");
    boxNear(store.titleBar.rect, 24, 18, 1232, 64, "shop title bar");
    assert.match(store.titleBar.text, /Avatar shop/);
    assert.match(store.titleBar.text, /4210 gold, 30 pearls/);
    boxNear(store.previewPanel, 24, 96, 384, 604, "preview panel");
    boxNear(store.preview.rect, 44, 150, 344, 450, "preview scene");
    boxNear(store.backButton.rect, 44, 630, 344, 50, "Back to lobby");
    assert.equal(store.backButton.text, "Back to lobby");
    assert.equal(store.backButton.style.backgroundColor, "rgb(247, 187, 61)");
    const tabPositions = [[424, 96], [592, 96], [760, 96], [928, 96], [1096, 96]];
    assert.deepEqual(store.tabs.map((t) => t.text), ["Head", "Body", "Eyes", "Flag", "Pets"]);
    store.tabs.forEach((tab, i) => {
      boxNear(tab.rect, tabPositions[i][0], tabPositions[i][1], 156, 48, `tab ${i}`);
    });
    assert.equal(store.cards.length, 6);
    const cardPositions = [
      [424, 160], [706, 160], [988, 160],
      [424, 396], [706, 396], [988, 396],
    ];
    store.cards.forEach((card, i) => {
      boxNear(card.rect, cardPositions[i][0], cardPositions[i][1], 270, 220, `card ${i}`);
      assert.ok(card.text.includes(["Dawn Ridge", "Tidal Pines", "Ember Pass", "Basalt Dusk", "Sunlit Ash", "Cold Current"][i]));
      assert.ok(/\d+ gold/.test(card.text), `card ${i} price`);
      assert.ok(/\+|-/.test(card.text), `card ${i} stat`);
      assert.equal(card.buy.text, "Buy");
      assert.equal(card.buy.style.backgroundColor, "rgb(247, 187, 61)");
      assert.equal(card.buy.style.color, "rgb(28, 13, 16)");
    });
    // Try-on updated the preview; Buy opened the confirmation first.
    assert.equal(store.previewBefore.triedOn, "");
    assert.equal(store.previewAfterTryOn.triedOn, "dawn-ridge");
    assert.match(store.previewAfterTryOn.itemText, /Dawn Ridge/);
    assert.equal(store.confirmAfterBuy.visible, "true");
    assert.equal(store.confirmAfterBuy.pending, "dawn-ridge");
    assert.match(store.confirmAfterBuy.text, /Dawn Ridge/);
    assert.ok(store.screenshot_bytes > 10000, "shop screenshot rendered");
    assert.ok(store.scrollWidth <= store.innerWidth, "shop does not scroll horizontally");

    // ── results ───────────────────────────────────────────────────────────
    const results = report.screens.results;
    assert.equal(results.screen, "results");
    assert.equal(results.backgroundIcon, "trophy");
    assert.equal(results.backgroundModeIcon, "trophy");
    boxNear(results.resultsPanel.rect, 240, 70, 800, 580, "results panel");
    assert.equal(results.resultsPanel.style.borderTopWidth, "3px");
    assert.equal(results.resultsPanel.style.borderTopColor, "rgb(238, 122, 42)");
    assert.match(results.headline.text, /Kiko/);
    assert.match(results.headline.text, /wins/);
    assert.match(results.headline.style.fontFamily, /Rowdies/);
    assert.equal(results.headline.style.fontSize, "48px");
    assert.equal(results.headline.style.fontWeight, "700");
    assert.equal(results.headline.style.color, "rgb(247, 187, 61)");
    assert.equal(results.resultRows.length, 5);
    assert.deepEqual(
      results.resultRows.map((r) => [r.player, r.score]),
      [["Kiko", "1240"], ["Mako", "980"], ["Tiki", "610"], ["PalmReader", "720"], ["Barnacle", "540"]],
    );
    assert.equal(results.resultButtons.again.text, "Play again");
    assert.equal(results.resultButtons.again.style.backgroundColor, "rgb(196, 22, 28)");
    boxNear(results.resultButtons.again.rect, 280, 560, 350, 60, "Play again");
    assert.equal(results.resultButtons.back.text, "Return to lobby");
    assert.equal(results.resultButtons.back.style.backgroundColor, "rgb(247, 187, 61)");
    boxNear(results.resultButtons.back.rect, 650, 560, 350, 60, "Return to lobby");
    assert.ok(results.screenshot_bytes > 10000, "results screenshot rendered");
    assert.ok(results.scrollWidth <= results.innerWidth, "results does not scroll horizontally");

    // ── settings ──────────────────────────────────────────────────────────
    const settings = report.screens.settings;
    assert.equal(settings.screen, "settings");
    assert.equal(settings.backgroundIcon, "gear");
    assert.equal(settings.backgroundModeIcon, "gear");
    boxNear(settings.titleBar.rect, 24, 18, 1232, 64, "settings title bar");
    assert.match(settings.titleBar.text, /Settings/);
    boxNear(settings.settingsPanels.sound, 24, 96, 400, 510, "Sound panel");
    boxNear(settings.settingsPanels.display, 440, 96, 400, 510, "Display panel");
    boxNear(settings.settingsPanels.controls, 856, 96, 400, 510, "Controls panel");
    assert.equal(settings.sliders.length, 3);
    assert.equal(settings.checkboxes.length, 4);
    assert.equal(settings.controlRows.length, 14, "B116: the fourteen advertised bindings");
    assert.ok(
      settings.controlRows.some(
        (r) => r.action === "angleUp" && r.text.includes("Angle up") && r.key === "ArrowUp",
      ),
    );
    assert.ok(
      settings.controlRows.some(
        (r) => r.action === "fire" && r.text.includes("Fire") && r.key === "Space" && r.inputs.includes("Space"),
      ),
    );
    assert.ok(
      settings.controlRows.some(
        (r) => r.action === "moveLeft" && r.text.includes("Face / move left") && r.key === "ArrowLeft",
      ),
    );
    assert.ok(
      settings.controlRows.some(
        (r) => r.action === "item1" && r.text.includes("Item slot 1") && r.key === "F1",
      ),
    );
    assert.ok(
      settings.controlRows.some(
        (r) => r.action === "pause" && r.text.includes("Option menu / pause") && r.key === "Escape",
      ),
    );
    assert.equal(settings.saveButton.text, "Save changes");
    assert.equal(settings.saveButton.style.backgroundColor, "rgb(196, 22, 28)");
    boxNear(settings.saveButton.rect, 856, 630, 400, 60, "Save changes");
    assert.equal(settings.settingsBack.text, "Back");
    assert.equal(settings.settingsBack.style.backgroundColor, "rgb(247, 187, 61)");
    boxNear(settings.settingsBack.rect, 24, 630, 260, 60, "Back");
    // The Reduce motion checkbox used B54's mechanism and stopped the loop.
    assert.equal(settings.reduceMotionAttr, "true");
    assert.equal(settings.gradientAnimation, "none");
    assert.ok(settings.screenshot_bytes > 10000, "settings screenshot rendered");
    assert.ok(settings.scrollWidth <= settings.innerWidth, "settings does not scroll horizontally");

    // ── layout at 1920 × 1080 ─────────────────────────────────────────────
    for (const [id, layout] of Object.entries(report.layout)) {
      assert.ok(layout.scrollWidth <= layout.innerWidth, `${id} 1920: no horizontal scroll`);
      assert.ok(layout.x >= 0 && layout.y >= 0, `${id} 1920: inside viewport origin`);
      assert.ok(layout.x + layout.w <= layout.innerWidth + 1, `${id} 1920: inside viewport width`);
      assert.equal(layout.overflowX, "hidden", `${id} 1920: overflow-x hidden`);
    }
  } finally {
    await stopStaticServer(staticServer);
    await stopGameServer(gameServer);
  }
});
