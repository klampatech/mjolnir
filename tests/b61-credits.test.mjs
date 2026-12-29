// tests/b61-credits.test.mjs — B61: the Credits panel opens and closes.
//
// The browser probe loads the real booted client in headless Chromium and
// drives title → Credits → close with real pointer clicks, observing the
// re-render (a new title root) and the state passed to the screen. The
// unit part asserts the title screen accepts the credits state in its
// options and emits the toggle callbacks.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { createTitleScreen } from "../client/ui/title.js";
import { translate } from "../art/src/ui/i18n.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const PROBE = join(REPO, "tests", "browser", "b61_probe.py");

function makeFakeDocument() {
  const node = (tag) => ({
    tagName: String(tag).toUpperCase(),
    id: "",
    textContent: "",
    attributes: {},
    children: [],
    listeners: {},
    style: {},
    value: "",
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
  });
  return { createElement: node };
}

function allNodes(node, out = []) {
  out.push(node);
  for (const child of node.children || []) allNodes(child, out);
  return out;
}

function attrOf(node, name) {
  if (!node) return undefined;
  if (typeof node.getAttribute === "function") {
    const v = node.getAttribute(name);
    if (v !== undefined && v !== null) return v;
  }
  return node.attributes?.[name];
}

function fire(node, type, event = {}) {
  for (const fn of node?.listeners?.[type] ?? []) fn(event);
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
      reject(new Error(`b61 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B61.1 real browser: title → Credits opens the panel via a re-render and its close returns to the title", async () => {
  const server = await startGameServer();
  try {
    const port = server.address().port;
    const url = `http://127.0.0.1:${port}/`;
    const probe = await runProbe([PROBE, url], 60000);
    assert.equal(
      probe.status,
      0,
      `b61 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());

    assert.deepEqual(report.events.console_errors, [], "zero console errors");
    assert.deepEqual(report.events.page_errors, [], "zero page errors");
    assert.deepEqual(report.events.bad_responses, [], "no failed asset requests");

    assert.equal(report.before.screen, "title");
    assert.equal(report.before.creditsOpenAttr, "false");
    assert.equal(report.before.panel, null, "no credits panel before the click");

    const opened = report.opened;
    assert.equal(opened.screen, "title", "stays on the title screen");
    assert.equal(opened.overlay, null);
    assert.equal(opened.creditsOpenAttr, "true", "title receives the open credits state");
    assert.equal(opened.titleRootReplaced, true, "the title re-rendered on the credits toggle");
    assert.ok(opened.panel, "the credits panel appears");
    assert.ok(Math.abs(opened.panel.rect.w - 520) <= 2, `panel width 520, got ${opened.panel.rect.w}`);
    assert.ok(Math.abs(opened.panel.rect.h - 380) <= 2, `panel height 380, got ${opened.panel.rect.h}`);
    assert.equal(opened.panel.title, translate("en", "title.credits"));
    assert.equal(opened.panel.body, translate("en", "title.creditsBody"));
    assert.ok(opened.close, "the close control exists");
    assert.ok(
      opened.close.text.includes(translate("en", "title.creditsClose")),
      "the close control is labelled",
    );

    const closed = report.closed;
    assert.equal(closed.screen, "title", "close stays on the title screen");
    assert.equal(closed.creditsOpenAttr, "false", "title receives the closed credits state");
    assert.equal(closed.titleRootReplaced, true, "the title re-rendered on close");
    assert.equal(closed.panel, null, "the credits panel is dismissed");
  } finally {
    await stopGameServer(server);
  }
});

test("B61.2 title accepts the credits state via options and emits the toggle callbacks", () => {
  const calls = [];
  const screen = createTitleScreen({
    language: "en",
    creditsOpen: true,
    onCredits: () => calls.push("open"),
    onCreditsClose: () => calls.push("close"),
  });
  assert.equal(screen.isCreditsOpen(), true, "initial credits state comes from options");
  const openRoot = screen.render(makeFakeDocument());
  assert.equal(attrOf(openRoot, "data-credits-open"), "true");
  const panel = allNodes(openRoot).find((n) => attrOf(n, "data-credits") === "true");
  assert.ok(panel, "the screen renders the credits panel when handed creditsOpen: true");
  const closeButton = allNodes(openRoot).find((n) => attrOf(n, "data-action") === "credits-close");
  assert.ok(closeButton, "the panel has its close control");
  fire(closeButton, "click", {});
  assert.deepEqual(calls, ["close"], "closing emits onCreditsClose");
  assert.equal(screen.isCreditsOpen(), false);

  const closedRoot = screen.render(makeFakeDocument());
  assert.equal(attrOf(closedRoot, "data-credits-open"), "false");
  assert.equal(
    allNodes(closedRoot).find((n) => attrOf(n, "data-credits") === "true"),
    undefined,
    "the closed re-render has no credits panel",
  );

  screen.activate("credits");
  assert.deepEqual(calls, ["close", "open"], "activating credits emits onCredits");
  assert.equal(screen.isCreditsOpen(), true);
});
