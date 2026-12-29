// tests/b60-help-close.test.mjs — B60: Help returns to the title.
//
// Criterion 2 names a real headless browser: this runs the real booted client
// in headless Chromium (tests/browser/b60_probe.py): title → Help (real
// pointer click) lists the key bindings, and the close control AND Escape
// each return to the title. The probe FAILS (non-zero, no JSON) when Chromium
// cannot launch; it never skips.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { KEY_BINDING_ACTIONS } from "../client/ui/help.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const PROBE = join(REPO, "tests", "browser", "b60_probe.py");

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
      reject(new Error(`b60 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B60.1 real browser: title → Help lists the key bindings and close (button and Escape) returns to the title", async () => {
  const server = await startGameServer();
  try {
    const port = server.address().port;
    const url = `http://127.0.0.1:${port}/`;
    const probe = await runProbe([PROBE, url], 60000);
    assert.equal(
      probe.status,
      0,
      `b60 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());

    assert.deepEqual(report.events.console_errors, [], "zero console errors");
    assert.deepEqual(report.events.page_errors, [], "zero page errors");
    assert.deepEqual(report.events.bad_responses, [], "no failed asset requests");

    assert.equal(report.opens.length, 2, "Help opened twice (close button, then Escape)");
    for (const opened of report.opens) {
      assert.equal(opened.screen, "help", `${opened.via}: Help is the screen`);
      assert.equal(opened.overlay, null, `${opened.via}: Help opened from the title is a screen`);
      assert.equal(opened.count, KEY_BINDING_ACTIONS.length, `${opened.via}: binding count`);
      assert.ok(opened.bindings.length >= 1, `${opened.via}: key bindings listed`);
      assert.deepEqual(
        opened.bindings.map((b) => b.action),
        [...KEY_BINDING_ACTIONS],
        `${opened.via}: every key-binding action is listed`,
      );
      for (const binding of opened.bindings) {
        assert.ok(
          binding.key && binding.text.includes(binding.key),
          `${opened.via}: binding ${binding.action} shows its key (${binding.key})`,
        );
      }
      assert.equal(opened.hasClose, true, `${opened.via}: close control exists`);
      assert.equal(opened.after.screen, "title", `${opened.via}: returns to the title screen`);
      assert.equal(opened.after.overlay, null, `${opened.via}: no overlay left open`);
      assert.equal(opened.after.titleMounted, true, `${opened.via}: title is mounted again`);
    }
  } finally {
    await stopGameServer(server);
  }
});
