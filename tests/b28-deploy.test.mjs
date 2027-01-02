// tests/b28-deploy.test.mjs
//
// B28 — the public host and the tailnet dev host. These tests assert the
// runtime/config surface without needing a public address: the bind comes
// from the environment (read back off a started server), /health answers
// ok/degraded, the proxy config carries the WebSocket upgrade, no secret
// is tracked, every env var is documented, the unit verifies, the dev host
// is loopback-only, rollback has a dry-run path, and the tailnet leg of
// the deploy smoke check passes. The public-internet leg is MANUAL.

import { test } from "node:test";
import { hostOnly } from "./host-only.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createHostServer,
  DEFAULT_HOST,
  DEFAULT_PORT,
} from "../server/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const DEPLOY = join(REPO, "deploy");
const UNIT = join(DEPLOY, "mjolnir.service");
const NGINX = join(DEPLOY, "nginx.conf");
const DEV_CONF = join(DEPLOY, "dev.conf");
const OPS = join(REPO, "docs", "OPERATIONS.md");
const ENV_TEST_PORT = 8792; // free on this box; the configured-address bind

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, server.host, () => resolve(server));
  });
}

function close(server) {
  return new Promise((resolve) => {
    // fetch() keeps a keep-alive connection open; without draining it,
    // server.close() waits forever.
    server.closeAllConnections?.();
    server.close(resolve);
  });
}

async function getJson(url) {
  const res = await fetch(url);
  return { status: res.status, type: res.headers.get("content-type"), body: await res.json() };
}

function trackedFiles() {
  const out = spawnSync("git", ["ls-files"], { cwd: REPO, encoding: "utf8" });
  assert.equal(out.status, 0);
  return out.stdout.split("\n").map((s) => s.trim()).filter(Boolean);
}

// ── Criterion 1 — the bind comes from the environment ─────────────────────

test("B28.1a: with no configuration the server binds loopback on the documented port", async () => {
  const savedHost = process.env.MJOLNIR_HOST;
  const savedPort = process.env.MJOLNIR_PORT;
  delete process.env.MJOLNIR_HOST;
  delete process.env.MJOLNIR_PORT;
  try {
    const server = createHostServer();
    assert.equal(server.host, DEFAULT_HOST);
    assert.equal(server.port, DEFAULT_PORT);
    await listen(server, DEFAULT_PORT);
    const addr = server.address(); // read the bound address back, not the source
    assert.equal(addr.address, "127.0.0.1");
    assert.equal(addr.port, DEFAULT_PORT);
    await close(server);
  } finally {
    if (savedHost !== undefined) process.env.MJOLNIR_HOST = savedHost;
    if (savedPort !== undefined) process.env.MJOLNIR_PORT = savedPort;
  }
});

test("B28.1b: with the environment set the server binds the configured address", async () => {
  const savedHost = process.env.MJOLNIR_HOST;
  const savedPort = process.env.MJOLNIR_PORT;
  process.env.MJOLNIR_HOST = "127.0.0.2";
  process.env.MJOLNIR_PORT = String(ENV_TEST_PORT);
  try {
    const server = createHostServer();
    await listen(server, server.port);
    const addr = server.address();
    assert.equal(addr.address, "127.0.0.2");
    assert.equal(addr.port, ENV_TEST_PORT);
    await close(server);
  } finally {
    if (savedHost !== undefined) process.env.MJOLNIR_HOST = savedHost;
    else delete process.env.MJOLNIR_HOST;
    if (savedPort !== undefined) process.env.MJOLNIR_PORT = savedPort;
    else delete process.env.MJOLNIR_PORT;
  }
});

// ── Criterion 2 — the systemd user unit is valid ──────────────────────────

hostOnly("B28.2: the user unit passes systemd-analyze verify", () => {
  const r = spawnSync("systemd-analyze", ["--user", "verify", UNIT], {
    encoding: "utf8",
  });
  assert.equal(r.status, 0, `systemd-analyze verify failed:\n${r.stdout}\n${r.stderr}`);
});

// ── Criterion 3 — the reverse proxy terminates TLS and forwards the upgrade ─

test("B28.3: the proxy config listens on 443, sets security headers, proxies the backend and forwards the WebSocket upgrade", () => {
  // nginx -t only runs where nginx is installed; on this box it is not, so
  // the config assertion is the gate (the brief allows exactly this).
  const conf = readFileSync(NGINX, "utf8");
  assert.match(conf, /listen\s+443\s+ssl/);
  assert.ok(
    conf.includes(`proxy_pass http://127.0.0.1:${DEFAULT_PORT}`),
    "the proxy must name the backend port",
  );
  assert.match(conf, /proxy_set_header Upgrade \$http_upgrade/i);
  assert.match(conf, /proxy_set_header Connection "upgrade"/i);
  assert.match(conf, /Strict-Transport-Security/);
  assert.match(conf, /X-Content-Type-Options "nosniff"/);
});

