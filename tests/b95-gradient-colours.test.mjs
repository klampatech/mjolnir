// tests/b95-gradient-colours.test.mjs — B95: the gradient's colours
// transition in a loop.
//
// The claim is that the menu background's gradient COLOURS drift stop by
// stop from one set to the next and back, on a slow seamless CSS loop shared
// by every menu, and that reduced motion holds the base set still. The
// machine-checkable part is pinned here in node; the pixels, the running CSS
// animation (in chromium, webkit and firefox), the two-moment colour sample
// and the seamless wrap are measured in headless browsers by
// tests/browser/b95_probe.py. The probe FAILS (non-zero, no JSON) when a
// browser cannot launch — it never skips.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { resolve as resolveToken } from "../art/src/palette.js";
import { createMenuBackground } from "../art/src/ui/menuBackground.js";
import { MOTION_TIMINGS, MOTION_CSS_VARS } from "../art/src/ui/motion.js";
import { createTitleScreen } from "../client/ui/title.js";
import { createServerSelectScreen } from "../client/ui/serverSelect.js";
import { createRoomListScreen } from "../client/ui/roomList.js";
import { createReadyRoomScreen } from "../client/ui/readyRoom.js";
import { createStoreScreen } from "../client/ui/store.js";
import { createResultsScreen } from "../client/ui/results.js";
import { createSettingsScreen } from "../client/ui/settings.js";
import { createHelpScreen } from "../client/ui/help.js";
import { createMemoryStorage } from "../art/src/ui/preferences.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b95_probe.py");
const CSS_PATH = join(REPO, "client", "styles.css");
const MENU_BG_SRC = join(REPO, "art", "src", "ui", "menuBackground.js");
const VERDICTS = join(REPO, "docs", "playtest", "screenshot-verdicts.md");
const css = readFileSync(CSS_PATH, "utf8");

const BASE = ["design.dusk", "design.plum", "design.clay"];
const NEXT = ["design.plum", "design.clay", "design.dusk"];

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

function gradientCssTokens(tokens) {
  return `linear-gradient(160deg, ${resolveToken(tokens[0])} 20%, ${resolveToken(tokens[1])} 52%, ${resolveToken(tokens[2])} 80%)`;
}

function gradientCssComputed(tokens) {
  return `linear-gradient(160deg, ${hexRgb(resolveToken(tokens[0]))} 20%, ${hexRgb(resolveToken(tokens[1]))} 52%, ${hexRgb(resolveToken(tokens[2]))} 80%)`;
}

function makeFakeDocument() {
  function node(tag) {
    return {
      tagName: String(tag).toUpperCase(),
      id: "",
      textContent: "",
      attributes: {},
      children: [],
      listeners: {},
      style: {},
      hidden: false,
      value: "",
      checked: false,
      setAttribute(name, value) {
        this.attributes[name] = String(value);
        if (name === "id") this.id = String(value);
      },
      getAttribute(name) {
        return this.attributes[name];
      },
      addEventListener(type, fn) {
        (this.listeners[type] ||= []).push(fn);
      },
      appendChild(child) {
        this.children.push(child);
        return child;
      },
      replaceChildren() {
        this.children.length = 0;
      },
    };
  }
  return { createElement: node, documentElement: node("html") };
}

function allNodes(node, out = []) {
  out.push(node);
  for (const child of node.children || []) allNodes(child, out);
  return out;
}

function attrOf(node, name) {
  return node && typeof node.getAttribute === "function"
    ? node.getAttribute(name)
    : node?.attributes?.[name];
}

function findAttr(root, name, value) {
  return allNodes(root).find((n) => attrOf(n, name) === value);
}

function menuLayers(root, label) {
  const bg = findAttr(root, "data-family", "menuBackground");
  assert.ok(bg, `${label}: has the menu background`);
  const gradient = allNodes(bg).find((n) => attrOf(n, "data-layer") === "gradient");
  const shift = allNodes(bg).find((n) => attrOf(n, "data-layer") === "gradient-shift");
  const pattern = allNodes(bg).find((n) => attrOf(n, "data-layer") === "pattern");
  assert.ok(gradient, `${label}: has the base gradient layer`);
  assert.ok(shift, `${label}: has the colour-drift gradient layer`);
  assert.ok(pattern, `${label}: has the icon pattern layer`);
  return { bg, gradient, shift, pattern };
}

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

