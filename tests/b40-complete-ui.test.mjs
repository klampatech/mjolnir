// tests/b40-complete-ui.test.mjs — B40: the complete UI.
//
// Covers criteria 1-10 against the rendered DOM surface with a minimal fake
// document; criterion 3's rendered-thesis part is MANUAL — its machine half
// (boot lands on title, the whole menu, the smooth dusk→plum→clay gradient
// with the colour-drift and hammer tile layers, the two flanking near-black
// silhouettes with the lit drop-shadow copy, one accent) is asserted below,
// the live frame is pixel-checked by the B43/B59 browser probes in the gate,
// and the lane's re-judgment of the frame is recorded in
// docs/playtest/screenshot-verdicts.md. Criterion 11 is the gate.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  BOOT_SCREEN,
  FLOW_TRANSITIONS,
  OVERLAY_IDS,
  SCREEN_IDS,
  SCREEN_REGISTRY,
  applyServerMessage,
  createScreenFlow,
  createShellState,
  instantiateScreen,
} from "../client/app.js";
import { createMessage } from "../shared/protocol.js";
import {
  TOKENS,
  TOKEN_NAMES,
  resolve,
} from "../art/src/palette.js";
import {
  LANGUAGES,
  normalizeLanguage,
  translate,
} from "../art/src/ui/i18n.js";
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  createMemoryStorage,
  createSettingsStore,
  loadSettings,
} from "../art/src/ui/preferences.js";
import { createNoticeQueue } from "../art/src/ui/noticeQueue.js";
import {
  LAYOUT_BREAKPOINT,
  LAYOUT_CSS,
  LAYOUT_MAX_WIDTH,
  SCREEN_MIN_WIDTH,
  layoutWidthAt,
} from "../art/src/ui/layout.js";
import { ACCENT_CAP } from "../art/src/ui/accentBudget.js";
import { createScreenBudget } from "../art/src/ui/screen.js";

import { TITLE_MENU, createTitleScreen } from "../client/ui/title.js";
import { createLoadingScreen } from "../client/ui/loading.js";
import { createRoomListScreen } from "../client/ui/roomList.js";
import { createReadyRoomScreen } from "../client/ui/readyRoom.js";
import { createBattleScreen } from "../client/ui/battle.js";
import { createResultsScreen, readServerResult } from "../client/ui/results.js";
import { createStoreScreen } from "../client/ui/store.js";
import { createSettingsScreen, SETTINGS_SECTIONS } from "../client/ui/settings.js";
import { KEY_BINDING_ACTIONS, createHelpScreen } from "../client/ui/help.js";
import { CHAT_CHANNELS, createChatPanel } from "../client/ui/chat.js";
import { createNoticeOverlay } from "../client/ui/notice.js";
import { PAUSE_ACTIONS, createPauseOverlay } from "../client/ui/pause.js";
import { createSpectatorOverlay } from "../client/ui/spectator.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const UI_DIR = join(ROOT, "client", "ui");

