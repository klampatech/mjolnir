// tests/b55-out-of-match.test.mjs — B55: the out-of-match screens.
//
// Covers the machine-checkable part of every criterion of
// queue/b55-the-out-of-match-screens.md: the log-in/title screen, the new
// server select screen, the lobby and the ready room, in the 2026-12-29
// design; the flow graph; server-owned values; locked playing rooms; B27's
// seven features surviving; the backgrounds; the no-sample-copy contract;
// and the 1280 × 720 / 1920 × 1080 layout. The screenshots and the computed
// geometry are checked in a real headless browser by
// tests/b55-browser.test.mjs + tests/browser/b55_probe.py.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  FLOW_TRANSITIONS,
  OVERLAY_IDS,
  SCREEN_IDS,
  createScreenFlow,
} from "../client/app.js";
import { createTitleScreen, TITLE_MENU } from "../client/ui/title.js";
import {
  createServerSelectScreen,
  serverIsFull,
} from "../client/ui/serverSelect.js";
import { createRoomListScreen } from "../client/ui/roomList.js";
import { createReadyRoomScreen, ROOM_FEATURES } from "../client/ui/readyRoom.js";
import { LAYOUT_BREAKPOINT, LAYOUT_MAX_WIDTH, SCREEN_MIN_WIDTH } from "../art/src/ui/layout.js";
import { resolve as resolveToken } from "../art/src/palette.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const UI_DIR = join(REPO, "client", "ui");

const OLD_SCREEN_IDS = [
  "title",
  "loading",
  "roomList",
  "readyRoom",
  "battle",
  "results",
  "store",
  "settings",
  "help",
  "chat",
  "notice",
  "pause",
  "spectator",
];

const SAMPLE_COPY = [
  "Thor",
  "Shellback",
  "Driftlog",
  "Coconaut",
  "Coconut Cove",
  "Tide Pool",
  "Ember Reef",
  "Wreck Bay",
  "Vine Canopy",
  "Moonrise",
  "Driftwood Isle",
  "Skull Rocks",
  "Low Tide",
  "Vine Gap",
  "Twin Peaks",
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
      };
    },
  };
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

