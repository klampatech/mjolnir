// tests/b136-ui-icons.test.mjs — B136: the in-game UI reads as icons.
//
// The fake-document unit tests pin the wiring (every control carries a
// drawn glyph from the art pipeline's UI-icon set plus its accessible
// name and tooltip; the key-hint block is gone; the gauge's scale marks
// are the game's own range); the real-Chromium claims (icons + names +
// tooltips at five viewports, width drop, no printed keycaps, gauge
// styling) run in tests/browser/b136_probe.py.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { UI_ICON_BY_ID } from "../art/src/ui-icons/index.js";
import { renderIcon } from "../client/ui/icon.js";
import { createBattleScreen } from "../client/ui/battle.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b136_probe.py");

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

test("B136.1 renderIcon draws the pipeline's shapes with palette fills", () => {
  const doc = makeFakeDocument();
  const svg = renderIcon(UI_ICON_BY_ID.pause, doc);
  assert.equal(svg.tagName, "SVG");
  assert.equal(svg.attributes.viewBox, "0 0 24 24");
  assert.equal(svg.children.length, 2);
  assert.equal(svg.children[0].attributes.d, "M8 6 L10.5 6 L10.5 18 L8 18 Z");
  assert.ok(svg.children[0].attributes.fill.startsWith("#"));
});

test("B136.2 the battle controls are icons with accessible names, no printed keycaps", () => {
  const doc = makeFakeDocument();
  const screen = createBattleScreen({ language: "en", state: { mobile: 0 } });
  const root = screen.render(doc);
  const buttons = allNodes(root).filter((n) => n.tagName === "BUTTON");
  const actions = buttons.map((b) => b.attributes["data-action"]).filter(Boolean);
  for (const action of ["help", "pause", "chat", "spectate", "options"]) {
    const button = buttons.find((b) => b.attributes["data-action"] === action);
    assert.ok(button, `${action} control exists`);
    assert.ok(button.children.some((c) => c.tagName === "SVG"), `${action} has a drawn glyph`);
    assert.ok(button.attributes["aria-label"], `${action} keeps its accessible name`);
    assert.ok(button.attributes.title, `${action} carries a tooltip`);
    assert.equal(button.textContent, "", `${action} prints no words`);
  }
  assert.equal(allNodes(root).filter((n) => n.attributes["data-role"] === "battle-key-hints").length, 0);
  assert.equal(allNodes(root).filter((n) => n.tagName === "KBD").length, 0);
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
      reject(new Error(`b136 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B136.3 real browser: icons with names + tooltips, no keycaps, narrower toolbar, styled gauge", async () => {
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
      `b136 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    let report;
    try {
      report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    } catch {
      assert.fail(`b136 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
    }
    assert.equal(report.ok, true);
    assert.deepEqual(report.errors, [], "page errors");
    const base = report.sizes[1];
    const actions = new Set(base.iconButtons.map((b) => b.action));
    for (const action of ["help", "pause", "chat", "spectate", "options", "skip", "fire"]) {
      assert.ok(actions.has(action), `${action} is an icon control`);
    }
    for (const button of base.iconButtons) {
      assert.ok(button.hasSvg, `${button.action} draws a glyph`);
      assert.ok(button.label, `${button.action} has an accessible name`);
      assert.ok(button.title, `${button.action} has a tooltip`);
      assert.equal(button.text, "", `${button.action} prints no words`);
    }
    assert.equal(base.keyHintCount, 0, "no printed keycaps");
    for (const size of report.sizes) {
      assert.ok(size.controls.right <= size.viewport.w, "controls inside the frame");
      assert.ok(size.controls.left >= 0 && size.controls.top >= 0, "controls inside the frame");
    }
    assert.ok(base.controls.width < 370, `toolbar width dropped: ${base.controls.width}`);
    assert.ok(base.gauge.shadow, "the gauge carries the inverted drop shadow");
    assert.ok((base.gauge.fillTransition || "").includes("width"), "named motion on the fill");
    assert.deepEqual(base.gauge.scaleLabels, ["0", "25", "50", "75", "100"]);
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});