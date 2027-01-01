// tests/b57-battle-hud.test.mjs — B57: the battle HUD in the new design.
//
// Node-level coverage of the design panels, their positions, the
// server-owned values, the HP bars in the turn order, the power panel
// instruments, moon/wind turn updates, the chat line, the battle ink
// colours, the named motion and the layout. The live browser boxes and
// screenshots are proven by tests/b45-battle-frame.test.mjs B45.7 +
// tests/browser/b45_probe.py (whose placement assertions were moved to
// the design positions in this bead).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createHud, HUD_ELEMENTS, signedWindForce, windDirection } from "../client/ui/hud.js";
import { createAimWidget } from "../client/ui/aim.js";
import { createBattleScreen } from "../client/ui/battle.js";
import { getTrueAngleBand, getAimClamp } from "../shared/aim.js";
import { shotDelayCost } from "../shared/delay.js";
import { getItem } from "../shared/items.js";
import { resolve as resolveToken } from "../art/src/palette.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const UI_DIR = join(REPO, "client", "ui");

const BATTLE_INK = [
  ["ui.battleInk", "#14181d"],
  ["ui.battlePaper", "#eef3f6"],
  ["ui.battleDeep", "#08222b"],
  ["ui.battleSignal", "#7ee7ff"],
];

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

function attrOf(node, name) {
  if (!node) return undefined;
  if (typeof node.getAttribute === "function") {
    const v = node.getAttribute(name);
    if (v !== undefined && v !== null) return v;
  }
  return node.attributes?.[name];
}

function findByAttr(root, name, value) {
  return allNodes(root).find((n) => attrOf(n, name) === value);
}

function findAllByAttr(root, name, value) {
  return allNodes(root).filter((n) => attrOf(n, name) === value);
}

function allText(root) {
  return allNodes(root)
    .map((n) => n.textContent || "")
    .filter(Boolean)
    .join(" ");
}

function fire(node, type, event = {}) {
  for (const fn of node.listeners?.[type] ?? []) fn(event);
}

function assertBox(el, left, top, width, height, label) {
  assert.ok(el, `${label} exists`);
  assert.equal(parseFloat(el.style.left), left, `${label} left`);
  assert.equal(parseFloat(el.style.top), top, `${label} top`);
  assert.equal(parseFloat(el.style.width), width, `${label} width`);
  assert.equal(parseFloat(el.style.height), height, `${label} height`);
}

const VOLLEY = getItem("volley");
const SURGE = getItem("surge");

function hudState(overrides = {}) {
  return {
    source: "server",
    mobile: 5,
    shot: "S1",
    angle: 50,
    power: 60,
    // B80: the HUD binds the mobile's shot delay costs from the state.
    shotDelays: {
      S1: shotDelayCost(5, "S1"),
      S2: shotDelayCost(5, "S2"),
      SS: shotDelayCost(5, "SS"),
    },
    tick: 100,
    turn: 3,
    delay: 480,
    wind: { force: 9, angle: 180 },
    hp: 777,
    shield: 0,
    item: null,
    items: [VOLLEY, SURGE],
    forecast: ["beacon", "cyclone", "arc", "gale"],
    players: [
      { id: "c1", slot: 0, displayName: "One", team: "cinder", typeId: 0, delay: 520, ready: true, hp: 1000 },
      { id: "c2", slot: 1, displayName: "Two", team: "tide", typeId: 5, delay: 480, ready: true, hp: 777 },
    ],
    activeSlot: 1,
    turnOrder: [1, 0],
    moonShiftsIn: 2,
    chat: [{ from: "Kiko", text: "gl hf" }],
    ...overrides,
  };
}

// ── 1. the frame is the design's ──────────────────────────────────────────

