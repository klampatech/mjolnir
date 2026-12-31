// tests/b43-human-turn.test.mjs — B43: a human can take a turn.
//
// Unit-level assertions for the three things between the live match and a
// playable game: the title screen's composition (shaped silhouettes, lit rim,
// deep sky with atmospheric depth and a key-light horizon), the in-battle HUD
// rendered from server state (turn, delay, wind direction, HP, item slots,
// roster), and the aim widget's pointer-driven angle/power and Fire path
// through emitAim -> shared/protocol.createMessage.
//
// The whole path in a real browser (headless Chromium, real server, aim,
// fire, canvas changed) is asserted in tests/b43-browser-turn.test.mjs.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createTitleScreen } from "../client/ui/title.js";
import { createBattleScreen } from "../client/ui/battle.js";
import {
  createHud,
  HUD_ELEMENTS,
  signedWindForce,
  windDirection,
} from "../client/ui/hud.js";
import {
  CHARGE_RATE,
  POWER_RANGE,
  chargePowerAfter,
  createAimWidget,
  createShotIntent,
  emitAim,
  pointerToAngle,
} from "../client/ui/aim.js";
import { mobiles } from "../shared/data.js";
import { getAimClamp, getTrueAngleBand } from "../shared/aim.js";
import { getItem } from "../shared/items.js";
import { resolve } from "../art/src/palette.js";
import {
  SKY_BANDS,
  TITLE_CLOUDS,
  TITLE_HAZE,
  TITLE_KEY_LIGHT,
  TITLE_SILHOUETTES,
} from "../art/src/title-art.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

