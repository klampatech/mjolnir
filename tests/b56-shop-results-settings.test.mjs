// tests/b56-shop-results-settings.test.mjs — B56: the shop, results and settings.
//
// Covers the machine-checkable part of every criterion of
// queue/b56-the-shop-results-and-settings.md (the screenshots/geometry run
// in tests/b56-browser.test.mjs + tests/browser/b56_probe.py).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  FLOW_TRANSITIONS,
  createScreenFlow,
} from "../client/app.js";
import { createStoreScreen } from "../client/ui/store.js";
import { createResultsScreen, readServerResult } from "../client/ui/results.js";
import {
  createSettingsScreen,
  SETTINGS_SECTIONS,
} from "../client/ui/settings.js";
import { resolve as resolveToken } from "../art/src/palette.js";
import { createMemoryStorage, createSettingsStore } from "../art/src/ui/preferences.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const UI_DIR = join(REPO, "client", "ui");

const SAMPLE_COPY = [
  "Straw captain hat",
  "Shell helmet",
  "Red sash",
  "Leaf cape",
  "Spyglass",
  "Parrot pet",
];

const ITEMS = [
  { id: "dawn-ridge", name: "Dawn Ridge", category: "banner", price: 1200, stat: "Attack +3" },
  { id: "tidal-pines", name: "Tidal Pines", category: "banner", price: 1500, stat: "Defense +4" },
  { id: "ember-pass", name: "Ember Pass", category: "banner", price: 900, stat: "Delay -2" },
  { id: "basalt-dusk", name: "Basalt Dusk", category: "palette", price: 2100, stat: "Move +3" },
  { id: "sunlit-ash", name: "Sunlit Ash", category: "palette", price: 1700, stat: "Angle guide +1" },
  { id: "cold-current", name: "Cold Current", category: "palette", price: 3000, stat: "Gold +5%" },
];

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
  }
  const doc = {
    createElement: node,
    documentElement: node("html"),
  };
  return doc;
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

function findAllByAttr(root, name, value) {
  return allNodes(root).filter((n) => attrOf(n, name) === value);
}

function byId(root, id) {
  return allNodes(root).find((n) => n.id === id);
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
  assert.equal(el.style.position, "absolute", `${label} is positioned`);
  assert.equal(parseFloat(el.style.left), left, `${label} left`);
  assert.equal(parseFloat(el.style.top), top, `${label} top`);
  assert.equal(parseFloat(el.style.width), width, `${label} width`);
  if (height !== null) assert.equal(parseFloat(el.style.height), height, `${label} height`);
}

// ── 1. the shop is the design's ───────────────────────────────────────────

test("B56.1 the shop is the design's: preview panel, tabs, six 270×220 cards in a 3×2 grid, name/price/stat/primary Buy", () => {
  const screen = createStoreScreen({
    language: "en",
    items: ITEMS,
    gold: 4210,
    pearls: 30,
  });
  const root = screen.render(makeFakeDocument());

  const titleBar = findAllByAttr(root, "data-panel", "title-bar")[0];
  assertBox(titleBar, 24, 18, 1232, 64, "shop title bar");
  assert.match(allText(titleBar), /Avatar shop/);
  assert.match(allText(titleBar), /4210 gold, 30 pearls/);

  const previewPanel = findAllByAttr(root, "data-panel", "preview")[0];
  assertBox(previewPanel, 24, 96, 384, 604, "preview panel");
  assert.match(allText(previewPanel), /Your look/);
  const preview = byId(root, `${screen.namespace}-preview`);
  assertBox(preview, 44, 150, 344, 450, "preview scene");
  const back = findAllByAttr(root, "data-action", "back")[0];
  assert.equal(back.textContent, "Back to lobby");
  assertBox(back, 44, 630, 344, 50, "Back to lobby");

  const tabs = allNodes(root).filter((n) => attrOf(n, "data-tab") !== undefined);
  assert.deepEqual(
    tabs.map((t) => t.textContent),
    ["Head", "Body", "Eyes", "Flag", "Pets"],
  );
  assert.deepEqual(
    tabs.map((t) => [parseFloat(t.style.left), parseFloat(t.style.top)]),
    [
      [424, 96],
      [592, 96],
      [760, 96],
      [928, 96],
      [1096, 96],
    ],
  );
  for (const tab of tabs) assert.equal(parseFloat(tab.style.width), 156);

  const cards = allNodes(root).filter(
    (n) => attrOf(n, "data-item-id") !== undefined && attrOf(n, "data-category") !== undefined,
  );
  assert.equal(cards.length, 6, "six item cards");
  const positions = [
    [424, 160],
    [706, 160],
    [988, 160],
    [424, 396],
    [706, 396],
    [988, 396],
  ];
  cards.forEach((card, index) => {
    assertBox(card, positions[index][0], positions[index][1], 270, 220, `card ${index}`);
    const item = ITEMS[index];
    assert.ok(allText(card).includes(item.name), `card ${index} name`);
    assert.ok(allText(card).includes(`${item.price} gold`), `card ${index} price`);
    assert.ok(allText(card).includes(item.stat), `card ${index} stat`);
    const buy = allNodes(card).find((n) => attrOf(n, "data-action") === "buy" && n.tagName === "BUTTON");
    assert.ok(buy, `card ${index} Buy button`);
    assert.equal(buy.textContent, "Buy");
    assert.equal(buy.attributes["data-variant"], "primary");
    assert.equal(buy.style.backgroundColor, resolveToken("design.sun"));
    assert.equal(buy.style.color, resolveToken("design.night"));
    assert.equal(buy.style.clipPath.startsWith("polygon("), true);
  });
});