test("B57.1 the HUD panels sit at the design boxes: moon, wind, timer, turn order, angle gauge, power", () => {
  const root = createHud(hudState()).render(makeFakeDocument());
  const moon = findByAttr(root, "data-panel", "moon");
  const wind = findByAttr(root, "data-panel", "wind");
  const timer = findByAttr(root, "data-panel", "timer");
  const order = findByAttr(root, "data-panel", "turn-order");
  const angle = findByAttr(root, "data-panel", "angle-gauge");
  const power = findByAttr(root, "data-panel", "power");
  assertBox(moon, 24, 16, 220, 90, "moon panel");
  assertBox(wind, 540, 16, 200, 90, "wind panel");
  assertBox(timer, 1100, 16, 156, 90, "timer panel");
  assertBox(order, 24, 536, 250, 166, "turn order");
  // B77: the angle gauge is 344px wide (320px track + 12px padding each side)
  // and the power panel moves to 640 so the gauge is not under it.
  assertBox(angle, 286, 536, 344, 166, "angle gauge");
  assertBox(power, 640, 536, 610, 166, "power panel");

  assert.match(allText(moon), /Moon disk/);
  assert.match(allText(moon), /Shifts in 2 turns/);
  // B76: the wind heading is just "Wind" (the bar carries the signed force).
  assert.match(allText(wind), /Wind/);
  assert.match(allText(timer), /0:15/);
  assert.ok(findByAttr(wind, "data-element", "windGauge"));
  assert.ok(findByAttr(timer, "data-element", "turnTimer"));
  assert.ok(findByAttr(order, "data-role", "roster"));
  assert.ok(findByAttr(angle, "data-role", "angle-arc"));
  assert.ok(findByAttr(power, "data-element", "hpBar"));
  assert.ok(findByAttr(power, "data-element", "delayReadout"));
  assert.ok(findByAttr(root, "data-panel", "mobile-label"));
  assert.ok(findByAttr(root, "data-panel", "chat-line"));

  // All eight B26 registry elements still render exactly once.
  for (const key of HUD_ELEMENTS) {
    assert.equal(findAllByAttr(root, "data-element", key).length, 1, `${key} once`);
  }
  // The panels do not overlap one another.
  const boxes = [moon, wind, timer, order, angle, power].map((el) => ({
    l: parseFloat(el.style.left),
    t: parseFloat(el.style.top),
    w: parseFloat(el.style.width),
    h: parseFloat(el.style.height),
  }));
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      const overlap =
        a.l < b.l + b.w && a.l + a.w > b.l && a.t < b.t + b.h && a.t + a.h > b.t;
      assert.equal(overlap, false, `panels ${i} and ${j} do not overlap`);
    }
  }
});

// ── 2. the old placement assertions are updated ───────────────────────────

test("B57.2 B45's placement assertions moved to the design boxes (and the other proof assertions remain)", () => {
  const b45Test = readFileSync(join(REPO, "tests", "b45-battle-frame.test.mjs"), "utf8");
  const b45Probe = readFileSync(join(REPO, "tests", "browser", "b45_probe.py"), "utf8");
  // B77: the power panel moved to 640px.
  assert.match(b45Test, /640px/);
  assert.match(b45Test, /286px/);
  assert.match(b45Test, /540px/);
  assert.match(b45Probe, /data-panel="angle-gauge"/);
  assert.match(b45Probe, /data-panel="power"/);
  // The proof assertions (server verbatim, in/out of band, rim pixels, accent)
  // are still present in B45's suite.
  assert.match(b45Test, /in-band vs out-of-band/i);
  assert.match(b45Test, /computes nothing durable/i);
});

// ── 3. every value is the server's ────────────────────────────────────────

test("B57.3 the wind, delay, HP, turn order, shot type, items and timer are the server's values", () => {
  const state = hudState({ turn: 7, delay: 1234, tick: 60, hp: 512, shot: "S2", wind: { force: 12, angle: 0 } });
  const root = createHud(state).render(makeFakeDocument());
  assert.equal(findByAttr(root, "data-role", "turn").textContent, "Turn 7");
  assert.equal(findByAttr(root, "data-element", "turnTimer").attributes["data-turn"], "7");
  assert.equal(findByAttr(root, "data-element", "turnTimer").attributes["data-remaining-ticks"], "340");
  assert.equal(findByAttr(root, "data-element", "delayReadout").textContent, "1234");
  assert.equal(findByAttr(root, "data-element", "delayReadout").attributes["data-delay"], "1234");
  assert.equal(findByAttr(root, "data-kind", "hp").attributes["data-value"], "512");
  assert.equal(findByAttr(root, "data-element", "windGauge").attributes["data-force"], "12");
  assert.equal(findByAttr(root, "data-element", "windGauge").attributes["data-direction"], "right");
  assert.equal(signedWindForce(state.wind), 12);
  assert.equal(windDirection(state.wind), "right");
  const rows = findAllByAttr(root, "data-role", "roster-player");
  assert.deepEqual(rows.map((r) => r.attributes["data-player-slot"]), ["1", "0"]);
  assert.equal(rows[0].attributes["data-delay"], "480");
  assert.equal(rows[1].attributes["data-hp"], "1000");
  const activeShot = findAllByAttr(root, "data-role", "shot-type").filter(
    (b) => b.attributes["data-active"] === "true",
  );
  assert.deepEqual(activeShot.map((b) => b.attributes["data-shot"]), ["S2"]);
  const itemButtons = findAllByAttr(root, "data-role", "item-button");
  assert.deepEqual(itemButtons.map((b) => b.textContent), ["Volley", "Surge"]);

  // Nothing durable is computed locally.
  for (const file of ["hud.js", "aim.js", "battle.js"]) {
    const src = readFileSync(join(REPO, "client", "ui", file), "utf8");
    assert.doesNotMatch(src, /shared\/delay\.js|shared\/wind\.js|applyDamage|shotDamage|beginWeatherRound/);
  }
});