function findByAttr(root, name, value) {
  return allNodes(root).find((n) => attrOf(n, name) === value);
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

function box(el) {
  return {
    left: parseFloat(el.style.left),
    top: parseFloat(el.style.top),
    width: parseFloat(el.style.width),
    height: parseFloat(el.style.height ?? "NaN"),
  };
}

function assertBox(el, left, top, width, height, label) {
  assert.equal(el.style.position, "absolute", `${label} is positioned`);
  assert.equal(parseFloat(el.style.left), left, `${label} left`);
  assert.equal(parseFloat(el.style.top), top, `${label} top`);
  assert.equal(parseFloat(el.style.width), width, `${label} width`);
  if (height !== null) assert.equal(parseFloat(el.style.height), height, `${label} height`);
}

// ── server payload fixtures (our own copy, never the mockup's) ────────────

const SERVERS = [
  { id: "lantern-rock", name: "Lantern Rock", subtitle: "Beginners", populationPercent: 42, full: false },
  { id: "calm-harbor", name: "Calm Harbor", subtitle: "Open to all", populationPercent: 65, full: false },
  { id: "quiet-dunes", name: "Quiet Dunes", subtitle: "Avatar off", populationPercent: 88, full: false },
  { id: "ochre-shoals", name: "Ochre Shoals", subtitle: "Guild battles", populationPercent: 100, full: true },
  { id: "mist-cove", name: "Mist Cove", subtitle: "Open to all", populationPercent: 51, full: false },
  { id: "high-tide", name: "High Tide", subtitle: "Beginners", populationPercent: 33, full: false },
];

const ROOMS = [
  { id: "r1", name: "Hollow welcome", mode: "Solo", stageName: "Hollow", players: 3, max: 4, state: "waiting" },
  { id: "r2", name: "Serenity night", mode: "Tag", stageName: "Serenity", players: 8, max: 8, state: "playing" },
  { id: "r3", name: "Skyline skirmish", mode: "Score", stageName: "Skyline", players: 5, max: 8, state: "waiting" },
  { id: "r4", name: "Deeproot duel", mode: "Solo", stageName: "Deeproot", players: 1, max: 2, state: "waiting" },
  { id: "r5", name: "Starfall practice", mode: "Jewel", stageName: "Starfall", players: 6, max: 8, state: "waiting" },
  { id: "r6", name: "Warmtower club", mode: "Solo", stageName: "Warmtower", players: 4, max: 4, state: "playing" },
];

const FRIENDS = [
  { name: "Mako", presence: "In lobby" },
  { name: "PalmReader", presence: "In game" },
  { name: "Tiki", presence: "In lobby" },
  { name: "Barnacle", presence: "In shop" },
];

const CHAT = [
  { from: "PalmReader", text: "anyone for 4v4?" },
  { from: "Kiko", text: "wind is wild today" },
];

const ROOM_STATE = {
  roomId: 14,
  roomName: "Room 14: Driftwood",
  players: [
    { slot: 0, name: "Kiko", team: "cinder", ready: true, typeId: 4 },
    { slot: 1, name: "Mako", team: "cinder", ready: true, typeId: 5 },
    { slot: 2, name: "Tiki", team: "tide", ready: false, typeId: 0 },
  ],
  localSlot: 0,
  itemLock: false,
  selectedTank: 4,
  mapId: "serenity",
  turnTime: 20,
  items: ["Volley", "Displace", "Salvo", "Toll", "Windfall", "Surge"],
  chat: [{ from: "Mako", text: "ready when you are" }],
};

// ── Criterion 1 — the log-in screen is the design's ──────────────────────

test("B55.1 the log-in/title screen is the design's: wordmark, login panel, two silhouettes, Enter submits, error under the field", () => {
  let submitted = null;
  const title = createTitleScreen({
    language: "en",
    onLogIn: (payload) => {
      submitted = payload;
    },
  });
  const doc = makeFakeDocument();
  const root = title.render(doc);
  assert.equal(root.attributes["data-screen"], "title");
  assert.equal(root.attributes["data-background-icon"], "hammer");

  // The wordmark is Rowdies 700 at the 110 px step.
  const heading = byId(root, `${title.namespace}-heading`);
  assert.equal(heading.textContent, "Mjolnir");
  assert.match(String(heading.style.fontFamily), /Rowdies/);
  assert.equal(heading.style.fontWeight, "700");
  assert.equal(heading.style.fontSize, "var(--mjolnir-type-wordmark)");

  // The panel at (455, 230) 380 × 310, cut paper.
  const panel = findAllByAttr(root, "data-panel", "login")[0];
  assert.ok(panel, "log-in panel exists");
  assertBox(panel, 455, 230, 380, 310, "login panel");
  assert.equal(panel.attributes["data-family"], "panel");
  assert.match(String(panel.style.clipPath), /^polygon\(/);
  assert.equal(panel.style.borderTopWidth, "3px");
  assert.equal(panel.style.borderTopColor, resolveToken("design.ember"));
  assert.match(allText(panel), /Player ID/);
  assert.match(allText(panel), /Password/);

  // B89: the two flanking designs are the character rigs at rest — a
  // hard drop shadow in the pack's first theme shadow colour (offset
  // up-and-right), the near-black hull, the character's own accent.
  const silhouettes = allNodes(root).filter((n) => attrOf(n, "data-mobile-silhouette") !== undefined);
  assert.deepEqual(
    silhouettes.map((n) => attrOf(n, "data-mobile-silhouette")),
    ["left", "right"],
  );
  for (const svg of silhouettes) {
    const shadow = svg.children[0];
    assert.equal(attrOf(shadow, "transform"), "translate(2.5,-2.5)");
    const shadowPaths = allNodes(shadow).filter((n) => n.tagName === "PATH");
    assert.ok(shadowPaths.some((p) => attrOf(p, "fill") === "#ffd978"), "the drop shadow renders");
    for (const p of shadowPaths) {
      assert.ok(["#ffd978", "none"].includes(attrOf(p, "fill")), "the drop shadow is monochrome");
    }
    const live = svg.children[1];
    const livePaths = allNodes(live).filter((n) => n.tagName === "PATH");
    assert.ok(livePaths.some((p) => attrOf(p, "fill") === resolveToken("fill.near")), "the hull rides the near fill");
    const accentToken = `accent.mobile.${attrOf(svg, "data-mobile-id")}`;
    assert.ok(livePaths.some((p) => attrOf(p, "fill") === resolveToken(accentToken)), "the accent is the character's own");
  }

  // Commit "Log in" and primary "Create account".
  const loginBtn = findAllByAttr(root, "data-action", "login")[0];
  const createBtn = findAllByAttr(root, "data-action", "create-account")[0];
  assert.equal(loginBtn.textContent, "Log in");
  assert.equal(loginBtn.attributes["data-variant"], "commit");
  assert.equal(loginBtn.style.backgroundColor, resolveToken("design.coral"));
  assert.equal(loginBtn.style.color, resolveToken("design.sand"));
  assert.equal(createBtn.textContent, "Create account");
  assert.equal(createBtn.attributes["data-variant"], "primary");
  assert.equal(createBtn.style.backgroundColor, resolveToken("design.sun"));
  assert.equal(createBtn.style.color, resolveToken("design.night"));

  // Enter submits only when the fields are filled; an error renders under
  // the field it belongs to (the input's next sibling in the field).
  const playerInput = byId(root, `${title.namespace}-player-id-input`);
  const passInput = byId(root, `${title.namespace}-password-input`);
  const playerError = byId(root, `${title.namespace}-player-id-error`);
  const passError = byId(root, `${title.namespace}-password-error`);
  const playerField = byId(root, `${title.namespace}-player-id-field`);
  const callIndex = playerField.children.indexOf(playerInput);
  assert.equal(playerField.children[callIndex + 1], playerError, "error is under Player ID");
  const passField = byId(root, `${title.namespace}-password-field`);
  assert.equal(passField.children[passField.children.indexOf(passInput) + 1], passError);
  fire(playerInput, "keydown", { key: "Enter", preventDefault() {} });
  assert.match(playerError.textContent, /player ID/i);
  assert.equal(submitted, null);
  playerInput.value = "Kiko";
  fire(playerInput, "keydown", { key: "Enter", preventDefault() {} });
  assert.match(passError.textContent, /password/i, "password error is under the password field");
  passInput.value = "secret";
  fire(passInput, "keydown", { key: "Enter", preventDefault() {} });
  assert.equal(playerError.textContent, "");
  assert.equal(passError.textContent, "");
  assert.deepEqual(submitted, { playerId: "Kiko", password: "secret" });

  // The menu stays (Play, Store, Settings, Help, Credits, Exit).
  assert.deepEqual([...TITLE_MENU], ["play", "store", "settings", "help", "credits", "exit"]);
  for (const item of TITLE_MENU) {
    assert.ok(findAllByAttr(root, "data-menu-item", item)[0], `menu item ${item}`);
  }
});

// ── Criterion 2 — server select exists and is reachable ───────────────────

test("B55.2 serverSelect is a registered screen with its own namespace; title reaches it and it leads to the lobby; no old id moved", () => {
  assert.ok(SCREEN_IDS.includes("serverSelect"));
  for (const id of OLD_SCREEN_IDS) assert.ok(SCREEN_IDS.includes(id), `${id} kept`);
  assert.deepEqual([...OVERLAY_IDS], ["chat", "notice", "pause", "spectator"]);
  assert.equal(existsSync(join(UI_DIR, "serverSelect.js")), true);

  const screen = createServerSelectScreen({ language: "en", servers: SERVERS });
  assert.equal(screen.screenId, "serverSelect");
  assert.match(screen.namespace, /^ui-screen-serverSelect-\d+$/);
  const root = screen.render(makeFakeDocument());
  assert.equal(root.attributes["data-screen"], "serverSelect");
  assert.equal(root.attributes["data-namespace"], screen.namespace);
  const ids = allNodes(root).map((n) => n.id).filter(Boolean);
  assert.equal(new Set(ids).size, ids.length, "unique ids");
  for (const id of ids) {
    if (id.startsWith("ui-screen-")) {
      assert.ok(id.startsWith(screen.namespace), `${id} stays in the screen namespace`);
    }
  }

  // Flow: title -> serverSelect -> roomList (lobby), and reachable both ways.
  assert.ok(FLOW_TRANSITIONS.title.includes("serverSelect"));
  assert.ok(FLOW_TRANSITIONS.serverSelect.includes("roomList"));
  assert.ok(FLOW_TRANSITIONS.serverSelect.includes("title"));
  const flow = createScreenFlow();
  assert.equal(flow.go("serverSelect"), true);
  assert.equal(flow.screen, "serverSelect");
  assert.equal(flow.go("roomList"), true);
  assert.equal(flow.screen, "roomList");
  assert.equal(flow.go("title"), true);

  // Boot wires title -> serverSelect and serverSelect Join -> lobby.
  const bootSrc = readFileSync(join(REPO, "client", "boot.js"), "utf8");
  assert.match(bootSrc, /onServers:\s*\(\)\s*=>\s*navigate\(\(\)\s*=>\s*flow\.go\("serverSelect"\)\)/);
  assert.match(bootSrc, /onServerJoin:/);
});

// ── Criterion 3 — the population bar is the server's ─────────────────────

test("B55.3 the population bar and percentage are the server's payload; a full server disables Join; no percentage is computed", () => {
  let joined = null;
  const screen = createServerSelectScreen({
    language: "en",
    servers: [
      // Inconsistent on purpose: 1/8 would be 12.5%, but the server says 42.
      { id: "a", name: "Lantern Rock", subtitle: "Beginners", players: 1, max: 8, populationPercent: 42, full: false },
      { id: "b", name: "Calm Harbor", subtitle: "Open to all", players: 8, max: 8, populationPercent: 100, full: true },
      { id: "c", name: "Quiet Dunes", subtitle: "Avatar off", players: 2, max: 8, populationPercent: 71 },
    ],
    signedInAs: "Kiko",
    onJoin: (id) => {
      joined = id;
    },
  });
  const root = screen.render(makeFakeDocument());
  assert.match(allText(findAllByAttr(root, "data-panel", "title-bar")[0]), /Choose a server/);
  assert.match(byId(root, `${screen.namespace}-signed-in`).textContent, /Signed in as Kiko/);

  const cards = allNodes(root).filter(
    (n) => attrOf(n, "data-server-id") !== undefined && attrOf(n, "data-full") !== undefined,
  );
  assert.equal(cards.length, 3);
  const positions = [
    [190, 130],
    [650, 130],
    [190, 300],
  ];
  cards.forEach((card, i) => {
    assertBox(card, positions[i][0], positions[i][1], 440, 150, `server card ${i}`);
  });

  const fillA = byId(root, `${screen.namespace}-server-a-fill`);
  const fillB = byId(root, `${screen.namespace}-server-b-fill`);
  const fillC = byId(root, `${screen.namespace}-server-c-fill`);
  assert.equal(fillA.style.width, "42%");
  assert.equal(fillB.style.width, "100%");
  assert.equal(fillC.style.width, "71%");
  assert.equal(fillA.attributes["data-percent"], "42");
  assert.equal(byId(root, `${screen.namespace}-server-a-percent`).textContent, "42% full");
  assert.equal(byId(root, `${screen.namespace}-server-c-percent`).textContent, "71% full");
  assert.ok(!allText(root).includes("12.5"), "no computed percentage appears");

  // Full server: Join disabled in the DOM and clicking it joins nothing.
  const joinB = allNodes(cards[1]).find((n) => attrOf(n, "data-action") === "join");
  assert.equal(joinB.attributes.disabled, "");
  assert.equal(joinB.attributes["aria-disabled"], "true");
  fire(joinB, "click", {});
  assert.equal(joined, null, "a full server cannot be joined");
  assert.equal(serverIsFull({ populationPercent: 100 }), true);
  assert.equal(serverIsFull({ full: true, populationPercent: 5 }), true);
  assert.equal(serverIsFull({ full: false, populationPercent: 5 }), false);

  const joinA = allNodes(cards[0]).find((n) => attrOf(n, "data-action") === "join");
  assert.equal(joinA.attributes.disabled, undefined);
  fire(joinA, "click", {});
  assert.equal(joined, "a");

  // A different server payload changes the bar to the server's new number.
  const other = createServerSelectScreen({
    servers: [{ id: "a", name: "Lantern Rock", subtitle: "Beginners", populationPercent: 13, full: false }],
  }).render(makeFakeDocument());
  assert.equal(byId(other, `${other.attributes["data-namespace"]}-server-a-fill`).style.width, "13%");
});

// ── Criterion 4 — the lobby is the design's ───────────────────────────────

test("B55.4 the lobby is the design's: six cards in two columns, friends right, chat bottom-left, action block in place", () => {
  const calls = [];
  const screen = createRoomListScreen({
    language: "en",
    rooms: ROOMS,
    friends: FRIENDS,
    chat: CHAT,
    serverName: "Lantern Rock",
    gold: 4210,
    onJoin: (id) => calls.push(`join:${id}`),
    onCreate: () => calls.push("create"),
    onQuickJoin: () => calls.push("quick"),
    onStore: () => calls.push("store"),
    onSettings: () => calls.push("settings"),
    onExit: () => calls.push("exit"),
    onBack: () => calls.push("back"),
    onPrev: () => calls.push("prev"),
    onNext: () => calls.push("next"),
  });
  const root = screen.render(makeFakeDocument());
  const titleBar = findAllByAttr(root, "data-panel", "title-bar")[0];
  assertBox(titleBar, 24, 18, 1232, 64, "lobby title bar");
  assert.match(allText(titleBar), /Game rooms/);
  assert.match(allText(titleBar), /Lantern Rock, 4210 gold/);

  const cards = allNodes(root).filter(
    (n) => attrOf(n, "data-room-id") !== undefined && attrOf(n, "data-max-players") !== undefined,
  );
  assert.equal(cards.length, 6, "six room cards");
  const cardPositions = [
    [24, 96],
    [444, 96],
    [24, 218],
    [444, 218],
    [24, 340],
    [444, 340],
  ];
  cards.forEach((card, i) => {
    assertBox(card, cardPositions[i][0], cardPositions[i][1], 406, 110, `room card ${i}`);
    assert.ok(allText(card).includes(ROOMS[i].name), `room ${i} name`);
  });

  const friendsPanel = findAllByAttr(root, "data-panel", "friends")[0];
  assertBox(friendsPanel, 876, 96, 380, 354, "friends panel");
  assert.match(allText(friendsPanel), /Friends online/);
  for (const friend of FRIENDS) {
    assert.ok(allText(friendsPanel).includes(friend.name), `${friend.name} listed`);
    assert.ok(allText(friendsPanel).includes(friend.presence), `${friend.presence} shown`);
  }

  const chatPanel = findAllByAttr(root, "data-panel", "chat")[0];
  assertBox(chatPanel, 24, 470, 826, 230, "lobby chat panel");
  assert.match(allText(chatPanel), /Lobby chat/);
  assert.ok(allText(chatPanel).includes("PalmReader: anyone for 4v4?"));

  const actionKeys = ["create", "quick-join", "avatar-shop", "settings", "exit", "prev", "next"];
  const labels = {
    create: "Create room",
    "quick-join": "Quick join",
    "avatar-shop": "Avatar shop",
    settings: "Settings",
    exit: "Exit",
    prev: "Prev",
    next: "Next",
  };
  const variants = {
    create: "commit",
    "quick-join": "primary",
    "avatar-shop": "primary",
    settings: "primary",
    exit: "secondary",
    prev: "primary",
    next: "primary",
  };
  for (const key of actionKeys) {
    const el = findAllByAttr(root, "data-action", key)[0];
    assert.ok(el, `${key} button exists`);
    assert.equal(el.textContent, labels[key]);
    assert.equal(el.attributes["data-variant"], variants[key]);
  }
  assertBox(findAllByAttr(root, "data-action", "create")[0], 876, 462, 184, 56, "Create room");
  assertBox(findAllByAttr(root, "data-action", "quick-join")[0], 1072, 462, 184, 56, "Quick join");
  assertBox(findAllByAttr(root, "data-action", "avatar-shop")[0], 876, 530, 184, 56, "Avatar shop");
  assertBox(findAllByAttr(root, "data-action", "settings")[0], 1072, 530, 184, 56, "Settings");
  assertBox(findAllByAttr(root, "data-action", "exit")[0], 876, 592, 380, 40, "Exit");
  assertBox(findAllByAttr(root, "data-action", "prev")[0], 876, 640, 90, 44, "Prev");
  assertBox(findAllByAttr(root, "data-action", "next")[0], 1166, 640, 90, 44, "Next");

  fire(findAllByAttr(root, "data-action", "quick-join")[0], "click", {});
  fire(findAllByAttr(root, "data-action", "create")[0], "click", {});
  fire(findAllByAttr(root, "data-action", "settings")[0], "click", {});
  fire(findAllByAttr(root, "data-action", "next")[0], "click", {});
  assert.deepEqual(calls, ["quick", "create", "settings", "next"]);
});

// ── Criterion 5 — a playing room is dimmed and locked ─────────────────────

test("B55.5 a playing room is dimmed and locked and cannot be joined", () => {
  const joined = [];
  const screen = createRoomListScreen({
    language: "en",
    rooms: ROOMS.slice(0, 3),
    onJoin: (id) => joined.push(id),
  });
  const root = screen.render(makeFakeDocument());
  const cards = allNodes(root).filter(
    (n) => attrOf(n, "data-max-players") !== undefined && attrOf(n, "data-room-id") !== undefined,
  );
  const playing = cards.find((c) => attrOf(c, "data-room-id") === "r2");
  assert.equal(playing.attributes["data-room-state"], "playing");
  assert.equal(playing.attributes["data-locked"], "true");
  assert.equal(playing.attributes["data-dimmed"], "true");
  assert.ok(parseFloat(playing.style.opacity) < 1, "playing room is dimmed");
  const join = allNodes(playing).find((n) => attrOf(n, "data-action") === "join");
  assert.equal(join.attributes.disabled, "");
  assert.equal(join.attributes["aria-disabled"], "true");
  fire(join, "click", {});
  assert.deepEqual(joined, [], "a playing room cannot be joined");

  const waiting = cards.find((c) => attrOf(c, "data-room-id") === "r1");
  assert.equal(waiting.attributes["data-locked"], "false");
  const joinWaiting = allNodes(waiting).find((n) => attrOf(n, "data-action") === "join");
  fire(joinWaiting, "click", {});
  assert.deepEqual(joined, ["r1"]);
});

// ── Criterion 6 — the ready room is the design's ──────────────────────────

test("B55.6 the ready room is the design's: 4x2 slots, team-coloured name plates, stage, mobile, chat, turn time, items, Ready", () => {
  const screen = createReadyRoomScreen({
    language: "en",
    roomState: ROOM_STATE,
    onLeave: () => {},
  });
  const root = screen.render(makeFakeDocument());

  const titleBar = findAllByAttr(root, "data-panel", "title-bar")[0];
  assertBox(titleBar, 24, 18, 1232, 64, "ready title bar");
  assert.match(allText(titleBar), /Room 14: Driftwood/);
  assert.match(allText(titleBar), /Team Cinder vs Team Tide/);

  const grid = findAllByAttr(root, "data-panel", "slots")[0];
  assertBox(grid, 24, 96, 836, 380, "slot grid container");
  assert.equal(grid.attributes["data-grid-cols"], "4");
  assert.equal(grid.attributes["data-grid-rows"], "2");
  assert.equal(grid.style.gridTemplateColumns, "repeat(4, 200px)");
  const slots = allNodes(root).filter((n) => attrOf(n, "data-ready-slot") !== undefined);
  assert.equal(slots.length, 8, "eight slots in the 4 × 2 grid");
  assert.deepEqual(
    slots.map((s) => Number(attrOf(s, "data-slot-index"))),
    [0, 1, 2, 3, 4, 5, 6, 7],
  );
  const occupied = slots.filter((s) => attrOf(s, "data-ready-slot") === "occupied");
  assert.equal(occupied.length, 3);
  for (const [i, slot] of occupied.entries()) {
    const player = ROOM_STATE.players[i];
    assert.ok(allText(slot).includes(player.name), `slot ${i} carries the player name`);
    assert.ok(
      allText(slot).includes(player.ready ? "Ready" : "Waiting"),
      `slot ${i} carries the state`,
    );
    const plate = allNodes(slot).find((n) => attrOf(n, "data-team-plate") === "true");
    assert.ok(plate, `slot ${i} has a name plate`);
    assert.equal(
      plate.style.backgroundColor,
      resolveToken(player.team === "tide" ? "design.teamViolet" : "design.teamRed"),
      `slot ${i} plate colour`,
    );
    assert.equal(
      plate.style.backgroundColor,
      player.team === "cinder" ? "#8f1d1a" : "#453e70",
    );
    assert.ok(allNodes(slot).some((n) => attrOf(n, "data-role") === "slot-mobile"));
  }
  assert.equal(occupied[0].style.width, "200px");
  assert.equal(occupied[0].style.height, "184px");

  const stage = findAllByAttr(root, "data-panel", "stage")[0];
  assertBox(stage, 876, 96, 380, 200, "stage panel");
  assert.match(allText(stage), /Stage: Serenity/);
  assert.ok(allNodes(stage).some((n) => attrOf(n, "data-role") === "stage-thumbnail"));
  assert.equal(allNodes(stage).filter((n) => attrOf(n, "data-map-id") !== undefined).length, 11);

  const mobile = findAllByAttr(root, "data-panel", "mobile")[0];
  assertBox(mobile, 876, 308, 380, 200, "mobile panel");
  assert.match(allText(mobile), /Your mobile/);
  assert.equal(allNodes(mobile).filter((n) => attrOf(n, "data-type-id") !== undefined).length, 16);
  const ourNames = ["Bastion", "Sable", "Antipode", "Thicket", "Cairn", "Sweep"];
  assert.ok(ourNames.some((name) => allText(mobile).includes(name)));

  const chat = findAllByAttr(root, "data-panel", "chat")[0];
  assertBox(chat, 24, 494, 600, 206, "chat panel");
  assert.match(allText(chat), /Chat/);
  assert.match(allText(chat), /Mako: ready when you are/);

  const turn = findAllByAttr(root, "data-panel", "turn-time")[0];
  assertBox(turn, 636, 494, 224, 206, "turn-time panel");
  assert.match(allText(turn), /Turn time/);
  assert.match(allText(turn), /20 seconds/);

  const items = findAllByAttr(root, "data-panel", "items")[0];
  assertBox(items, 24, 586, 600, 114, "items strip");
  assert.match(allText(items), /Items, 6 slots/);
  const itemSlots = allNodes(items).filter((n) => attrOf(n, "data-item-slot") !== undefined);
  assert.equal(itemSlots.length, 6);
  assert.deepEqual(
    itemSlots.map((s) => attrOf(s, "data-item-name")),
    ROOM_STATE.items,
  );

  const readyBtn = allNodes(root).find(
    (n) => attrOf(n, "data-family") === "button" && /^Ready$/.test(n.textContent || ""),
  );
  assert.ok(readyBtn, "commit Ready button exists");
  assert.equal(readyBtn.attributes["data-variant"], "commit");
  assert.equal(readyBtn.style.backgroundColor, resolveToken("design.coral"));
  const leave = findAllByAttr(root, "data-action", "leave")[0];
  assert.equal(leave.textContent, "Leave room");
  assert.equal(leave.attributes["data-variant"], "secondary");
  assertBox(leave, 876, 642, 380, 56, "Leave room");
});

// ── Criterion 7 — B27's seven features all survive ────────────────────────

test("B55.7 B27's seven features survive in the ready room (moved, not rewritten), item lock included", () => {
  const screen = createReadyRoomScreen({ language: "en", roomState: ROOM_STATE });
  const root = screen.render(makeFakeDocument());
  assert.deepEqual([...ROOM_FEATURES], [
    "roster",
    "teams",
    "tankSelect",
    "teamChange",
    "itemLock",
    "ready",
    "mapPicker",
  ]);
  const features = allNodes(root).filter((n) => attrOf(n, "data-feature") !== undefined);
  assert.deepEqual(
    features.map((n) => attrOf(n, "data-feature")).sort(),
    [...ROOM_FEATURES].sort(),
  );
  const lock = findByAttr(root, "data-feature", "itemLock");
  assert.equal(lock.attributes["data-setup"], "match");
  assert.match(allText(root), /Item lock: unlocked/);
  // The item lock lives in the design's items strip, not in a separate old panel.
  const items = findAllByAttr(root, "data-panel", "items")[0];
  assert.ok(allNodes(items).includes(lock));
  // And the existing B27 suite (tests/room.test.mjs) runs unchanged in the gate.
  assert.ok(allText(root).includes("Start match"));
});

// ── Criterion 8 — every value is the server's ─────────────────────────────

test("B55.8 room list, counts, presence, chat, turn time and item slots read the server's payload; nothing durable is computed", () => {
  // Lobby payload A -> payload B: every displayed value changes.
  const a = createRoomListScreen({
    language: "en",
    rooms: [{ id: "r1", name: "Alpha room", players: 3, max: 4, state: "waiting" }],
    friends: [{ name: "Mako", presence: "In lobby" }],
    chat: [{ from: "Mako", text: "first line" }],
    gold: 11,
    serverName: "Lantern Rock",
  }).render(makeFakeDocument());
  assert.match(allText(a), /Alpha room/);
  assert.match(allText(a), /3\/4/);
  assert.match(allText(a), /In lobby/);
  assert.match(allText(a), /Mako: first line/);
  assert.match(allText(a), /11 gold/);
  const b = createRoomListScreen({
    language: "en",
    rooms: [{ id: "r2", name: "Beta room", players: 7, max: 8, state: "playing" }],
    friends: [{ name: "Tiki", presence: "In shop" }],
    chat: [{ from: "Tiki", text: "second line" }],
    gold: 2026,
    serverName: "Calm Harbor",
  }).render(makeFakeDocument());
  assert.match(allText(b), /Beta room/);
  assert.match(allText(b), /7\/8/);
  assert.match(allText(b), /In shop/);
  assert.match(allText(b), /Tiki: second line/);
  assert.match(allText(b), /Calm Harbor, 2026 gold/);
  assert.ok(!allText(b).includes("Alpha room"));

  // Ready room: turn time and item slots follow the server payload.
  const rA = createReadyRoomScreen({ language: "en", roomState: ROOM_STATE }).render(makeFakeDocument());
  assert.match(allText(rA), /20 seconds/);
  assert.match(allText(rA), /Volley/);
  const rB = createReadyRoomScreen({
    language: "en",
    roomState: {
      ...ROOM_STATE,
      turnTime: 35,
      items: ["Cipher", "Undertow"],
      chat: [{ from: "Tiki", text: "different line" }],
    },
  }).render(makeFakeDocument());
  assert.match(allText(rB), /35 seconds/);
  assert.match(allText(rB), /Cipher/);
  assert.match(allText(rB), /Tiki: different line/);
  assert.ok(!allText(rB).includes("20 seconds"));
  const slotsB = allNodes(rB).filter((n) => attrOf(n, "data-item-slot") !== undefined);
  assert.deepEqual(
    slotsB.map((s) => attrOf(s, "data-item-name")),
    ["Cipher", "Undertow", "", "", "", ""],
  );

  // Ready emits the intent through the room and mutates nothing locally.
  const intents = [];
  const state = JSON.parse(JSON.stringify(ROOM_STATE));
  state.players[0].ready = false;
  const snapshot = JSON.stringify(state);
  const ready = createReadyRoomScreen({
    language: "en",
    roomState: state,
    onIntent: (message) => intents.push(message),
  });
  const readyRoot = ready.render(makeFakeDocument());
  const readyBtn = allNodes(readyRoot).find(
    (n) => attrOf(n, "data-family") === "button" && /^Ready$/.test(n.textContent || ""),
  );
  fire(readyBtn, "click", {});
  assert.equal(intents.length, 1);
  assert.equal(intents[0].type, "room:ready");
  assert.equal(intents[0].ready, true);
  assert.equal(JSON.stringify(state), snapshot, "client state is not mutated");
});

// ── Criterion 9 — the background is the design's ─────────────────────────

test("B55.9 each of the four screens sits on the rotating gradient + drifting pattern with its own icon", () => {
  const cases = [
    { name: "title", icon: "hammer", render: () => createTitleScreen({ language: "en" }).render(makeFakeDocument()) },
    {
      name: "serverSelect",
      icon: "globe",
      render: () => createServerSelectScreen({ language: "en", servers: SERVERS }).render(makeFakeDocument()),
    },
    {
      name: "roomList",
      icon: "chat",
      render: () => createRoomListScreen({ language: "en", rooms: ROOMS }).render(makeFakeDocument()),
    },
    {
      name: "readyRoom",
      icon: "flag",
      render: () => createReadyRoomScreen({ language: "en", roomState: ROOM_STATE }).render(makeFakeDocument()),
    },
  ];
  for (const { name, icon, render } of cases) {
    const root = render();
    assert.equal(root.attributes["data-background-icon"], icon, `${name} icon attribute`);
    const bg = allNodes(root).find((n) => attrOf(n, "data-family") === "menuBackground");
    assert.ok(bg, `${name} has the menu background`);
    assert.equal(attrOf(bg, "data-icon"), icon, `${name} uses the ${icon} watermark`);
    const gradient = allNodes(bg).find((n) => attrOf(n, "data-layer") === "gradient");
    const pattern = allNodes(bg).find((n) => attrOf(n, "data-layer") === "pattern");
    assert.ok(gradient && pattern, `${name} has the gradient and the pattern`);
    assert.match(String(gradient.style.backgroundImage), /linear-gradient\(160deg/);
    assert.ok(String(gradient.style.backgroundImage).includes(resolveToken("design.dusk")));
    assert.ok(String(gradient.style.backgroundImage).includes(resolveToken("design.plum")));
    assert.ok(String(gradient.style.backgroundImage).includes(resolveToken("design.clay")));
    assert.match(String(pattern.style.backgroundImage), /data:image\/svg\+xml/);
    assert.match(String(gradient.style.animation), /var\(--mjolnir-motion-gradient-rotation\)/);
    assert.match(String(pattern.style.animation), /var\(--mjolnir-motion-watermark-drift\)/);
  }
});

// ── Criterion 10 — no sample copy ships ──────────────────────────────────

test("B55.10 no sample copy ships on the four screens or in their source", () => {
  const screens = [
    createTitleScreen({ language: "en" }).render(makeFakeDocument()),
    createServerSelectScreen({ language: "en", servers: SERVERS, signedInAs: "Kiko" }).render(makeFakeDocument()),
    createRoomListScreen({ language: "en", rooms: ROOMS, friends: FRIENDS, chat: CHAT }).render(makeFakeDocument()),
    createReadyRoomScreen({ language: "en", roomState: ROOM_STATE }).render(makeFakeDocument()),
  ];
  const rendered = screens.map(allText).join(" ");
  for (const phrase of SAMPLE_COPY) {
    const esc = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?<![\\w])${esc}(?![\\w])`);
    assert.equal(re.test(rendered), false, `rendered screen must not show "${phrase}"`);
  }
  for (const file of ["title.js", "serverSelect.js", "roomList.js", "readyRoom.js"]) {
    const src = readFileSync(join(UI_DIR, file), "utf8");
    for (const phrase of SAMPLE_COPY) {
      const esc = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(?<![\\w])${esc}(?![\\w])`);
      assert.equal(re.test(src), false, `${file} must not carry sample copy "${phrase}"`);
    }
  }
});