// ── 2. try-on updates the preview; Buy confirms first ──────────────────────

test("B56.2 the preview updates when an item is tried on, and Buy asks for confirmation before sending", () => {
  const bought = [];
  const tried = [];
  const screen = createStoreScreen({
    language: "en",
    items: ITEMS,
    gold: 4210,
    pearls: 30,
    onBuy: (item) => bought.push(item.id),
    onTryOn: (item) => tried.push(item.id),
  });
  const doc = makeFakeDocument();
  const root = screen.render(doc);
  const preview = byId(root, `${screen.namespace}-preview`);
  const previewItem = byId(root, `${screen.namespace}-preview-item`);
  assert.equal(preview.attributes["data-tried-on"], "");
  assert.equal(previewItem.textContent, "—");

  const cards = allNodes(root).filter(
    (n) => attrOf(n, "data-item-id") !== undefined && attrOf(n, "data-category") !== undefined,
  );
  fire(cards[0], "click", {});
  assert.equal(preview.attributes["data-tried-on"], "dawn-ridge");
  assert.match(previewItem.textContent, /Dawn Ridge/);
  assert.deepEqual(tried, ["dawn-ridge"]);

  fire(cards[2], "click", {});
  assert.equal(preview.attributes["data-tried-on"], "ember-pass");
  assert.match(previewItem.textContent, /Ember Pass/);
  assert.deepEqual(tried, ["dawn-ridge", "ember-pass"]);

  // Buy: first click opens the confirmation; nothing is sent yet.
  const buy0 = allNodes(cards[0]).find((n) => attrOf(n, "data-action") === "buy");
  fire(buy0, "click", {});
  const confirm = findAllByAttr(root, "data-role", "buy-confirm")[0];
  assert.equal(confirm.attributes["data-visible"], "true");
  assert.equal(confirm.attributes["data-pending-id"], "dawn-ridge");
  assert.match(allText(confirm), /Dawn Ridge/);
  assert.match(allText(confirm), /1200 gold/);
  assert.deepEqual(bought, [], "no purchase before confirmation");

  // Cancel sends nothing and hides the dialog.
  fire(findAllByAttr(root, "data-action", "cancel-buy")[0], "click", {});
  assert.equal(confirm.attributes["data-visible"], "false");
  assert.deepEqual(bought, []);
  assert.equal(screen.getPendingBuy(), null);

  // Buy again, confirm: now the purchase is sent, exactly once.
  fire(buy0, "click", {});
  assert.deepEqual(bought, [], "still nothing before confirm");
  fire(findAllByAttr(root, "data-action", "confirm-buy")[0], "click", {});
  assert.deepEqual(bought, ["dawn-ridge"]);
  assert.equal(confirm.attributes["data-visible"], "false");
  assert.equal(screen.getPendingBuy(), null);
});

// ── 3. the shop's data is the server's ────────────────────────────────────