// ── 4. the turn order carries the HP ──────────────────────────────────────

test("B57.4 every turn-order row shows the player's HP bar and it changes when the server's HP changes", () => {
  const a = createHud(hudState({
    players: [
      { id: "c1", slot: 0, displayName: "One", team: "cinder", typeId: 0, delay: 520, ready: true, hp: 1000 },
      { id: "c2", slot: 1, displayName: "Two", team: "tide", typeId: 5, delay: 480, ready: true, hp: 777 },
    ],
  })).render(makeFakeDocument());
  const rowsA = findAllByAttr(a, "data-role", "roster-player");
  for (const row of rowsA) {
    assert.ok(findByAttr(row, "data-role", "roster-bar"), "row has an HP bar");
    assert.ok(findByAttr(row, "data-role", "roster-fill"), "row has an HP fill");
  }
  assert.equal(rowsA[0].attributes["data-active"], "true");
  assert.match(rowsA[0].textContent, /now/);
  assert.equal(
    Number(findAllByAttr(a, "data-role", "roster-bar")[0].attributes["data-fraction"]).toFixed(3),
    "0.777",
  );

  const b = createHud(hudState({
    players: [
      { id: "c1", slot: 0, displayName: "One", team: "cinder", typeId: 0, delay: 520, ready: true, hp: 250 },
      { id: "c2", slot: 1, displayName: "Two", team: "tide", typeId: 5, delay: 480, ready: true, hp: 250 },
    ],
  })).render(makeFakeDocument());
  const rowB = findAllByAttr(b, "data-role", "roster-player")[0];
  const barB = findByAttr(rowB, "data-role", "roster-bar");
  assert.equal(Number(barB.attributes["data-fraction"]).toFixed(3), "0.250");
  assert.equal(rowB.attributes["data-hp"], "250");
});

// ── 5. the angle gauge is an instrument ───────────────────────────────────

test("B57.5 the angle gauge carries the clamp arc, true-angle band and needle; the in/out click proof still holds", () => {
  const widget = createAimWidget({ mobile: 5, shot: "S1", angle: 50, power: 60 });
  const root = widget.render(makeFakeDocument());
  const clamp = getAimClamp(5, "S1");
  const band = getTrueAngleBand(5, "S1");
  const arcClamp = findByAttr(root, "data-role", "arc-clamp");
  const arcBand = findByAttr(root, "data-role", "arc-band");
  assert.equal(arcClamp.attributes["data-min"], String(clamp.min));
  assert.equal(arcClamp.attributes["data-max"], String(clamp.max));
  assert.equal(arcBand.attributes["data-min"], String(band.min));
  assert.equal(arcBand.attributes["data-max"], String(band.max));
  assert.ok(findByAttr(root, "data-role", "arc-marker"), "needle/marker present");
  assert.ok(findByAttr(root, "data-role", "angle"), "angle readout present");

  const track = findByAttr(root, "data-role", "clamp-track");
  track.getBoundingClientRect = () => ({ left: 0, width: 180 });
  fire(track, "pointermove", { clientX: 60 });
  assert.equal(root.attributes["data-in-band"], "true");
  assert.equal(findByAttr(root, "data-role", "band-state").textContent, "full damage");
  assert.equal(findByAttr(root, "data-role", "marker").style.backgroundColor, resolveToken("accent.heal"));
  fire(track, "pointermove", { clientX: 20 });
  assert.equal(root.attributes["data-in-band"], "false");
  assert.equal(findByAttr(root, "data-role", "band-state").textContent, "outside true band");
  assert.equal(findByAttr(root, "data-role", "marker").style.backgroundColor, resolveToken("accent.danger"));
});

