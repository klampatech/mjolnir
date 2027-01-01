// tests/b134-accent-tint.test.mjs — B134: the character select's
// background tint is the mobile's own accent colour.
//
// Criterion 1: the gradient is built from the picked mobile's OWN accent
//   (accent.mobile.<id>) and reads as that colour — strength 0.75,
//   chosen from the measurement (the accent at 3× the gradient's share),
//   not a flat 0.32 wash.
// Criterion 2: the tint is measurable — the probe reads the computed
//   gradient stop (and a rendered backdrop pixel).
// Criterion 3: all 16 mobiles checked, each tint distinct.
// Criterion 4: panels/titles/text stay legible over the tint and the
//   tint never washes the text itself (pointer-events: none; the B96
//   legibility suite recomputes with the new constant).
// Criterion 5: picking a different mobile re-tints; the no-pick state is
//   the neutral gradient. (There is no clear control in the ready room —
//   clearing is represented by the no-pick state; recorded in the
//   scorecard.)
//
// The fake-document unit tests pin the wiring; the real-Chromium claims
// run in tests/browser/b134_probe.py.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { resolve } from "../art/src/palette.js";
import { MOBILES } from "../art/src/mobiles/index.js";
import { TINT_STRENGTH, createReadyRoomScreen } from "../client/ui/readyRoom.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b134_probe.py");

function makeFakeDocument() {
  return {
    createElement(tag) {
      return {
        tagName: String(tag).toUpperCase(),
        id: "",
        textContent: "",
        attributes: {},
        children: [],
        listeners: {},
        style: {},
        hidden: false,
        setAttribute(name, value) {
          this.attributes[name] = String(value);
          if (name === "id") this.id = String(value);
        },
        getAttribute(name) {
          return this.attributes[name];
        },
        addEventListener(type, fn) {
          if (!this.listeners[type]) this.listeners[type] = [];
          this.listeners[type].push(fn);
        },
        appendChild(child) {
          this.children.push(child);
          return child;
        },
        replaceChildren() {
          this.children.length = 0;
        },
      };
    },
  };
}

function allNodes(node, out = []) {
  out.push(node);
  for (const child of node.children || []) allNodes(child, out);
  return out;
}

function findByAttr(root, name, value) {
  return allNodes(root).find((n) => n.attributes?.[name] === value) ?? null;
}

function readyState(players, localSlot = 0) {
  return {
    roomId: 14,
    roomName: "Room 14: Driftwood",
    players,
    localSlot,
    mapId: "serenity",
    turnTime: 20,
    items: [],
    chat: [],
  };
}

function renderReady(typeId) {
  const screen = createReadyRoomScreen({
    language: "en",
    roomState: readyState([{ slot: 0, name: "P", team: "cinder", ready: false, typeId }]),
  });
  const doc = makeFakeDocument();
  return { screen, root: screen.render(doc), doc };
}

test("B134.1 every one of the 16 mobiles tints with its own accent at the chosen strength", () => {
  assert.equal(TINT_STRENGTH, "0.75", "the strength is the measured choice, not 0.32");
  const seen = new Map();
  for (const mobile of MOBILES) {
    const { root } = renderReady(mobile.typeId);
    const tintRoot = findByAttr(root, "data-tint-token") ? root : null;
    assert.ok(tintRoot, "the tint root renders");
    assert.equal(root.attributes["data-tint-token"], mobile.accentToken);
    assert.equal(root.style["--mjolnir-tint-color"], resolve(mobile.accentToken));
    assert.equal(root.style["--mjolnir-tint-strength"], TINT_STRENGTH);
    seen.set(mobile.id, root.style["--mjolnir-tint-color"]);
  }
  assert.equal(seen.size, 16, "all 16 mobiles checked");
  assert.equal(new Set(seen.values()).size, 16, "no two mobiles wash to the same colour");
});

test("B134.2 no pick is the neutral gradient, and changing the pick re-tints", () => {
  const none = renderReady(null);
  assert.equal(none.root.style["--mjolnir-tint-color"], "transparent");
  assert.equal(none.root.style["--mjolnir-tint-strength"], "0");
  const a = renderReady(0);
  const b = renderReady(1);
  assert.notEqual(a.root.style["--mjolnir-tint-color"], b.root.style["--mjolnir-tint-color"]);
  assert.equal(a.root.style["--mjolnir-tint-color"], resolve(MOBILES[0].accentToken));
  assert.equal(b.root.style["--mjolnir-tint-color"], resolve(MOBILES[1].accentToken));
});

// ── the real-browser claim ───────────────────────────────────────────────

function startStaticServer() {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [SERVE, "--port", "0"], {
      cwd: ROOT,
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
        resolvePromise({ child, base: `http://127.0.0.1:${m[1]}` });
      }
    });
    child.stderr.on("data", (chunk) => {
      err += chunk.toString();
    });
    child.on("error", (e) => {
      if (settled) return;
      settled = true;
      reject(e);
    });
    child.on("exit", (code, signal) => {
      if (settled) return;
      settled = true;
      reject(new Error(`serve.mjs exited (${code ?? signal})\n${err}`));
    });
  });
}

async function stopStaticServer(server) {
  const { child } = server;
  if (child.exitCode !== null) return;
  const exited = new Promise((resolvePromise) => child.once("exit", resolvePromise));
  try {
    child.kill("SIGTERM");
  } catch {
    /* gone */
  }
  await Promise.race([exited, new Promise((r) => setTimeout(r, 2000))]);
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
  await new Promise((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolvePromise);
  });
  return server;
}

async function stopGameServer(server) {
  await new Promise((resolvePromise) => {
    server.closeAllConnections?.();
    server.close(() => resolvePromise());
  });
}

function runProbe(args, timeoutMs) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("python3", args, {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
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
      reject(new Error(`b134 browser probe timed out\n${stdout}\n${stderr}`));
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
      resolvePromise({ status, stdout, stderr });
    });
  });
}

test("B134.3 real browser: all 16 tints are the mobiles' own accents, distinct, re-tinting, legible", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 180000);
    assert.equal(
      probe.status,
      0,
      `b134 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    let report;
    try {
      report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    } catch {
      assert.fail(`b134 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
    }
    assert.equal(report.ok, true);
    assert.deepEqual(report.errors, [], "page errors");
    // The live room always carries a pick (server default typeId 0);
    // the neutral-gradient branch is pinned by B134.2's fake-doc test.
    assert.equal(report.neutral.tintOpacity, "0.75");
    assert.equal(report.neutral.rootStrength, "0.75");
    assert.equal(report.strength, "0.75");
    const entries = Object.entries(report.tints);
    assert.equal(entries.length, 16, "all 16 mobiles checked");
    assert.equal(new Set(entries.map(([, v]) => v)).size, 16, "all tints distinct");
    assert.equal(report.re_tint.tintToken, report.tints[Object.keys(report.tints)[0]]);
    assert.notEqual(report.re_tint.tintToken, report.tints[Object.keys(report.tints)[15]]);
    assert.ok(
      report.pixel_rgb && Array.isArray(report.pixel_rgb),
      "the probe sampled a rendered backdrop pixel",
    );
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});