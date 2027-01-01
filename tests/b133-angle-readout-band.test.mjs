// tests/b133-angle-readout-band.test.mjs — B133: the angle readout is
// coloured by the optimal band.
//
// Criterion 1: the readout's text colour follows the band state — band
//   colour (accent.heal) inside the true-angle band, out-of-band colour
//   (accent.danger) outside it.
// Criterion 2: it uses the existing bandState()/data-state source — the
//   colour comes from the same markerColorFor()/bandStateFor() path the
//   label uses; no second source of truth.
// Criterion 3: the readout shows the TRUE band, never the aim clamp.
// Criterion 4: a real-browser probe asserts the computed colour in both
//   states (fail-closed).
// Criterion 5: legibility against the HUD panel is measured (WCAG contrast
//   in the probe), not assumed.
//
// The fake-document unit tests pin the text and colour wiring; the real
// Chromium claims run in tests/browser/b133_probe.py.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { resolve } from "../art/src/palette.js";
import { createAimWidget } from "../client/ui/aim.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b133_probe.py");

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

// typeId 0, shot S1: the true-angle band is 25..40 inside the clamp
// 10..55 — angle 0 is out of band, 30 is in band.
function mountAim(angle = 0) {
  const doc = makeFakeDocument();
  const widget = createAimWidget({
    mobile: 0,
    shot: "S1",
    angle,
    power: 60,
    measure: () => ({ left: 0, width: 320 }),
  });
  const root = widget.render(doc);
  return { doc, root };
}

function moveAimTo(root, angle) {
  const track = findByAttr(root, "data-role", "clamp-track");
  const handlers = track.listeners.pointermove ?? [];
  assert.ok(handlers.length > 0, "the track has a pointermove handler");
  const clientX = (angle / 180) * 320; // pointerToAngle maps the full axis
  for (const fn of handlers) fn({ clientX });
}

test("B133.1 the readout shows the true-angle band, never the aim clamp", () => {
  const { root } = mountAim(0);
  const readout = findByAttr(root, "data-role", "angle");
  assert.equal(readout.textContent, "0° (25-40)", "rest readout is the band");
  moveAimTo(root, 30);
  assert.equal(readout.textContent, "30° (25-40)", "readout follows the angle and shows the band");
});

test("B133.2 the readout colour follows the band state (single source)", () => {
  const { root } = mountAim(0);
  const readout = findByAttr(root, "data-role", "angle");
  const label = findByAttr(root, "data-role", "band-state");
  // Angle 0 is outside the 25..40 band → out-of-band colour, and the
  // label and readout share the same colour.
  assert.equal(readout.style.color, resolve("accent.danger"));
  assert.equal(label.style.color, resolve("accent.danger"));
  assert.equal(label.textContent, "outside true band");

  moveAimTo(root, 30);
  assert.equal(readout.style.color, resolve("accent.heal"));
  assert.equal(label.style.color, resolve("accent.heal"));
  assert.equal(label.textContent, "full damage");
  assert.equal(root.attributes["data-state"], "in-band");

  moveAimTo(root, 50);
  assert.equal(readout.style.color, resolve("accent.danger"));
  assert.equal(label.textContent, "outside true band");
});

// ── the real-browser claim ───────────────────────────────────────────────

function runProbe(args, timeoutMs) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("python3", args, {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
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
      reject(new Error(`b133 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B133.4 real browser: the readout colour follows the band in both states and is legible", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 150000);
  assert.equal(
    probe.status,
    0,
    `b133 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
  );
  let report;
  try {
    report = JSON.parse(probe.stdout.trim());
  } catch {
    assert.fail(`b133 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
  }
  assert.equal(report.ok, true);
  assert.deepEqual(report.errors, [], "page errors");
  assert.equal(report.out_band.state, "out-of-band");
  assert.equal(report.out_band.color, report.tokens.dangerRgb);
  assert.equal(report.out_band.text, "10° (25-40)");
  assert.equal(report.in_band.state, "in-band");
  assert.equal(report.in_band.color, report.tokens.healRgb);
  assert.equal(report.in_band.text, "30° (25-40)");
  assert.equal(report.out_band_2.state, "out-of-band");
  assert.equal(report.out_band_2.color, report.tokens.dangerRgb);
  assert.equal(report.out_band_2.text, "50° (25-40)");
    assert.ok(report.contrast_heal >= 4.5, `band colour contrast: ${report.contrast_heal}`);
    assert.ok(report.contrast_danger >= 4.5, `out-of-band contrast: ${report.contrast_danger}`);
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});