// ── 6. the power panel is an instrument ───────────────────────────────────

test("B57.6 the power panel carries the original's bar (section marks + last-power slit), shot buttons, item buttons, scale and Skip", () => {
  const root = createHud(hudState({ shot: "SS", power: 73, items: [VOLLEY, SURGE] })).render(makeFakeDocument());
  const power = findByAttr(root, "data-panel", "power");
  assert.match(allText(power), /Power/);
  // B136: the scale marks are the game's own range, not the original's.
  assert.match(allText(power), /0 · 25 · 50 · 75 · 100/);
  const fill = findByAttr(power, "data-role", "power-fill");
  assert.equal(fill.attributes["data-power"], "73");
  assert.equal(fill.style.width, "73%");
  // B115: the original's bar — three section marks at 25/50/75 and the
  // last-power slit (here the current power, 73).
  const sections = findAllByAttr(power, "data-role", "power-section");
  assert.equal(sections.length, 3);
  assert.deepEqual(sections.map((s) => s.attributes["data-mark"]), ["25", "50", "75"]);
  assert.equal(findByAttr(power, "data-role", "power-slit").attributes["data-power"], "73");
  const shots = findAllByAttr(power, "data-role", "shot-type");
  // B80: each shot button shows its own delay cost from the mobile's table row.
  assert.deepEqual(shots.map((b) => b.textContent), ["1 · 250", "2 · 400", "SS · 800"]);
  assert.deepEqual(
    shots.filter((b) => b.attributes["data-active"] === "true").map((b) => b.attributes["data-shot"]),
    ["SS"],
  );
  assert.deepEqual(
    findAllByAttr(power, "data-role", "item-button").map((b) => b.textContent),
    ["Volley", "Surge"],
  );
  assert.ok(findByAttr(power, "data-role", "skip"));
  assert.ok(findByAttr(power, "data-role", "fire"));
});

// ── 7. the moon and wind update between turns ─────────────────────────────

test("B57.7 the moon and the wind change when the server's turn changes", () => {
  const a = createHud(hudState({ turn: 1, moonShiftsIn: 2, wind: { force: 14, angle: 0 } })).render(makeFakeDocument());
  const b = createHud(hudState({ turn: 2, moonShiftsIn: 1, wind: { force: 5, angle: 180 } })).render(makeFakeDocument());
  const moonA = findByAttr(a, "data-panel", "moon");
  const moonB = findByAttr(b, "data-panel", "moon");
  assert.equal(allText(moonA) === allText(moonB), false, "the moon text updates between turns");
  assert.equal(findByAttr(moonA, "data-role", "moon-shifts").attributes["data-shifts"], "2");
  assert.equal(findByAttr(moonB, "data-role", "moon-shifts").attributes["data-shifts"], "1");
  assert.notEqual(
    findByAttr(moonA, "data-role", "moon-label").attributes["data-turn"],
    findByAttr(moonB, "data-role", "moon-label").attributes["data-turn"],
  );

  const windA = findByAttr(a, "data-panel", "wind");
  const windB = findByAttr(b, "data-panel", "wind");
  // B76: the wind heading is just "Wind"; the bar carries the signed force.
  assert.match(allText(windA), /Wind/);
  assert.match(allText(windB), /Wind/);
  assert.notEqual(
    findByAttr(windA, "data-element", "windGauge").attributes["data-direction"],
    findByAttr(windB, "data-element", "windGauge").attributes["data-direction"],
  );
  assert.match(allText(windA), /east/);
  assert.match(allText(windB), /west/);
});

// ── 8. the chat line is the battle's chat ─────────────────────────────────

test("B57.8 the chat line carries the server's lines and Enter sends through the handler", () => {
  const sent = [];
  const root = createHud(hudState({
    chat: [
      { from: "Kiko", text: "gl hf" },
      { from: "Mako", text: "nice shot" },
    ],
  }), { onChatSend: (payload) => sent.push(payload) }).render(makeFakeDocument());
  const line = findByAttr(root, "data-panel", "chat-line");
  assert.ok(line, "chat line panel exists");
  assert.equal(line.attributes["tabindex"], "0");
  assert.equal(line.textContent, "Mako: nice shot");
  fire(line, "keydown", { key: "Enter", preventDefault() {} });
  assert.equal(sent.length, 1);
  // The chat panel's Enter-to-send contract (B40.5) still exists in chat.js.
  const chatSrc = readFileSync(join(UI_DIR, "chat.js"), "utf8");
  assert.match(chatSrc, /event\.key === "Enter"/);
});

