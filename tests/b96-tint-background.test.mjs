// tests/b96-tint-background.test.mjs — B96: the character select tints the
// background.
//
// Picking a mobile in the ready room tints the menu background with that
// mobile's own signature accent (B89's accent.mobile.<id>, read from the art
// data — never copied into the UI). The tint is a background treatment only
// (panels, text and buttons keep the design's colours; the text on the
// tinted background passes WCAG AA 4.5:1), it eases in/out over the named
// 0.3 s timing, Random tints with the actually chosen mobile's colour, and
// only the LOCAL player's pick tints your background.
//
// The pixels and the live browser behaviour (computed tint colour, the
// transition's intermediate frames, two-client independence, Random, the
// screenshot pair) are measured by tests/browser/b96_probe.py in headless
// Chromium; the probe FAILS (non-zero, no JSON) when Chromium cannot launch.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { resolve as resolveToken } from "../art/src/palette.js";
import { BY_TYPE_ID, MOBILES } from "../art/src/mobiles/index.js";
import { MOTION_TIMINGS, MOTION_CSS_VARS } from "../art/src/ui/motion.js";
import { createMenuBackground } from "../art/src/ui/menuBackground.js";
import { createReadyRoomScreen, TINT_STRENGTH } from "../client/ui/readyRoom.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b96_probe.py");
const CSS_PATH = join(REPO, "client", "styles.css");
const READY_SRC = join(REPO, "client", "ui", "readyRoom.js");
const VERDICTS = join(REPO, "docs", "playtest", "screenshot-verdicts.md");
const css = readFileSync(CSS_PATH, "utf8");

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

function fire(node, type, event = {}) {
  for (const fn of node.listeners?.[type] ?? []) fn(event);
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

function renderReady(players, localSlot = 0, extra = {}) {
  const intents = [];
  const screen = createReadyRoomScreen({
    language: "en",
    roomState: readyState(players, localSlot),
    handlers: { onIntent: (m) => intents.push(m) },
    ...extra,
  });
  const doc = makeFakeDocument();
  return { screen, root: screen.render(doc), doc, intents };
}

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255), ((n >> 8) & 255), (n & 255)];
}

