// tests/b88-mobiles-readable.test.mjs — B88: the mobiles are readable.
//
// Criteria 1-5 are proven on the runtime surface: every mobile's drawn
// silhouette is ≥ 44 px tall, its hull and barrel are distinguishable (the
// barrel protrudes and renders dark pixels outside the hull), the rim light
// sits on the sunlit side with contrast against the dark body/ground, the
// mobile stands on its terrain surface, and the HUD's name plate is attached
// to the active mobile. Criterion 6's live 1280×720 screenshot is captured
// and measured in headless Chromium through tests/browser/b88_probe.py
// (fail-closed when Chromium cannot launch).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { MOBILES, BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { resolve } from "../art/src/palette.js";
import {
  buildFrame,
  MOBILE_RENDER_SCALE,
} from "../client/render/canvas2d.js";
import { createHud } from "../client/ui/hud.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const PROBE = join(REPO, "tests", "browser", "b88_probe.py");

const MIN_READABLE_HEIGHT_PX = 44;

function parsePoints(path) {
  const nums = (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
  return pts;
}

function bbox(pts) {
  const xs = pts.map(([x]) => x);
  const ys = pts.map(([, y]) => y);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
}

function luma(hex) {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * ((n >> 16) & 0xff) + 0.7152 * ((n >> 8) & 0xff) + 0.0722 * (n & 0xff);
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

function allNodes(root, out = []) {
  out.push(root);
  for (const child of root.children || []) allNodes(child, out);
  return out;
}

function findByAttr(root, name, value) {
  return allNodes(root).find((n) => n.attributes?.[name] === value);
}

// ── 1. at least 44 px tall, with the reasoning stated ──────────────────────

test("B88.1 every mobile is drawn at least 44 px tall on a 1280x720 frame", () => {
  // Reasoning: the source viewBox is 64×48 and B69 draws it at
  // MOBILE_RENDER_SCALE = 2.5 (160×120 px). The body polygon alone is
  // 30–38 source units tall (×2.5 = 75–95 px), and the full silhouette
  // (including bore/accent) is taller still; every mobile clears the 44 px
  // bar by a wide margin (and B69's own floor is 64 px).
  assert.equal(MOBILE_RENDER_SCALE, 2.5);
  const heights = MOBILES.map((mobile) => {
    const silhouettes = mobile.shapes.filter((s) => s.role === "silhouette");
    const box = bbox(silhouettes.flatMap((s) => parsePoints(s.path)));
    return { name: mobile.name, px: box.height * MOBILE_RENDER_SCALE };
  });
  const min = Math.min(...heights.map((h) => h.px));
  const max = Math.max(...heights.map((h) => h.px));
  assert.ok(min >= MIN_READABLE_HEIGHT_PX, `minimum silhouette height ${min}px ≥ 44px`);
  assert.ok(min >= 60, `every mobile clears 60px (min ${min}px)`);
  assert.ok(max <= 120, `no silhouette overflows its 120px box (max ${max}px)`);
  // The shortest and tallest mobiles are both comfortably readable.
  for (const entry of heights) {
    assert.ok(entry.px >= MIN_READABLE_HEIGHT_PX, `${entry.name}: ${entry.px}px ≥ 44px`);
  }
});

// ── 2. hull and barrel distinguishable; clear of the terrain ───────────────

test("B88.2 every mobile's hull and barrel are distinguishable and the silhouette separates from the terrain", () => {
  for (const mobile of MOBILES) {
    const body = mobile.shapes.find((s) => s.tag === "body");
    const bore = mobile.shapes.find((s) => s.tag === "bore");
    assert.ok(body && bore, `${mobile.name}: body and bore paths exist`);
    const bodyBox = bbox(parsePoints(body.path));
    const boreBox = bbox(parsePoints(bore.path));
    const rear = mobile.facing === "rear";
    const protrusionUnits = rear
      ? bodyBox.minX - boreBox.minX
      : boreBox.maxX - bodyBox.maxX;
    const thicknessUnits = boreBox.maxY - boreBox.minY;
    assert.ok(
      protrusionUnits * MOBILE_RENDER_SCALE >= 7,
      `${mobile.name}: barrel protrudes ${(protrusionUnits * MOBILE_RENDER_SCALE).toFixed(1)}px ≥ 7px`,
    );
    assert.ok(
      thicknessUnits * MOBILE_RENDER_SCALE >= 20,
      `${mobile.name}: barrel is ${(thicknessUnits * MOBILE_RENDER_SCALE).toFixed(1)}px thick ≥ 20px`,
    );
    // The silhouette is near-black against the lighter terrain layers, and
    // its rim light is the key light on the sunlit side.
    assert.ok(luma(resolve("fill.far")) - luma(resolve("fill.near")) >= 15);
    assert.ok(luma(resolve("fill.mid")) - luma(resolve("fill.near")) >= 10);
  }
  // The command stream draws the rim copy behind the black body for all 16
  // mobiles, with the lit offset toward the sun (B36/B69 pin the direction).
  for (const mobile of MOBILES) {
    const frame = buildFrame({
      camera: { x: 0, y: 0 },
      progress: 0,
      weather: 0,
      time: 0,
      terrain: { heights: new Array(128).fill(40) },
      mobiles: [
        {
          id: "m",
          typeId: mobile.typeId,
          x: 200,
          y: 388,
          facing: mobile.typeId === 2 || mobile.typeId === 15 ? "left" : "right",
          seatColor: "#FF4D4D",
        },
      ],
      projectiles: [],
    });
    const commands = frame.passes[3].commands;
    const rim = commands.find((c) => c.sceneRole === "mobile-rim-shadow");
    const body = commands.find((c) => c.sceneRole === "mobile-body");
    const bore = commands.find(
      (c) => c.sceneRole === "mobile-body" && c.path.includes("M") && c !== body,
    );
    assert.ok(rim, `${mobile.name}: rim copy drawn`);
    assert.equal(rim.fill, resolve("design.rim"), `${mobile.name}: rim is the key light`);
    assert.ok(bore, `${mobile.name}: hull and barrel are separate silhouette shapes`);
    assert.ok(commands.indexOf(rim) < commands.indexOf(body), `${mobile.name}: rim behind body`);
  }
});

// ── 3. name plate attached to the active mobile ────────────────────────────

test("B88.3 the HUD name plate is attached to the active mobile, not fixed in the sky", () => {
  const base = {
    source: "server",
    mobile: 0,
    shot: "S1",
    angle: 32,
    power: 60,
    players: [],
  };
  const left = createHud({
    ...base,
    mobileAnchor: { x: 249, y: 418, facing: "right", typeId: 0 },
  }).render(makeFakeDocument());
  const labelL = findByAttr(left, "data-panel", "mobile-label");
  assert.ok(labelL, "the mobile label panel renders");
  assert.equal(labelL.attributes["data-attached"], "true");
  assert.equal(labelL.attributes["data-anchor-x"], "249");
  assert.equal(labelL.attributes["data-anchor-y"], "418");
  // 160px-wide mobile box centred at 249+80; 130px plate centred over it.
  assert.equal(parseFloat(labelL.style.left), 264, "plate left centres over the mobile");
  // Mobile top is y-100; plate bottom sits 6px above it (top = y-154).
  assert.equal(parseFloat(labelL.style.top), 264, "plate top sits just above the mobile");
  assert.equal(parseFloat(labelL.style.width), 130);
  assert.equal(parseFloat(labelL.style.height), 48);
  const stem = findByAttr(left, "data-role", "mobile-label-stem");
  assert.ok(stem, "a stem tethers the plate to the mobile");
  assert.equal(parseFloat(stem.style.left), 264 + 65 - 1);
  assert.equal(parseFloat(stem.style.top), 264 + 48);
  assert.equal(parseFloat(stem.style.height), 28);
  assert.equal(parseFloat(stem.style.top) + parseFloat(stem.style.height), 340);
  // The stem reaches into the mobile's top (box top = 418-100 = 318).
  assert.ok(parseFloat(stem.style.top) + parseFloat(stem.style.height) > 318 - 2);

  // A right-side mobile moves the plate with it — not the fixed (270,180).
  const right = createHud({
    ...base,
    mobile: 5,
    mobileAnchor: { x: 898, y: 448, facing: "left", typeId: 5 },
  }).render(makeFakeDocument());
  const labelR = findByAttr(right, "data-panel", "mobile-label");
  assert.equal(labelR.attributes["data-attached"], "true");
  assert.equal(parseFloat(labelR.style.left), 898 + 80 - 65);
  assert.equal(parseFloat(labelR.style.top), 448 - 100 - 48 - 6);
  assert.notEqual(parseFloat(labelR.style.top), 180, "not the old fixed sky position");
  assert.notEqual(parseFloat(labelR.style.left), parseFloat(labelL.style.left));

  // Without an anchor the HUD still renders (unit-test fixture fallback).
  const bare = createHud(base).render(makeFakeDocument());
  const bareLabel = findByAttr(bare, "data-panel", "mobile-label");
  assert.ok(bareLabel);
  assert.equal(bareLabel.attributes["data-attached"], undefined);
});

// ── 4. live headless-Chromium frame ────────────────────────────────────────

async function startGameServer() {
  const server = createHostServer({ host: "127.0.0.1", port: 0, turnClock: false });
  await new Promise((resolveStart, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveStart);
  });
  return server;
}

async function stopGameServer(server) {
  await new Promise((resolveStop) => {
    server.closeAllConnections?.();
    server.close(() => resolveStop());
  });
}

function runProbe(args, timeoutMs, env = process.env) {
  return new Promise((resolveRun, reject) => {
    const child = spawn("python3", args, { cwd: REPO, stdio: ["ignore", "pipe", "pipe"], env });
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
      reject(new Error(`b88 browser probe timed out\n${stdout}\n${stderr}`));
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
      resolveRun({ status, stdout, stderr });
    });
  });
}

