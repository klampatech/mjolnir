// tests/browser-load.test.mjs
//
// B32 — the browser build loads.
//
// The client lives at the URL root and its modules resolve `../shared/...`
// and `../../art/src/...`; the server serves those as explicit named mounts
// with the same resolved-path containment check as client/. These tests
// assert the module graph the browser actually requests answers 200, the
// traversal protection survives, the page boots in a real browser with no
// error, the documented `npm run serve` entry point works, and the
// repository's documents stay unserved.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const CLIENT_DIR = join(REPO, "client");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "load_probe.py");
const NAMED_MOUNTS = ["/shared/", "/art/"];

// ── helpers ────────────────────────────────────────────────────────────────

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Start a command that prints the dev server's URL; resolve its port. */
function startPrintingServer(command, args, { detached = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: REPO,
      stdio: ["ignore", "pipe", "pipe"],
      detached,
    });
    let out = "";
    let err = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        if (detached) process.kill(-child.pid, "SIGTERM");
        else child.kill("SIGTERM");
      } catch {
        /* already gone */
      }
      reject(new Error(`timed out starting ${command} ${args.join(" ")}\n${out}\n${err}`));
    }, 8000);
    child.stdout.on("data", (chunk) => {
      out += chunk.toString();
      const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
      if (m && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({
          child,
          detached,
          port: Number(m[1]),
          base: `http://127.0.0.1:${m[1]}`,
        });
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
      reject(new Error(`${command} exited (${code ?? signal}) before printing its URL\n${err}`));
    });
  });
}

async function stopServer(server) {
  const { child, detached } = server;
  if (child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  try {
    if (detached) process.kill(-child.pid, "SIGTERM");
    else child.kill("SIGTERM");
  } catch {
    /* already gone */
  }
  await Promise.race([exited, sleep(2000)]);
  if (child.exitCode === null) {
    try {
      if (detached) process.kill(-child.pid, "SIGKILL");
      else child.kill("SIGKILL");
    } catch {
      /* already gone */
    }
  }
}

async function startServe() {
  return startPrintingServer(process.execPath, [SERVE, "--port", "0"]);
}

async function startNpmServe() {
  const pkg = JSON.parse(readFileSync(join(REPO, "package.json"), "utf8"));
  assert.ok(pkg.scripts?.serve, "package.json must document a serve script");
  return startPrintingServer(
    "npm",
    ["run", "--silent", "serve", "--", "--port", "0"],
    { detached: true },
  );
}

/** A raw GET that does NOT normalise ".." — fetch() would hide traversal. */
function rawGet(port, path) {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { host: "127.0.0.1", port, path, method: "GET" },
      (res) => {
        let body = "";
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            type: res.headers["content-type"] || "",
            body,
          });
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

/** Every *.js file under client/, as URL-root-relative POSIX paths. */
function clientJsFiles(dir = CLIENT_DIR) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...clientJsFiles(full));
    else if (entry.endsWith(".js")) {
      out.push(relative(CLIENT_DIR, full).split(sep).join("/"));
    }
  }
  return out.sort();
}