// ── Criterion 4 — no secret is in the repo ────────────────────────────────

test("B28.4: no .env-like file is tracked under deploy/ or server/, and no credential literal is committed", () => {
  const tracked = trackedFiles();
  const envLike = tracked.filter(
    (f) =>
      (f.startsWith("deploy/") || f.startsWith("server/")) &&
      /(^|\/)\.env|\.env(\.|$)/.test(f),
  );
  assert.deepEqual(envLike, [], `tracked .env-like file(s): ${envLike.join(", ")}`);

  // Every secret-looking value in the tracked configs is a placeholder
  // reference (${VAR}), never a literal.
  for (const rel of ["deploy/dev.conf", "deploy/public.conf"]) {
    const text = readFileSync(join(REPO, rel), "utf8");
    for (const line of text.split("\n")) {
      const m = line.match(/^\s*#?\s*([A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|KEY)[A-Z0-9_]*)\s*=\s*(.+)$/);
      if (m) {
        assert.match(
          m[2].trim(),
          /^\$\{[A-Z0-9_]+\}$/,
          `${rel}: ${line.trim()} is not a placeholder reference`,
        );
      }
    }
  }

  // A scan of the tracked deploy/ + server/ files finds no high-entropy
  // credential-shaped literal.
  const credLiteral =
    /(client_secret|client_id|password|api_?key|secret|token)\s*[:=]\s*["']?[A-Za-z0-9+/_-]{16,}/i;
  for (const f of tracked.filter((f) => f.startsWith("deploy/") || f.startsWith("server/"))) {
    assert.ok(
      !credLiteral.test(readFileSync(join(REPO, f), "utf8")),
      `credential-shaped literal in ${f}`,
    );
  }
});

// ── Criterion 5 — every env var the server reads is documented ────────────

test("B28.5: every env var the server reads is named in docs/OPERATIONS.md", () => {
  const doc = readFileSync(OPS, "utf8");
  const names = new Set();
  for (const f of trackedFiles().filter((f) => f.startsWith("server/") && f.endsWith(".js"))) {
    const text = readFileSync(join(REPO, f), "utf8");
    for (const m of text.matchAll(/(?:process\.env|\benv)\.([A-Z][A-Z0-9_]*)/g)) {
      names.add(m[1]);
    }
  }
  assert.ok(names.size > 0, "the scan found no env reads — the check would be vacuous");
  for (const n of names) {
    assert.ok(doc.includes(n), `${n} is read by the server but missing from OPERATIONS.md`);
  }
  // The OAuth variables are read through template-string keys (dynamic), so
  // the scan cannot see them — they must still be named in the doc.
  for (const n of [
    "GITHUB_CLIENT_ID",
    "GITHUB_CLIENT_SECRET",
    "GITHUB_REDIRECT_URI",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REDIRECT_URI",
  ]) {
    assert.ok(doc.includes(n), `${n} is missing from OPERATIONS.md`);
  }
});

// ── Criterion 6 — the health endpoint is a runtime surface ────────────────

test("B28.6: /health answers 200 {status:ok, uptimeMs} and reports degraded when a dependency is down", async () => {
  const ok = createHostServer();
  await listen(ok, 0);
  try {
    const res = await getJson(`http://127.0.0.1:${ok.address().port}/health`);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "ok");
    assert.ok(typeof res.body.uptimeMs === "number" && res.body.uptimeMs >= 0);
    // The deploy script reads these two to wait for an empty room instead of
    // restarting the server out from under somebody's match.
    assert.equal(res.body.players, 0);
    assert.equal(res.body.inMatch, false);
  } finally {
    await close(ok);
  }

  // A failing dependency is reported as "degraded", not a crash.
  const bad = createHostServer({
    deps: [{ name: "db", check: () => { throw new Error("dependency down"); } }],
  });
  await listen(bad, 0);
  try {
    const res = await getJson(`http://127.0.0.1:${bad.address().port}/health`);
    assert.equal(res.status, 503);
    assert.equal(res.body.status, "degraded");
    assert.deepEqual(res.body.failed, ["db"]);
    assert.ok(res.body.uptimeMs >= 0);
  } finally {
    await close(bad);
  }
});

// ── Criterion 7 — the dev host is tailnet-only ────────────────────────────

test("B28.7: the dev config binds loopback/tailnet and the proxy references only the public backend", () => {
  const dev = readFileSync(DEV_CONF, "utf8");
  const m = dev.match(/^MJOLNIR_HOST=(.+)$/m);
  assert.ok(m, "deploy/dev.conf does not set MJOLNIR_HOST");
  const host = m[1].trim();
  assert.ok(
    host === "127.0.0.1" || /^100\./.test(host),
    `the dev bind address ${host} is not a loopback/tailnet address`,
  );

  const conf = readFileSync(NGINX, "utf8");
  const backends = conf.match(/proxy_pass\s+http:\/\/[^;\s]+/g) || [];
  assert.equal(backends.length, 1, "the proxy must reference exactly one backend");
  assert.ok(backends[0].includes(`127.0.0.1:${DEFAULT_PORT}`));
  assert.ok(!conf.includes("dev.conf"), "the proxy must not reference the dev config");
});

// ── Criterion 8 — the rollback procedure exists and is executable ──────────

test("B28.8: the rollback script exists, its --check exits 0, and the doc names the same commands", () => {
  const rb = join(DEPLOY, "rollback.sh");
  assert.ok(existsSync(rb), "deploy/rollback.sh is missing");
  assert.ok(statSync(rb).mode & 0o111, "deploy/rollback.sh is not executable");
  const check = spawnSync("bash", [rb, "--check"], { encoding: "utf8" });
  assert.equal(check.status, 0, `rollback --check failed:\n${check.stdout}\n${check.stderr}`);
  const deployCheck = spawnSync("bash", [join(DEPLOY, "deploy.sh"), "--check"], {
    encoding: "utf8",
  });
  assert.equal(deployCheck.status, 0, `deploy --check failed:\n${deployCheck.stdout}\n${deployCheck.stderr}`);

  const doc = readFileSync(OPS, "utf8");
  assert.ok(doc.includes("./deploy/rollback.sh --check"), "the doc does not name the rollback dry-run");
  assert.ok(doc.includes("./deploy/rollback.sh"), "the doc does not name the rollback command");
  assert.ok(doc.includes("./deploy/deploy.sh --check"), "the doc does not name the deploy dry-run");
  assert.ok(doc.includes("./deploy/deploy.sh"), "the doc does not name the deploy command");
});

// ── Criterion 9 — idempotent, no runtime writes into the git tree ──────────

test("B28.9: the unit runs from a release directory outside the repo and no deploy step writes into the git tree", () => {
  const unit = readFileSync(UNIT, "utf8");
  assert.match(unit, /WorkingDirectory=%h\/\.local\/share\/mjolnir\/current/);
  assert.match(unit, /Restart=always/);
  assert.match(unit, /RestartSec=2/);
  assert.match(unit, /EnvironmentFile=-%h\/\.config\/mjolnir\/mjolnir\.env/);
  assert.match(unit, /ExecStart=%h\/bin\/node server\/server\.js/);
  assert.ok(!unit.includes(REPO), "the unit must not point inside the git checkout");

  // Command-position git write verbs only — comments may mention git.
  const writeGit = /^\s*git\s+(add|commit|push|checkout|stash|apply|reset|clean)\b/m;
  for (const rel of ["deploy/deploy.sh", "deploy/rollback.sh"]) {
    const text = readFileSync(join(REPO, rel), "utf8");
    assert.ok(!writeGit.test(text), `${rel} writes into the git tree`);
  }
  // deploy.sh reads the repo via `git archive` (read-only) and copies to a
  // versioned release directory.
  const dep = readFileSync(join(REPO, "deploy", "deploy.sh"), "utf8");
  assert.ok(dep.includes("git archive"), "deploy.sh must copy via git archive (read-only)");
  assert.ok(dep.includes("releases"), "deploy.sh must target a versioned release directory");
});

// ── Criterion 10 — the deploy smoke check (tailnet leg) ───────────────────

test("B28.10 (tailnet leg): the server serves the client shell (200, text/html) and /health answers 200", async () => {
  const server = createHostServer();
  await listen(server, 0);
  try {
    const port = server.address().port;
    const shell = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(shell.status, 200);
    assert.match(shell.headers.get("content-type") || "", /text\/html/);
    const health = await getJson(`http://127.0.0.1:${port}/health`);
    assert.equal(health.status, 200);
    assert.equal(health.body.status, "ok");
  } finally {
    await close(server);
  }
});