function pngSize(path) {
  const buf = readFileSync(path);
  assert.ok(buf.length > 24);
  assert.equal(buf.toString("ascii", 1, 4), "PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test("B88.4 real browser: the live frame's two mobiles are ≥ 44 px tall, have a distinct hull and barrel, a lit rim, and an attached name plate", async () => {
  const server = await startGameServer();
  const dir = mkdtempSync(join(tmpdir(), "b88-battle-"));
  const shot = join(dir, "battle.png");
  try {
    const url = `http://127.0.0.1:${server.address().port}/`;
    const probe = await runProbe([PROBE, url, shot], 60000);
    assert.equal(
      probe.status,
      0,
      `b88 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
    assert.deepEqual(report.errors.console_errors, [], "zero console errors");
    assert.deepEqual(report.errors.page_errors, [], "zero page errors");
    assert.deepEqual(report.errors.bad_responses, [], "no failed assets");
    assert.deepEqual(report.errors.failed_requests, [], "no failed requests");

    assert.equal(report.mobiles.length, 2, "two mobiles drawn in the live frame");
    for (const m of report.mobiles) {
      // Criterion 1: at least 44 px tall above its terrain surface.
      assert.ok(
        m.darkHeight >= MIN_READABLE_HEIGHT_PX,
        `mobile ${m.id}: drawn height ${m.darkHeight}px ≥ 44px`,
      );
      assert.ok(m.dark >= 200, `mobile ${m.id}: dark silhouette pixels (${m.dark})`);
      assert.ok(
        m.darkTop <= m.surface - MIN_READABLE_HEIGHT_PX,
        `mobile ${m.id}: rises above the ground line (${m.darkTop} vs ${m.surface})`,
      );
      // Criterion 2: hull/barrel are separate shapes; the barrel protrudes
      // beyond the hull and has real dark pixels there; the silhouette
      // contrasts with the scene behind it.
      assert.ok(m.protrusion >= 7, `mobile ${m.id}: barrel protrudes ${m.protrusion.toFixed(1)}px`);
      assert.ok(m.barrelThickness >= 20, `mobile ${m.id}: barrel ${m.barrelThickness.toFixed(1)}px thick`);
      assert.ok(m.protrArea > 0, `mobile ${m.id}: barrel protrusion region measurable`);
      assert.ok(
        m.protrDark >= m.protrArea * 0.25,
        `mobile ${m.id}: barrel renders dark pixels outside the hull (${m.protrDark}/${m.protrArea})`,
      );
      assert.ok(
        m.backgroundLuma >= m.bodyLuma + 25,
        `mobile ${m.id}: silhouette contrasts with the scene behind it (${m.backgroundLuma} vs ${m.bodyLuma})`,
      );
      // Criterion 3: rim light on the sunlit side, strong against dark ground.
      assert.ok(m.rim >= 20, `mobile ${m.id}: rim pixels (${m.rim})`);
      assert.equal(
        Math.sign(m.rimSide),
        Math.sign(m.sunSide),
        `mobile ${m.id}: rim is on the sunlit side (${m.rimSide} vs ${m.sunSide})`,
      );
      assert.ok(
        m.rimContrast >= 20,
        `mobile ${m.id}: rim separates from the dark body/ground (luma +${m.rimContrast.toFixed(1)})`,
      );
      // Criterion 4: drawn at its real position with feet on the surface.
      assert.ok(
        Math.abs(m.surface - m.surfaceExpected) <= 12,
        `mobile ${m.id}: stands on its terrain surface (${m.surface} vs ${m.surfaceExpected})`,
      );
      assert.ok(
        Math.abs(m.darkBottom - m.surface) <= 16,
        `mobile ${m.id}: feet reach the surface (${m.darkBottom} vs ${m.surface})`,
      );
    }

    // Criterion 5: the name plate is attached to the active mobile. The
    // canvas is CSS-scaled to the viewport (1256×707 at 1280×720), so map
    // the world mobile box through the canvas rect to screen coordinates.
    const label = report.label;
    assert.ok(label, "the mobile name plate is rendered");
    assert.equal(label.attached, "true", "the plate is anchored to the mobile");
    const active = report.mobiles.find((m) => m.id === report.activeMobileId);
    assert.ok(active, "the active mobile is in the rendered frame");
    const cr = report.canvasRect;
    const sx = (x) => cr.x + x * (cr.w / 1280);
    const sy = (y) => cr.y + y * (cr.h / 720);
    const mobileLeft = sx(active.x);
    const mobileRight = sx(active.x + 160);
    const mobileTop = sy(active.y - 100);
    const labelCenterX = label.rect.x + label.rect.w / 2;
    assert.ok(
      labelCenterX >= mobileLeft && labelCenterX <= mobileRight,
      `plate centre ${labelCenterX.toFixed(1)} sits over the mobile ${mobileLeft.toFixed(1)}..${mobileRight.toFixed(1)}`,
    );
    assert.ok(
      label.rect.x < mobileRight && label.rect.right > mobileLeft,
      "the plate overlaps the mobile horizontally (attached to it)",
    );
    const gap = mobileTop - label.rect.bottom;
    assert.ok(
      gap >= -8 && gap <= 16,
      `plate sits directly above the mobile (gap ${gap.toFixed(1)}px), not floating in the sky`,
    );
    assert.ok(label.stem, "the plate's stem is rendered");
    assert.ok(
      label.stem.x >= mobileLeft && label.stem.x <= mobileRight,
      "the stem is over the mobile",
    );
    assert.ok(
      Math.abs(label.stem.y - label.rect.bottom) <= 2,
      "the stem starts at the plate's bottom",
    );
    assert.ok(
      label.stem.bottom >= mobileTop - 2,
      `the stem reaches the mobile (stem bottom ${label.stem.bottom.toFixed(1)}, mobile top ${mobileTop.toFixed(1)})`,
    );
    assert.ok(Math.abs(label.rect.y - 180) > 10, "the plate is not at the old fixed sky point");

    // Criterion 6: a real 1280×720 screenshot exists for the manual check.
    assert.ok(report.screenshotBytes > 10000, "a real screenshot was captured");
    assert.deepEqual(pngSize(shot), { width: 1280, height: 720 }, "screenshot is 1280×720");
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await stopGameServer(server);
  }
});

test("B88.4b the browser test FAILS when the browser cannot launch (never skips)", async () => {
  const probe = await runProbe(
    [PROBE, "http://127.0.0.1:1/", "/tmp/b88-unused.png"],
    15000,
    { ...process.env, PLAYWRIGHT_BROWSERS_PATH: "/nonexistent-browser-path" },
  );
  assert.notEqual(
    probe.status,
    0,
    `probe must fail when Chromium cannot launch:\n${probe.stdout}\n${probe.stderr}`,
  );
  assert.equal(probe.stdout.trim(), "", "no JSON report is produced without a browser");
});