test("B56.3 the catalogue, prices, gold and pearls are the server's payload; the client computes no price or balance", () => {
  const a = createStoreScreen({
    language: "en",
    items: ITEMS,
    gold: 4210,
    pearls: 30,
  }).render(makeFakeDocument());
  assert.match(allText(a), /4210 gold, 30 pearls/);
  assert.match(allText(a), /1200 gold/);
  assert.match(allText(a), /2100 gold/);
  assert.equal(a.attributes["data-gold"], "4210");
  assert.equal(a.attributes["data-pearls"], "30");

  // A different server payload changes every figure — no local arithmetic.
  const b = createStoreScreen({
    language: "en",
    items: [{ id: "x1", name: "One Item", category: "palette", price: 777, stat: "Attack +9" }],
    gold: 13,
    pearls: 2,
  }).render(makeFakeDocument());
  assert.match(allText(b), /13 gold, 2 pearls/);
  assert.match(allText(b), /777 gold/);
  assert.ok(!allText(b).includes("1200 gold"));
  assert.equal(b.attributes["data-gold"], "13");

  // The source carries no price/balance arithmetic or sample catalogue.
  const src = readFileSync(join(UI_DIR, "store.js"), "utf8");
  assert.doesNotMatch(src, /\bgold\s*[-+*]\s*[0-9a-zA-Z_$]|\bpearls\s*[-+*]\s*[0-9a-zA-Z_$]/);
  for (const phrase of SAMPLE_COPY) {
    assert.equal(src.includes(phrase), false, `store.js carries sample copy ${phrase}`);
  }
});

// ── 4. the results screen is the design's ────────────────────────────────

