// tests/b48-playtest.test.mjs — B48: the playtest harness and the live host.
//
// The gate covers the machine-checkable part of each criterion:
//   1 (non-zero path): playtest.sh pointed at a dead port exits non-zero
//     and prints no verdict (the criterion's own test spec);
//   3: the host is supervised — the user unit is installed, enabled and
//     Restart=always (the restart policy that brings it back inside a
//     minute after a crash or reboot);
//   4/5/6: health-check.sh is SILENT on a healthy fixture whose build SHA
//     matches origin/main, and reports MISMATCH loudly on a mismatch.
// The whole-path verdict (1 happy path), the server-shot proof (2) and
// the render budget (7) are proven by running ./scripts/playtest.sh
// itself — the evidence run recorded in the scorecard. The browser probe
// fails (non-zero, no JSON) when Chromium cannot launch; it never skips.
//
// The fixture game server is IN-PROCESS, so health-check.sh is spawned
// asynchronously: spawnSync would block the test's event loop and the
// fixture could not answer the child's requests (B43's rule). The
// systemctl/git reads are fast CLIs with no event-loop dependency, so
// they may stay synchronous.

import { test } from "node:test";
import { hostOnly } from "./host-only.mjs";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const PLAYTEST = join(REPO, "scripts", "playtest.sh");
const HEALTH = join(REPO, "scripts", "health-check.sh");
const UNIT = join(REPO, "deploy", "mjolnir.service");

/** Spawn a script asynchronously so the in-process fixture keeps serving. */
function run(script, env, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const child = spawn("bash", [script], {
      cwd: REPO,
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d) => {
      stdout += d;
    });
    child.stderr.on("data", (d) => {
      stderr += d;
    });
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill("SIGKILL");
      } catch {
        /* already gone */
      }
      reject(new Error(`${script} timed out\n${stdout}\n${stderr}`));
    }, timeoutMs);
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

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
}

function close(server) {
  return new Promise((resolve) => {
    server.closeAllConnections?.();
    server.close(resolve);
  });
}

test("B48.1: playtest.sh exits non-zero when pointed at a dead port (criterion 1's non-zero path)", async () => {
  // A port that is definitely dead: bind, read, close — nothing rebinds it.
  const server = createHostServer();
  await listen(server);
  const port = server.address().port;
  await close(server);

  const res = await run(PLAYTEST, { MJOLNIR_PLAYTEST_URL: `http://127.0.0.1:${port}/` });
  assert.notEqual(
    res.status,
    0,
    `playtest.sh must exit non-zero on a dead port:\n${res.stdout}\n${res.stderr}`,
  );
  assert.ok(!res.stdout.includes("playtest OK"), "no verdict is printed when a step fails");
});

test("B48.3: the unit carries the restart policy and starts with the user session (criterion 3)", () => {
  const unit = readFileSync(UNIT, "utf8");
  assert.match(unit, /Restart=always/, "the unit must restart on a crash");
  assert.match(unit, /RestartSec=2/, "the restart must be prompt");
  assert.match(unit, /WantedBy=default\.target/, "the unit must start with the user session");
});

hostOnly("B48.3b: the unit is ENABLED on this host, so it comes back after a crash or reboot", () => {
  const enabled = spawnSync("systemctl", ["--user", "is-enabled", "mjolnir"], {
    encoding: "utf8",
  });
  assert.equal(
    enabled.stdout.trim(),
    "enabled",
    "the unit must be enabled on this host so it comes back after a crash or reboot",
  );
});

test("B48.4/5/6: health-check.sh is silent on a healthy fixture and loud on a SHA mismatch", async () => {
  const server = createHostServer();
  await listen(server);
  const base = `http://127.0.0.1:${server.address().port}`;
  const expected = spawnSync("git", ["rev-parse", "origin/main"], {
    cwd: REPO,
    encoding: "utf8",
  }).stdout.trim();
  try {
    // Everything fine → SILENT (empty stdout), exit 0. This run also proves
    // the static routes answer 200 and the private paths answer 404.
    const ok = await run(HEALTH, { MJOLNIR_URL: base, MJOLNIR_BUILD_SHA: expected });
    assert.equal(
      ok.status,
      0,
      `a healthy fixture must pass silently:\n${ok.stdout}\n${ok.stderr}`,
    );
    assert.equal(ok.stdout, "", "the watch is SILENT when everything is fine");

    // A build SHA that is not origin/main's → reported LOUDLY, non-zero.
    const bad = await run(HEALTH, {
      MJOLNIR_URL: base,
      MJOLNIR_BUILD_SHA: "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
    });
    assert.notEqual(bad.status, 0, "a mismatched build must fail the watch");
    assert.match(bad.stdout, /MISMATCH/, "a mismatch is reported loudly");
  } finally {
    await close(server);
  }
});