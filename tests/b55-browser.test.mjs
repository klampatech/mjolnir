// tests/b55-browser.test.mjs — B55: the out-of-match screens in a real browser.
//
// Criterion 1/4/6 name screenshots and pixel positions: this runs the four
// screens in headless Chromium (tests/browser/b55_probe.py), takes a real
// screenshot of each at 1280 × 720, and asserts the computed type, colours
// and bounding boxes against the design's boxes. The probe FAILS (non-zero)
// when Chromium cannot launch; it never skips.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b55_probe.py");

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
      reject(new Error(`b55 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B55 real browser: the four screens render the design with real fonts, colours, backgrounds and boxes, zero errors", async () => {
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
      `b55 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());

    assert.deepEqual(report.events.console_errors, [], "zero console errors");
    assert.deepEqual(report.events.page_errors, [], "zero page errors");
    assert.deepEqual(report.events.bad_responses, [], "no failed asset requests");

    // ── title / log-in ────────────────────────────────────────────────────
    const title = report.screens.title;
    assert.equal(title.screen, "title");
    assert.equal(title.backgroundIcon, "hammer");
    assert.equal(title.backgroundFamily, "menuBackground");
    assert.equal(title.backgroundModeIcon, "hammer");
    assert.match(title.backgroundGradient, /linear-gradient\(160deg/);
    assert.ok(title.wordmark, "wordmark rendered");
    assert.equal(title.wordmark.text, "Mjolnir");
    assert.match(title.wordmark.style.fontFamily, /Rowdies/);
    assert.equal(title.wordmark.style.fontSize, "110px");
    assert.equal(title.wordmark.style.fontWeight, "700");
    assert.ok(title.loginPanel, "login panel rendered");
    boxNear(title.loginPanel.rect, 455, 230, 380, 310, "login panel");
    assert.match(title.loginPanel.style.clipPath, /polygon/);
    assert.equal(title.loginPanel.style.borderTopWidth, "3px");
    assert.equal(title.loginPanel.style.borderTopColor, "rgb(238, 122, 42)");
    assert.equal(title.loginPanel.inputs, 2);
    assert.equal(title.loginButton.text, "Log in");
    assert.equal(title.loginButton.style.backgroundColor, "rgb(196, 22, 28)");
    assert.equal(title.loginButton.style.color, "rgb(255, 230, 196)");
    assert.equal(title.createButton.text, "Create account");
    assert.equal(title.createButton.style.backgroundColor, "rgb(247, 187, 61)");
    assert.equal(title.createButton.style.color, "rgb(28, 13, 16)");
    assert.deepEqual(title.silhouettes.map((s) => s.key), ["left", "right"]);
    for (const s of title.silhouettes) {
      // B89: hard drop shadow in the pack's first theme shadow colour,
      // offset up-and-right; the hull rides fill.near; one accent: the
      // character's own signature colour.
      assert.equal(s.shadowTransform, "translate(2.5,-2.5)");
      assert.equal(s.shadowFill, "#ffd978");
      assert.equal(s.hullFill, "#140806");
      assert.equal(s.accentFills.length, 1, "one accent: the character's own");
      assert.ok(s.rect.w > 100, "silhouette visible");
    }
    assert.ok(title.screenshot_bytes > 10000, "title screenshot rendered");
    assert.ok(title.scrollWidth <= title.innerWidth, "title does not scroll horizontally");

    // ── server select ─────────────────────────────────────────────────────
    const select = report.screens.serverSelect;
    assert.equal(select.screen, "serverSelect");
    assert.equal(select.backgroundModeIcon, "globe");
    boxNear(select.titleBar.rect, 24, 18, 1232, 64, "server title bar");
    assert.equal(select.serverCards.length, 6);
    const serverPositions = [
      [190, 130], [650, 130], [190, 300], [650, 300], [190, 470], [650, 470],
    ];
    select.serverCards.forEach((card, i) => {
      boxNear(card.rect, serverPositions[i][0], serverPositions[i][1], 440, 150, `server ${i}`);
    });
    assert.equal(select.serverCards[0].percent, "42% full");
    assert.equal(select.serverCards[0].fillWidth, "42%");
    assert.equal(select.serverCards[3].full, "true");
    assert.equal(select.serverCards[3].joinDisabled, true);
    assert.equal(select.serverCards[0].joinDisabled, false);
    assert.ok(select.screenshot_bytes > 10000, "server select screenshot rendered");
    assert.ok(select.scrollWidth <= select.innerWidth, "server select does not scroll horizontally");

    // ── lobby ─────────────────────────────────────────────────────────────
    const lobby = report.screens.roomList;
    assert.equal(lobby.screen, "roomList");
    assert.equal(lobby.backgroundModeIcon, "chat");
    boxNear(lobby.titleBar.rect, 24, 18, 1232, 64, "lobby title bar");
    assert.equal(lobby.roomCards.length, 6);
    const roomPositions = [
      [24, 96], [444, 96], [24, 218], [444, 218], [24, 340], [444, 340],
    ];
    lobby.roomCards.forEach((card, i) => {
      boxNear(card.rect, roomPositions[i][0], roomPositions[i][1], 406, 110, `room ${i}`);
    });
    assert.equal(lobby.roomCards[1].locked, "true");
    boxNear(lobby.friendsPanel.rect, 876, 96, 380, 354, "friends panel");
    assert.match(lobby.friendsPanel.text, /Friends online/);
    assert.match(lobby.friendsPanel.text, /In lobby/);
    boxNear(lobby.chatPanel.rect, 24, 470, 826, 230, "lobby chat");
    assert.match(lobby.chatPanel.text, /Lobby chat/);
    boxNear(lobby.actionBoxes.create, 876, 462, 184, 56, "Create room");
    boxNear(lobby.actionBoxes["quick-join"], 1072, 462, 184, 56, "Quick join");
    boxNear(lobby.actionBoxes["avatar-shop"], 876, 530, 184, 56, "Avatar shop");
    boxNear(lobby.actionBoxes.settings, 1072, 530, 184, 56, "Settings");
    boxNear(lobby.actionBoxes.exit, 876, 592, 380, 40, "Exit");
    boxNear(lobby.actionBoxes.prev, 876, 640, 90, 44, "Prev");
    boxNear(lobby.actionBoxes.next, 1166, 640, 90, 44, "Next");
    assert.ok(lobby.screenshot_bytes > 10000, "lobby screenshot rendered");
    assert.ok(lobby.scrollWidth <= lobby.innerWidth, "lobby does not scroll horizontally");

    // ── ready room ────────────────────────────────────────────────────────
    const ready = report.screens.readyRoom;
    assert.equal(ready.screen, "readyRoom");
    assert.equal(ready.backgroundModeIcon, "flag");
    boxNear(ready.titleBar.rect, 24, 18, 1232, 64, "ready title bar");
    assert.equal(ready.slots.length, 8, "eight slots");
    const slotPositions = [
      [24, 96], [236, 96], [448, 96], [660, 96],
      [24, 292], [236, 292], [448, 292], [660, 292],
    ];
    ready.slots.forEach((slot, i) => {
      boxNear(slot.rect, slotPositions[i][0], slotPositions[i][1], 200, 184, `slot ${i}`);
    });
    assert.equal(ready.slots[0].plate.bg, "rgb(143, 29, 26)");
    assert.equal(ready.slots[2].plate.bg, "rgb(69, 62, 112)");
    assert.match(ready.slots[0].text, /Kiko/);
    assert.match(ready.slots[0].text, /Ready/);
    boxNear(ready.stagePanel.rect, 876, 96, 380, 200, "stage panel");
    assert.match(ready.stagePanel.text, /Stage: Serenity/);
    boxNear(ready.mobilePanel.rect, 876, 308, 380, 200, "mobile panel");
    assert.match(ready.mobilePanel.text, /Your mobile/);
    boxNear(ready.turnPanel.rect, 636, 494, 224, 206, "turn-time panel");
    assert.match(ready.turnPanel.text, /20 seconds/);
    boxNear(ready.itemsPanel.rect, 24, 586, 600, 114, "items strip");
    assert.match(ready.itemsPanel.text, /Items, 6 slots/);
    const readyChat = report.screens.readyRoom.chatPanel;
    // The chat panel is the one at (24, 494) 600 × 206 in this screen.
    if (readyChat) boxNear(readyChat.rect, 24, 494, 600, 206, "ready chat");
    assert.ok(ready.readyButton, "commit Ready rendered");
    boxNear(ready.readyButton.rect, 876, 520, 380, 70, "Ready button");
    assert.equal(ready.readyButton.style.backgroundColor, "rgb(196, 22, 28)");
    assert.equal(ready.leaveButton.text, "Leave room");
    boxNear(ready.leaveButton.rect, 876, 642, 380, 56, "Leave room");
    assert.ok(ready.screenshot_bytes > 10000, "ready room screenshot rendered");
    assert.ok(ready.scrollWidth <= ready.innerWidth, "ready room does not scroll horizontally");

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