test("B56.4 the results screen is the design's: 800×580 panel, sun headline, Player/stat table, rows from the server payload", () => {
  const payload = {
    winner: "Kiko",
    scores: [
      { name: "Kiko", score: 1240 },
      { name: "Mako", score: 980 },
      { name: "Tiki", score: 610 },
      { name: "PalmReader", score: 720 },
      { name: "Barnacle", score: 540 },
    ],
    goldEarned: 560,
    cashEarned: 12,
  };
  const screen = createResultsScreen({ language: "en", payload });
  const root = screen.render(makeFakeDocument());
  assert.equal(root.attributes["data-source"], "server");
  assert.equal(root.attributes["data-has-payload"], "true");
  assert.equal(root.attributes["data-winner"], "Kiko");
  assert.equal(root.attributes["data-gold-earned"], "560");
  assert.equal(root.attributes["data-cash-earned"], "12");
  assert.equal(root.attributes["data-background-icon"], "trophy");

  const panel = findAllByAttr(root, "data-panel", "results")[0];
  assertBox(panel, 240, 70, 800, 580, "results panel");
  assert.equal(panel.style.borderTopWidth, "3px");
  assert.equal(panel.style.borderTopColor, resolveToken("design.ember"));

  const heading = allNodes(root).find((n) => n.tagName === "H1");
  assert.match(heading.textContent, /Kiko/);
  assert.match(heading.textContent, /wins/);
  assert.match(String(heading.style.fontFamily), /Rowdies/);
  assert.equal(heading.style.fontWeight, "700");
  assert.equal(heading.style.fontSize, "var(--mjolnir-type-headline)");
  assert.equal(heading.style.color, resolveToken("design.sun"));

  const header = byId(root, `${screen.namespace}-table-header`);
  assert.match(allText(header), /Player/);
  assert.match(allText(header), /Damage, GP, gold/);

  const scoreNodes = allNodes(root).filter((n) => attrOf(n, "data-score") !== undefined && attrOf(n, "data-player") !== undefined);
  assert.deepEqual(
    scoreNodes.map((n) => [attrOf(n, "data-player"), attrOf(n, "data-score"), n.textContent]),
    [
      ["Kiko", "1240", "1240"],
      ["Mako", "980", "980"],
      ["Tiki", "610", "610"],
      ["PalmReader", "720", "720"],
      ["Barnacle", "540", "540"],
    ],
  );
  assert.match(allText(root), /Kiko: 1240/);
  assert.match(allText(root), /Winner: Kiko/);
  assert.match(allText(root), /Gold earned: 560/);
  assert.match(allText(root), /Cash earned: 12/);

  // The two actions are the design's: commit Play again, primary Return to lobby.
  const again = findAllByAttr(root, "data-action", "play-again")[0];
  const back = findAllByAttr(root, "data-action", "back")[0];
  assert.equal(again.textContent, "Play again");
  assert.equal(again.attributes["data-variant"], "commit");
  assert.equal(again.style.backgroundColor, resolveToken("design.coral"));
  assertBox(again, 280, 560, 350, 60, "Play again");
  assert.equal(back.textContent, "Return to lobby");
  assert.equal(back.attributes["data-variant"], "primary");
  assert.equal(back.style.backgroundColor, resolveToken("design.sun"));
  assertBox(back, 650, 560, 350, 60, "Return to lobby");

  // Missing payload: waiting and "—", never a local guess.
  const none = createResultsScreen({ payload: null, localScore: 999 }).render(makeFakeDocument());
  assert.equal(none.attributes["data-has-payload"], "false");
  assert.match(allText(none), /Waiting for the server's result/);
  assert.match(allText(none), /—/);
  assert.ok(!allText(none).includes("999"));
  assert.equal(readServerResult(null).hasPayload, false);
});

// ── 5. Play again -> ready room; Return to lobby -> lobby ─────────────────

test("B56.5 Play again returns to the ready room and Return to lobby returns to the lobby — in the flow and through the buttons", () => {
  assert.ok(FLOW_TRANSITIONS.results.includes("readyRoom"));
  assert.ok(FLOW_TRANSITIONS.results.includes("roomList"));
  const flow = createScreenFlow();
  for (const step of ["loading", "roomList", "readyRoom", "battle"]) flow.go(step);
  assert.equal(flow.enterResults({ winner: "Kiko", scores: [], goldEarned: 25 }), true);
  assert.equal(flow.screen, "results");
  assert.equal(flow.go("readyRoom"), true);
  assert.equal(flow.screen, "readyRoom");

  const flow2 = createScreenFlow();
  for (const step of ["loading", "roomList", "readyRoom", "battle"]) flow2.go(step);
  flow2.enterResults({ winner: "Kiko", scores: [], goldEarned: 25 });
  assert.equal(flow2.go("roomList"), true);
  assert.equal(flow2.screen, "roomList");

  // The screen's buttons call their handlers.
  const calls = [];
  const screen = createResultsScreen({
    language: "en",
    payload: { winner: "Kiko", scores: [], goldEarned: 25 },
    onPlayAgain: () => calls.push("again"),
    onReturnToLobby: () => calls.push("lobby"),
  });
  const root = screen.render(makeFakeDocument());
  fire(findAllByAttr(root, "data-action", "play-again")[0], "click", {});
  fire(findAllByAttr(root, "data-action", "back")[0], "click", {});
  assert.deepEqual(calls, ["again", "lobby"]);

  // Boot wires both to the flow transitions.
  const bootSrc = readFileSync(join(REPO, "client", "boot.js"), "utf8");
  assert.match(bootSrc, /onPlayAgain:\s*\(\)\s*=>\s*navigate\(\(\)\s*=>\s*flow\.go\("readyRoom"\)\)/);
  assert.match(bootSrc, /onReturnToLobby:\s*\(\)\s*=>\s*navigate\(\(\)\s*=>\s*flow\.go\("roomList"\)\)/);
});

// ── 6. the settings screen is the design's ────────────────────────────────

test("B56.6 the settings screen is the design's: three panels at 24/440/856, three sliders, four checkboxes, five bindings, Back + Save changes", () => {
  const screen = createSettingsScreen({ storage: createMemoryStorage(), language: "en" });
  const root = screen.render(makeFakeDocument());

  const titleBar = findAllByAttr(root, "data-panel", "title-bar")[0];
  assertBox(titleBar, 24, 18, 1232, 64, "settings title bar");
  assert.match(allText(titleBar), /Settings/);

  const sound = findAllByAttr(root, "data-panel", "sound")[0];
  const display = findAllByAttr(root, "data-panel", "display")[0];
  const controls = findAllByAttr(root, "data-panel", "controls")[0];
  assertBox(sound, 24, 96, 400, 510, "Sound panel");
  assertBox(display, 440, 96, 400, 510, "Display panel");
  assertBox(controls, 856, 96, 400, 510, "Controls panel");

  // Three sound sliders: Music, Effects, Ambience.
  const sliders = allNodes(sound).filter((n) => n.tagName === "INPUT" && n.attributes.type === "range");
  assert.equal(sliders.length, 3);
  for (const label of ["Music", "Effects", "Ambience"]) {
    assert.ok(allText(sound).includes(label), `Sound panel label ${label}`);
  }
  assert.equal(sliders[0].attributes["data-setting"], "sound.masterVolume");
  assert.equal(sliders[1].attributes["data-setting"], "sound.effectsVolume");
  assert.equal(sliders[2].attributes["data-setting"], "sound.ambienceVolume");

  // Four display checkboxes.
  const boxes = allNodes(display).filter((n) => n.tagName === "INPUT" && n.attributes.type === "checkbox");
  assert.equal(boxes.length, 4);
  for (const label of ["Fullscreen", "Animated backgrounds", "Reduce motion", "Large text"]) {
    assert.ok(allText(display).includes(label), `Display panel label ${label}`);
  }
  assert.deepEqual(
    boxes.map((b) => b.attributes["data-setting"]),
    ["video.fullscreen", "video.parallax", "video.reduceMotion", "video.largeText"],
  );

  // B116: the original's in-match bindings from the one preferences list.
  const rows = allNodes(controls).filter(
    (n) => attrOf(n, "data-control-action") !== undefined,
  );
  assert.equal(rows.length, 14, "the fourteen advertised bindings render in the Controls panel");
  for (const [action, label, key] of [
    ["fire", "Fire", "Space"],
    ["angleUp", "Angle up", "ArrowUp"],
    ["angleDown", "Angle down", "ArrowDown"],
    ["moveLeft", "Face / move left", "ArrowLeft"],
    ["moveRight", "Face / move right", "ArrowRight"],
    ["item1", "Item slot 1", "F1"],
    ["item2", "Item slot 2", "F2"],
    ["item3", "Item slot 3", "F3"],
    ["item4", "Item slot 4", "F4"],
    ["item5", "Item slot 5", "F5"],
    ["item6", "Item slot 6", "F6"],
    ["chat", "Chat", "T"],
    ["help", "Help", "H"],
    ["pause", "Option menu / pause", "Escape"],
  ]) {
    const row = rows.find((n) => attrOf(n, "data-control-action") === action);
    assert.ok(row, `Controls row for ${action}`);
    assert.equal(attrOf(row, "data-key"), key, `${action} row carries the current key`);
    assert.ok(allText(row).includes(label), `Controls label ${label}`);
    const input = allNodes(row).find((n) => attrOf(n, "data-setting") === `controls.${action}`);
    assert.ok(input, `${action} input exists`);
    assert.equal(input.value, key, `${action} input shows ${key}`);
  }
  assert.equal(allNodes(display).filter((n) => attrOf(n, "data-language")).length, 2);

  const back = findAllByAttr(root, "data-action", "back")[0];
  assert.equal(back.textContent, "Back");
  assertBox(back, 24, 630, 260, 60, "Back");
  const save = findAllByAttr(root, "data-action", "save")[0];
  assert.equal(save.textContent, "Save changes");
  assert.equal(save.attributes["data-variant"], "commit");
  assert.equal(save.style.backgroundColor, resolveToken("design.coral"));
  assert.equal(save.style.color, resolveToken("design.sand"));
  assertBox(save, 856, 630, 400, 60, "Save changes");

  assert.deepEqual([...SETTINGS_SECTIONS], ["sound", "video", "controls", "language"]);
  for (const section of SETTINGS_SECTIONS) {
    assert.equal(findAllByAttr(root, "data-section", section).length, 1);
  }
});

// ── 7. the settings still work ────────────────────────────────────────────

test("B56.7 the settings still work: language swaps, persistence survives a reload, mute and volume write through the store", () => {
  const storage = createMemoryStorage();
  const screen = createSettingsScreen({ storage, language: "en" });
  const doc = makeFakeDocument();
  let root = screen.render(doc);
  const es = findAllByAttr(root, "data-language", "es").find((n) => n.tagName === "BUTTON");
  fire(es, "click", {});
  assert.equal(screen.getSettings().language, "es");
  root = screen.render(doc);
  assert.equal(root.attributes["data-language"], "es");
  assert.match(allText(root), /Ajustes/);
  assert.match(allText(root), /Sonido/);
  assert.match(allText(root), /Vídeo/);
  assert.match(allText(root), /Controles/);
  assert.match(allText(root), /Idioma/);

  fire(findAllByAttr(root, "data-setting", "sound.muted")[0], "click", {});
  assert.equal(screen.getSettings().sound.muted, true);
  const volume = findAllByAttr(root, "data-setting", "sound.masterVolume")[0];
  volume.value = "35";
  fire(volume, "change", { target: volume });
  assert.equal(screen.getSettings().sound.masterVolume, 35);

  const reloaded = createSettingsStore(storage).getSettings();
  assert.equal(reloaded.language, "es");
  assert.equal(reloaded.sound.muted, true);
  assert.equal(reloaded.sound.masterVolume, 35);
});

// ── 8. Reduce motion stops the loops through B54's mechanism ──────────────

test("B56.8 toggling Reduce motion applies B54's data-reduce-motion and the background renders still", () => {
  const storage = createMemoryStorage();
  const screen = createSettingsScreen({ storage, language: "en" });
  const doc = makeFakeDocument();
  let root = screen.render(doc);
  assert.equal(doc.documentElement.attributes["data-reduce-motion"], "false");
  const toggle = findAllByAttr(root, "data-setting", "video.reduceMotion")[0];
  fire(toggle, "click", {});
  assert.equal(screen.getSettings().video.reduceMotion, true);
  assert.equal(doc.documentElement.attributes["data-reduce-motion"], "true");
  assert.equal(root.attributes["data-reduce-motion"], "true");

  // Re-rendering with the setting on gives a still background (no ambient loop).
  root = screen.render(doc);
  const bg = allNodes(root).find((n) => attrOf(n, "data-family") === "menuBackground");
  assert.ok(bg);
  assert.equal(attrOf(bg, "data-icon"), "gear");
  const gradient = allNodes(bg).find((n) => attrOf(n, "data-layer") === "gradient");
  const pattern = allNodes(bg).find((n) => attrOf(n, "data-layer") === "pattern");
  assert.equal(gradient.style.animation, "none");
  assert.equal(pattern.style.animation, "none");
  assert.equal(doc.documentElement.attributes["data-reduce-motion"], "true");

  // A fresh store reads the preference back.
  assert.equal(createSettingsStore(storage).getSettings().video.reduceMotion, true);
});

// ── 9. no sample copy ships ──────────────────────────────────────────────

test("B56.9 no shop sample copy ships in the rendered screens or the source", () => {
  const rendered = allText(
    createStoreScreen({ language: "en", items: ITEMS, gold: 4210, pearls: 30 }).render(makeFakeDocument()),
  );
  for (const phrase of SAMPLE_COPY) {
    assert.equal(rendered.includes(phrase), false, `rendered shop shows "${phrase}"`);
  }
  for (const file of ["store.js", "results.js", "settings.js"]) {
    const src = readFileSync(join(UI_DIR, file), "utf8");
    for (const phrase of SAMPLE_COPY) {
      assert.equal(src.includes(phrase), false, `${file} carries sample copy "${phrase}"`);
    }
  }
});

// ── 10. the layout holds at 1280 × 720 and 1920 × 1080 ────────────────────

test("B56.10 the layout holds: every positioned panel fits 1280 × 720 and the root never scrolls horizontally", () => {
  const screens = [
    ["store", createStoreScreen({ language: "en", items: ITEMS, gold: 4210, pearls: 30 })],
    ["results", createResultsScreen({ language: "en", payload: { winner: "Kiko", scores: [{ name: "Kiko", score: 1 }], goldEarned: 25 } })],
    ["settings", createSettingsScreen({ storage: createMemoryStorage(), language: "en" })],
  ];
  for (const [name, screen] of screens) {
    const root = screen.render(makeFakeDocument());
    assert.equal(root.style.boxSizing, "border-box", `${name} border-box`);
    assert.equal(root.style.width, "100%", `${name} width 100%`);
    assert.ok(parseFloat(root.style.minWidth) <= 1280, `${name} min width`);
    assert.ok(parseFloat(root.style.maxWidth) <= 1920, `${name} max width`);
    assert.equal(root.style.overflowX, "hidden", `${name} overflow-x hidden`);
    assert.equal(root.attributes["data-breakpoint"], "1280");
    const positioned = allNodes(root).filter(
      (n) =>
        n.style?.position === "absolute" &&
        n.style?.left &&
        n.style?.top &&
        attrOf(n, "data-layer") === undefined,
    );
    assert.ok(positioned.length > 0);
    for (const el of positioned) {
      const left = parseFloat(el.style.left);
      const top = parseFloat(el.style.top);
      const width = parseFloat(el.style.width);
      const height = parseFloat(el.style.height ?? "NaN");
      assert.ok(left >= 0 && top >= 0, `${name} ${el.id} origin`);
      if (Number.isFinite(width)) assert.ok(left + width <= 1280, `${name} ${el.id} fits width`);
      if (Number.isFinite(height)) assert.ok(top + height <= 720, `${name} ${el.id} fits height`);
    }
  }
});
