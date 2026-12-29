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
  POWER_RANGE,
  createAimWidget,
  createShotIntent,
  emitAim,
  pointerToAngle,
  pointerToPower,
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
test("B43.1 the title screen is the thesis: deep sky, atmospheric depth, key-light horizon, shaped silhouettes with lit rims, one accent", () => {
  const title = createTitleScreen({ language: "en" });
  const root = title.render(makeFakeDocument());
  assert.equal(root.attributes["data-thesis"], "silhouettes-under-deep-sky");

  // The sky is a ramp of gradient bands (not five flat strips), each carrying
  // its palette token and blending into the next.
  const bands = findAllByAttr(root, "data-sky-layer", undefined).length
    ? allNodes(root).filter((n) => n.attributes?.["data-sky-layer"] && n.attributes["data-sky-layer"] !== "sunCore")
    : [];
  assert.deepEqual(
    bands.map((n) => n.attributes["data-sky-layer"]),
    SKY_BANDS.map((band) => band.key),
  );
  for (const [index, band] of SKY_BANDS.entries()) {
    const el = bands[index];
    assert.equal(el.style.backgroundColor, resolve(band.token), `${band.key} backgroundColor token`);
    assert.match(String(el.style.backgroundImage), /linear-gradient\(/, `${band.key} is a gradient`);
    assert.ok(
      String(el.style.backgroundImage).includes(resolve(band.token)),
      `${band.key} gradient starts at its token`,
    );
    assert.ok(
      String(el.style.backgroundImage).includes(resolve(band.to)),
      `${band.key} gradient blends to the next stop`,
    );
  }
  // The horizon carries the key light's colour (B36's rule).
  const horizonBand = bands[bands.length - 1];
  assert.equal(horizonBand.attributes["data-key-light-token"], TITLE_KEY_LIGHT);
  assert.equal(horizonBand.attributes["data-key-light-color"], resolve(TITLE_KEY_LIGHT));
  assert.ok(
    String(horizonBand.style.backgroundImage).includes(resolve(TITLE_KEY_LIGHT)),
    "the horizon gradient ends on the key light's colour",
  );

  // Value separation: the sky darkens with height, and the silhouette layers
  // darken monotonically far -> mid -> near (style-bible §2).
  assert.ok(luma(resolve("sky.zenith")) < luma(resolve("sky.horizon")));
  const farFill = resolve("fill.far");
  const midFill = resolve("fill.mid");
  const nearFill = resolve("fill.near");
  assert.ok(luma(farFill) > luma(midFill));
  assert.ok(luma(midFill) > luma(nearFill));

  // Atmospheric perspective: haze between the layers, stronger toward the
  // back, inside the palette's 12-20% band.
  const hazes = findAllByAttr(root, "data-haze", undefined).length
    ? allNodes(root).filter((n) => n.attributes?.["data-haze"])
    : [];
  assert.deepEqual(
    hazes.map((n) => n.attributes["data-haze"]),
    TITLE_HAZE.map((h) => h.key),
  );
  const hazeAlphas = hazes.map((n) => Number(n.attributes["fill-opacity"]));
  for (const alpha of hazeAlphas) {
    assert.ok(alpha >= 0.12 && alpha <= 0.2, `haze alpha ${alpha} within 12..20%`);
  }
  assert.deepEqual(hazeAlphas, [...hazeAlphas].sort((a, b) => b - a), "haze gets weaker toward the front");

  // Shaped silhouettes: far/mid/near groups carry their fill token and are
  // made of shaped vector paths (never a flat rectangle).
  const silhouettes = allNodes(root).filter((n) => n.attributes?.["data-silhouette"]);
  assert.deepEqual(
    silhouettes.map((n) => n.attributes["data-silhouette"]),
    ["far", "mid", "near"],
  );
  for (const [index, token] of ["fill.far", "fill.mid", "fill.near"].entries()) {
    assert.equal(silhouettes[index].style.backgroundColor, resolve(token));
  }
  for (const layer of TITLE_SILHOUETTES) {
    const group = findByAttr(root, "data-silhouette", layer.key);
    const shapes = allNodes(group).filter((n) => n.attributes?.["data-shape"]);
    assert.ok(shapes.length > 0, `${layer.key} has shapes`);
    let hasShapedRidge = false;
    for (const shape of shapes) {
      const d = shape.attributes.d;
      assert.equal(shape.attributes.fill, resolve(layer.fill));
      assert.ok(!/^M\s*0\s+0\s+H\s*1280\s+V\s*720\s+H\s*0\s+Z$/.test(d), "not a full-frame rectangle");
      if ((d.match(/L/g) ?? []).length >= 8 && (d.match(/H|V/g) ?? []).length <= 2) {
        hasShapedRidge = true;
      }
    }
    assert.ok(hasShapedRidge, `${layer.key} has a shaped ridge (not a rectangle)`);
    // Every layer carries a lit rim in the key light's colour (never a seat
    // colour), and only the near layer is fully opaque near-black.
    const rims = allNodes(group).filter((n) => n.attributes?.["data-rim"]);
    assert.ok(rims.length > 0, `${layer.key} has a lit rim`);
    for (const rim of rims) {
      assert.equal(rim.attributes.stroke, resolve(TITLE_KEY_LIGHT));
      const width = Number(rim.attributes["stroke-width"]);
      assert.ok(width >= 1 && width <= 2, `rim width ${width} within 1..2px`);
      assert.equal(rim.attributes.fill, "none");
    }
  }
  assert.equal(findByAttr(root, "data-silhouette", "near").style.backgroundColor, nearFill);

  // Clouds are haze-token shapes behind the silhouettes.
  assert.ok(allNodes(root).filter((n) => n.attributes?.["data-cloud"]).length === TITLE_CLOUDS.length);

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
test("B43.3 the aim widget takes pointer angle and power, clamps to the mobile, and fires a turn:shot intent through the protocol", () => {
  // Pure pointer mapping: x across the 0..180 track, clamped to the mobile.
  const clamp = getAimClamp(5, "S1");
  assert.deepEqual(clamp, { min: 10, max: 90 });
  assert.equal(pointerToAngle(0, { left: 0, width: 180 }, clamp), 10);
  assert.equal(pointerToAngle(180, { left: 0, width: 180 }, clamp), 90);
  assert.equal(pointerToAngle(60, { left: 0, width: 180 }, clamp), 60);
  assert.equal(pointerToAngle(5000, { left: 0, width: 180 }, clamp), 90, "pointer past the end clamps");
  assert.equal(pointerToPower(0, { left: 0, width: 100 }), 0);
  assert.equal(pointerToPower(60, { left: 0, width: 100 }), 60);
  assert.equal(pointerToPower(500, { left: 0, width: 100 }), POWER_RANGE.max);

  const changes = [];
  const fired = [];
  const widget = createAimWidget({
    mobile: 5,
    shot: "S1",
    angle: clamp.min,
    power: 20,
    onAimChange: (aim) => changes.push(aim),
    onFire: (message) => fired.push(message),
  });
  const doc = makeFakeDocument();
  const root = widget.render(doc);

  const track = findByAttr(root, "data-role", "clamp-track");
  const powerTrack = findByAttr(root, "data-role", "power-track");
  track.getBoundingClientRect = () => ({ left: 100, width: 360 });
  powerTrack.getBoundingClientRect = () => ({ left: 200, width: 200 });

  // Pointer move over the angle track: clientX = left + width * 60/180.
  fire(track, "pointermove", { clientX: 100 + 360 * (60 / 180) });
  assert.equal(root.attributes["data-angle"], "60");
  assert.equal(findByAttr(root, "data-role", "angle").textContent, "60°");
  assert.equal(findByAttr(root, "data-role", "marker").style.left, `${((60 / 180) * 100).toFixed(4)}%`);
  assert.equal(changes.at(-1).angle, 60);
  assert.equal(changes.at(-1).power, 20);

  // Pointer move past the clamp edge clamps to the mobile's clamp maximum.
  fire(track, "pointermove", { clientX: 100 + 360 });
  assert.equal(root.attributes["data-angle"], "90");
  assert.equal(changes.at(-1).angle, 90);
  assert.equal(root.attributes["data-in-band"], "false");
  assert.equal(findByAttr(root, "data-role", "band-state").textContent, "outside true band");

  // Pointer move over the power track drives power independently.
  fire(powerTrack, "pointermove", { clientX: 200 + 200 * 0.6 });
  assert.equal(root.attributes["data-power"], "60");
  assert.equal(findByAttr(root, "data-role", "power-readout").textContent, "Power 60");
  assert.equal(findByAttr(root, "data-role", "power-fill").style.width, "60%");
  assert.equal(changes.at(-1).power, 60);
  assert.equal(changes.at(-1).angle, 90);

  // Set a true-band angle, then Fire: the intent is built through emitAim and
  // protocol.createMessage, and no outcome is computed here.
  const band = getTrueAngleBand(5, "S1");
  fire(track, "pointermove", { clientX: 100 + 360 * (band.min / 180) });
  assert.equal(root.attributes["data-angle"], String(band.min));
  assert.equal(root.attributes["data-in-band"], "true");
  fire(findByAttr(root, "data-role", "fire"), "click", {});
  assert.equal(fired.length, 1);
  const intent = fired[0];
  assert.equal(intent.type, "turn:shot");
  assert.equal(intent.typeId, 5);
  assert.equal(intent.shot, "S1");
  assert.equal(intent.angle, band.min);
  assert.equal(intent.power, 60);
  assert.equal(intent.itemId, null);
  assert.equal(intent.angle, emitAim({ mobile: 5, shot: "S1", angle: band.min }));

  // The exported intent builder is the same path and validates.
  assert.equal(createShotIntent({ mobile: 5, shot: "S1", angle: 60, power: 60 }).type, "turn:shot");
  assert.throws(() => createShotIntent({ mobile: 5, shot: "S1", angle: 5, power: 60 }), RangeError);
  assert.throws(() => createShotIntent({ mobile: 5, shot: "S1", angle: 60, power: 101 }), RangeError);

  // Keyboard Enter on Fire also fires.
  fire(findByAttr(root, "data-role", "fire"), "keydown", { key: "Enter", preventDefault() {} });
  assert.equal(fired.length, 2);

  // The widget holds no clock/random source.
  const aimSrc = readSource("client/ui/aim.js");
  assert.ok(!/Date\.now|setTimeout|setInterval|Math\.random|performance\.now/.test(aimSrc));
});
