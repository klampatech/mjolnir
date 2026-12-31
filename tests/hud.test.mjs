// tests/hud.test.mjs — B26: the HUD and the aim widget.
//
// Criteria 1-14 are asserted on the rendered surface (the DOM/text the
// player would see) against the authoritative tables and functions.
// Criterion 15 is MANUAL: this box has no GPU, the render was not seen
// here; its machine-checkable part (the forecast reads as "now + 3" and
// the HUD stays inside the scarce-accent budget) is asserted below.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createHud,
  HUD_ELEMENTS,
  signedWindForce,
  windDirection,
} from "../client/ui/hud.js";
import { createAimWidget, emitAim } from "../client/ui/aim.js";
import { delay } from "../shared/delay.js";
import { getItem, ITEMS } from "../shared/items.js";
import {
  beginWeatherRound,
  createSeededRng,
  weatherEffect,
  WEATHER_EFFECT_NAMES,
} from "../shared/weather.js";
import {
  getAimClamp,
  getTrueAngleBand,
  hasNoFalseAnglePenalty,
  isFalseAngle,
  penaltyFor,
  validateAim,
  SHOTS,
  PENALTY_NONE,
  PENALTY_FALSE_ANGLE,
  REAR_FACING_TYPE_IDS,
} from "../shared/aim.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const TABLES = join(ROOT, "docs", "thors-hammer-1to1", "tables");
const diskMobiles = JSON.parse(
  readFileSync(join(TABLES, "mobiles.json"), "utf8"),
).mobiles;
const hudSrc = readFileSync(join(ROOT, "client", "ui", "hud.js"), "utf8");
const aimSrc = readFileSync(join(ROOT, "client", "ui", "aim.js"), "utf8");

// The fake document: the same minimal shape the B05 kit tests use —
// elements carry style/attributes/children/listeners, no real DOM.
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

