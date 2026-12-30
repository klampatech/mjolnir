// tests/b43-browser-turn.test.mjs — B43: the whole path, in a real browser.
//
// Criterion 6: opens the page in headless Chromium, mounts the HUD, aims
// through the mounted widget's pointer path, fires through the widget's own
// Fire control, and asserts the canvas changed — against the real static
// server and the real game server. The probe is Python Playwright with
// p.chromium.launch(); if the browser cannot launch the probe exits non-zero
// and this test FAILS (never skips). B43.5 demonstrates that failure with a
// deliberately broken browser path.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { createTerrain } from "../shared/terrain.js";
import { mobiles } from "../shared/data.js";
import { signedWindForce, windDirection } from "../client/ui/hud.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b43_probe.py");

const mobileByTypeId = Object.fromEntries(mobiles.map((m) => [m.typeId, m]));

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

/** Run the Playwright probe asynchronously so the in-process server keeps
 * accepting WebSocket upgrades while the browser plays. */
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
      resolve({ status, stdout, stderr });
    });
  });
}

function parseReport(stdout) {
  const line = stdout.trim().split("\n").filter(Boolean).pop();
  return JSON.parse(line);
}

test("B43: a human can take a turn in headless Chromium (title, HUD on the frame, aim, fire, canvas changed)", async (t) => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 45000);
    assert.equal(
      probe.status,
      0,
      `browser turn probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    let report;
    try {
      report = parseReport(probe.stdout);
    } catch {
      assert.fail(`probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
    }

    await t.test("B43.1 the title screen is mounted as a real rendered composition (2026-12-29 log-in design) — screenshot evidence", () => {
      const dom = report.title.dom;
      assert.equal(dom.screen, "title");
      assert.equal(dom.thesis, "silhouettes-under-deep-sky");
      assert.equal(dom.backgroundIcon, "hammer");
      assert.equal(dom.backgroundFamily, "menuBackground");
      assert.equal(dom.backgroundModeIcon, "hammer");
      assert.ok(dom.wordmark, "the wordmark rendered");
      assert.equal(dom.wordmark.text, "Mjolnir");
      assert.match(dom.wordmark.fontFamily, /Rowdies/);
      assert.equal(dom.wordmark.fontSize, "110px");
      assert.equal(dom.wordmark.fontWeight, "700");
      assert.ok(dom.loginPanel, "the log-in panel rendered");
      assert.match(dom.loginPanel.clipPath, /polygon/);
      assert.equal(dom.loginPanel.borderTopWidth, "3px");
      assert.equal(dom.loginPanel.borderTopColor, "rgb(238, 122, 42)");
      assert.equal(dom.inputs, 2);
      assert.equal(dom.loginButton.text, "Log in");
      assert.equal(dom.loginButton.variant, "commit");
      assert.equal(dom.loginButton.fill, "rgb(196, 22, 28)");
      assert.equal(dom.loginButton.ink, "rgb(255, 230, 196)");
      assert.equal(dom.createButton.text, "Create account");
      assert.equal(dom.createButton.variant, "primary");
      assert.equal(dom.createButton.fill, "rgb(247, 187, 61)");
      assert.equal(dom.createButton.ink, "rgb(28, 13, 16)");
      assert.deepEqual(dom.silhouettes.map((s) => s.key), ["left", "right"]);
      for (const silhouette of dom.silhouettes) {
        // B89: the flanking designs are the character rigs at rest — a
        // hard drop shadow in the pack's first theme shadow colour,
        // offset up-and-right; the hull rides fill.near #140806; one
        // accent: the character's own signature colour.
        assert.equal(silhouette.shadowTransform, "translate(2.5,-2.5)");
        assert.equal(silhouette.shadowFill, "#ffd978");
        assert.equal(silhouette.hullFill, "#140806");
        assert.equal(silhouette.accentFills.length, 1, "one accent: the character's own");
        assert.ok(silhouette.width > 100, "the design renders at size");
      }
      assert.ok(report.title.screenshot_bytes > 10000, "the title screenshot rendered");
      const px = report.title.pixels;
      assert.ok(px, "screenshot pixels were analysed");
      assert.ok(px.night > 500, `silhouette/ink pixels present (${px.night})`);
      assert.ok(px.sand > 100, `sand text pixels present (${px.sand})`);
      assert.ok(px.sun > 500, `primary-action pixels present (${px.sun})`);
      assert.ok(px.coral > 500, `commit-action pixels present (${px.coral})`);
      assert.ok(px.shadow > 100, `drop-shadow pixels present (${px.shadow})`);
      assert.equal(px.accent_player, 0, "no player seat colour in the title frame");
    });

    await t.test("B43.2 the in-battle HUD is visibly on the canvas frame and bound to the server state", () => {
      const hud = report.hud_before;
      assert.equal(hud.screen, "battle");
      assert.equal(hud.source, "server");
      for (const key of ["turn", "delay", "wind", "hp", "itemSlots", "roster", "aimTrack", "powerTrack", "fire"]) {
        const pane = hud.panes[key];
        assert.ok(pane, `HUD pane ${key} exists in the battle frame`);
        assert.equal(pane.visible, true, `HUD pane ${key} is visible`);
        assert.equal(pane.insideCanvas, true, `HUD pane ${key} sits on the canvas frame`);
      }
      // The server's last turn:state is the source of every displayed value.
      const state = report.last_state;
      assert.equal(state.turn, 0);
      assert.equal(hud.turnAttr, String(state.turn));
      assert.equal(hud.turn, `Turn ${state.turn}`);
      const active = state.players.find((p) => p.slot === state.activeSlot);
      assert.ok(active, "the server state names an active player");
      assert.equal(hud.delayAttr, String(active.delay));
      assert.equal(hud.delay, String(active.delay));

      // B63: the wind is the server's per-turn state (a seeded wind owned
      // by the live server), rendered verbatim — never a client-side roll.
      assert.ok(state.wind && Number.isInteger(state.wind.force) && Number.isInteger(state.wind.angle),
        "the server's turn:state carries the wind");
      assert.equal(hud.windForce, String(state.wind.force));
      assert.equal(hud.windDirection, windDirection(state.wind));
      assert.equal(hud.windDirectionText, windDirection(state.wind));
      assert.ok(
        signedWindForce(state.wind) === 0 || ["left", "right"].includes(windDirection(state.wind)),
        "a non-zero wind has a direction",
      );

      // HP: the active player's mobile row (server-authoritative table).
      const activeRow = mobileByTypeId[active.typeId];
      assert.equal(hud.hp, String(active.hp ?? activeRow.hp));
      assert.equal(hud.hpMax, String(activeRow.hp));

      // Item slots: B64 — the live server issues an item and the HUD
      // renders the active player's server-owned inventory verbatim.
      const activeItems = Array.isArray(active.items) ? active.items : [];
      assert.ok(activeItems.length > 0, "the server's turn:state carries the active player's item");
      assert.equal(hud.itemSlotsCount, String(activeItems.length));
      assert.equal(hud.itemSlotsEmpty, activeItems.length > 0 ? 0 : 3);

      // Roster: every player, named and fielded as the server says.
      assert.equal(hud.roster.length, state.players.length);
      for (const player of state.players) {
        const row = hud.roster.find((r) => r.slot === String(player.slot));
        assert.ok(row, `roster row for slot ${player.slot}`);
        assert.equal(row.team, player.team);
        assert.equal(row.typeId, String(player.typeId));
        assert.equal(row.delay, String(player.delay));
        const mobile = mobileByTypeId[player.typeId];
        assert.equal(row.hp, String(player.hp ?? mobile.hp));
        assert.ok(row.text.includes(player.displayName), "roster shows the server's display name");
        assert.equal(row.active, String(player.slot === state.activeSlot));
      }
    });

    await t.test("B43.3 a person aims and fires through the mounted widget; the shot is the server's crater and HP", () => {
      const aim = report.aim_after_pointer;
      assert.equal(aim.angle, String(report.target_angle), "the pointer drove the angle");
      assert.equal(aim.power, "60", "the pointer drove the power");
      // B77: the readout shows the angle AND the clamp range.
      assert.match(aim.readout, new RegExp(`^${report.target_angle}° \\(\\d+-\\d+\\)$`));
      // B76: the power readout shows just the number (the heading carries the label).
      assert.equal(aim.powerReadout, "60");
      assert.equal(aim.local.angle, report.target_angle, "boot received the aim change");
      assert.equal(aim.local.power, 60);

      const capture = report.after.capture;
      assert.ok(capture.sent, "Fire sent a turn:shot intent");
      assert.equal(capture.sent.type, "turn:shot");
      assert.equal(capture.sent.typeId, 5);
      assert.equal(capture.sent.shot, "S1");
      assert.equal(capture.sent.angle, report.target_angle);
      assert.equal(capture.sent.power, 60);
      assert.equal(capture.sent.itemId, null);

      // The server received exactly that intent and computed the outcome.
      assert.ok(gameServer.game.room.lastShotIntent, "server recorded the intent");
      assert.equal(gameServer.game.room.lastShotIntent.typeId, 5);
      assert.equal(gameServer.game.room.lastShotIntent.angle, report.target_angle);
      assert.equal(gameServer.game.room.lastShotIntent.power, 60);
      assert.ok(gameServer.game.lastShot, "server computed the shot");
      assert.ok(gameServer.game.lastShot.ticks > 0);
      assert.equal(gameServer.game.room.turn, 1);

      // Before the server answered, the client had computed nothing: no
      // crater, no shot result, no turn advance, no HP change.
      assert.equal(capture.atSend.craters, 0, "no local crater before the server's event");
      assert.equal(capture.atSend.shotResults, 0, "no local shot result");
      assert.equal(capture.atSend.turn, 0, "no local turn advance");
      assert.equal(capture.atSend.hp, report.hud_before.hp, "no local HP change");

      // The server's crater and shot result arrived and match the server.
      const crater = report.after.craters[0];
      assert.ok(crater, "the server's crater reached the client");
      assert.equal(crater.col, gameServer.game.lastShot.crater.col);
      assert.equal(crater.row, gameServer.game.lastShot.crater.row);
      assert.equal(crater.radius, gameServer.game.lastShot.crater.radius);
      assert.equal(crater.seed, gameServer.game.lastShot.crater.seed);
      const shotEvent = report.after.shotResults[0];
      assert.ok(shotEvent, "the server's shot event reached the client");
      assert.deepEqual(shotEvent.launch, gameServer.game.lastShot.launch);
      assert.deepEqual(shotEvent.landing, gameServer.game.lastShot.landing);
      assert.equal(shotEvent.ticks, gameServer.game.lastShot.ticks);
      assert.deepEqual(shotEvent.crater, gameServer.game.lastShot.crater);
      assert.ok(report.after.messageTypes.includes("turn:state"));
      assert.ok(report.after.battleDamageEvents.includes("crater"));
      assert.equal(report.after.turn, 1);

      // The client-rendered terrain is the server's terrain, byte for byte.
      assert.ok(Array.isArray(report.after.renderedTerrainHeights));
      assert.deepEqual(
        report.after.renderedTerrainHeights,
        gameServer.game.terrain.heights,
        "client rendered the server's exact terrain after the shot",
      );
      assert.notDeepEqual(
        gameServer.game.terrain.heights,
        createTerrain().heights,
        "the shot actually changed the terrain",
      );

      // HP after the shot is the server-authoritative row for the new active
      // player; the client neither invented damage nor changed HP locally.
      // (The probe closes its browser before returning, and the server now
      // releases closed sockets from the room, so the player's typeId comes
      // from the last turn:state the client held; the post-shot activeSlot
      // is the server's.)
      assert.equal(report.after.activeSlot, 0, "the server's post-shot active slot is slot 0");
      const activeAfter = report.last_state.players.find(
        (p) => p.slot === report.after.activeSlot,
      );
      assert.ok(activeAfter, "server names the post-shot active player");
      const rowAfter = mobileByTypeId[activeAfter.typeId];
      assert.equal(report.hud_after.hp, String(activeAfter.hp ?? rowAfter.hp));
      assert.equal(report.hud_after.hpMax, String(rowAfter.hp));
      for (const row of report.hud_after.roster) {
        const player = report.last_state.players.find((p) => String(p.slot) === row.slot);
        assert.ok(player);
        assert.equal(row.hp, String(player.hp ?? mobileByTypeId[player.typeId].hp));
      }
    });

    await t.test("B43.4 the whole path is a real browser: canvas changed, no errors, screenshot rendered", () => {
      assert.notEqual(
        report.hash_after,
        report.hash_before,
        "the canvas changed after the shot",
      );
      assert.ok(report.battle_screenshot_bytes > 10000, "the live battle screenshot rendered");
      assert.deepEqual(report.errors.console_errors, []);
      assert.deepEqual(report.errors.page_errors, []);
      assert.deepEqual(report.errors.unhandled_rejections, []);
      assert.deepEqual(report.errors.bad_responses, []);
      assert.deepEqual(report.errors.failed_requests, []);
    });
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});

test("B43.5 the browser test FAILS when the browser cannot launch (never skips)", async () => {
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