function runProbe(args, timeoutMs, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", args, {
      cwd: REPO,
      stdio: ["ignore", "pipe", "pipe"],
      env,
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
      reject(new Error(`b95 browser probe timed out\n${stdout}\n${stderr}`));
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

function pngSize(path) {
  const buf = readFileSync(path);
  assert.ok(buf.length > 24, "PNG has a header");
  assert.equal(buf.toString("ascii", 1, 4), "PNG", "file is a PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function parseReport(probe) {
  assert.equal(
    probe.status,
    0,
    `b95 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
  );
  return JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
}

// ───────────────────────────── 1. the colour-stop transition ─────────────────────────────

test("B95.1 the gradient has a base set and a next set at the design's 20/52/80 positions, cross-fading to the next set and back", () => {
  const doc = makeFakeDocument();
  const bg = createMenuBackground({ icon: "hammer" });
  const el = bg.render(doc);
  const { gradient, shift, pattern } = menuLayers(el, "kit background");

  // Base set is the design's dusk/plum/clay at 20/52/80.
  assert.equal(gradient.style.backgroundImage, gradientCssTokens(BASE));
  assert.match(gradient.style.backgroundImage, /linear-gradient\(160deg/);
  assert.match(gradient.style.backgroundImage, /20%/);
  assert.match(gradient.style.backgroundImage, /52%/);
  assert.match(gradient.style.backgroundImage, /80%/);

  // Next set is plum/clay/dusk at the SAME stop positions and angle.
  assert.equal(shift.style.backgroundImage, gradientCssTokens(NEXT));
  assert.match(shift.style.backgroundImage, /linear-gradient\(160deg/);
  assert.match(shift.style.backgroundImage, /20%/);
  assert.match(shift.style.backgroundImage, /52%/);
  assert.match(shift.style.backgroundImage, /80%/);
  assert.notEqual(
    shift.style.backgroundImage,
    gradient.style.backgroundImage,
    "the next set is a different set of colours",
  );
  for (const token of ["design.dusk", "design.plum", "design.clay"]) {
    const hex = resolveToken(token);
    assert.ok(
      shift.style.backgroundImage.includes(hex) || gradient.style.backgroundImage.includes(hex),
      `${token} (${hex}) is a palette token in the gradient`,
    );
  }

  // The shift layer fades in over the base and back out on a CSS loop; the
  // spin is kept in step on both layers.
  assert.ok(shift.style.animation.includes("mjolnir-gradient-colours"));
  assert.ok(shift.style.animation.includes(MOTION_CSS_VARS.gradientColours));
  assert.ok(shift.style.animation.includes("mjolnir-gradient-spin"));
  assert.ok(shift.style.animation.includes(MOTION_CSS_VARS.gradientRotation));
  assert.ok(gradient.style.animation.includes(MOTION_CSS_VARS.gradientRotation));
  assert.ok(pattern.style.animation.includes(MOTION_CSS_VARS.watermarkDrift));

  // The keyframes loop: opacity 0 at both ends (seamless wrap) and 1 at the
  // peak — the next set at full strength halfway through the cycle.
  const keyframes = css.match(/@keyframes mjolnir-gradient-colours\s*\{([\s\S]*?)\n\}/);
  assert.ok(keyframes, "styles.css declares the mjolnir-gradient-colours keyframes");
  const body = keyframes[1];
  const frames = [...body.matchAll(/([0-9]+%)\s*(?:,\s*([0-9]+%)\s*)?\{\s*opacity:\s*([0-9.]+);/g)].map(
    (m) => ({ stops: [m[1], m[2]].filter(Boolean), opacity: m[3] }),
  );
  const flat = frames.flatMap((f) => f.stops.map((s) => ({ stop: s, opacity: f.opacity })));
  const at0 = flat.find((f) => f.stop === "0%");
  const at50 = flat.find((f) => f.stop === "50%");
  const at100 = flat.find((f) => f.stop === "100%");
  assert.ok(at0 && at50 && at100, "keyframes define 0%, 50% and 100%");
  assert.equal(at0.opacity, "0", "the loop starts at the base set (no overlay)");
  assert.equal(at50.opacity, "1", "the next set is full halfway through the loop");
  assert.equal(at100.opacity, "0", "the loop ends where it started — no seam");
  assert.equal(at100.opacity, at0.opacity, "the wrap-around is the same colour set");
  assert.match(
    shift.style.animation,
    /mjolnir-gradient-colours var\(--mjolnir-motion-gradient-colours\) ease-in-out infinite/,
  );
});

test("B95.2 the cycle is slow (tens of seconds) and eased, not a flicker", () => {
  assert.equal(MOTION_TIMINGS.gradientColours, 32, "one named 32 s timing");
  assert.equal(MOTION_CSS_VARS.gradientColours, "--mjolnir-motion-gradient-colours");
  assert.match(css, /--mjolnir-motion-gradient-colours:\s*32s;/);
  assert.ok(MOTION_TIMINGS.gradientColours >= 10, "the cycle is tens of seconds");
  assert.ok(MOTION_TIMINGS.gradientColours <= 120, "the cycle is not minutes long");
  assert.ok(MOTION_TIMINGS.gradientColours !== 0, "a real cycle");
  // Eased at the ends so no stop jumps or steps.
  assert.match(css, /mjolnir-gradient-colours\s+var\(--mjolnir-motion-gradient-colours\)\s+ease-in-out\s+infinite/);
  // Every animation in the stylesheet still uses a named timing and var.
  for (const m of css.matchAll(/animation\s*:\s*([^;]+);/g)) {
    const value = m[1].trim();
    if (/^none\b/.test(value)) continue;
    assert.match(value, /var\(--mjolnir-motion-/, `animation ${value} uses a named timing`);
    assert.doesNotMatch(value, /\b\d+(?:\.\d+)?m?s\b/, `animation ${value} has a raw duration`);
  }
});

// ───────────────────────────── 2. one system for every menu ─────────────────────────────

test("B95.3 every menu — title, server select, lobby, ready room, shop, settings, results, help and credits — shares the one transitioning background", () => {
  const doc = makeFakeDocument();
  const screens = [
    ["title", () => createTitleScreen({ language: "en" }).render(doc)],
    ["credits", () => createTitleScreen({ language: "en", creditsOpen: true }).render(doc)],
    [
      "serverSelect",
      () =>
        createServerSelectScreen({
          language: "en",
          servers: [{ id: "s1", name: "Lantern Rock", subtitle: "Beginners", populationPercent: 42, full: false }],
        }).render(doc),
    ],
    [
      "roomList",
      () =>
        createRoomListScreen({
          language: "en",
          rooms: [{ id: "r1", name: "Hollow welcome", mode: "Solo", stageName: "Hollow", players: 3, max: 4, state: "waiting" }],
          friends: [],
          chat: [],
        }).render(doc),
    ],
    [
      "readyRoom",
      () =>
        createReadyRoomScreen({
          language: "en",
          roomState: {
            roomId: 14,
            roomName: "Room 14: Driftwood",
            players: [{ slot: 0, name: "Kiko", team: "cinder", ready: false, typeId: 4 }],
            localSlot: 0,
            mapId: "serenity",
            turnTime: 20,
            items: [],
            chat: [],
          },
        }).render(doc),
    ],
    [
      "store",
      () =>
        createStoreScreen({
          language: "en",
          items: [{ id: "dawn-ridge", name: "Dawn Ridge", category: "banner", price: 1200, stat: "Attack +3" }],
          gold: 4210,
          pearls: 30,
        }).render(doc),
    ],
    [
      "results",
      () =>
        createResultsScreen({
          language: "en",
          payload: { winner: "Kiko", scores: [{ name: "Kiko", score: 1240 }], goldEarned: 560 },
        }).render(doc),
    ],
    ["settings", () => createSettingsScreen({ storage: createMemoryStorage(), language: "en" }).render(doc)],
    ["help", () => createHelpScreen({ language: "en" }).render(doc)],
  ];

  const seenAnimations = new Set();
  for (const [name, render] of screens) {
    const root = render();
    const { bg, gradient, shift, pattern } = menuLayers(root, name);
    assert.equal(gradient.style.backgroundImage, gradientCssTokens(BASE), `${name}: base gradient`);
    assert.equal(shift.style.backgroundImage, gradientCssTokens(NEXT), `${name}: next gradient`);
    assert.ok(shift.style.animation.includes("mjolnir-gradient-colours"), `${name}: colour loop`);
    assert.ok(pattern.style.backgroundImage.includes("data:image/svg+xml"), `${name}: pattern`);
    seenAnimations.add(shift.style.animation);
    assert.ok(attrOf(bg, "data-icon"), `${name}: has its menu icon`);
  }
  assert.equal(seenAnimations.size, 1, "every menu uses the same one background animation (no variant)");

  // Credits is a panel over the title: its panel and the transitioning
  // background live in the same render.
  const creditsRoot = createTitleScreen({ language: "en", creditsOpen: true }).render(doc);
  assert.ok(findAttr(creditsRoot, "data-credits", "true"), "credits panel present");
  menuLayers(creditsRoot, "credits");

  // One implementation: no screen re-implements the gradient or the drift.
  for (const file of ["title.js", "serverSelect.js", "roomList.js", "readyRoom.js", "store.js", "results.js", "settings.js", "help.js"]) {
    const src = readFileSync(join(REPO, "client", "ui", file), "utf8");
    assert.doesNotMatch(src, /linear-gradient\(\s*160deg/, `${file} re-implements the gradient`);
    assert.doesNotMatch(src, /mjolnir-gradient-colours/, `${file} re-implements the colour drift`);
    assert.match(src, /createMenuBackground/, `${file} uses the one menu background`);
  }
  const kitSrc = readFileSync(MENU_BG_SRC, "utf8");
  assert.equal((kitSrc.match(/function createMenuBackground\s*\(/g) || []).length, 1);
  assert.equal((kitSrc.match(/mjolnir-gradient-colours/g) || []).length, 1, "the drift is defined once");
});

// ───────────────────────────── 3. reduced motion + CSS-driven ─────────────────────────────

test("B95.4 reduced motion stops the colour drift at the base colours, including the is-still path and the setting", () => {
  const doc = makeFakeDocument();
  const mediaReduced = {
    matchMedia: (query) => ({ matches: query === "(prefers-reduced-motion: reduce)" }),
  };
  for (const [label, options] of [
    ["the Reduce motion option", { reduceMotion: true }],
    ["prefers-reduced-motion: reduce", { env: mediaReduced }],
  ]) {
    const bg = createMenuBackground({ icon: "globe", ...options });
    assert.equal(bg.reducedMotion, true, `${label}: reduced`);
    assert.equal(bg.motionActive, false, `${label}: no ambient motion`);
    const el = bg.render(doc);
    const { gradient, shift, pattern } = menuLayers(el, label);
    assert.equal(gradient.style.animation, "none", `${label}: base gradient still`);
    assert.equal(shift.style.animation, "none", `${label}: colour drift still`);
    assert.equal(pattern.style.animation, "none", `${label}: pattern still`);
    assert.equal(shift.style.opacity, "0", `${label}: held at the base colour set`);
    assert.match(String(shift.style.animation), /^none$/);
    assert.equal(attrOf(el, "data-motion"), "off");
    assert.equal(attrOf(el, "data-reduce-motion"), "true");
    assert.ok(String(attrOf(gradient, "class")).includes("is-still"), `${label}: gradient is-still`);
    assert.ok(String(attrOf(shift, "class")).includes("is-still"), `${label}: shift is-still`);
    assert.ok(String(attrOf(pattern, "class")).includes("is-still"), `${label}: pattern is-still`);
  }

  // The CSS kill switches still stop every loop (scoped to the menu too).
  assert.match(css, /\[data-family="menuBackground"\] \.is-still\s*\{\s*animation:\s*none;/);
  const media = css.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(media, "prefers-reduced-motion block present");
  assert.match(media[1], /animation:\s*none\s*!important/);
  assert.match(css, /\[data-reduce-motion="true"\]/);
  assert.match(css, /\[data-reduce-motion="true"\][\s\S]*?animation:\s*none\s*!important/);

  // The default (motion allowed) path still shares the same is-still class
  // name the B54 tests check.
  const moving = createMenuBackground({ icon: "globe" }).render(doc);
  const movingLayers = menuLayers(moving, "moving");
  assert.ok(!String(attrOf(movingLayers.gradient, "class")).includes("is-still"));
  assert.ok(!String(attrOf(movingLayers.shift, "class")).includes("is-still"));
});

test("B95.5 the transition is CSS-driven — no per-frame JS loop, and the battle freezes it", () => {
  const src = readFileSync(MENU_BG_SRC, "utf8");
  assert.doesNotMatch(src, /requestAnimationFrame|setInterval|setTimeout|Date\.now|performance\.now/);
  assert.match(src, /animation/);
  assert.match(css, /@keyframes mjolnir-gradient-colours/);
  assert.match(css, /mjolnir-gradient-colours\s+var\(--mjolnir-motion-gradient-colours\)/);
  // B94's battle backdrop still freezes every menu-background loop,
  // including the new colour-drift layer, so battle keeps its frame budget.
  assert.match(
    css,
    /#menu-backdrop\[data-mode="battle"\][\s\S]*?\.mjolnir-menu-gradient-shift[\s\S]*?animation:\s*none\s*!important/,
  );
  // No JS animation loop is added anywhere in the screens or the kit for the
  // drift.
  for (const file of ["menuBackground.js", "motion.js"]) {
    const text = readFileSync(join(REPO, "art", "src", "ui", file), "utf8");
    assert.doesNotMatch(text, /requestAnimationFrame|setInterval\(/, `${file} adds no JS loop`);
  }
});

// ───────────────────────────── 4. the real browsers ─────────────────────────────

test("B95.6 real browser: the gradient's colours change between two moments, the wrap is seamless, and reduced motion holds the base colours (chromium, webkit, firefox)", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  const dir = mkdtempSync(join(tmpdir(), "b95-colours-"));
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;

    const expectedBase = gradientCssComputed(BASE);
    const expectedNext = gradientCssComputed(NEXT);

    for (const engine of ["chromium", "webkit", "firefox"]) {
      const shotDir = join(dir, engine);
      const probe = await runProbe([PROBE, url, shotDir, engine], 60000);
      const report = parseReport(probe);
      assert.equal(report.engine, engine);
      assert.deepEqual(report.events.console_errors, [], `${engine}: zero console errors`);
      assert.deepEqual(report.events.page_errors, [], `${engine}: zero page errors`);
      assert.deepEqual(report.events.bad_responses, [], `${engine}: no failed asset requests`);

      // Two gradient layers at the design stop positions; base and next sets.
      const init = report.initial;
      assert.equal(init.icon, "hammer");
      assert.equal(init.inBackdrop, true, "the background is the viewport-level one (B94)");
      assert.equal(init.gradient.present, true);
      assert.equal(init.shift.present, true);
      assert.equal(init.gradient.backgroundImage, expectedBase, `${engine}: base set`);
      assert.equal(init.shift.backgroundImage, expectedNext, `${engine}: next set`);
      assert.match(init.gradient.backgroundImage, /20%.*52%.*80%/);
      assert.match(init.shift.backgroundImage, /20%.*52%.*80%/);

      // The transition is a real running CSS animation, slow and eased.
      assert.match(init.gradient.animationName, /mjolnir-gradient-spin/);
      assert.match(init.shift.animationName, /mjolnir-gradient-spin/);
      assert.match(init.shift.animationName, /mjolnir-gradient-colours/);
      assert.match(init.shift.animationDuration, /48s/);
      assert.match(init.shift.animationDuration, /32s/);
      assert.match(init.shift.animationTimingFunction, /ease-in-out/);
      const colourAnim = init.animations.find((a) => a.name === "mjolnir-gradient-colours");
      assert.ok(colourAnim, `${engine}: the colour animation is attached`);
      assert.equal(colourAnim.duration, 32000, `${engine}: 32 s cycle`);
      assert.equal(colourAnim.playState, "running", `${engine}: running`);
      assert.equal(colourAnim.cssAnimation, true, `${engine}: it is a CSSAnimation, not a JS loop`);
      assert.ok(report.running.a && report.running.b, `${engine}: sampled while running`);
      assert.ok(
        report.running.b.t > report.running.a.t + 100,
        `${engine}: the animation clock advances (${report.running.a.t} → ${report.running.b.t})`,
      );

      // The two moments: base colours (opacity 0) vs mid-blend (opacity ~0.5).
      assert.equal(report.frozen.missingColour, false);
      assert.equal(report.at_a.opacity, 0, `${engine}: moment A is the base set`);
      assert.ok(
        Math.abs(report.at_b.opacity - 0.5) <= 0.06,
        `${engine}: moment B is a real mid-blend (opacity ${report.at_b.opacity})`,
      );
      assert.ok(
        Math.abs(report.at_peak.opacity - 1) <= 0.01,
        `${engine}: halfway through the loop the next set is at full strength`,
      );
      assert.ok(
        report.at_seam.opacity < 0.001,
        `${engine}: one ms before the wrap the overlay is back at base (${report.at_seam.opacity})`,
      );

      // The pixels prove the colour changed between the two moments and that
      // the wrap-around is seamless.
      const px = report.pixels;
      assert.ok(px, `${engine}: pixels sampled`);
      assert.deepEqual(px.size, { w: 1280, h: 720 });
      assert.ok(
        px.colour_diff.mean >= 5,
        `${engine}: the background colour changed between the two moments (mean Δ ${px.colour_diff.mean})`,
      );
      assert.ok(
        px.colour_diff.max >= 10,
        `${engine}: at least one sampled point clearly changed (max Δ ${px.colour_diff.max})`,
      );
      assert.ok(
        px.seam_diff.mean <= 1 && px.seam_diff.max <= 2,
        `${engine}: the loop's wrap-around is seamless (Δ ${JSON.stringify(px.seam_diff)})`,
      );
      assert.ok(report.screenshots.a.bytes > 10000, `${engine}: screenshot A`);
      assert.ok(report.screenshots.b.bytes > 10000, `${engine}: screenshot B`);
      assert.deepEqual(pngSize(report.screenshots.a.path), { width: 1280, height: 720 });
      assert.deepEqual(pngSize(report.screenshots.b.path), { width: 1280, height: 720 });

      // Reduced motion (OS preference and the in-game setting) holds the
      // gradient still at the base colours.
      for (const [label, state] of [
        ["prefers-reduced-motion: reduce", report.reduced],
        ["the Reduce motion setting", report.setting_reduced],
      ]) {
        assert.equal(state.gradient.animationName, "none", `${engine} ${label}: gradient still`);
        assert.equal(state.shift.animationName, "none", `${engine} ${label}: colour drift still`);
        assert.equal(state.pattern.animationName, "none", `${engine} ${label}: pattern still`);
        assert.equal(state.shift.opacity, "0", `${engine} ${label}: base colours held`);
        assert.equal(state.gradient.backgroundImage, expectedBase, `${engine} ${label}: base set`);
        assert.deepEqual(state.animations, [], `${engine} ${label}: no animations attached`);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});

// ───────────────────────────── 5. the committed evidence ─────────────────────────────

test("B95.7 the committed screenshot pair exists at two moments and the verdicts are YES", () => {
  const shots = [
    ["b95-colours-a.png", 1280, 720],
    ["b95-colours-b.png", 1280, 720],
  ];
  const verdicts = readFileSync(VERDICTS, "utf8");
  for (const [name, width, height] of shots) {
    const path = join(REPO, "docs", "playtest", name);
    assert.ok(existsSync(path), `docs/playtest/${name} exists`);
    assert.ok(statSync(path).size > 10000, `docs/playtest/${name} is a real screenshot`);
    assert.deepEqual(pngSize(path), { width, height }, `${name} is ${width}×${height}`);
    const re = new RegExp(`^\\s*-\\s*${name.replace(".", "\\.")}:\\s*YES\\b`, "m");
    assert.match(verdicts, re, `${name}'s examined verdict is YES`);
  }
});

test("B95.6b the browser probe FAILS when the browser cannot launch (never skips)", async () => {
  const probe = await runProbe(
    [PROBE, "http://127.0.0.1:1/", tmpdir(), "chromium"],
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