// ── 9. the design's colours; no literal colour in client/ui ───────────────

test("B57.9 the instruments use the battle ink tokens and no literal colour appears in client/ui", () => {
  for (const [token, hex] of BATTLE_INK) {
    assert.equal(resolveToken(token).toLowerCase(), hex);
  }
  const root = createHud(hudState()).render(makeFakeDocument());
  const renderedValues = [];
  for (const node of allNodes(root)) {
    for (const value of Object.values(node.style ?? {})) renderedValues.push(String(value));
    for (const value of Object.values(node.attributes ?? {})) renderedValues.push(String(value));
  }
  const joined = renderedValues.join(" ").toLowerCase();
  for (const [, hex] of BATTLE_INK) {
    assert.ok(joined.includes(hex), `battle ink ${hex} is used by the HUD`);
  }

  const hexLiteral = /#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\b/;
  for (const file of ["hud.js", "aim.js", "battle.js"]) {
    const src = readFileSync(join(REPO, "client", "ui", file), "utf8");
    assert.equal(hexLiteral.test(src), false, `${file} contains a hex literal`);
    assert.doesNotMatch(src, /\b(?:rgb|rgba|hsl|hsla)\s*\(/, `${file} contains a colour function`);
  }
});

// ── 10. the design's motion ───────────────────────────────────────────────

test("B57.10 the aim arc loops at 1.6 s and the hover lift is 0.2 s; nothing ambient competes with play", () => {
  const css = readFileSync(join(REPO, "client", "styles.css"), "utf8");
  assert.match(css, /--mjolnir-motion-aim-arc:\s*1\.6s/);
  assert.match(css, /--mjolnir-motion-hover-lift:\s*0\.2s/);
  assert.match(css, /\.arc\s*\{[^}]*animation:\s*mjolnir-flow\s+var\(--mjolnir-motion-aim-arc\)/);
  assert.match(css, /button\s*\{[\s\S]*?transition:[\s\S]*?var\(--mjolnir-motion-hover-lift\)/);

  const widget = createAimWidget({ mobile: 5, shot: "S1", angle: 50, power: 60 });
  const root = widget.render(makeFakeDocument());
  const arcTrack = findByAttr(root, "data-role", "arc-track");
  assert.equal(arcTrack.attributes.class, "arc");
  assert.equal(arcTrack.attributes["data-motion-duration"], "1.6s");
  assert.match(String(arcTrack.style.animationDuration), /--mjolnir-motion-aim-arc/);

  // No ambient/looping decorations are added to the HUD modules.
  for (const file of ["hud.js", "aim.js", "battle.js"]) {
    const src = readFileSync(join(REPO, "client", "ui", file), "utf8");
    assert.doesNotMatch(src, /class:\s*["'](?:palm|ship|glint|fly|idle|hover|breathe|stream|spin)/);
  }
});

// ── 11. the layout holds ──────────────────────────────────────────────────

test("B57.11 the HUD layout fits 1280 × 720 and the battle screen stays an overlay", () => {
  const root = createHud(hudState()).render(makeFakeDocument());
  for (const panel of allNodes(root).filter((n) => attrOf(n, "data-panel") !== undefined)) {
    const left = parseFloat(panel.style.left);
    const top = parseFloat(panel.style.top);
    const width = parseFloat(panel.style.width);
    const height = parseFloat(panel.style.height);
    assert.ok(Number.isFinite(left) && Number.isFinite(top), `${panel.id} positioned`);
    if (Number.isFinite(width)) assert.ok(left + width <= 1280, `${panel.id} fits width`);
    if (Number.isFinite(height)) assert.ok(top + height <= 720, `${panel.id} fits height`);
  }
  // B45's overlap assertion still passes in the gate; the battle screen
  // remains a pointer-transparent overlay over the canvas.
  const battle = createBattleScreen({ state: hudState() });
  const battleRoot = battle.render(makeFakeDocument());
  assert.equal(battleRoot.style.pointerEvents, "none");
  assert.equal(battleRoot.attributes["data-screen"], "battle");
  const hudRoot = findByAttr(battleRoot, "data-family", "hud");
  assert.ok(hudRoot);
  assert.equal(hudRoot.style.pointerEvents, "none");
});
