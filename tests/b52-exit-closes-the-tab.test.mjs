// tests/b52-exit-closes-the-tab.test.mjs — B52: the exit closes the tab.
//
// Criterion 1 and 2 are checked in a real headless browser: this runs the
// real booted client in headless Chromium (tests/browser/b52_probe.py): a
// real pointer click on Exit closes the tab, or — in a hosted tab the
// browser will not let a script close — shows the documented exit notice
// with zero console errors; and Tab reaches the Exit control, Enter
// activates it. The probe FAILS (non-zero, no JSON) when Chromium cannot
// launch; it never skips.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { LANGUAGES, translate } from "../art/src/ui/i18n.js";
import { TITLE_MENU } from "../client/ui/title.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const PROBE = join(REPO, "tests", "browser", "b52_probe.py");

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
      reject(new Error(`b52 browser probe timed out\n${stdout}\n${stderr}`));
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

function assertExitOutcome(outcome, via, title, body) {
  if (outcome.closed) return; // the window.close() path closed the tab
  // A hosted tab cannot be closed by script: the documented exit notice.
  assert.ok(outcome.closeCalls >= 1, `${via}: window.close() was attempted`);
  assert.equal(outcome.titleExitedAttr, "true", `${via}: the title re-rendered in the exited state`);
  assert.ok(outcome.notice, `${via}: the exit notice [data-panel="exit-notice"] is shown`);
  assert.equal(outcome.notice.exitedAttr, "true", `${via}: the notice carries data-exited="true"`);
  assert.equal(outcome.notice.role, "status", `${via}: the notice is announced as status`);
  assert.equal(outcome.notice.heading, title, `${via}: the exit notice heading is the i18n string`);
  assert.equal(outcome.notice.body, body, `${via}: the exit notice tells the player to close the tab`);
  assert.equal(outcome.connection, "connected", `${via}: the shell connection state is unchanged`);
  assert.equal(outcome.wsGone, true, `${via}: the client disconnected cleanly (socket closed)`);
  assert.equal(outcome.netClosing, true, `${via}: the exit closed the socket deliberately`);
  assert.equal(outcome.overlay, null, `${via}: the exit is not a connection-lost notice`);
}

test("B52.1 real browser: Exit closes the tab (or shows the documented exit notice) with zero console errors", async () => {
  const server = await startGameServer();
  try {
    const port = server.address().port;
    const url = `http://127.0.0.1:${port}/`;
    const probe = await runProbe([PROBE, url], 60000);
    assert.equal(
      probe.status,
      0,
      `b52 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());

    assert.deepEqual(report.events.console_errors, [], "zero console errors");
    assert.deepEqual(report.events.page_errors, [], "zero page errors");
    assert.deepEqual(report.events.bad_responses, [], "no failed asset requests");

    const title = translate("en", "title.exitedTitle");
    const body = translate("en", "title.exitedBody");

    assert.ok(report.click, "the real pointer click on Exit was attempted");
    assertExitOutcome(report.click, "click", title, body);

    assert.ok(report.keyboard && report.keyboard.reached, "Exit is reachable by Tab");
    const reached = report.keyboard.reached;
    assert.equal(reached.item, "exit", "Tab lands on the Exit menu item");
    assert.equal(reached.tag, "BUTTON", "Exit is a button");
    assert.equal(reached.tabindex, "0", "Exit stays keyboard reachable (tabindex 0)");
    assert.equal(reached.text, translate("en", "title.exit"), "Exit shows its label");
    assert.ok(reached.tabPresses <= 40, `Exit reached in ${reached.tabPresses} Tab presses`);
    assert.ok(report.keyboard.activated, "Enter on the focused Exit control activated it");
    assertExitOutcome(report.keyboard.activated, "keyboard", title, body);
  } finally {
    await stopGameServer(server);
  }
});

test("B52.2 the exit notice copy exists in every language and Exit is in the title menu", () => {
  for (const language of LANGUAGES) {
    assert.ok(translate(language.code, "title.exitedTitle"), `${language.code} title.exitedTitle`);
    assert.ok(translate(language.code, "title.exitedBody"), `${language.code} title.exitedBody`);
  }
  assert.ok(TITLE_MENU.includes("exit"), "Exit stays one of the title menu items");
});