function srgbLinear(channel) {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(rgb) {
  return (
    0.2126 * srgbLinear(rgb[0]) +
    0.7152 * srgbLinear(rgb[1]) +
    0.0722 * srgbLinear(rgb[2])
  );
}

function contrastRatio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

function mix(bg, fg, alpha) {
  return bg.map((v, i) => Math.round(alpha * fg[i] + (1 - alpha) * v));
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
      reject(new Error(`b96 browser probe timed out\n${stdout}\n${stderr}`));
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

// ───────────────────────────── 1. the tint is the mobile's own accent ─────────────────────────────

test("B96.1 every pick tints with that mobile's own accent.mobile.<id> from the art data — no second colour copy in the UI", () => {
  const seen = new Set();
  for (const mobile of MOBILES) {
    const { screen, root } = renderReady([{ slot: 0, name: "P", team: "cinder", ready: false, typeId: mobile.typeId }]);
    const expectedToken = mobile.accentToken;
    const expectedHex = resolveToken(expectedToken);
    assert.equal(expectedToken, `accent.mobile.${mobile.id}`);
    assert.equal(screen.tint.token, expectedToken, `${mobile.id}: token comes from the art data`);
    assert.equal(screen.tint.color, expectedHex, `${mobile.id}: resolved accent`);
    assert.equal(screen.tint.typeId, mobile.typeId);
    assert.equal(screen.tint.mobileId, mobile.id);
    assert.equal(attrOf(root, "data-tint-token"), expectedToken);
    assert.equal(attrOf(root, "data-tint-mobile"), mobile.id);
    assert.equal(attrOf(root, "data-tint-color"), expectedHex);
    assert.equal(root.style["--mjolnir-tint-color"], expectedHex, "the custom property is set");
    assert.equal(root.style["--mjolnir-tint-strength"], TINT_STRENGTH);
    const bg = findAttr(root, "data-family", "menuBackground");
    const tint = findAttr(bg, "data-layer", "tint");
    assert.ok(tint, `${mobile.id}: the background has a tint layer`);
    assert.equal(tint.style.backgroundColor, "var(--mjolnir-tint-color, transparent)");
    assert.equal(tint.style.opacity, "var(--mjolnir-tint-strength, 0)");
    seen.add(expectedHex);
  }
  assert.equal(seen.size, 16, "all sixteen accents are distinct tints");

  // The UI carries no second copy of the mobile accents: readyRoom.js has no
  // accent hex and no hard-coded accent.mobile token name; it reads
  // accentToken from the art data and resolves it from the palette.
  const src = readFileSync(READY_SRC, "utf8");
  for (const mobile of MOBILES) {
    const hex = resolveToken(mobile.accentToken);
    assert.equal(src.includes(hex), false, `readyRoom.js copies ${mobile.id}'s hex ${hex}`);
    assert.equal(src.includes(mobile.accentToken), false, `readyRoom.js hard-codes ${mobile.accentToken}`);
  }
  assert.match(src, /localMobile\?\.accentToken/, "the token is read from the mobile row");
  assert.match(src, /resolve\(tintToken\)/, "and resolved from the palette");
});

test("B96.5 only the LOCAL player's pick tints your background; the other player's pick stays theirs", () => {
  const players = [
    { slot: 0, name: "P0", team: "cinder", ready: false, typeId: 0 },
    { slot: 1, name: "P1", team: "tide", ready: false, typeId: 5 },
  ];
  const a0 = renderReady(players, 0);
  const a1 = renderReady(players, 1);
  const accent0 = resolveToken(BY_TYPE_ID[0].accentToken);
  const accent5 = resolveToken(BY_TYPE_ID[5].accentToken);
  assert.notEqual(accent0, accent5);
  assert.equal(attrOf(a0.root, "data-tint-color"), accent0, "local slot 0 tints slot 0's mobile");
  assert.equal(attrOf(a1.root, "data-tint-color"), accent5, "local slot 1 tints slot 1's mobile");

  // The OTHER player changing pick must not change my tint.
  const otherChanged = renderReady(
    [
      { slot: 0, name: "P0", team: "cinder", ready: false, typeId: 0 },
      { slot: 1, name: "P1", team: "tide", ready: false, typeId: 9 },
    ],
    0,
  );
  assert.equal(
    attrOf(otherChanged.root, "data-tint-color"),
    accent0,
    "another player's pick does not tint my background",
  );
  // My own pick changed -> tint changes.
  const mineChanged = renderReady(
    [
      { slot: 0, name: "P0", team: "cinder", ready: false, typeId: 3 },
      { slot: 1, name: "P1", team: "tide", ready: false, typeId: 9 },
    ],
    0,
  );
  assert.equal(
    attrOf(mineChanged.root, "data-tint-color"),
    resolveToken(BY_TYPE_ID[3].accentToken),
    "my own pick changes my tint",
  );
  // No local player -> no tint (transparent, strength 0), never a crash.
  const empty = renderReady([], 0);
  assert.equal(attrOf(empty.root, "data-tint-color"), "");
  assert.equal(attrOf(empty.root, "data-tint-strength"), "0");
  assert.equal(empty.root.style["--mjolnir-tint-color"], "transparent");
});

// ───────────────────────────── 2. background treatment only + WCAG AA ─────────────────────────────

test("B96.2 the tint is a background treatment: panels/text/buttons keep the design's colours and the text passes WCAG AA 4.5:1", () => {
  // Panels, text and buttons render identically for two different picks; only
  // the tint properties on the root differ.
  const snapshotStyles = (root) => {
    const styles = {};
    const pick = (label, node) => {
      assert.ok(node, `${label} rendered`);
      styles[label] = JSON.parse(JSON.stringify(node.style));
    };
    const byText = (text) =>
      allNodes(root).find((n) => String(n.textContent || "").trim() === text);
    pick("titleBar", findAttr(root, "data-panel", "title-bar"));
    pick("mobilePanel", findAttr(root, "data-panel", "mobile"));
    pick("stagePanel", findAttr(root, "data-panel", "stage"));
    pick("turnValue", findAttr(root, "data-role", "turn-time-value"));
    pick("readyButton", byText("Ready"));
    pick("leaveButton", byText("Leave room"));
    const picker = findAttr(root, "data-feature", "tankSelect");
    pick(
      "firstMobileButton",
      picker &&
        allNodes(picker).find((n) => attrOf(n, "data-family") === "button"),
    );
    return styles;
  };
  const p0 = renderReady([{ slot: 0, name: "P", team: "cinder", ready: false, typeId: 0 }]);
  const p5 = renderReady([{ slot: 0, name: "P", team: "cinder", ready: false, typeId: 5 }]);
  assert.deepEqual(
    snapshotStyles(p0.root),
    snapshotStyles(p5.root),
    "panels, text and buttons keep the same palette styles whatever the pick",
  );
  // The tint lives only on the menu background layer, never on a panel.
  for (const node of allNodes(p0.root).filter((n) => attrOf(n, "data-panel"))) {
    assert.equal(attrOf(node, "data-layer"), undefined, "no panel is the tint layer");
    assert.equal(
      Object.keys(node.style).some((k) => k.startsWith("--mjolnir-tint")),
      false,
      "no panel carries the tint custom property",
    );
  }

  // WCAG AA: the text on the tinted background measures >= 4.5:1 for every
  // mobile's tint, over every gradient stop and the pattern's ink.
  const toRgb = (token) => hexRgb(resolveToken(token));
  const sand = toRgb("design.sand");
  const night = toRgb("design.night");
  const sun = toRgb("design.sun");
  const neutral = toRgb("accent.neutral");
  const teamRed = toRgb("design.teamRed");
  const teamViolet = toRgb("design.teamViolet");
  const stops = ["design.dusk", "design.plum", "design.clay"].map(toRgb);
  const strength = Number(TINT_STRENGTH);
  assert.ok(strength > 0 && strength <= 1, "tint strength is an alpha");

  let worstPanel = { ratio: Infinity };
  for (const mobile of MOBILES) {
    const accent = hexRgb(resolveToken(mobile.accentToken));
    for (const stop of stops) {
      for (const patternInk of [0, 0.05, 0.16]) {
        const patterned = mix(stop, sand, patternInk);
        const tinted = mix(patterned, accent, strength);
        // A panel is night at 93 % over the tinted background.
        const panel = mix(tinted, night, 0.93);
        for (const [label, text] of [
          ["sand", sand],
          ["sun", sun],
          ["neutral", neutral],
        ]) {
          const ratio = contrastRatio(text, panel);
          assert.ok(
            ratio >= 4.5,
            `${mobile.id} ${label} on the tinted panel: ${ratio.toFixed(2)} < 4.5`,
          );
          if (ratio < worstPanel.ratio) worstPanel = { ratio, label, mobile: mobile.id };
        }
        // Text directly on the opaque team plates / item slots stays design.
        assert.ok(contrastRatio(sand, teamRed) >= 4.5, "sand on team red plate");
        assert.ok(contrastRatio(sand, teamViolet) >= 4.5, "sand on team violet plate");
        assert.ok(contrastRatio(night, sand) >= 4.5, "night ink on sand slots");
      }
    }
  }
  assert.ok(worstPanel.ratio >= 4.5);

  // The palette's text colours themselves are untouched by the tint layer.
  assert.match(css, /\.mjolnir-menu-tint\s*\{[\s\S]*?pointer-events:\s*none;/);
});

// ───────────────────────────── 3. Random ─────────────────────────────

test("B96.3 Random picks a real mobile and emits its actual typeId — the tint then reads that chosen colour, not a neutral", () => {
  // Deterministic random stub: returns the next pool entry deterministically.
  const { screen, root, intents } = renderReady(
    [{ slot: 0, name: "P", team: "cinder", ready: false, typeId: 0 }],
    0,
    { random: () => 0 },
  );
  const randomOption = findAttr(root, "data-role", "tank-random");
  assert.ok(randomOption, "the Random option rendered");
  assert.equal(attrOf(randomOption, "data-tank-option"), "random");
  // It is not a 17th mobile option for B27's "exactly 16 mobiles" pin.
  assert.equal(attrOf(randomOption, "data-type-id"), undefined);
  const picker = findAttr(root, "data-feature", "tankSelect");
  assert.equal(
    allNodes(picker).filter((n) => attrOf(n, "data-type-id") !== undefined).length,
    16,
    "still exactly the 16 mobile options with data-type-id",
  );
  const randomButton = allNodes(randomOption).find(
    (n) => attrOf(n, "data-family") === "button",
  );
  assert.equal(randomButton.textContent, "Random");

  // With random() -> 0, the first mobile in the pool excluding the current
  // pick (0) is chosen and emitted through room:tankSelect.
  const expectedPick = MOBILES.find((m) => m.typeId !== 0).typeId;
  assert.equal(screen.randomTankTypeId(), expectedPick);
  fire(randomButton, "click", {});
  assert.equal(intents.length, 1, "one intent emitted");
  assert.equal(intents[0].type, "room:tankSelect");
  assert.equal(intents[0].typeId, expectedPick, "the ACTUAL chosen typeId is sent");

  // The server reply re-renders the room with the actual pick; that mobile's
  // accent — not a neutral — is the tint.
  const chosenMobile = BY_TYPE_ID[expectedPick];
  const afterReply = renderReady(
    [{ slot: 0, name: "P", team: "cinder", ready: false, typeId: expectedPick }],
    0,
  );
  assert.equal(afterReply.screen.tint.typeId, expectedPick);
  assert.equal(
    attrOf(afterReply.root, "data-tint-color"),
    resolveToken(chosenMobile.accentToken),
    "the tint is the random pick's own colour",
  );

  // A different random draw picks a different mobile (the pool excludes the
  // current pick, so Random always changes the pick).
  const another = renderReady(
    [{ slot: 0, name: "P", team: "cinder", ready: false, typeId: 0 }],
    0,
    { random: () => 0.9999 },
  );
  const otherPick = another.screen.randomTankTypeId();
  assert.notEqual(otherPick, 0, "Random excludes the current pick");
  assert.ok(MOBILES.some((m) => m.typeId === otherPick), "a valid mobile");
});

// ───────────────────────────── 4. easing ─────────────────────────────

test("B96.4 the tint eases in/out over the design's 0.3 s named timing via a CSS transition", () => {
  assert.equal(MOTION_TIMINGS.tint, 0.3, "the named tint timing is 0.3 s");
  assert.equal(MOTION_CSS_VARS.tint, "--mjolnir-motion-tint");
  assert.match(css, /--mjolnir-motion-tint:\s*0\.3s;/);
  assert.ok(MOTION_TIMINGS.tint >= 0.15 && MOTION_TIMINGS.tint <= 0.6, "a few hundred milliseconds");

  const doc = makeFakeDocument();
  const el = createMenuBackground({ icon: "flag" }).render(doc);
  const tint = findAttr(el, "data-layer", "tint");
  assert.ok(tint, "the tint layer exists");
  assert.ok(String(tint.style.transition).includes("--mjolnir-motion-tint"), "the transition uses the named var");
  assert.match(String(tint.style.transition), /background-color\s+var\(--mjolnir-motion-tint\)\s+ease/);
  assert.match(String(tint.style.transition), /opacity\s+var\(--mjolnir-motion-tint\)\s+ease/);
  assert.match(
    css,
    /\[data-family="menuBackground"\] \.mjolnir-menu-tint\s*\{[\s\S]*?transition:[\s\S]*?var\(--mjolnir-motion-tint\)/,
  );
  // Reduced motion stops the seven... the transition too (both kill switches).
  const media = css.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(media && /transition:\s*none\s*!important/.test(media[1]));
  assert.match(css, /\[data-reduce-motion="true"\][\s\S]*?transition:\s*none\s*!important/);
});

// ───────────────────────────── 5. the real browser ─────────────────────────────

test("B96.6 real browser: picking a mobile tints the background with its computed accent, eases between picks, Random uses the actual pick, the local pick is independent, and the screenshot pair differs", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  const dir = mkdtempSync(join(tmpdir(), "b96-tint-"));
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url, dir], 90000);
    assert.equal(
      probe.status,
      0,
      `b96 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());

    assert.deepEqual(report.events.console_errors, [], "zero console errors");
    assert.deepEqual(report.events.page_errors, [], "zero page errors");
    assert.deepEqual(report.events.bad_responses, [], "no failed asset requests");

    // Criterion 1/6: the computed background colour is the picked mobile's
    // own accent token, read from the art data.
    const a = report.pick_a;
    assert.equal(a.tint.hasBackground, true);
    assert.equal(a.tint.inBackdrop, true, "the tinted menu background is the viewport backdrop");
    assert.equal(a.tint.hasTint, true, "the tint layer rendered");
    assert.equal(a.tint.rootTypeId, "0");
    assert.equal(a.tint.rootToken, a.expected.token);
    assert.equal(a.tint.rootColor, a.expected.hex);
    assert.equal(
      a.tint.backgroundColor,
      a.expected.rgb,
      `the background's computed colour is ${a.expected.id}'s accent (${a.expected.rgb})`,
    );
    assert.equal(a.tint.opacity, Number(TINT_STRENGTH), "the treatment strength");
    assert.match(a.tint.transitionProperty, /background-color/);
    assert.match(a.tint.transitionProperty, /opacity/);
    assert.match(a.tint.transitionDuration, /0\.3s/);
    assert.match(a.tint.transitionTimingFunction, /ease/);
    assert.equal(a.tint.mobileCount, 16, "all 16 mobile choices remain");
    assert.equal(a.tint.hasRandom, true, "the Random control is present");
    assert.equal(a.tint.randomLabel, "Random");

    // Criterion 5: each client's tint is ITS OWN pick (page 2 picked typeId
    // 5 while page 1 picked 0); page 1's background is NOT typeId 5's colour.
    assert.equal(report.page2_pick.tint.backgroundColor, report.page2_pick.expected.rgb);
    assert.equal(report.page2_pick.tint.rootTypeId, "5");
    assert.notEqual(a.tint.backgroundColor, a.other_expected.rgb);

    // Changing the pick (0 -> 1) changes the computed colour to the new
    // mobile's accent.
    const b = report.pick_b;
    assert.equal(b.tint.backgroundColor, b.expected.rgb);
    assert.equal(b.tint.rootTypeId, "1");
    assert.equal(b.tint.rootToken, b.expected.token);
    assert.notEqual(b.tint.backgroundColor, a.tint.backgroundColor);

    // Criterion 4: the change eased through intermediate computed colours
    // rather than snapping, and finished on the new accent within the 0.3 s
    // transition.
    const samples = report.easing.filter(Boolean);
    const colours = [];
    for (const sample of samples) if (!colours.includes(sample.color)) colours.push(sample.color);
    assert.ok(colours.length >= 3, `the tint passed through intermediate colours (${colours.length} distinct)`);
    assert.equal(samples[0].color, a.expected.rgb, "it starts from the old pick's colour");
    assert.equal(samples[samples.length - 1].color, b.expected.rgb, "and settles on the new pick's colour");
    assert.ok(
      colours.some((c) => c !== a.expected.rgb && c !== b.expected.rgb),
      "at least one intermediate colour is neither the old nor the new accent",
    );
    for (const sample of samples) {
      assert.ok(
        Math.abs(sample.opacity - Number(TINT_STRENGTH)) <= 0.05,
        "the tint stays at the treatment strength while its colour eases",
      );
    }

    // Criterion 3: Random sends a real pick and tints with the ACTUALLY
    // chosen mobile's colour.
    const rnd = report.random;
    assert.notEqual(rnd.after_type_id, rnd.before_type_id, "Random changed the local pick");
    assert.equal(rnd.tint.rootTypeId, String(rnd.after_type_id));
    assert.equal(rnd.tint.rootToken, rnd.expected.token);
    assert.equal(rnd.tint.rootToken, `accent.mobile.${rnd.expected.id}`);
    assert.equal(rnd.tint.backgroundColor, rnd.expected.rgb, "the tint is the random pick's actual colour");
    assert.equal(rnd.tint.rootColor, rnd.expected.hex);

    // Criterion 5 again: page 1's tint stayed on page 1's own pick (1) after
    // page 2's Random pick.
    assert.equal(report.page1_after_other_picks.backgroundColor, b.expected.rgb);
    assert.equal(report.page1_after_other_picks.rootTypeId, "1");

    // Criterion 2: the panels, text and buttons keep their computed styles
    // across the pick; only the background tint changed.
    assert.deepEqual(
      report.styles_a,
      report.styles_b,
      "panels, text and buttons keep the palette's computed styles across the pick",
    );
    for (const [key, value] of Object.entries(report.styles_a)) {
      assert.ok(value, `${key} measured`);
      for (const [prop, val] of Object.entries(value)) {
        assert.ok(val && val !== "rgba(0, 0, 0, 0)", `${key}.${prop} keeps a palette colour`);
      }
    }

    // Criterion 6: the two screenshots of the same ready room with two
    // different picks differ in the background pixels outside the panels.
    const px = report.pixels;
    assert.ok(px, "screenshots sampled");
    assert.deepEqual(px.size, { w: 1280, h: 720 });
    assert.ok(px.mean_diff >= 5, `the two backgrounds visibly differ (mean Δ ${px.mean_diff})`);
    assert.ok(px.max_diff >= 10, `at least one background point clearly differs (max Δ ${px.max_diff})`);
    assert.ok(report.screenshots.a.bytes > 10000);
    assert.ok(report.screenshots.b.bytes > 10000);
    assert.deepEqual(pngSize(report.screenshots.a.path), { width: 1280, height: 720 });
    assert.deepEqual(pngSize(report.screenshots.b.path), { width: 1280, height: 720 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});

// ───────────────────────────── 6. the committed evidence ─────────────────────────────

test("B96.6b the committed ready-room screenshot pair exists and its verdicts are YES", () => {
  const shots = [
    ["b96-ready-room-a.png", 1280, 720],
    ["b96-ready-room-b.png", 1280, 720],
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

test("B96.6c the browser probe FAILS when the browser cannot launch (never skips)", async () => {
  const probe = await runProbe(
    [PROBE, "http://127.0.0.1:1/", tmpdir()],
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
