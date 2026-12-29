// tests/b76-hud-no-duplicates-no-empties.test.mjs — B76: the battle HUD has no
// doubled labels and no empties (em-dashes), in a real headless browser.
//
// Criteria 5-6 name a real browser: this runs the LIVE battle in headless
// Chromium (tests/browser/b76_probe.py) at 1280×720 with two clients having
// DISTINCT display names (?name=Alpha and ?name=Beta), and asserts:
//   - no two HUD text nodes share the same text (no doubled labels);
//   - no HUD text contains an em-dash (—);
//   - the chat line is legible and never an opaque box (transparent background).
// The probe FAILS (non-zero, no JSON) when Chromium cannot launch or an
// assertion fails; it never skips.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b76_probe.py");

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
  const server = createHostServer({ host: "127.0.0.1", port: 0 });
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
      reject(new Error(`b76 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B76.1 real browser: no two HUD texts are identical and no HUD text has an em-dash", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    // Two clients with DISTINCT display names so the roster nameplates do not
    // duplicate. The B76 criterion is about HUD labels, not per-player data.
    const url1 = `${staticServer.base}/?ws=${ws}&name=Alpha`;
    const url2 = `${staticServer.base}/?ws=${ws}&name=Beta`;
    const probe = await runProbe([PROBE, url1, url2], 60000);
    assert.equal(
      probe.status,
      0,
      `b76 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());

    // Criterion 1: the power panel says "Power" once (not doubled).
    assert.equal(report.powerLabelCount, 1, `the power panel says "Power" once (got ${report.powerLabelCount})`);

    // Criterion 2: the wind heading does not carry the force.
    assert.equal(report.windHeading, "Wind", `the wind heading is just "Wind" (got "${report.windHeading}")`);

    // Criterion 5: no HUD element's text contains an em-dash.
    assert.deepEqual(
      report.withEmDash,
      [],
      `no HUD text contains an em-dash (${JSON.stringify(report.withEmDash)})`,
    );

    // Criterion 4/6: the chat line is legible and never an opaque box.
    assert.ok(report.chat.text && report.chat.text.length >= 3, "the chat line has legible text");
    assert.equal(
      report.chat.opaque,
      false,
      `the chat line is not an opaque box (bg=${report.chat.background})`,
    );
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});