function baseState(overrides = {}) {
  return {
    mobile: 0,
    shot: "S1",
    angle: 30,
    tick: 0,
    turn: 1,
    delay: 0,
    wind: { force: 0, angle: 0 },
    item: null,
    forecast: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------- 1. registry
test("the HUD registry holds exactly the eight named elements, each rendered once", () => {
  assert.deepEqual(
    [...HUD_ELEMENTS],
    [
      "windGauge",
      "delayReadout",
      "hpBar",
      "shieldBar",
      "turnTimer",
      "itemBar",
      "forecastStrip",
      "aimWidget",
    ],
  );

  const hud = createHud(
    baseState({
      delay: delay(0, "S1", 0, 0),
      wind: { force: 12, angle: 0 },
      forecast: ["beacon", "cyclone", "arc", "gale"],
    }),
  );
  assert.deepEqual([...hud.registry], [...HUD_ELEMENTS]);

  const root = hud.render(makeFakeDocument());
  for (const key of HUD_ELEMENTS) {
    const nodes = findAllByAttr(root, "data-element", key);
    assert.equal(nodes.length, 1, `${key} must render exactly once`);
  }
  const elementNodes = allNodes(root).filter((n) => n.attributes["data-element"]);
  assert.equal(elementNodes.length, HUD_ELEMENTS.length);
});

// ---------------------------------------------------------------- 2. wind gauge
test("the wind gauge shows the signed force and direction of the state's wind", () => {
  const right = createHud(baseState({ wind: { force: 12, angle: 0 } }));
  const rightGauge = findByAttr(right.render(makeFakeDocument()), "data-element", "windGauge");
  assert.equal(rightGauge.attributes["data-force"], "12");
  assert.equal(rightGauge.attributes["data-direction"], "right");
  assert.ok(allText(rightGauge).includes("+12"), "rightward wind reads +12");

  const left = createHud(baseState({ wind: { force: 12, angle: 180 } }));
  const leftGauge = findByAttr(left.render(makeFakeDocument()), "data-element", "windGauge");
  assert.equal(leftGauge.attributes["data-force"], "12");
  assert.equal(leftGauge.attributes["data-direction"], "left");
  assert.ok(allText(leftGauge).includes("-12"), "leftward wind reads -12");

  // A leftward and a rightward wind produce visibly different readouts.
  assert.notEqual(allText(rightGauge), allText(leftGauge));
  assert.notEqual(rightGauge.attributes["data-direction"], leftGauge.attributes["data-direction"]);

  // The readout equals the wind value from the authoritative state.
  assert.equal(signedWindForce({ force: 12, angle: 0 }), 12);
  assert.equal(signedWindForce({ force: 12, angle: 180 }), -12);
  assert.equal(windDirection({ force: 12, angle: 0 }), "right");
  assert.equal(windDirection({ force: 12, angle: 180 }), "left");

  // Calm wind (force 0) reads 0/calm — the gauge is never merely decorative.
  const calm = createHud(baseState({ wind: { force: 0, angle: 0 } }));
  const calmGauge = findByAttr(calm.render(makeFakeDocument()), "data-element", "windGauge");
  assert.equal(calmGauge.attributes["data-direction"], "calm");
  assert.ok(allText(calmGauge).includes("0"));

  // The wire range (0-34) is displayed exactly, not clamped (spec.md §8.3).
  const wire = createHud(baseState({ wind: { force: 30, angle: 0 } }));
  const wireGauge = findByAttr(wire.render(makeFakeDocument()), "data-element", "windGauge");
  assert.equal(wireGauge.attributes["data-force"], "30");
  assert.ok(allText(wireGauge).includes("+30"));
});

// ---------------------------------------------------------------- 3. delay readout
test("the delay readout shows the authoritative delay, itemTerm included", () => {
  // No item: base + seconds * perSecond + shotCost.
  const noItem = delay(0, "S1", 5, 0); // 520 + 50 + 250 = 820
  const hudA = createHud(baseState({ delay: noItem }));
  const readoutA = findByAttr(hudA.render(makeFakeDocument()), "data-element", "delayReadout");
  assert.equal(readoutA.textContent, String(noItem));
  assert.equal(readoutA.attributes["data-delay"], String(noItem));

  // Carried item: its itemTerm (the table's delay) is included.
  const item = getItem("volley"); // ourName Volley, delay 600
  const withItem = delay(0, "S1", 5, item.delay); // 820 + 600 = 1420
  const hudB = createHud(baseState({ delay: withItem, item }));
  const readoutB = findByAttr(hudB.render(makeFakeDocument()), "data-element", "delayReadout");
  assert.equal(readoutB.textContent, String(withItem));
  assert.equal(readoutB.attributes["data-delay"], String(withItem));
  assert.ok(Number(readoutB.textContent) > Number(noItem), "itemTerm raises the delay");
});

// ---------------------------------------------------------------- 4. HP and shield bars
test("HP and shield bars fill value/max with the maximum from the mobile's own row", () => {
  const cases = [
    { typeId: 8, hp: 700, hpValue: 700, shield: 250, shieldValue: 250 },
    { typeId: 1, hp: 730, hpValue: 365, shield: 220, shieldValue: 110 },
    { typeId: 7, hp: 750, hpValue: 750, shield: 300, shieldValue: 300 },
    { typeId: 9, hp: 750, hpValue: 375, shield: 200, shieldValue: 100 },
  ];
  const maxes = new Set();
  for (const c of cases) {
    const hud = createHud(baseState({ mobile: c.typeId, hp: c.hpValue, shield: c.shieldValue }));
    const root = hud.render(makeFakeDocument());
    const hpBar = findByAttr(root, "data-kind", "hp");
    assert.equal(hpBar.attributes["data-max"], String(c.hp), `typeId ${c.typeId}: hp max from its own row`);
    assert.equal(
      hpBar.attributes["data-fraction"],
      (c.hpValue / c.hp).toFixed(6),
      `typeId ${c.typeId}: hp fill fraction`,
    );
    const shieldBar = findByAttr(root, "data-kind", "shield");
    assert.equal(
      shieldBar.attributes["data-max"],
      String(c.shield),
      `typeId ${c.typeId}: shield max from its own row`,
    );
    assert.equal(
      shieldBar.attributes["data-fraction"],
      (c.shieldValue / c.shield).toFixed(6),
      `typeId ${c.typeId}: shield fill fraction`,
    );
    maxes.add(c.shield);
  }
  // The maxima come from the rows, not a global constant: distinct rows
  // produce distinct maxima.
  assert.ok(maxes.size > 1, "shield maxima are per-row, not one constant");

  // A row with no shield renders the empty shield state, not a bar.
  const bare = createHud(baseState({ mobile: 0, shield: 0 }));
  const bareRoot = bare.render(makeFakeDocument());
  const shieldWrap = findByAttr(bareRoot, "data-element", "shieldBar");
  assert.equal(shieldWrap.attributes["data-shield"], "absent");
  assert.equal(findByAttr(bareRoot, "data-kind", "shield"), undefined);
  assert.equal(shieldWrap.children.length, 0);
});

// ---------------------------------------------------------------- 5. turn timer
test("the turn timer counts ticks and warns at exactly 400, never on its own", () => {
  const at = (tick) =>
    findByAttr(createHud(baseState({ tick })).render(makeFakeDocument()), "data-element", "turnTimer");

  const t0 = at(0);
  assert.equal(t0.attributes["data-remaining-ticks"], "400");
  assert.equal(t0.attributes["data-warning"], "false");

  const t399 = at(399);
  assert.equal(t399.attributes["data-remaining-ticks"], "1");
  assert.equal(t399.attributes["data-warning"], "false", "no warning at 399");

  const t400 = at(400);
  assert.equal(t400.attributes["data-remaining-ticks"], "0");
  assert.equal(t400.attributes["data-warning"], "true", "warning fires at exactly 400");

  const t401 = at(401);
  assert.equal(t401.attributes["data-warning"], "false", "the warning fires at 400, not after");

  // Remaining time is derived from the tick count, not a wall clock.
  assert.equal(t399.attributes["data-remaining-seconds"], String(1 / 20));
  assert.equal(t400.attributes["data-remaining-seconds"], "0");

  // The timer never advances on its own between ticks: the same instance
  // rendered twice yields identical output, and the modules hold no
  // clock or random source.
  const hud = createHud(baseState({ tick: 399 }));
  const first = hud.render(makeFakeDocument());
  const again = hud.render(makeFakeDocument());
  assert.equal(
    JSON.stringify(allNodes(first).map((n) => [n.id, n.attributes])),
    JSON.stringify(allNodes(again).map((n) => [n.id, n.attributes])),
  );
  // B115: the HUD itself still holds no clock — the charge loop is the
  // aim widget's one sanctioned clock (CHARGE_RATE), pinned in
  // tests/b115-power-charges.test.mjs. No random source anywhere.
  assert.ok(!/Date\.now|setTimeout|setInterval|Math\.random|performance\.now/.test(hudSrc));
  assert.ok(!/Math\.random/.test(aimSrc));
  assert.ok(/CHARGE_RATE/.test(aimSrc));
});

// ---------------------------------------------------------------- 6. item bar
test("the item bar is empty with no item and shows our name + delay cost with one", () => {
  const empty = createHud(baseState({ item: null }));
  const emptyRoot = empty.render(makeFakeDocument());
  const emptyBar = findByAttr(emptyRoot, "data-element", "itemBar");
  assert.equal(emptyBar.attributes["data-empty"], "true");
  assert.equal(emptyBar.children.length, 0, "no item -> the bar shows nothing");

  const volley = getItem("volley");
  const hud = createHud(baseState({ item: volley }));
  const root = hud.render(makeFakeDocument());
  const bar = findByAttr(root, "data-element", "itemBar");
  assert.equal(bar.attributes["data-empty"], "false");
  const text = allText(bar);
  assert.ok(text.includes("Volley"), "shows our item name");
  assert.ok(text.includes("Delay: 600"), "shows the delay cost from items.json");
  assert.ok(findByAttr(bar, "data-role", "item-icon"), "shows the item icon");
  assert.ok(!text.includes(volley.originalName), "never the original's name");

  const surge = getItem("surge");
  const surgeRoot = createHud(baseState({ item: surge })).render(makeFakeDocument());
  const surgeText = allText(findByAttr(surgeRoot, "data-element", "itemBar"));
  assert.ok(surgeText.includes("Surge"));
  assert.ok(surgeText.includes("Delay: 300"));
  assert.ok(!surgeText.includes(surge.originalName));

  // No original item name appears anywhere in the rendered HUD.
  const fullRoot = createHud(
    baseState({ item: getItem("volley"), forecast: ["beacon", "cyclone", "arc", "gale"] }),
  ).render(makeFakeDocument());
  const fullText = allText(fullRoot);
  for (const item of ITEMS) {
    if (item.originalName === "1") continue; // "1" collides with numbers
    assert.ok(!fullText.includes(item.originalName), `original name ${item.originalName} must not render`);
  }
});

// ---------------------------------------------------------------- 7. forecast strip
test("the forecast strip shows exactly 4 entries: the active one plus 3, in our names", () => {
  const rng = createSeededRng(42);
  const round = beginWeatherRound({ mapId: "hollow", rng });
  const forecast = round.forecast;
  assert.equal(forecast.length, 4, "the authoritative forecast has 4 entries");

  const hud = createHud(baseState({ forecast }));
  const root = hud.render(makeFakeDocument());
  const strip = findByAttr(root, "data-element", "forecastStrip");
  assert.equal(strip.attributes["data-length"], "4", "a strip of 3 or 5 is a wrong strip");
  const entries = allNodes(strip).filter((n) => n.attributes["data-forecast-entry"] !== undefined);
  assert.equal(entries.length, 4);

  const names = entries.map((n) => n.textContent);
  assert.equal(entries[0].attributes["data-active"], "true", "entry 0 is the active one");
  assert.equal(names[0], weatherEffect(forecast[0]).ourName);
  assert.equal(names[1], weatherEffect(forecast[1]).ourName);
  assert.equal(names[2], weatherEffect(forecast[2]).ourName);
  assert.equal(names[3], weatherEffect(forecast[3]).ourName);
  for (const name of names) {
    assert.ok(WEATHER_EFFECT_NAMES.includes(name), `${name} is one of our seven names`);
  }

  // A hand-built 4-entry forecast renders exactly as given.
  const manual = createHud(baseState({ forecast: ["beacon", "cyclone", "arc", "gale"] }));
  const manualRoot = manual.render(makeFakeDocument());
  const manualNames = allNodes(findByAttr(manualRoot, "data-element", "forecastStrip"))
    .filter((n) => n.attributes["data-forecast-entry"] !== undefined)
    .map((n) => n.textContent);
  assert.deepEqual(manualNames, ["Beacon", "Cyclone", "Arc", "Gale"]);
});

// ------------------------------------------------- 8/10. exact bands, all 48
test("all 48 mobile x shot clamp and band pairs render exactly as the table states", () => {
  let combos = 0;
  for (const mobile of diskMobiles) {
    for (const shot of SHOTS) {
      const widget = createAimWidget({
        mobile: mobile.typeId,
        shot,
        angle: mobile.aim[shot].min,
      });
      const root = widget.render(makeFakeDocument());
      assert.equal(
        root.attributes["data-clamp-min"],
        String(mobile.aim[shot].min),
        `typeId ${mobile.typeId} ${shot}: clamp min is exact`,
      );
      assert.equal(
        root.attributes["data-clamp-max"],
        String(mobile.aim[shot].max),
        `typeId ${mobile.typeId} ${shot}: clamp max is exact`,
      );
      assert.equal(
        root.attributes["data-band-min"],
        String(mobile.trueAngle[shot].min),
        `typeId ${mobile.typeId} ${shot}: band min is exact`,
      );
      assert.equal(
        root.attributes["data-band-max"],
        String(mobile.trueAngle[shot].max),
        `typeId ${mobile.typeId} ${shot}: band max is exact`,
      );
      // The rendered widget agrees with the shared aim module.
      assert.deepEqual(widget.clamp, mobile.aim[shot]);
      assert.deepEqual(widget.band, mobile.trueAngle[shot]);
      combos += 1;
    }
  }
  assert.equal(combos, 48);
});

// ---------------------------------------------------------------- 9. in/out of band
test("the widget marks full damage inside the band (edges included) and not outside", () => {
  // typeId 0 S1: clamp 10..55, true band 25..40.
  const at = (angle) => {
    const widget = createAimWidget({ mobile: 0, shot: "S1", angle });
    const root = widget.render(makeFakeDocument());
    return {
      widget,
      inBand: root.attributes["data-in-band"],
      penalty: root.attributes["data-penalty"],
      state: findByAttr(root, "data-role", "band-state").textContent,
    };
  };

  const inside = at(30);
  assert.equal(inside.inBand, "true");
  assert.equal(inside.penalty, PENALTY_NONE);
  assert.equal(inside.state, "full damage");

  // The band edges themselves are inside.
  assert.equal(at(25).inBand, "true");
  assert.equal(at(40).inBand, "true");

  // Outside the band: not full damage.
  const below = at(24);
  assert.equal(below.inBand, "false");
  assert.equal(below.penalty, PENALTY_FALSE_ANGLE);
  assert.equal(below.state, "outside true band");
  const above = at(41);
  assert.equal(above.inBand, "false");
  assert.equal(above.penalty, PENALTY_FALSE_ANGLE);

  // In the clamp but outside the true band is also not full damage.
  const clampOnly = at(10);
  assert.equal(clampOnly.inBand, "false");
  assert.equal(clampOnly.penalty, PENALTY_FALSE_ANGLE);

  // The shared predicates agree with the widget at the boundaries.
  assert.equal(isFalseAngle(0, "S1", 25), false);
  assert.equal(isFalseAngle(0, "S1", 24), true);
  assert.equal(penaltyFor(0, "S1", 30), PENALTY_NONE);
  assert.equal(penaltyFor(0, "S1", 24), PENALTY_FALSE_ANGLE);
});

test("a mobile whose band equals its clamp never shows an outside state", () => {
  // typeId 1 S1: clamp 15..50, true band 15..50 — no false-angle penalty.
  assert.equal(hasNoFalseAnglePenalty(1, "S1"), true);
  for (let angle = 0; angle <= 180; angle += 1) {
    const widget = createAimWidget({ mobile: 1, shot: "S1", angle });
    const root = widget.render(makeFakeDocument());
    assert.equal(widget.inBand, true, `angle ${angle}: degenerate shot is always in band`);
    assert.equal(root.attributes["data-in-band"], "true");
    assert.equal(root.attributes["data-penalty"], PENALTY_NONE);
    // B77: the widget does not report itself as data-degenerate.
    assert.equal(root.attributes["data-degenerate"], undefined);
    assert.equal(findByAttr(root, "data-role", "band-state").textContent, "full damage");
    // The outside state is unreachable: the shared predicate is false everywhere.
    assert.equal(isFalseAngle(1, "S1", angle), false);
  }
});

// ---------------------------------------------------------------- 11. rear-facing
test("Antipode (2) and Backdraft (15) render the 130-170 clamp and no other mobile carries it", () => {
  assert.deepEqual([...REAR_FACING_TYPE_IDS], [2, 15]);
  for (const id of [2, 15]) {
    for (const shot of SHOTS) {
      const widget = createAimWidget({ mobile: id, shot, angle: 150 });
      const root = widget.render(makeFakeDocument());
      assert.equal(root.attributes["data-clamp-min"], "130", `typeId ${id} ${shot} clamp min`);
      assert.equal(root.attributes["data-clamp-max"], "170", `typeId ${id} ${shot} clamp max`);
      assert.equal(widget.rearFacing, true);
      assert.equal(root.attributes["data-rear-facing"], "true");
    }
  }
  // No other mobile carries the 130-170 clamp on any shot.
  const carriers = diskMobiles
    .filter((m) => SHOTS.some((s) => m.aim[s].min === 130 && m.aim[s].max === 170))
    .map((m) => m.typeId)
    .sort((a, b) => a - b);
  assert.deepEqual(carriers, [2, 15]);

  // The exact true bands: Antipode's S1/S2 are the narrower 135-165
  // (a penalty exists there); its SS and all of Backdraft's are 130-170.
  assert.deepEqual(getTrueAngleBand(2, "S1"), { min: 135, max: 165 });
  assert.deepEqual(getTrueAngleBand(2, "S2"), { min: 135, max: 165 });
  assert.deepEqual(getTrueAngleBand(2, "SS"), { min: 130, max: 170 });
  for (const shot of SHOTS) {
    assert.deepEqual(getTrueAngleBand(15, shot), { min: 130, max: 170 });
  }
});

// ---------------------------------------------------------------- 12. integer degrees
test("the widget presents integer degrees and emits only what the simulation accepts", () => {
  const widget = createAimWidget({ mobile: 0, shot: "S1", angle: 30 });
  assert.ok(Number.isInteger(widget.angle));
  const root = widget.render(makeFakeDocument());
  assert.equal(root.attributes["data-angle"], "30");
  assert.ok(allText(root).includes("30°"), "the readout is integer degrees");

  // The emitted aim is one the simulation accepts: an integer inside the clamp.
  assert.equal(emitAim({ mobile: 0, shot: "S1", angle: 30 }), 30);
  assert.equal(validateAim(0, "S1", 30), 30);
  assert.throws(() => emitAim({ mobile: 0, shot: "S1", angle: 9 }), RangeError);
  assert.throws(() => emitAim({ mobile: 0, shot: "S1", angle: 56 }), RangeError);
  assert.throws(() => emitAim({ mobile: 0, shot: "S1", angle: 30.5 }), RangeError);

  // Every clamp minimum is an accepted integer aim across all 48 combos.
  for (const mobile of diskMobiles) {
    for (const shot of SHOTS) {
      const accepted = emitAim({ mobile: mobile.typeId, shot, angle: mobile.aim[shot].min });
      assert.ok(Number.isInteger(accepted));
      assert.equal(accepted, mobile.aim[shot].min);
    }
  }
});

// ---------------------------------------------------------------- 13. DOM ids
test("every DOM id is unique, namespaced to its module, and re-rendering adds none", () => {
  const hud = createHud(
    baseState({
      mobile: 7,
      hp: 750,
      shield: 300,
      tick: 400,
      turn: 12,
      delay: 1234,
      wind: { force: 9, angle: 0 },
      item: getItem("volley"),
      forecast: ["beacon", "cyclone", "arc", "gale"],
    }),
  );
  const root = hud.render(makeFakeDocument());
  const ids = allIds(root);
  assert.equal(new Set(ids).size, ids.length, "ids are unique within one render");
  for (const id of ids) {
    // B89: the rig's seam clip id is namespaced to its mobile
    // (seam-<mobileId>, unique per mobile); the HUD's own ids keep the
    // ui-<module>-<digits> namespace.
    assert.match(id, /^(ui-(hud|valueBar|itemSlot|aim)-\d+|seam-[a-z]+)/, `${id} is namespaced to its module`);
  }

  // Re-rendering the same instance produces the same unique id set —
  // no duplicate ids.
  const again = hud.render(makeFakeDocument());
  const againIds = allIds(again);
  assert.equal(new Set(againIds).size, againIds.length);
  assert.deepEqual([...againIds].sort(), [...ids].sort());

  // Two instances namespace themselves apart; no id collides between them.
  const hudB = createHud(baseState({ mobile: 1 }));
  const rootB = hudB.render(makeFakeDocument());
  const union = [...new Set([...ids, ...allIds(rootB)])];
  assert.equal(union.length, ids.length + allIds(rootB).length);
});

// ---------------------------------------------------------------- 14. not the source of truth
test("the HUD reads turn, delay, wind and forecast from the state it is given", () => {
  const stateA = baseState({
    mobile: 0,
    shot: "S1",
    angle: 30,
    tick: 100,
    turn: 12,
    delay: 1234,
    wind: { force: 9, angle: 0 },
    forecast: ["beacon", "cyclone", "arc", "gale"],
  });
  const rootA = createHud(stateA).render(makeFakeDocument());
  assert.equal(findByAttr(rootA, "data-element", "turnTimer").attributes["data-turn"], "12");
  assert.equal(findByAttr(rootA, "data-element", "delayReadout").textContent, "1234");
  const gaugeA = findByAttr(rootA, "data-element", "windGauge");
  assert.equal(gaugeA.attributes["data-direction"], "right");
  assert.ok(allText(gaugeA).includes("+9"));
  const namesA = allNodes(findByAttr(rootA, "data-element", "forecastStrip"))
    .filter((n) => n.attributes["data-forecast-entry"] !== undefined)
    .map((n) => n.textContent);
  assert.deepEqual(namesA, ["Beacon", "Cyclone", "Arc", "Gale"]);

  // A different state renders different values — the HUD binds, it does
  // not compute.
  const stateB = baseState({
    mobile: 1,
    shot: "S1",
    angle: 15,
    tick: 399,
    turn: 13,
    delay: 99,
    wind: { force: 5, angle: 180 },
    forecast: ["umbra", "gale", "arc", "beacon"],
  });
  const rootB = createHud(stateB).render(makeFakeDocument());
  assert.equal(findByAttr(rootB, "data-element", "turnTimer").attributes["data-turn"], "13");
  assert.equal(findByAttr(rootB, "data-element", "delayReadout").textContent, "99");
  const gaugeB = findByAttr(rootB, "data-element", "windGauge");
  assert.equal(gaugeB.attributes["data-direction"], "left");
  assert.ok(allText(gaugeB).includes("-5"));
  const namesB = allNodes(findByAttr(rootB, "data-element", "forecastStrip"))
    .filter((n) => n.attributes["data-forecast-entry"] !== undefined)
    .map((n) => n.textContent);
  assert.deepEqual(namesB, ["Umbra", "Gale", "Arc", "Beacon"]);

  // The HUD never computes an authoritative value of its own: it imports
  // no delay/wind module and rolls no weather round.
  assert.ok(!hudSrc.includes("shared/delay.js"));
  assert.ok(!hudSrc.includes("shared/wind.js"));
  assert.ok(!hudSrc.includes("beginWeatherRound"));
  assert.ok(!hudSrc.includes("advanceWeatherTurn"));
});

// ---------------------------------------------------------------- 15. MANUAL + accent proxy
test("MANUAL: the scarce-accent budget holds at most three saturated accent tokens", () => {
  // This box has no GPU: the render was not seen here and is not claimed.
  // The machine-checkable part — the HUD stays inside the style's
  // scarce-accent budget (style-bible §2) — is asserted on the rendered
  // surface: at most three saturated accent tokens are referenced.
  const hud = createHud(
    baseState({
      mobile: 7,
      hp: 750,
      shield: 300,
      tick: 400,
      wind: { force: 12, angle: 0 },
      item: getItem("volley"),
      forecast: ["beacon", "cyclone", "arc", "gale"],
    }),
  );
  const root = hud.render(makeFakeDocument());
  const accents = new Set(
    allNodes(root)
      .map((n) => n.attributes["data-token"])
      .filter((token) => Boolean(token) && token.startsWith("accent.")),
  );
  assert.ok(accents.size <= 3, `the HUD references ${accents.size} saturated accents`);
});