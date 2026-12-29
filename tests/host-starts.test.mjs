// tests/host-starts.test.mjs
//
// The host must actually START.
//
// server/server.js had its direct-execution block above the `class
// GameServer` declaration, and the block called createHostServer() at
// module-evaluation time — before the class binding existed. Node threw
// "ReferenceError: Cannot access 'GameServer' before initialization" and
// the server never listened. The test suite was green the whole time,
// because every test imported the module instead of running it.
//
// So this test RUNS it: spawn the entry, wait for the listening line, and
// then ask it for the things a browser asks for.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");

async function startHost(port) {
  const child = spawn(process.execPath, ["server/server.js", "--port", String(port)], {
    cwd: REPO,
    env: { ...process.env, MJOLNIR_PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const lines = [];
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    lines.push(...chunk.split("\n"));
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });

  const started = await new Promise((resolvePromise) => {
    const timer = setTimeout(() => resolvePromise(false), 15000);
    const check = setInterval(() => {
      if (lines.some((l) => l.includes("mjolnir listening on"))) {
        clearInterval(check);
        clearTimeout(timer);
        resolvePromise(true);
      }
    }, 60);
    child.on("exit", () => {
      clearInterval(check);
      clearTimeout(timer);
      resolvePromise(false);
    });
  });

  return { child, started, lines, stderr: () => stderr };
}

test("the host starts and serves the client's module graph", async (t) => {
  // A port can be busy; that is not a failure of the host. Try a few.
  let host = null;
  let port = 0;
  for (let attempt = 0; attempt < 5 && !host; attempt += 1) {
    port = 8800 + Math.floor(Math.random() * 300);
    const candidate = await startHost(port);
    if (candidate.started) host = candidate;
    else candidate.child.kill("SIGTERM");
  }

  t.after(() => {
    if (host) host.child.kill("SIGTERM");
  });

  assert.ok(host, "the host must start and listen");

  const base = `http://127.0.0.1:${port}`;
  const get = async (path) => {
    const res = await fetch(`${base}${path}`);
    return res.status;
  };

  assert.equal(await get("/"), 200, "the page is served at the root");
  // The URL space is: the page at "/", the client's own modules at the root
  // of that space (/boot.js, /app.js), and the shared modules under
  // /shared/ — because the client's modules import "../shared/*.js".
  assert.equal(await get("/boot.js"), 200, "the client's boot module is served");
  assert.equal(await get("/app.js"), 200, "the client's app module is served");
  assert.equal(await get("/shared/protocol.js"), 200, "the shared module is served");
  assert.equal(await get("/shared/turn.js"), 200, "the shared turn module is served");
  assert.equal(await get("/shared/terrain.js"), 200, "the shared terrain module is served");
  assert.equal(await get("/shared/generated/tables.js"), 200, "the generated tables are served");

  // The repository is not a web root: server/, tools/, queue/ and docs/
  // stay private.
  for (const privatePath of [
    "/server/server.js",
    "/tools/emit-client-tables.mjs",
    "/queue/STANDING-RULES.md",
    "/docs/PLAN.md",
    "/package.json",
  ]) {
    assert.notEqual(
      await get(privatePath),
      200,
      `${privatePath} must not be served`,
    );
  }
});
