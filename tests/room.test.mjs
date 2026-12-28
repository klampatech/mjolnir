// tests/room.test.mjs — B27: the room and account screens.
//
// Criteria 1-13 are asserted on the rendered surface (the DOM/text the
// player would see) against the authoritative tables and the protocol.
// Criterion 14 is MANUAL: this box has no GPU, the render was not seen
// here and is not claimed.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createRoomScreen,
  ROOM_FEATURES,
  silhouetteForTypeId,
} from "../client/ui/room.js";
import {
  ACCOUNT_SCREENS,
  renderAccount,
} from "../client/ui/account.js";
import { MOBILES } from "../art/src/mobiles/index.js";
import { MAPS } from "../shared/terrain.js";
import { TEAM_IDS } from "../art/src/ui/rosterList.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const roomSrc = readFileSync(join(ROOT, "client", "ui", "room.js"), "utf8");
const accountSrc = readFileSync(
  join(ROOT, "client", "ui", "account.js"),
  "utf8",
);

// Original names that must never appear in the game (legal-stance §4).
const ORIGINAL_NAMES = [
  // 16 mobiles (§4.1)
  "Armor", "Mage", "Nak", "Trico", "Bigfoot", "Boomer", "Raon",
  "Lightning", "JD", "ASate", "Ice", "Turtle", "Grub", "Dragon",
  "Knight", "Aduka",
  // 12 items (§4.2)
  "Dual", "Teleport", "Dual+", "Blood", "Energy up 1", "Energy up 2",
  "Team Teleport", "Change Wind", "Power up", "Thunder", "Bunge shot",
  // 11 maps (§4.3)
  "CAVE", "MIRAMO TOWN", "NIRVANA", "METROPOLIS", "SEA OF HERO",
  "ADIUMROOT", "DRAGON", "COZYTOWER", "DUMMY SLOPE", "STARDUST",
  "META MINE",
  // 7 weather effects (§4.4); "Lightning" is already in the mobiles list.
  "Force", "Tornado", "Wind", "Thor", "Moon", "Eclipse",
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

function allNodes(node, out = []) {
  out.push(node);
  for (const child of node.children || []) allNodes(child, out);
  return out;
}

function findByAttr(root, name, value) {
  return allNodes(root).find((n) => n.attributes?.[name] === value);
}

function findAllByAttr(root, name, value) {
  return allNodes(root).filter((n) => n.attributes?.[name] === value);
}

function allText(root) {
  return allNodes(root)
    .map((n) => n.textContent || "")
    .filter(Boolean)
    .join(" ");
}

function allIds(root) {
  return allNodes(root)
    .map((n) => n.id)
    .filter((id) => Boolean(id));
}

function players(n, { ready = false } = {}) {
  return Array.from({ length: n }, (_, i) => ({
    name: `Player ${i + 1}`,
    team: TEAM_IDS[i % 2],
    ready,
  }));
}

function screen(state = {}, onIntent = () => {}) {
  return createRoomScreen(state, { onIntent });
}

// ---------------------------------------------------------------- 1. registry
test("the room screen has exactly the seven named features, each rendered once", () => {
  assert.deepEqual(
    [...ROOM_FEATURES],
    ["roster", "teams", "tankSelect", "teamChange", "itemLock", "ready", "mapPicker"],
  );
  const root = screen({ players: players(4) }).render(makeFakeDocument());
  for (const key of ROOM_FEATURES) {
    const nodes = findAllByAttr(root, "data-feature", key);
    assert.equal(nodes.length, 1, `${key} rendered exactly once`);
  }
  const featureNodes = allNodes(root).filter((n) => n.attributes["data-feature"]);
  assert.equal(featureNodes.length, ROOM_FEATURES.length);
});

// ---------------------------------------------------------------- 2. roster 8
test("the roster renders 8 rows and refuses a 9th", () => {
  const eight = screen({ players: players(8) });
  const root = eight.render(makeFakeDocument());
  const roster = findByAttr(root, "data-family", "rosterList");
  assert.equal(roster.attributes["data-count"], "8");
  assert.equal(allNodes(roster).filter((n) => n.attributes["data-player-index"] !== undefined).length, 8);

  // A 9th player is refused — the screen cannot honour it.
  assert.throws(() => screen({ players: players(9) }), RangeError);
});

// ---------------------------------------------------------------- 3. teams
test("each roster row shows its team and a team change re-renders from the server state", () => {
  const cinder = screen({ players: players(4) });
  const cinderRoot = cinder.render(makeFakeDocument());
  const rows = allNodes(findByAttr(cinderRoot, "data-family", "rosterList"))
    .filter((n) => n.attributes["data-player-index"] !== undefined);
  assert.equal(rows[0].attributes["data-team"], "cinder");
  assert.equal(rows[1].attributes["data-team"], "tide");

  // The change action emits the protocol intent; the server's reply
  // (a state with the player moved) is what the roster re-renders from.
  const intents = [];
  const moved = screen(
    { players: [{ name: "Player 1", team: "tide", ready: false }] },
    (message) => intents.push(message),
  );
  const message = moved.changeTeam("tide");
  assert.equal(message.type, "room:team");
  assert.equal(message.team, "tide");
  assert.equal(intents.length, 1);
  const movedRoot = moved.render(makeFakeDocument());
  const movedRows = allNodes(findByAttr(movedRoot, "data-family", "rosterList"))
    .filter((n) => n.attributes["data-player-index"] !== undefined);
  assert.equal(movedRows[0].attributes["data-team"], "tide");
});

// ---------------------------------------------------------------- 4. tank select
test("tank select lists the 16 our names, one per typeId, silhouettes resolved by typeId", () => {
  const root = screen({ players: players(2) }).render(makeFakeDocument());
  const picker = findByAttr(root, "data-feature", "tankSelect");
  const options = allNodes(picker).filter((n) => n.attributes["data-type-id"] !== undefined);
  assert.equal(options.length, 16, "exactly 16 mobiles");
  const typeIds = options.map((n) => Number(n.attributes["data-type-id"]));
  assert.deepEqual(typeIds, MOBILES.map((m) => m.typeId));
  for (const option of options) {
    const typeId = Number(option.attributes["data-type-id"]);
    const mobile = MOBILES.find((m) => m.typeId === typeId);
    // The silhouette is resolved BY typeId, and the label is OUR name.
    assert.equal(silhouetteForTypeId(typeId).typeId, typeId);
    const button = allNodes(option).find((n) => n.attributes["data-family"] === "button");
    assert.equal(button.textContent, mobile.name, `${typeId} label is our name`);
    assert.ok(!ORIGINAL_NAMES.includes(mobile.name), `${mobile.name} is ours`);
  }
  // Selecting a tank emits the tankSelect intent keyed on typeId.
  const intents = [];
  const sel = screen({ players: players(2) }, (m) => intents.push(m));
  const msg = sel.selectTank(7);
  assert.equal(msg.type, "room:tankSelect");
  assert.equal(msg.typeId, 7);
  assert.equal(intents.length, 1);
});

// ---------------------------------------------------------------- 5. team change
test("team change emits the intent, assumes no success, and re-renders from the reply", () => {
  const intents = [];
  const state = { players: [{ name: "P", team: "cinder", ready: false }] };
  const scr = screen(state, (m) => intents.push(m));
  // The action emits room:team and mutates nothing locally.
  const msg = scr.changeTeam("tide");
  assert.equal(msg.type, "room:team");
  assert.equal(msg.team, "tide");
  assert.equal(intents.length, 1);
  assert.equal(scr.players[0].team, "cinder", "no optimistic mutation");
  // The roster still shows the server's current state (cinder) until the
  // reply arrives; the reply state (tide) is what re-renders.
  const before = scr.render(makeFakeDocument());
  assert.equal(
    allNodes(findByAttr(before, "data-family", "rosterList")).find(
      (n) => n.attributes["data-player-index"] === "0",
    ).attributes["data-team"],
    "cinder",
  );
  const reply = screen({ players: [{ name: "P", team: "tide", ready: false }] });
  const after = reply.render(makeFakeDocument());
  assert.equal(
    allNodes(findByAttr(after, "data-family", "rosterList")).find(
      (n) => n.attributes["data-player-index"] === "0",
    ).attributes["data-team"],
    "tide",
  );
});

// ---------------------------------------------------------------- 6. item lock
test("the item lock emits a match-setup message and never a weather message", () => {
  const intents = [];
  const scr = screen({ players: players(2), itemLock: true }, (m) =>
    intents.push(m),
  );
  const msg = scr.toggleItemLock(false);
  assert.equal(msg.type, "room:itemLock", "a match-setup message");
  assert.equal(msg.locked, false);
  assert.equal(intents.length, 1);
  // No weather message is ever emitted by the item-lock control, and the
  // weather bitmask is untouched.
  assert.ok(intents.every((m) => m.type === "room:itemLock"));
  assert.ok(!intents.some((m) => /weather/i.test(m.type)));
  const root = scr.render(makeFakeDocument());
  const lock = findByAttr(root, "data-feature", "itemLock");
  assert.equal(lock.attributes["data-setup"], "match");
  assert.equal(lock.attributes["data-locked"], "true");
});

// ---------------------------------------------------------------- 7. ready
test("ready toggles per player and the match is startable only when every player is ready", () => {
  const intents = [];
  const mixed = screen(
    { players: [{ name: "A", team: "cinder", ready: true }, { name: "B", team: "tide", ready: false }] },
    (m) => intents.push(m),
  );
  const msg = mixed.toggleReady(true);
  assert.equal(msg.type, "room:ready");
  assert.equal(msg.ready, true);
  assert.equal(mixed.startable, false, "not every player is ready");
  const mixedRoot = mixed.render(makeFakeDocument());
  assert.equal(findByAttr(mixedRoot, "data-feature", "ready").attributes["data-startable"], "false");
  const start = findByAttr(mixedRoot, "data-family", "button");
  // the start control is the disabled one
  const buttons = allNodes(mixedRoot).filter((n) => n.attributes["data-family"] === "button");
  const startBtn = buttons.find((n) => n.textContent === "Start match");
  assert.equal(startBtn.attributes["aria-disabled"], "true");

  const allReady = screen({ players: players(3, { ready: true }) });
  assert.equal(allReady.startable, true);
  const allRoot = allReady.render(makeFakeDocument());
  assert.equal(findByAttr(allRoot, "data-feature", "ready").attributes["data-startable"], "true");
  const allButtons = allNodes(allRoot).filter((n) => n.attributes["data-family"] === "button");
  const allStart = allButtons.find((n) => n.textContent === "Start match");
  assert.equal(allStart.attributes["aria-disabled"], undefined);
});

// ---------------------------------------------------------------- 8. map picker
test("the map picker lists the 11 our names and none of the original's", () => {
  const root = screen({ players: players(2) }).render(makeFakeDocument());
  const picker = findByAttr(root, "data-feature", "mapPicker");
  const options = allNodes(picker).filter((n) => n.attributes["data-map-id"] !== undefined);
  assert.equal(options.length, 11);
  assert.deepEqual(options.map((n) => n.attributes["data-map-id"]), MAPS.map((m) => m.id));
  const text = allText(picker);
  for (const map of MAPS) assert.ok(text.includes(map.name), `${map.name} shown`);
  for (const original of ["CAVE", "MIRAMO TOWN", "NIRVANA", "METROPOLIS", "SEA OF HERO", "ADIUMROOT", "DRAGON", "COZYTOWER", "DUMMY SLOPE", "STARDUST", "META MINE"]) {
    assert.ok(!text.includes(original), `original map ${original} must not render`);
  }
});

// ---------------------------------------------------------------- 9. account registry
test("the account screens are exactly sign-in, cosmetics, stats, gold; sign-in offers GitHub and Google", () => {
  assert.deepEqual([...ACCOUNT_SCREENS], ["signIn", "cosmetics", "stats", "gold"]);
  const doc = makeFakeDocument();
  const root = doc.createElement("div");
  root.ownerDocument = doc;
  renderAccount(root, null, {});
  const signIn = allNodes(root).find((n) => n.attributes["data-providers"]);
  assert.equal(signIn.attributes["data-providers"], "github,google");
  assert.ok(signIn.attributes["data-providers"].includes("github"));
  assert.ok(signIn.attributes["data-providers"].includes("google"));
});

// ---------------------------------------------------------------- 10. our content
test("the screens show our identifiers and no original name appears in either module", () => {
  for (const src of [roomSrc, accountSrc]) {
    for (const name of ORIGINAL_NAMES) {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const pattern = new RegExp(`(?<![\\w])${escaped}(?![\\w])`);
      assert.ok(!pattern.test(src), `original name ${name} must not appear in source`);
    }
  }
  // Cosmetics, stats and gold resolve to our own identifiers.
  const doc = makeFakeDocument();
  const root = doc.createElement("div");
  root.ownerDocument = doc;
  renderAccount(root, { id: "acc-1", ourName: "Kyle", provider: "github" }, {
    meta: {
      ownedCosmetics: [{ id: "cos-1", category: "banner", name: "Banner One" }],
      stats: { Bastion: { shotsFired: 3, damageDealt: 120, wins: 1 } },
      gold: 42,
    },
  });
  const text = allText(root);
  assert.ok(text.includes("Banner One"), "cosmetic shows our name");
  assert.ok(text.includes("Bastion"), "stat keyed by our mobile name");
  assert.ok(text.includes("42"), "gold is our integer");
});

// ---------------------------------------------------------------- 11. read-only
test("the account screens are read-only against the server", () => {
  const doc = makeFakeDocument();
  const root = doc.createElement("div");
  root.ownerDocument = doc;
  const meta = {
    ownedCosmetics: [{ id: "c", category: "palette", name: "P" }],
    stats: { Sable: { shotsFired: 1, damageDealt: 5, wins: 0 } },
    gold: 7,
  };
  const snapshot = JSON.parse(JSON.stringify(meta));
  renderAccount(root, { id: "a", ourName: "N", provider: "google" }, { meta });
  assert.deepEqual(meta, snapshot, "the server payload is not mutated");
  // The rendered gold/cosmetics are exactly the supplied values.
  assert.ok(allText(root).includes("7"));
});

// ---------------------------------------------------------------- 12. DOM ids
test("every DOM id is unique and namespaced; re-rendering adds no duplicates", () => {
  const scr = screen({ players: players(4), itemLock: true, selectedTank: 3, mapId: "serenity" });
  const root = scr.render(makeFakeDocument());
  const ids = allIds(root);
  assert.equal(new Set(ids).size, ids.length, "unique within one render");
  for (const id of ids) {
    assert.match(id, /^ui-(room|rosterList|button)-\d+/, `${id} namespaced to its module`);
  }
  // Re-rendering the same instance reproduces the same unique id set.
  const again = scr.render(makeFakeDocument());
  const againIds = allIds(again);
  assert.equal(new Set(againIds).size, againIds.length);
  assert.deepEqual([...againIds].sort(), [...ids].sort());
  // Two instances namespace apart.
  const other = screen({ players: players(2) });
  const otherIds = allIds(other.render(makeFakeDocument()));
  const union = [...new Set([...ids, ...otherIds])];
  assert.equal(union.length, ids.length + otherIds.length);
});

// ---------------------------------------------------------------- 13. keyboard + labels
test("every control has an accessible name, is focusable, and never states by colour alone", () => {
  const scr = screen({ players: players(4, { ready: false }), itemLock: false });
  const root = scr.render(makeFakeDocument());
  const buttons = allNodes(root).filter((n) => n.tagName === "BUTTON");
  assert.ok(buttons.length > 0);
  for (const button of buttons) {
    assert.ok((button.textContent || "").trim().length > 0, "button has an accessible name");
    assert.equal(button.attributes["type"], "button", "button is a focusable control");
  }
  // State is conveyed by text/attributes, not colour alone:
  const text = allText(root);
  assert.ok(text.includes("Item lock: unlocked"), "item lock state in text");
  assert.ok(text.includes("Mark ready") || text.includes("Ready"), "ready state in text");
  const roster = findByAttr(root, "data-family", "rosterList");
  const readySpans = allNodes(roster).filter(
    (n) => n.attributes["data-ready"] !== undefined && n.tagName === "SPAN",
  );
  assert.ok(readySpans.length > 0);
  for (const span of readySpans) {
    assert.ok((span.textContent || "").length > 0, "ready state has text, not only colour");
  }
});

// ---------------------------------------------------------------- 14. MANUAL
test("MANUAL: the screens read as one scan and as our own UI — render not verified here", () => {
  // This box has no GPU/browser; the render was not seen and is not
  // claimed. The machine-checkable surfaces (registry, roster cap, team
  // binding, tank select by typeId, item-lock-vs-weather, ready gating,
  // map names, id namespaces, accessible names) are asserted above.
  assert.ok(true);
});