function readSource(rel) {
  return readFileSync(join(ROOT, rel), "utf8");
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

function fire(node, type, event = {}) {
  for (const fn of node.listeners?.[type] ?? []) fn(event);
}

function luma(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 0xff;
  const g = (n >> 8) & 0xff;
  const b = n & 0xff;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const mobilesByTypeId = Object.fromEntries(mobiles.map((m) => [m.typeId, m]));

// ---------------------------------------------------------------- 1. title
test("B43.1 the title screen is the 2026-12-29 design: wordmark, log-in panel, flanking silhouettes, hammer background, one accent", () => {
  const title = createTitleScreen({ language: "en" });
  const root = title.render(makeFakeDocument());
  assert.equal(root.attributes["data-thesis"], "silhouettes-under-deep-sky");
  assert.equal(root.attributes["data-background-icon"], "hammer");

  // Background: the one rotating dusk gradient with the hammer watermark.
  const bg = allNodes(root).find((n) => n.attributes?.["data-family"] === "menuBackground");
  assert.ok(bg, "the menu background renders");
  assert.equal(bg.attributes["data-icon"], "hammer");

  // The wordmark: Rowdies 700 at the wordmark step.
  const h1 = allNodes(root).find((n) => n.tagName === "H1");
  assert.ok(h1, "the wordmark renders");
  assert.match(String(h1.style.fontFamily), /Rowdies/);
  assert.equal(h1.style.fontWeight, "700");
  assert.equal(h1.style.fontSize, "var(--mjolnir-type-wordmark)");

  // The log-in panel: Player ID + Password + commit Log in + primary Create account.
  const panel = findAllByAttr(root, "data-panel", "login")[0];
  assert.ok(panel, "the log-in panel renders");
  assert.equal(panel.attributes["data-family"], "panel");
  assert.equal(panel.style.clipPath.startsWith("polygon("), true);
  assert.equal(panel.style.borderTopWidth, "3px");
  assert.equal(panel.style.borderTopColor, resolve("design.ember"));
  assert.match(allText(panel), /Player ID/);
  assert.match(allText(panel), /Password/);
  const login = findAllByAttr(root, "data-action", "login")[0];
  assert.equal(login.attributes["data-variant"], "commit");
  assert.equal(login.style.backgroundColor, resolve("design.coral"));
  assert.equal(login.style.color, resolve("design.sand"));
  const create = findAllByAttr(root, "data-action", "create-account")[0];
  assert.equal(create.attributes["data-variant"], "primary");
  assert.equal(create.style.backgroundColor, resolve("design.sun"));
  assert.equal(create.style.color, resolve("design.night"));

  // B89: the flanking designs are the character rigs at rest — a hard
  // drop shadow in the pack's first theme shadow colour, the near-black
  // hull, the character's own accent. The rear-facing rig mirrors; the
  // shadow offset stays up-and-right.
  const flanking = allNodes(root).filter((n) => n.attributes?.["data-mobile-silhouette"]);
  assert.equal(flanking.length, 2);
  for (const svg of flanking) {
    const shadow = svg.children[0];
    assert.equal(shadow.attributes.transform, "translate(2.5,-2.5)");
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
  }

  // The accent is used ONCE (the Play control) — nothing else on a node's
  // style surface is a saturated accent token.
  const accentHexes = new Set(
    ["accent.playerA", "accent.playerB", "accent.neutral", "accent.danger", "accent.heal"].map(resolve),
  );
  const accentProps = [];
  for (const node of allNodes(root)) {
    for (const [prop, value] of Object.entries(node.style ?? {})) {
      if (accentHexes.has(value)) accentProps.push([node.id, prop, value]);
    }
  }
  assert.equal(accentProps.length, 1, `title accent used once, got ${JSON.stringify(accentProps)}`);
});

// ---------------------------------------------------------------- 2. HUD
test("B43.2 the in-battle HUD renders turn, delay, wind direction, HP, item slots and roster from the server state", () => {
  const volley = getItem("volley");
  const state = {
    source: "server",
    mobile: 5,
    shot: "S1",
    angle: 50,
    power: 60,
    tick: 0,
    turn: 3,
    delay: 480,
    wind: { force: 9, angle: 180 },
    hp: 777,
    shield: 0,
    item: null,
    items: [volley],
    forecast: ["beacon", "cyclone", "arc", "gale"],
    players: [
      { id: "c1", slot: 0, displayName: "One", team: "left", typeId: 0, delay: 520, ready: true },
      { id: "c2", slot: 1, displayName: "Two", team: "right", typeId: 5, delay: 480, ready: true, hp: 777 },
    ],
    activeSlot: 1,
  };
  const doc = makeFakeDocument();
  const root = createHud(state).render(doc);
  assert.equal(root.attributes["data-source"], "server");

  // Turn.
  const turnEl = findByAttr(root, "data-role", "turn");
  assert.ok(turnEl, "turn is on the DOM");
  assert.equal(turnEl.attributes["data-turn"], "3");
  assert.equal(turnEl.textContent, "Turn 3");

  // Delay: the server's delay value, exactly.
  const delayEl = findByAttr(root, "data-element", "delayReadout");
  assert.equal(delayEl.attributes["data-delay"], "480");
  assert.equal(delayEl.textContent, "480");
  assert.equal(findByAttr(root, "data-role", "delay-label").textContent, "Delay");

  // Wind: signed force + direction, rendered from the state.
  const gauge = findByAttr(root, "data-element", "windGauge");
  assert.equal(gauge.attributes["data-force"], "9");
  assert.equal(gauge.attributes["data-direction"], "left");
  assert.equal(findByAttr(root, "data-role", "wind-direction").textContent, "left");
  assert.ok(allText(gauge).includes("-9"), "leftward wind reads -9");
  assert.equal(signedWindForce(state.wind), -9);
  assert.equal(windDirection(state.wind), "left");

  // HP: the server's hp value (777) against the mobile row's own maximum.
  const hpBar = findByAttr(root, "data-kind", "hp");
  assert.equal(hpBar.attributes["data-value"], "777");
  assert.equal(hpBar.attributes["data-max"], String(mobilesByTypeId[5].hp));

  // Item slots: a filled slot carries our item name + delay cost.
  const itemSlots = findByAttr(root, "data-role", "item-slots");
  assert.equal(itemSlots.attributes["data-count"], "1");
  const filled = findByAttr(itemSlots, "data-filled", "true");
  assert.ok(filled, "the carried item is in an item slot");
  assert.match(allText(filled), /Volley/);
  assert.match(allText(filled), /Delay: 600/);

  // Roster: every server player, with its server fields.
  const roster = findByAttr(root, "data-role", "roster");
  assert.equal(roster.attributes["data-count"], "2");
  const rows = findAllByAttr(roster, "data-role", "roster-player");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].attributes["data-player-slot"], "0");
  assert.equal(rows[0].attributes["data-player-team"], "left");
  assert.equal(rows[0].attributes["data-player-type-id"], "0");
  assert.equal(rows[0].attributes["data-delay"], "520");
  assert.equal(rows[0].attributes["data-hp"], String(mobilesByTypeId[0].hp));
  assert.equal(rows[0].attributes["data-active"], "false");
  assert.equal(rows[1].attributes["data-player-slot"], "1");
  assert.equal(rows[1].attributes["data-player-team"], "right");
  assert.equal(rows[1].attributes["data-player-type-id"], "5");
  assert.equal(rows[1].attributes["data-delay"], "480");
  assert.equal(rows[1].attributes["data-hp"], "777");
  assert.equal(rows[1].attributes["data-active"], "true");
  assert.ok(allText(roster).includes("One"));
  assert.ok(allText(roster).includes("Two"));

  // A different server state changes every bound value: the HUD reads, it
  // does not compute.
  const other = createHud({
    ...state,
    turn: 4,
    delay: 99,
    wind: { force: 5, angle: 0 },
    hp: 123,
    items: [],
    players: [
      { id: "c1", slot: 0, displayName: "One", team: "left", typeId: 0, delay: 99, ready: true },
    ],
    activeSlot: 0,
  }).render(makeFakeDocument());
  assert.equal(findByAttr(other, "data-role", "turn").textContent, "Turn 4");
  assert.equal(findByAttr(other, "data-element", "delayReadout").textContent, "99");
  assert.equal(findByAttr(other, "data-role", "wind-direction").textContent, "right");
  assert.equal(findByAttr(other, "data-kind", "hp").attributes["data-value"], "123");
  assert.equal(findByAttr(other, "data-role", "item-slots").attributes["data-count"], "0");
  assert.equal(findAllByAttr(other, "data-role", "roster-player").length, 1);

  // The battle screen is an overlay carrying that same server state; the
  // registry still holds exactly the eight B26 elements.
  assert.deepEqual([...HUD_ELEMENTS], [
    "windGauge", "delayReadout", "hpBar", "shieldBar", "turnTimer",
    "itemBar", "forecastStrip", "aimWidget",
  ]);
  const battle = createBattleScreen({ state, onFire: () => {} });
  const battleRoot = battle.render(makeFakeDocument());
  assert.equal(battleRoot.attributes["data-source"], "server");
  assert.equal(battleRoot.style.backgroundColor, "transparent");
  assert.ok(findByAttr(battleRoot, "data-role", "turn"));
  assert.ok(findByAttr(battleRoot, "data-role", "roster"));

  // The client does not compute damage or terrain: no damage module, no
  // carve, no authoritative HP arithmetic in the HUD/aim/battle modules.
  for (const file of ["client/ui/hud.js", "client/ui/aim.js", "client/ui/battle.js"]) {
    const src = readSource(file);
    assert.ok(!/shared\/damage\.js|applyDamage|shotDamage|blastDamage/.test(src), `${file} computes damage`);
    assert.ok(!/carveCrater|shared\/terrain\.js/.test(src), `${file} computes terrain`);
  }
});