const ALL_SCREEN_IDS = [
  "title",
  "loading",
  "serverSelect",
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

const NEW_SCREEN_FILES = ALL_SCREEN_IDS.map((id) => `${id}.js`);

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

function findAllByAttr(root, name, value) {
  return allNodes(root).filter((n) => n.attributes?.[name] === value);
}

function findById(root, id) {
  return allNodes(root).find((n) => n.id === id);
}

function allText(root) {
  return allNodes(root)
    .map((n) => n.textContent || "")
    .filter(Boolean)
    .join(" ");
}

function allIds(root) {
  return allNodes(root).map((n) => n.id).filter(Boolean);
}

function fire(node, type, event = {}) {
  for (const fn of node.listeners?.[type] ?? []) fn(event);
}

const paletteHexes = new Set(TOKEN_NAMES.map((token) => resolve(token)));
const accentTokensByHex = new Map(
  TOKEN_NAMES.filter((token) => token.startsWith("accent.")).map((token) => [
    resolve(token),
    token,
  ]),
);

function renderDefault(id) {
  return instantiateScreen(id).then((screen) => {
    const doc = makeFakeDocument();
    return { screen, doc, root: screen.render(doc) };
  });
}

// ---------------------------------------------------- 1. every screen exists
test("B40.1 the registry lists all fourteen screens and each owns exactly one DOM id namespace", async () => {
  assert.deepEqual([...SCREEN_IDS], ALL_SCREEN_IDS);
  assert.deepEqual(
    SCREEN_REGISTRY.map((entry) => entry.id),
    ALL_SCREEN_IDS,
  );
  assert.deepEqual(
    [...OVERLAY_IDS],
    ["chat", "notice", "pause", "spectator"],
  );
  for (const id of ALL_SCREEN_IDS) {
    assert.ok(existsSync(join(UI_DIR, `${id}.js`)), `client/ui/${id}.js exists`);
  }

  const namespaces = new Set();
  const ownedIdsByScreen = new Map();
  for (const id of ALL_SCREEN_IDS) {
    const { screen, root } = await renderDefault(id);
    assert.equal(root.attributes["data-screen"], id);
    assert.equal(root.attributes["data-namespace"], screen.namespace);
    assert.equal(root.id, screen.namespace);
    assert.ok(
      screen.namespace.startsWith(`ui-screen-${id}-`),
      `${id} namespace ${screen.namespace}`,
    );
    assert.equal(namespaces.has(screen.namespace), false, `${id} reuses a namespace`);
    namespaces.add(screen.namespace);

    const ids = allIds(root);
    assert.equal(new Set(ids).size, ids.length, `${id} has duplicate ids`);
    const owned = ids.filter((value) => value.startsWith("ui-screen-"));
    for (const value of owned) {
      assert.ok(
        value.startsWith(screen.namespace),
        `${id} rendered a foreign screen namespace id: ${value}`,
      );
    }
    assert.equal(owned.includes(screen.namespace), true);
    ownedIdsByScreen.set(id, new Set(owned));
  }
  assert.equal(namespaces.size, ALL_SCREEN_IDS.length);

  // No screen's own ids leak into another screen's tree.
  for (const [id, owned] of ownedIdsByScreen) {
    for (const [otherId, otherOwned] of ownedIdsByScreen) {
      if (id === otherId) continue;
      for (const value of owned) {
        assert.equal(otherOwned.has(value), false, `${id}'s ${value} leaked into ${otherId}`);
      }
    }
  }

  // Every new screen module creates exactly ONE kit namespace and never
  // invents an id outside it.
  for (const file of NEW_SCREEN_FILES) {
    const src = readFileSync(join(UI_DIR, file), "utf8");
    assert.equal(
      (src.match(/createInstance\(/g) ?? []).length,
      1,
      `${file} must create exactly one kit id namespace`,
    );
    assert.match(src, /createInstance\(["']screen-/);
    for (const match of src.matchAll(/setAttribute\(\s*["']id["']\s*,\s*([^)]*)\)/g)) {
      assert.match(match[1], /instance\.id\(/, `${file} invents a raw id: ${match[0]}`);
    }
    assert.ok(
      !/\.id\s*=\s*["'][^"']*["']/.test(src),
      `${file} assigns a raw id literal`,
    );
    assert.ok(
      /from\s+["']\.\.\/\.\.\/art\/src\/ui\/screen\.js["']/.test(src),
      `${file} must build through the shared screen kit`,
    );
  }
});

// ------------------------------------------- 2. flow state machine, no dead ends
test("B40.2 the flow is a state machine with no dead ends: every screen reachable from boot and leavable", () => {
  assert.equal(BOOT_SCREEN, "title");
  const bootFlow = createScreenFlow();
  assert.deepEqual(bootFlow.getState(), { screen: "title", overlay: null, result: null });

  // Every transition points at a registered screen and every node has a way out.
  for (const id of SCREEN_IDS) {
    assert.ok(Array.isArray(FLOW_TRANSITIONS[id]), `${id} has a transition list`);
    assert.ok(FLOW_TRANSITIONS[id].length > 0, `${id} is a dead end`);
    for (const target of FLOW_TRANSITIONS[id]) {
      assert.ok(SCREEN_IDS.includes(target), `${id} -> unknown screen ${target}`);
      assert.notEqual(target, id, `${id} only transitions to itself`);
    }
  }

  // BFS from boot reaches every screen.
  const seen = new Set([BOOT_SCREEN]);
  const queue = [BOOT_SCREEN];
  const parent = new Map();
  while (queue.length > 0) {
    const node = queue.shift();
    for (const next of FLOW_TRANSITIONS[node]) {
      if (!seen.has(next)) {
        seen.add(next);
        parent.set(next, node);
        queue.push(next);
      }
    }
  }
  for (const id of SCREEN_IDS) {
    assert.ok(seen.has(id), `screen ${id} is unreachable from boot`);
  }
  // A concrete boot -> results path exists.
  const path = [];
  for (let at = "results"; at !== undefined; at = parent.get(at)) path.unshift(at);
  assert.equal(path[0], BOOT_SCREEN);
  assert.equal(path[path.length - 1], "results");
  const walk = createScreenFlow();
  for (const step of path.slice(1)) {
    assert.equal(walk.go(step), true, `flow walk step to ${step}`);
  }
  assert.equal(walk.screen, "results");

  // Functional walk: title -> ... -> battle, overlays keep the battle screen,
  // help opens over the match and closes back to it, results has a way back.
  const flow = createScreenFlow();
  assert.equal(flow.go("loading"), true);
  assert.equal(flow.go("roomList"), true);
  assert.equal(flow.go("readyRoom"), true);
  assert.equal(flow.go("battle"), true);
  assert.equal(flow.go("chat"), true);
  assert.deepEqual(flow.getState(), { screen: "battle", overlay: "chat", result: null });
  assert.equal(flow.closeOverlay(), true);
  assert.equal(flow.screen, "battle");
  assert.equal(flow.go("help"), true);
  assert.deepEqual(flow.activeViews(), ["battle", "help"]);
  assert.equal(flow.screen, "battle", "help over a battle must not leave the match");
  assert.equal(flow.closeOverlay(), true);
  assert.equal(flow.go("spectator"), true);
  assert.equal(flow.closeOverlay(), true);
  assert.equal(flow.go("results"), true);
  assert.equal(flow.go("title"), true);
  assert.equal(flow.screen, "title");
  // Invalid transitions are refused, not dead ends.
  assert.equal(flow.go("results"), false);
  assert.equal(flow.go("nope"), false);
  // From the title, help is a screen and can be left back to title.
  assert.equal(flow.go("help"), true);
  assert.deepEqual(flow.getState(), { screen: "help", overlay: null, result: null });
  assert.equal(flow.go("title"), true);
  // Overlays can be opened and closed without moving the screen underneath.
  assert.equal(flow.go("settings"), true);
  assert.equal(flow.go("pause"), false, "pause is a battle overlay, not a title edge");
  assert.equal(flow.go("title"), true);
});

// ------------------------------------------------------------- 3. title screen
test("B40.3 boot lands on the title screen: the 2026-12-29 log-in design plus the whole menu", async () => {
  const flow = createScreenFlow();
  assert.equal(flow.screen, "title", "boot lands on the title screen");

  const title = createTitleScreen({ language: "en" });
  const doc = makeFakeDocument();
  const root = title.render(doc);
  assert.equal(root.attributes["data-thesis"], "silhouettes-under-deep-sky");
  assert.equal(root.attributes["data-background-icon"], "hammer");

  // The background is the one menu-background system, with the hammer icon.
  const background = allNodes(root).find((n) => n.attributes?.["data-family"] === "menuBackground");
  assert.ok(background, "the title sits on the menu background");
  assert.equal(background.attributes["data-icon"], "hammer");

  // The thesis frame (re-judged by B40 against the 2026-12-29 design of
  // record): the sky is the design's one smooth dusk→plum→clay gradient with
  // the drifting next colour set and the hammer watermark tile — never the
  // old flat five-band sky, and the title declares no flat sky bands.
  const bgLayers = allNodes(background);
  const gradientLayer = bgLayers.find((n) => n.attributes?.["data-layer"] === "gradient");
  const shiftLayer = bgLayers.find((n) => n.attributes?.["data-layer"] === "gradient-shift");
  const patternLayer = bgLayers.find((n) => n.attributes?.["data-layer"] === "pattern");
  assert.ok(gradientLayer && shiftLayer && patternLayer, "gradient, colour-drift and pattern layers render");
  assert.equal(
    gradientLayer.style.backgroundImage,
    `linear-gradient(160deg, ${resolve("design.dusk")} 20%, ${resolve("design.plum")} 52%, ${resolve("design.clay")} 80%)`,
    "the sky is the design's smooth dusk→plum→clay gradient",
  );
  assert.equal(
    shiftLayer.style.backgroundImage,
    `linear-gradient(160deg, ${resolve("design.plum")} 20%, ${resolve("design.clay")} 52%, ${resolve("design.dusk")} 80%)`,
    "the next colour set renders for the drift",
  );
  assert.ok(String(patternLayer.style.backgroundImage).includes("data:image/svg+xml"), "the hammer tile renders");
  assert.equal(
    allNodes(root).filter((n) => n.attributes?.["data-sky-layer"]).length,
    0,
    "no flat five-band sky remains on the title",
  );

  // The wordmark: Rowdies 700 at the 110 px type-scale step.
  const heading = findById(root, `${title.namespace}-heading`);
  assert.equal(heading.textContent, "Mjolnir");
  assert.match(String(heading.style.fontFamily), /Rowdies/);
  assert.equal(heading.style.fontWeight, "700");
  assert.equal(heading.style.fontSize, "var(--mjolnir-type-wordmark)");

  // The log-in panel: Player ID, Password, commit Log in, primary Create account.
  const panel = findAllByAttr(root, "data-panel", "login")[0];
  assert.ok(panel, "the log-in panel renders");
  const loginText = allText(panel);
  assert.match(loginText, /Player ID/);
  assert.match(loginText, /Password/);
  assert.ok(findById(root, `${title.namespace}-player-id-input`), "Player ID input");
  assert.ok(findById(root, `${title.namespace}-password-input`), "Password input");
  const loginButton = findAllByAttr(root, "data-action", "login")[0];
  const createButton = findAllByAttr(root, "data-action", "create-account")[0];
  assert.ok(loginButton && loginButton.textContent === "Log in");
  assert.equal(loginButton.attributes["data-variant"], "commit");
  assert.equal(loginButton.style.backgroundColor, resolve("design.coral"));
  assert.equal(loginButton.style.color, resolve("design.sand"));
  assert.ok(createButton && createButton.textContent === "Create account");
  assert.equal(createButton.attributes["data-variant"], "primary");
  assert.equal(createButton.style.backgroundColor, resolve("design.sun"));
  assert.equal(createButton.style.color, resolve("design.night"));

  // B89: the two flanking designs are the character rigs at rest — a
  // hard drop shadow in the pack's first theme shadow colour (level
  // data, not a token), the near-black hull, and the character's own
  // signature accent. The rear-facing rig mirrors; the shadow offset
  // stays up-and-right either way.
  const flanking = allNodes(root).filter((n) => n.attributes?.["data-mobile-silhouette"]);
  assert.deepEqual(flanking.map((n) => n.attributes["data-mobile-silhouette"]), ["left", "right"]);
  for (const svg of flanking) {
    const shadow = svg.children[0];
    assert.equal(shadow.attributes.transform, "translate(2.5,-2.5)", "the drop shadow offset stays up-and-right");
    const shadowPaths = allNodes(shadow).filter((n) => n.tagName === "PATH");
    assert.ok(shadowPaths.some((p) => p.attributes.fill === "#ffd978"), "the drop shadow renders");
    for (const p of shadowPaths) {
      assert.ok(["#ffd978", "none"].includes(p.attributes.fill), "the drop shadow is monochrome");
    }
    const live = svg.children[1];
    const accentHex = resolve(`accent.mobile.${svg.attributes["data-mobile-id"]}`);
    const livePaths = allNodes(live).filter((n) => n.tagName === "PATH");
    assert.ok(livePaths.some((p) => p.attributes.fill === resolve("fill.near")), "the hull rides the near fill token");
    assert.ok(livePaths.some((p) => p.attributes.fill === accentHex), "the accent is the character's own colour");
    for (const p of livePaths) {
      assert.ok(
        [resolve("fill.near"), "none", accentHex].includes(p.attributes.fill),
        `${svg.attributes["data-mobile-id"]} live fills are tokens`,
      );
    }
  }
  // The silhouettes flank the log-in panel at the design's boxes, so the
  // frame is a composition (silhouettes standing against the sky), not a
  // flat band with empty foreground.
  assert.deepEqual(
    flanking.map((n) => [n.style.left, n.style.top, n.style.width]),
    [["220px", "420px", "180px"], ["880px", "420px", "170px"]],
    "the two silhouettes flank the panel at the design's boxes",
  );
  assert.equal(resolve("fill.near"), "#140806", "the silhouette hull is near-black");

  // Enter submits when both fields are filled; an empty field renders an
  // error UNDER that field.
  const submitted = [];
  const form = createTitleScreen({
    language: "en",
    onLogIn: (payload) => submitted.push(payload),
  });
  const formDoc = makeFakeDocument();
  const formRoot = form.render(formDoc);
  const playerInput = findById(formRoot, `${form.namespace}-player-id-input`);
  const passInput = findById(formRoot, `${form.namespace}-password-input`);
  const playerError = findById(formRoot, `${formRoot.attributes["data-namespace"]}-player-id-error`);
  const passError = findById(formRoot, `${formRoot.attributes["data-namespace"]}-password-error`);
  assert.ok(playerError && passError, "both error nodes exist under the fields");
  assert.equal(playerError.attributes["data-error-for"], "playerId");
  assert.equal(passError.attributes["data-error-for"], "password");
  // The error node is the field input's next sibling (under the field).
  const playerField = findById(formRoot, `${form.namespace}-player-id-field`);
  const inputIndex = playerField.children.indexOf(playerInput);
  assert.ok(inputIndex >= 0 && playerField.children[inputIndex + 1] === playerError);
  fire(playerInput, "keydown", { key: "Enter", preventDefault() {} });
  assert.match(playerError.textContent, /player ID/i, "empty Player ID shows an error under it");
  assert.equal(submitted.length, 0);
  playerInput.value = "Kiko";
  passInput.value = "secret";
  fire(passInput, "keydown", { key: "Enter", preventDefault() {} });
  assert.equal(playerError.textContent, "");
  assert.equal(passError.textContent, "");
  assert.deepEqual(submitted, [{ playerId: "Kiko", password: "secret" }]);

  // The menu: every item rendered, keyboard reachable and wired.
  const menu = findAllByAttr(root, "data-menu-item", "play")[0];
  assert.ok(menu, "a play menu item exists");
  for (const item of ["play", "settings", "help", "credits", "exit"]) {
    assert.ok(TITLE_MENU.includes(item), `title menu offers ${item}`);
    const node = findAllByAttr(root, "data-menu-item", item)[0];
    assert.ok(node, `title menu item ${item} is rendered`);
    assert.equal(node.tagName, "BUTTON");
    assert.equal(node.attributes.tabindex, "0", `${item} is keyboard reachable`);
  }
  for (const item of ["play", "settings", "help", "credits", "exit"]) {
    assert.ok(
      allText(root).toLowerCase().includes(translate("en", `title.${item}`).toLowerCase()),
      `title shows the ${item} label`,
    );
  }

  // The accent is used once (the Play control).
  const accentProps = [];
  for (const node of allNodes(root)) {
    for (const [prop, value] of Object.entries(node.style ?? {})) {
      if (accentTokensByHex.has(value)) accentProps.push([node.id, prop, value]);
    }
  }
  assert.equal(accentProps.length, 1, `title accent used once, got ${JSON.stringify(accentProps)}`);

  // Credits is reachable from the menu and shows its text.
  const creditsButton = findAllByAttr(root, "data-menu-item", "credits")[0];
  fire(creditsButton, "click", {});
  const after = title.render(doc);
  assert.equal(after.attributes["data-credits-open"], "true");
  const credits = findAllByAttr(after, "data-credits", "true")[0];
  assert.ok(credits, "credits panel opens");
  assert.match(allText(credits), /Original silhouette art/);

  // Titles/buttons are wired to their handlers.
  const calls = [];
  const wired = createTitleScreen({
    language: "en",
    onPlay: () => calls.push("play"),
    onSettings: () => calls.push("settings"),
    onHelp: () => calls.push("help"),
    onExit: () => calls.push("exit"),
  });
  const wiredRoot = wired.render(makeFakeDocument());
  for (const [item, expected] of [
    ["play", "play"],
    ["settings", "settings"],
    ["help", "help"],
    ["exit", "exit"],
  ]) {
    fire(findAllByAttr(wiredRoot, "data-menu-item", item)[0], "click", {});
    assert.equal(calls[calls.length - 1], expected);
  }

  // Other screens still render their defaults without a DOM.
  const loading = createLoadingScreen({ progress: 0.4 });
  const loadingRoot = loading.render(makeFakeDocument());
  assert.equal(loadingRoot.attributes["data-progress"], "0.4");
  assert.equal(findById(loadingRoot, loading.namespace + "-fill").style.width, "40.00%");
});

// ------------------------------------------------------------- 4. results
test("B40.4 the results screen renders the server payload exactly and never a local guess", () => {
  const empty = createShellState();
  assert.equal(empty.serverResult, null);

  const resultEvent = {
    type: "result",
    winner: "Sable",
    scores: [
      { name: "Sable", score: 42 },
      { name: "Bastion", score: 17 },
    ],
    goldEarned: 25,
    cashEarned: 100,
  };
  const shotEvent = { type: "shot", typeId: 0, angle: 45, power: 400 };
  const message = createMessage("battle:damage", { events: [shotEvent, resultEvent] });
  const state = applyServerMessage(empty, message);
  assert.deepEqual(state.serverResult, {
    winner: "Sable",
    scores: resultEvent.scores,
    goldEarned: 25,
    cashEarned: 100,
  });
  assert.equal(state.serverResult.type, undefined);

  // Flow enters results only with the server payload; state carries it.
  const flow = createScreenFlow();
  for (const step of ["loading", "roomList", "readyRoom", "battle"]) flow.go(step);
  assert.equal(flow.enterResults(null), false);
  assert.equal(flow.enterResults(state.serverResult), true);
  assert.equal(flow.screen, "results");
  assert.deepEqual(flow.getState().result, state.serverResult);

  // The screen reads the server payload, field for field.
  const screen = createResultsScreen({ payload: flow.getState().result, language: "en" });
  const doc = makeFakeDocument();
  const root = screen.render(doc);
  assert.equal(root.attributes["data-source"], "server");
  assert.equal(root.attributes["data-has-payload"], "true");
  assert.equal(root.attributes["data-winner"], "Sable");
  assert.equal(root.attributes["data-gold-earned"], "25");
  assert.equal(root.attributes["data-cash-earned"], "100");
  const scores = allNodes(root).filter((n) => n.attributes?.["data-score"] !== undefined);
  assert.deepEqual(
    scores.map((n) => [n.attributes["data-player"], n.attributes["data-score"]]),
    [
      ["Sable", "42"],
      ["Bastion", "17"],
    ],
  );
  const text = allText(root);
  assert.match(text, /Winner: Sable/);
  assert.match(text, /Sable: 42/);
  assert.match(text, /Gold earned: 25/);
  assert.match(text, /Cash earned: 100/);
  assert.ok(findAllByAttr(root, "data-action", "back")[0], "results has a way back");

  // A different server payload yields exactly that payload, not a cached guess.
  const other = createResultsScreen({
    payload: { winnerName: "Bastion", score: 99, gold: 8, cash: 0 },
  });
  const otherRoot = other.render(makeFakeDocument());
  assert.equal(otherRoot.attributes["data-winner"], "Bastion");
  assert.equal(otherRoot.attributes["data-gold-earned"], "8");
  assert.equal(otherRoot.attributes["data-cash-earned"], "0");
  assert.equal(
    allNodes(otherRoot).find((n) => n.attributes?.["data-score"] === "99")?.textContent,
    "99",
  );

  // No server payload -> no guessed numbers, just "waiting" and "—".
  const none = createResultsScreen({
    payload: null,
    localScore: 999,
    damageEvents: [{ total: 999 }],
  });
  const noneRoot = none.render(makeFakeDocument());
  assert.equal(noneRoot.attributes["data-has-payload"], "false");
  assert.equal(noneRoot.attributes["data-winner"], "");
  assert.equal(noneRoot.attributes["data-gold-earned"], "");
  const noneText = allText(noneRoot);
  assert.ok(!noneText.includes("999"), "a local guess must never appear");
  assert.match(noneText, /Waiting for the server's result/);
  assert.match(noneText, /—/);

  // Source has no local computation over battle events.
  const src = readFileSync(join(UI_DIR, "results.js"), "utf8");
  assert.doesNotMatch(src, /damageEvents|localScore|localEvents/);
  assert.doesNotMatch(src, /\.reduce\s*\(/);
  assert.deepEqual(readServerResult(null).hasPayload, false);
});

// ------------------------------------------------------------- 5. chat
test("B40.5 the chat panel carries room/whisper/guild, an input and history, keyboard reachable end to end", () => {
  const sent = [];
  let closed = 0;
  const panel = createChatPanel({
    language: "en",
    onSend: (message) => sent.push(message),
    onClose: () => {
      closed += 1;
    },
  });
  assert.deepEqual([...CHAT_CHANNELS], ["room", "whisper", "guild"]);

  const doc = makeFakeDocument();
  const root = panel.render(doc);
  const tabs = allNodes(root).filter((n) => n.attributes?.role === "tab");
  assert.deepEqual(
    tabs.map((n) => n.attributes["data-channel"]),
    ["room", "whisper", "guild"],
  );
  assert.deepEqual(
    tabs.map((n) => n.textContent),
    ["Room", "Whisper", "Guild"],
  );
  assert.equal(root.attributes["data-overlay"], "chat");

  const focusables = allNodes(root).filter((n) =>
    ["BUTTON", "INPUT"].includes(n.tagName),
  );
  assert.ok(focusables.length >= 6);
  for (const node of focusables) {
    assert.equal(node.attributes.tabindex, "0", `${node.id} is not keyboard focusable`);
  }
  const input = allNodes(root).find((n) => n.tagName === "INPUT");
  assert.ok(input, "chat has an input");
  assert.equal(input.attributes.tabindex, "0");
  const sendButton = allNodes(root).find((n) => n.attributes?.["data-action"] === "send");
  const closeButton = allNodes(root).find((n) => n.attributes?.["data-action"] === "close");
  assert.ok(sendButton && closeButton);
  assert.equal(sendButton.attributes.tabindex, "0");
  assert.equal(closeButton.attributes.tabindex, "0");

  // Keyboard end to end: tab to whisper with Space, type, Enter sends.
  fire(tabs[1], "keydown", { key: " ", preventDefault() {} });
  assert.equal(panel.getChannel(), "whisper");
  const second = panel.render(doc);
  assert.equal(second.attributes["data-channel"], "whisper");
  const secondInput = allNodes(second).find((n) => n.tagName === "INPUT");
  secondInput.value = "gl hf";
  fire(secondInput, "keydown", { key: "Enter", preventDefault() {} });
  assert.deepEqual(sent, [{ channel: "whisper", text: "gl hf" }]);
  assert.equal(secondInput.value, "");

  // A server line arrives into the active channel's history.
  panel.receive({ channel: "whisper", from: "Sable", text: "ready when you are" });
  const third = panel.render(doc);
  const history = findAllByAttr(third, "data-history-channel", "whisper")[0];
  assert.match(allText(history), /Sable: ready when you are/);
  assert.equal(allNodes(history).filter((n) => n.attributes?.["data-message-index"]).length, 1);

  // The room channel has its own history, separate from whisper.
  const roomTab = allNodes(third).find((n) => n.attributes?.["data-channel"] === "room" && n.tagName === "BUTTON");
  fire(roomTab, "click", {});
  const fourth = panel.render(doc);
  const roomHistory = findAllByAttr(fourth, "data-history-channel", "room")[0];
  assert.ok(!allText(roomHistory).includes("ready when you are"));
  assert.match(allText(roomHistory), /No messages yet/);

  // The send button is keyboard-activated too.
  const fifthInput = allNodes(fourth).find((n) => n.tagName === "INPUT");
  fifthInput.value = "room hello";
  const fifthSend = allNodes(fourth).find((n) => n.attributes?.["data-action"] === "send");
  fire(fifthSend, "keydown", { key: "Enter", preventDefault() {} });
  assert.deepEqual(sent[sent.length - 1], { channel: "room", text: "room hello" });

  // Escape closes; so does the close button via keyboard.
  const fifthClose = allNodes(fourth).find((n) => n.attributes?.["data-action"] === "close");
  fire(fifthClose, "click", {});
  assert.equal(closed, 1);
  fire(fifthInput, "keydown", { key: "Escape" });
  assert.equal(closed, 2);
});

// ------------------------------------------------------------- 6. settings
test("B40.6 settings cover sound/video/controls/language, swap strings and persist across a reload", () => {
  const storage = createMemoryStorage();
  const changes = [];
  const screen = createSettingsScreen({
    storage,
    language: "en",
    onChange: (settings) => changes.push(settings),
  });
  const doc = makeFakeDocument();
  const root = screen.render(doc);
  for (const section of SETTINGS_SECTIONS) {
    assert.equal(
      findAllByAttr(root, "data-section", section).length,
      1,
      `settings has the ${section} section`,
    );
  }
  assert.deepEqual([...SETTINGS_SECTIONS], ["sound", "video", "controls", "language"]);
  assert.match(allText(root), /Settings/);
  assert.match(allText(root), /Sound/);
  assert.match(allText(root), /Video/);
  assert.match(allText(root), /Controls/);
  assert.match(allText(root), /Language/);

  // Language switch actually swaps the strings.
  const esButton = findAllByAttr(root, "data-language", "es").find((n) => n.tagName === "BUTTON");
  assert.ok(esButton);
  fire(esButton, "click", {});
  assert.equal(screen.getSettings().language, "es");
  const spanishRoot = screen.render(doc);
  const spanishText = allText(spanishRoot);
  assert.equal(spanishRoot.attributes["data-language"], "es");
  assert.match(spanishText, /Ajustes/);
  assert.match(spanishText, /Sonido/);
  assert.match(spanishText, /Vídeo/);
  assert.match(spanishText, /Controles/);
  assert.match(spanishText, /Idioma/);
  assert.ok(!/(^|\s)Settings(\s|$)/.test(spanishText), "English strings swapped out");
  assert.equal(findAllByAttr(spanishRoot, "data-language", "es").find((n) => n.tagName === "BUTTON").attributes["aria-pressed"], "true");

  // Sound, video and controls all write through the store.
  fire(findAllByAttr(spanishRoot, "data-setting", "sound.muted")[0], "click", {});
  assert.equal(screen.getSettings().sound.muted, true);
  const volume = findAllByAttr(spanishRoot, "data-setting", "sound.masterVolume")[0];
  volume.value = "35";
  fire(volume, "change", { target: volume });
  assert.equal(screen.getSettings().sound.masterVolume, 35);
  const parallax = findAllByAttr(spanishRoot, "data-setting", "video.parallax")[0];
  fire(parallax, "click", {});
  assert.equal(screen.getSettings().video.parallax, false);
  const quality = findAllByAttr(spanishRoot, "data-setting", "video.quality")[0];
  fire(quality, "click", {});
  assert.equal(screen.getSettings().video.quality, "low");
  const fireInput = findAllByAttr(spanishRoot, "data-setting", "controls.fire")[0];
  fireInput.value = "Space";
  fire(fireInput, "keydown", { key: "Enter", preventDefault() {} });
  assert.equal(screen.getSettings().controls.fire, "Space");
  assert.ok(changes.length >= 6);

  // Persist across a reload: a brand new store/screen over the same storage.
  const reloadedStore = createSettingsStore(storage);
  const persisted = reloadedStore.getSettings();
  assert.equal(persisted.language, "es");
  assert.equal(persisted.sound.muted, true);
  assert.equal(persisted.sound.masterVolume, 35);
  assert.equal(persisted.video.parallax, false);
  assert.equal(persisted.video.quality, "low");
  assert.equal(persisted.controls.fire, "Space");
  const raw = JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY));
  assert.equal(raw.language, "es");
  assert.equal(raw.controls.fire, "Space");

  const reloadedScreen = createSettingsScreen({ storage });
  const reloadedRoot = reloadedScreen.render(doc);
  assert.equal(reloadedRoot.attributes["data-language"], "es");
  assert.match(allText(reloadedRoot), /Ajustes/);
  assert.equal(findAllByAttr(reloadedRoot, "data-setting", "sound.muted")[0].attributes["data-value"], "true");
  assert.equal(findAllByAttr(reloadedRoot, "data-control-action", "fire")[0].attributes["data-key"], "Space");
  const controlRow = findAllByAttr(reloadedRoot, "data-control-action", "fire")[0];
  assert.equal(findById(controlRow, controlRow.children[1].id).value, "Space");

  // Loading from an untouched storage gives the normalized defaults.
  assert.deepEqual(loadSettings(createMemoryStorage()), JSON.parse(JSON.stringify(DEFAULT_SETTINGS)));
  assert.equal(normalizeLanguage("nope"), "en");
});

// ------------------------------------------------------------- 7. help overlay
test("B40.7 the help overlay lists the key bindings and is reachable from title and from inside a battle", () => {
  const help = createHelpScreen({ language: "en" });
  const root = help.render(makeFakeDocument());
  assert.equal(root.attributes["data-overlay"], "help");
  assert.deepEqual(
    allNodes(root)
      .filter((n) => n.attributes?.["data-keybinding"])
      .map((n) => n.attributes["data-keybinding"]),
    [...KEY_BINDING_ACTIONS],
  );
  for (const [action, key] of Object.entries(DEFAULT_SETTINGS.controls)) {
    const row = findAllByAttr(root, "data-keybinding", action)[0];
    assert.ok(row, `help lists ${action}`);
    assert.equal(row.attributes["data-key"], key);
    assert.ok(allText(row).includes(key), `help shows the ${action} key`);
  }
  assert.ok(allText(root).includes(translate("en", "controls.fire")));
  assert.ok(allText(root).includes("Key bindings"));

  // A rebound control is reflected in the overlay.
  const rebound = createHelpScreen({
    language: "en",
    settings: { language: "en", controls: { ...DEFAULT_SETTINGS.controls, fire: "Space" } },
  });
  const reboundRoot = rebound.render(makeFakeDocument());
  assert.equal(findAllByAttr(reboundRoot, "data-keybinding", "fire")[0].attributes["data-key"], "Space");

  // Reachable from the title screen.
  const fromTitle = createScreenFlow();
  assert.equal(fromTitle.go("help"), true);
  assert.equal(fromTitle.screen, "help");
  assert.equal(fromTitle.go("title"), true);

  // Reachable from inside a battle WITHOUT leaving the match.
  const flow = createScreenFlow();
  for (const step of ["loading", "roomList", "readyRoom", "battle"]) {
    assert.equal(flow.go(step), true);
  }
  assert.equal(flow.screen, "battle");
  assert.equal(flow.go("help"), true);
  assert.equal(flow.screen, "battle", "opening help must not leave the match");
  assert.equal(flow.overlay, "help");
  assert.deepEqual(flow.activeViews(), ["battle", "help"]);
  assert.equal(flow.closeOverlay(), true);
  assert.equal(flow.screen, "battle");
  assert.equal(flow.overlay, null);

  // And the battle screen itself offers the help control.
  const battle = createBattleScreen({ onOpenHelp: () => flow.openOverlay("help") });
  const battleRoot = battle.render(makeFakeDocument());
  const helpButton = findAllByAttr(battleRoot, "data-action", "help")[0];
  assert.ok(helpButton);
  fire(helpButton, "click", {});
  assert.equal(flow.overlay, "help");
  assert.equal(flow.screen, "battle");
});

// ------------------------------------------------------------- 8. notice queue
test("B40.8 notices are a FIFO queue: arrivals while one shows are kept and drain in order", () => {
  // Direct queue semantics.
  const queue = createNoticeQueue();
  const a = queue.enqueue({ id: "a", text: "first" });
  queue.enqueue({ id: "b", text: "second" });
  queue.enqueue({ id: "c", text: "third" });
  assert.equal(queue.size, 3);
  assert.equal(queue.current().id, "a");
  assert.deepEqual(
    [queue.dismiss().id, queue.dismiss().id, queue.dismiss().id],
    ["a", "b", "c"],
  );
  assert.equal(queue.current(), null);
  assert.equal(queue.dismiss(), null);
  assert.equal(a.text, "first");

  // Server notices arrive as battle:damage events while the first is showing:
  // neither replaces the other, and they are kept in arrival order.
  let state = createShellState();
  const n1 = createMessage("battle:damage", {
    events: [{ type: "notice", id: "n1", text: "First notice", severity: "info" }],
  });
  const n2 = createMessage("battle:damage", {
    events: [{ type: "notice", id: "n2", text: "Second notice", severity: "warning" }],
  });
  state = applyServerMessage(state, n1);
  state = applyServerMessage(state, n2);
  assert.equal(state.notices.length, 2);
  assert.deepEqual(state.notices.map((n) => n.id), ["n1", "n2"]);
  assert.deepEqual(state.notices.map((n) => n.text), ["First notice", "Second notice"]);

  const overlay = createNoticeOverlay({ notices: state.notices, language: "en" });
  const doc = makeFakeDocument();
  let root = overlay.render(doc);
  assert.equal(root.attributes["data-notice-id"], "n1");
  assert.equal(root.attributes["data-queue-length"], "2");
  assert.match(allText(root), /First notice/);
  assert.ok(!allText(root).includes("Second notice"), "the queue shows one notice at a time");

  // A third notice arrives while the first is showing.
  overlay.enqueue({ id: "n3", text: "Third notice", severity: "danger" });
  root = overlay.render(doc);
  assert.equal(root.attributes["data-notice-id"], "n1", "the showing notice is not replaced");
  assert.equal(root.attributes["data-queue-length"], "3");

  const dismissButton = findAllByAttr(root, "data-action", "dismiss")[0];
  assert.equal(dismissButton.attributes.tabindex, "0");
  fire(dismissButton, "click", {});
  root = overlay.render(doc);
  assert.equal(root.attributes["data-notice-id"], "n2");
  assert.equal(root.attributes["data-queue-length"], "2");
  assert.match(allText(root), /Second notice/);

  assert.equal(overlay.dismiss().id, "n2");
  root = overlay.render(doc);
  assert.equal(root.attributes["data-notice-id"], "n3");
  assert.equal(root.attributes["data-queue-length"], "1");
  assert.match(allText(root), /Third notice/);

  assert.equal(overlay.dismiss().id, "n3");
  root = overlay.render(doc);
  assert.equal(root.attributes["data-queue-length"], "0");
  assert.equal(root.attributes["data-empty"], "true");
  assert.equal(findAllByAttr(root, "data-action", "dismiss")[0].attributes.disabled, "");
});

// --------------------------------------------- 9. kit rules across every screen
test("B40.9 every screen obeys the kit: palette tokens only, accent budget per screen, one namespace", async () => {
  const hexLiteral = /#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\b/;
  const files = readdirSync(UI_DIR).filter((f) => f.endsWith(".js"));
  assert.ok(files.length >= ALL_SCREEN_IDS.length);
  for (const file of files) {
    const src = readFileSync(join(UI_DIR, file), "utf8");
    assert.equal(hexLiteral.test(src), false, `client/ui/${file} contains a hex literal`);
    assert.doesNotMatch(src, /\b(?:rgb|rgba|hsl|hsla)\s*\(/, `client/ui/${file} contains a colour function`);
  }

  // Per-screen accent budget: the kit helper demotes a fourth accent.
  const budget = createScreenBudget();
  assert.equal(budget.cap, ACCENT_CAP);
  assert.equal(budget.cap, 3);
  assert.equal(budget.token("accent.danger"), "accent.danger");
  assert.equal(budget.token("accent.heal"), "accent.heal");
  assert.equal(budget.token("accent.playerA"), "accent.playerA");
  const demoted = budget.request("accent.playerB");
  assert.equal(demoted.granted, false);
  assert.equal(demoted.token, "accent.neutral");
  assert.equal(budget.requests, 4);
  assert.equal(budget.granted, 3);

  for (const id of ALL_SCREEN_IDS) {
    const { root } = await renderDefault(id);
    assert.equal(root.attributes["data-accent-cap"], String(ACCENT_CAP), `${id} declares the accent cap`);
    const requests = Number(root.attributes["data-accent-requests"]);
    assert.ok(requests >= 0 && requests <= ACCENT_CAP, `${id} made ${requests} accent requests`);
    const granted = Number(root.attributes["data-accent-granted"]);
    assert.ok(granted <= ACCENT_CAP, `${id} granted ${granted} accents`);

    const accentsUsed = new Set();
    for (const node of allNodes(root)) {
      for (const [prop, value] of Object.entries(node.style ?? {})) {
        if (typeof value !== "string" || value.length === 0) continue;
        if (value.startsWith("#")) {
          assert.ok(paletteHexes.has(value), `${id} ${node.id}.${prop}=${value} is not from art/palette.json`);
          if (accentTokensByHex.has(value)) accentsUsed.add(accentTokensByHex.get(value));
        }
        assert.doesNotMatch(value, /\b(?:rgb|rgba|hsl|hsla)\s*\(/, `${id} ${node.id}.${prop} is a colour function`);
      }
      for (const [name, value] of Object.entries(node.attributes ?? {})) {
        if (name === "data-token") {
          assert.ok(Object.hasOwn(TOKENS, value), `${id} unknown token attr ${value}`);
        }
      }
    }
    assert.ok(
      accentsUsed.size <= ACCENT_CAP,
      `${id} uses ${accentsUsed.size} distinct accent tokens (${[...accentsUsed].join(", ")})`,
    );
  }
});

// --------------------------------------------------- 10. layout at both sizes
test("B40.10 every screen declares a minimum width and a breakpoint; no horizontal scroll at 1280", async () => {
  assert.ok(SCREEN_MIN_WIDTH <= 1280);
  assert.equal(LAYOUT_BREAKPOINT, 1280);
  assert.match(LAYOUT_CSS, /@media\s*\(max-width:\s*1280px\)/);
  assert.equal(layoutWidthAt(1280), 1280);
  assert.equal(layoutWidthAt(1920), LAYOUT_MAX_WIDTH);

  for (const id of ALL_SCREEN_IDS) {
    const src = readFileSync(join(UI_DIR, `${id}.js`), "utf8");
    assert.match(src, /createScreenRoot\(/, `${id} builds its root through the shared layout`);

    const { root } = await renderDefault(id);
    const minWidth = Number(root.attributes["data-min-width"]);
    const breakpoint = Number(root.attributes["data-breakpoint"]);
    const maxWidth = Number(root.attributes["data-max-width"]);
    assert.ok(Number.isInteger(minWidth) && minWidth > 0, `${id} declares a positive min width`);
    assert.ok(minWidth <= 1280, `${id} min width ${minWidth} overflows 1280`);
    assert.equal(breakpoint, 1280, `${id} carries the breakpoint`);
    assert.equal(root.style.minWidth, `${minWidth}px`);
    assert.equal(root.style.width, "100%");
    assert.equal(root.style.maxWidth, `${maxWidth}px`);
    assert.equal(root.style.boxSizing, "border-box");
    assert.equal(root.style.overflowX, "hidden", `${id} must not scroll horizontally`);

    const styleNode = allNodes(root).find((n) => n.attributes?.["data-layout-style"] === "true");
    assert.ok(styleNode, `${id} renders the layout stylesheet`);
    assert.match(styleNode.textContent, /@media\s*\(max-width:\s*1280px\)/);
    assert.equal(styleNode.attributes["data-breakpoint"], "1280");

    // At both target sizes the frame stays inside the viewport and above the
    // declared minimum width -> no horizontal scrollbar.
    for (const viewport of [1280, 1920]) {
      const width = layoutWidthAt(viewport, { minWidth, maxWidth });
      assert.ok(width <= viewport, `${id} overflows ${viewport}px`);
      assert.ok(width >= minWidth, `${id} is narrower than its minimum at ${viewport}px`);
    }
  }
});

// --------------------------------------------------------- 11. the gate is green
// Verified by `./scripts/gate.sh` at the branch head; recorded in the scorecard.