/** Static `import`/`export … from`/side-effect-import specifiers in source. */
function staticImportSpecifiers(source) {
  const specs = [];
  const re = /\b(?:import|export)\s+(?:[^;'"`]*?\s+from\s+)?["']([^"']+)["']/g;
  for (const m of source.matchAll(re)) specs.push(m[1]);
  return specs;
}

/** Does resolving `spec` from `relFile` climb above the client URL root? */
function climbsAboveClientRoot(relFile, spec) {
  const parts = relFile.split("/").slice(0, -1);
  for (const segment of spec.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (parts.length === 0) return true;
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return false;
}

/**
 * Walk every static specifier in client/**\/*.js, map it to the URL a
 * browser would request, and assert the server answers 200 for each with no
 * specifier escaping the served space.
 */
async function assertClientModuleGraphLoads(port) {
  const files = clientJsFiles();
  const fileSet = new Set(files);
  assert.ok(files.length > 0, "expected client JS files to walk");

  const visited = new Map(); // url pathname -> importing file:specifier
  let specifierCount = 0;

  for (const rel of files) {
    const source = readFileSync(join(CLIENT_DIR, rel), "utf8");
    for (const spec of staticImportSpecifiers(source)) {
      specifierCount += 1;
      assert.match(
        spec,
        /^\.\.?\//,
        `${rel}: specifier ${JSON.stringify(spec)} must be a local relative specifier`,
      );

      const base = `http://127.0.0.1:${port}/${rel}`;
      const url = new URL(spec, base);
      assert.equal(url.origin, `http://127.0.0.1:${port}`);
      const pathname = url.pathname;

      const inNamedMount = NAMED_MOUNTS.some((prefix) =>
        pathname.startsWith(prefix),
      );
      const inClient = fileSet.has(pathname.slice(1));
      assert.ok(
        inNamedMount || inClient,
        `${rel}: ${spec} resolves to ${pathname}, which escapes the served client root and its named mounts`,
      );
      if (climbsAboveClientRoot(rel, spec)) {
        assert.ok(
          inNamedMount,
          `${rel}: ${spec} climbs out of client/ but does not land in a named mount`,
        );
      }
      if (!visited.has(pathname)) visited.set(pathname, `${rel}: ${spec}`);
    }
  }

  assert.ok(specifierCount >= 10, `expected the client's static imports, saw ${specifierCount}`);
  assert.ok(
    [...visited.keys()].includes("/shared/protocol.js"),
    "the walk must include the shared module URL that used to 404",
  );

  for (const [pathname, origin] of visited) {
    const res = await fetch(`http://127.0.0.1:${port}${pathname}`);
    assert.equal(
      res.status,
      200,
      `${origin} -> ${pathname} answered ${res.status}, expected 200`,
    );
    const type = res.headers.get("content-type") || "";
    // B89: the pack's level themes ride in as a JSON module (import
    // attribute) — a JSON module answers application/json; every other
    // module in the graph must be JavaScript.
    if (pathname.endsWith(".json")) {
      assert.match(type, /json/, `${pathname} must be served as a JSON module, got ${type}`);
    } else {
      assert.match(type, /javascript/, `${pathname} must be served as JavaScript, got ${type}`);
    }
  }
}

// ── Criterion 1 — the whole module graph answers 200 ──────────────────────

test("B32.1: every static import specifier in client/**/*.js maps to a served module that answers 200", async () => {
  const server = await startServe();
  try {
    await assertClientModuleGraphLoads(server.port);
  } finally {
    await stopServer(server);
  }
});

// ── Criterion 2 — shared is served; traversal still 404s ───────────────────

test("B32.2: /shared/protocol.js is served as JavaScript and traversal paths all return 404", async () => {
  const server = await startServe();
  try {
    const shared = await rawGet(server.port, "/shared/protocol.js");
    assert.equal(shared.status, 200);
    assert.match(shared.type, /javascript/);
    assert.match(shared.body, /PROTOCOL_VERSION/);

    const traversals = [
      "/shared/../package.json",
      "/shared/%2e%2e/package.json",
      "/shared/..%2fpackage.json",
      "/shared/%2e%2e%2fpackage.json",
      "/../package.json",
      "/%2e%2e/package.json",
    ];
    for (const path of traversals) {
      const res = await rawGet(server.port, path);
      assert.equal(res.status, 404, `GET ${path} returned ${res.status}, expected 404`);
    }
  } finally {
    await stopServer(server);
  }
});

// ── Criterion 3 — the page boots in a real browser ────────────────────────

test("B32.3: headless Chromium loads the served page with no console error, no unhandled rejection, no 400+ response, and a canvas", async () => {
  const server = await startServe();
  try {
    const probe = spawnSync("python3", [PROBE, `${server.base}/`], {
      cwd: REPO,
      encoding: "utf8",
      timeout: 25000,
    });
    assert.equal(
      probe.status,
      0,
      `browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    let report;
    try {
      report = JSON.parse(probe.stdout.trim().split("\n").pop());
    } catch (err) {
      assert.fail(`browser probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
    }

    assert.deepEqual(
      report.console_errors,
      [],
      `console recorded errors: ${JSON.stringify(report.console_errors)}`,
    );
    assert.deepEqual(
      report.page_errors,
      [],
      `page recorded errors: ${JSON.stringify(report.page_errors)}`,
    );
    assert.deepEqual(
      report.unhandled_rejections,
      [],
      `unhandled rejections: ${JSON.stringify(report.unhandled_rejections)}`,
    );
    assert.deepEqual(
      report.bad_responses,
      [],
      `requests returned 400+: ${JSON.stringify(report.bad_responses)}`,
    );
    assert.equal(report.canvas_count, 1, "#game-canvas must be present in the DOM");
    assert.ok(
      report.ws_urls.length >= 1,
      "boot must reach the network layer — proof the renderer module loaded and boot() ran",
    );
  } finally {
    await stopServer(server);
  }
});

// ── Criterion 4 — the documented way to run it works ──────────────────────

test("B32.4: package.json's serve script, on a free port, serves a page whose module graph loads", async () => {
  const pkg = JSON.parse(readFileSync(join(REPO, "package.json"), "utf8"));
  assert.equal(pkg.scripts.serve, "node scripts/serve.mjs");

  const server = await startNpmServe();
  try {
    const index = await fetch(`${server.base}/`);
    assert.equal(index.status, 200);
    assert.match(index.headers.get("content-type") || "", /text\/html/);
    const html = await index.text();
    assert.match(
      html,
      /<script\b[^>]*type=["']module["'][^>]*src=["']\.\/boot\.js["']/i,
      "the entry point a browser opens must load ./boot.js as a module",
    );
    assert.match(
      html,
      /<script\b[^>]*type=["']importmap["']/i,
      "the served page must carry the browser import map",
    );

    const boot = await fetch(`${server.base}/boot.js`);
    assert.equal(boot.status, 200);
    assert.match(boot.headers.get("content-type") || "", /javascript/);

    await assertClientModuleGraphLoads(server.port);
  } finally {
    await stopServer(server);
  }
});

// ── Criterion 5 — the change is not a hole ────────────────────────────────

test("B32.5: repository documents and server source are not served (GOAL.md, queue/, package.json -> 404)", async () => {
  const server = await startServe();
  try {
    for (const path of ["/GOAL.md", "/queue/", "/package.json", "/scripts/serve.mjs"]) {
      const res = await rawGet(server.port, path);
      assert.equal(res.status, 404, `GET ${path} returned ${res.status}, expected 404`);
    }
    // The named tables mount is read-only and escapes nothing.
    const escaped = await rawGet(server.port, "/__tables/../legal-stance.md");
    assert.equal(escaped.status, 404, "the tables mount must not escape its directory");
  } finally {
    await stopServer(server);
  }
});