// ── Criterion 11 — the layout holds at 1280 × 720 and 1920 × 1080 ─────────

test("B55.11 the layout holds: B40's invariants, panels inside 1280 × 720, no horizontal scroll", async () => {
  assert.equal(SCREEN_MIN_WIDTH, 1024);
  assert.equal(LAYOUT_BREAKPOINT, 1280);
  assert.equal(LAYOUT_MAX_WIDTH, 1920);
  const screens = [
    ["title", createTitleScreen({ language: "en" })],
    ["serverSelect", createServerSelectScreen({ language: "en", servers: SERVERS })],
    ["roomList", createRoomListScreen({ language: "en", rooms: ROOMS, friends: FRIENDS, chat: CHAT })],
    ["readyRoom", createReadyRoomScreen({ language: "en", roomState: ROOM_STATE })],
  ];
  for (const [name, screen] of screens) {
    const root = screen.render(makeFakeDocument());
    assert.equal(root.style.boxSizing, "border-box", `${name} border-box`);
    assert.equal(root.style.width, "100%", `${name} width 100%`);
    assert.ok(parseFloat(root.style.minWidth) <= 1280, `${name} min width <= 1280`);
    assert.ok(parseFloat(root.style.maxWidth) <= 1920, `${name} max width <= 1920`);
    assert.equal(root.style.overflowX, "hidden", `${name} no horizontal scroll`);
    assert.equal(root.attributes["data-breakpoint"], "1280", `${name} breakpoint`);
    const positioned = allNodes(root).filter(
      (n) =>
        n.style?.position === "absolute" &&
        n.style?.left &&
        n.style?.top &&
        attrOf(n, "data-layer") === undefined,
    );
    assert.ok(positioned.length > 0, `${name} has positioned panels`);
    for (const el of positioned) {
      const { left, top, width, height } = box(el);
      assert.ok(Number.isFinite(left) && left >= 0, `${name} left ${left}`);
      assert.ok(Number.isFinite(top) && top >= 0, `${name} top ${top}`);
      if (Number.isFinite(width)) {
        assert.ok(left + width <= 1280, `${name} ${el.id || el.tagName} fits in 1280 (${left}+${width})`);
      }
      if (Number.isFinite(height)) {
        assert.ok(top + height <= 720, `${name} ${el.id || el.tagName} fits in 720 (${top}+${height})`);
      }
    }
  }
});