// ---------------------------------------------------------------- 3. aim
test("B43.3 the aim widget charges the power while held and the release fires at the bar's value (B115)", () => {
  // Pure pointer mapping for the ANGLE (unchanged): x across the 0..180
  // track, clamped to the mobile.
  const clamp = getAimClamp(5, "S1");
  assert.deepEqual(clamp, { min: 10, max: 90 });
  assert.equal(pointerToAngle(0, { left: 0, width: 180 }, clamp), 10);
  assert.equal(pointerToAngle(180, { left: 0, width: 180 }, clamp), 90);
  assert.equal(pointerToAngle(60, { left: 0, width: 180 }, clamp), 60);
  assert.equal(pointerToAngle(5000, { left: 0, width: 180 }, clamp), 90, "pointer past the end clamps");

  // B115: the power is no longer a number picked by clicking the track —
  // it charges while the shot control is held, at the one named rate
  // (spec.md §4.1: 50 %/s, a full charge in two seconds).
  assert.equal(CHARGE_RATE, 50);
  assert.equal(chargePowerAfter(0), 0);
  assert.equal(chargePowerAfter(500), 25);
  assert.equal(chargePowerAfter(1000), 50);
  assert.equal(chargePowerAfter(2000), 100);
  assert.equal(chargePowerAfter(9000), 100, "the bar never exceeds the maximum");
  assert.equal(chargePowerAfter(-500), 0);
  assert.equal(chargePowerAfter(NaN), 0);

  const changes = [];
  const fired = [];
  const widget = createAimWidget({
    mobile: 5,
    shot: "S1",
    angle: clamp.min,
    power: 20,
    // Held for 1.2 s => the bar shows 60 %.
    holdStartMs: Date.now() - 1200,
    onAimChange: (aim) => changes.push(aim),
    onFire: (message) => fired.push(message),
  });
  const doc = makeFakeDocument();
  const root = widget.render(doc);

  const track = findByAttr(root, "data-role", "clamp-track");
  const powerTrack = findByAttr(root, "data-role", "power-track");
  track.getBoundingClientRect = () => ({ left: 100, width: 360 });
  powerTrack.getBoundingClientRect = () => ({ left: 200, width: 200 });

  // The bar shows the charged value from the anchor: 1.2 s => 60 %.
  assert.equal(root.attributes["data-power"], "60");
  // B76: the power readout shows just the number (the heading carries the label).
  assert.equal(findByAttr(root, "data-role", "power-readout").textContent, "60");
  assert.equal(findByAttr(root, "data-role", "power-fill").style.width, "60%");

  // Pointer move over the angle track: clientX = left + width * 60/180.
  fire(track, "pointermove", { clientX: 100 + 360 * (60 / 180) });
  assert.equal(root.attributes["data-angle"], "60");
  // B77: the readout shows the angle AND the clamp range.
  assert.match(findByAttr(root, "data-role", "angle").textContent, /^60° \(\d+-\d+\)$/);
  assert.equal(findByAttr(root, "data-role", "marker").style.left, `${((60 / 180) * 100).toFixed(4)}%`);
  assert.equal(changes.at(-1).angle, 60);
  assert.equal(changes.at(-1).power, 60);

  // Pointer move past the clamp edge clamps to the mobile's clamp maximum.
  fire(track, "pointermove", { clientX: 100 + 360 });
  assert.equal(root.attributes["data-angle"], "90");
  assert.equal(changes.at(-1).angle, 90);
  assert.equal(root.attributes["data-in-band"], "false");
  assert.equal(findByAttr(root, "data-role", "band-state").textContent, "outside true band");

  // B115: the power track is a DISPLAY — no pointer gesture moves it.
  fire(powerTrack, "pointermove", { clientX: 200 + 200 * 0.9 });
  assert.equal(root.attributes["data-power"], "60", "the track click gesture is gone");

  // B115: the original's bar — three section marks at 25/50/75 and the
  // last-power slit (here the previous power, 20).
  const sections = findAllByAttr(root, "data-role", "power-section");
  assert.equal(sections.length, 3);
  assert.deepEqual(sections.map((n) => n.attributes["data-mark"]), ["25", "50", "75"]);
  assert.deepEqual(sections.map((n) => n.attributes["data-left"]), ["25%", "50%", "75%"]);
  assert.equal(findByAttr(root, "data-role", "power-slit").attributes["data-power"], "20");

  // Set a true-band angle, then the RELEASE: the intent is built through
  // emitAim and protocol.createMessage at the bar's value, and no outcome
  // is computed here.
  const band = getTrueAngleBand(5, "S1");
  fire(track, "pointermove", { clientX: 100 + 360 * (band.min / 180) });
  assert.equal(root.attributes["data-angle"], String(band.min));
  assert.equal(root.attributes["data-in-band"], "true");
  const message = widget.endHold();
  assert.equal(fired.length, 1);
  const intent = fired[0];
  assert.equal(intent.type, "turn:shot");
  assert.equal(intent.typeId, 5);
  assert.equal(intent.shot, "S1");
  assert.equal(intent.angle, band.min);
  assert.equal(intent.power, 60, "the release fires at the power the bar showed");
  assert.equal(intent.itemId, null);
  assert.equal(intent.angle, emitAim({ mobile: 5, shot: "S1", angle: band.min }));
  // The slit moves to the fired power, so the shot can be repeated.
  assert.equal(findByAttr(root, "data-role", "power-slit").attributes["data-power"], "60");

  // The exported intent builder is the same path and validates.
  assert.equal(createShotIntent({ mobile: 5, shot: "S1", angle: 60, power: 60 }).type, "turn:shot");
  assert.throws(() => createShotIntent({ mobile: 5, shot: "S1", angle: 5, power: 60 }), RangeError);
  assert.throws(() => createShotIntent({ mobile: 5, shot: "S1", angle: 60, power: 101 }), RangeError);

  // B115: the charge loop is the widget's one clock — no random source,
  // and the rate lives in the one named constant, not a magic number.
  const aimSrc = readSource("client/ui/aim.js");
  assert.ok(!/Math\.random/.test(aimSrc));
  assert.ok(/CHARGE_RATE/.test(aimSrc));
});
