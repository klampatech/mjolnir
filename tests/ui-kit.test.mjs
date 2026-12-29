// tests/ui-kit.test.mjs — B05: the UI kit.
//
// Covers criteria 1–9 of queue/b05-the-ui-kit.md against the runtime
// surface (rendered DOM structures via a minimal fake document). Criterion 10
// is MANUAL.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const UI_DIR = join(REPO, "art", "src", "ui");
const PALETTE_JSON = join(REPO, "art", "palette.json");
const ITEMS_JSON = join(REPO, "docs", "thors-hammer-1to1", "tables", "items.json");

const palette = JSON.parse(readFileSync(PALETTE_JSON, "utf8"));
const paletteMod = await import(
  pathToFileURL(join(REPO, "art", "src", "palette.js")).href
);
const kit = await import(pathToFileURL(join(UI_DIR, "index.js")).href);
const { items: dataItems } = await import(
  pathToFileURL(join(REPO, "shared", "data.js")).href
);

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

function findById(root, id) {
  return allNodes(root).find((n) => n.id === id);
}

function findByAttr(root, name, value) {
  return allNodes(root).find((n) => n.attributes?.[name] === value);
}

function allText(root) {
  return allNodes(root)
    .map((n) => n.textContent || "")
    .filter(Boolean)
    .join(" ");
}

function fire(node, type, event = {}) {
  for (const fn of node.listeners[type] || []) fn(event);
}

function walk(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, base));
    else if (entry.isFile()) out.push(relative(base, full));
  }
  return out.sort();
}

function sampleOptions() {
  return {
    button: { label: "Fire" },
    panel: { title: "Room", body: "Waiting" },
    menuBackground: { icon: "hammer" },
    valueBar: { kind: "hp", value: 60, max: 120 },
    tooltip: { label: "Wind", value: "+12" },
    itemSlot: { item: { ourName: "Volley", delay: 600, iconId: 1, recordIndex: 0 } },
    rosterList: {
      players: [{ name: "Aster", team: "cinder", ready: true }],
    },
  };
}

// Criterion 1 — all named families exposed and instantiable.
test("the kit registry exposes the named component families and each is instantiable", () => {
  const expected = [
    "button",
    "panel",
    "menuBackground",
    "valueBar",
    "tooltip",
    "itemSlot",
    "rosterList",
  ];
  assert.deepEqual([...kit.UI_FAMILIES], expected);
  assert.deepEqual(Object.keys(kit.UI_KIT), expected);

  const doc = makeFakeDocument();
  const options = sampleOptions();
  for (const family of expected) {
    assert.equal(typeof kit.UI_KIT[family], "function", `${family} factory`);
    const instance = kit.UI_KIT[family](options[family]);
    assert.equal(instance.family, family);
    assert.equal(typeof instance.namespace, "string");
    const el = instance.render(doc);
    assert.ok(el, `${family} renders an element`);
    assert.equal(el.attributes["data-family"], family);
  }
});

// Criterion 2 — flat value plane + 1 px separator, no gradient/shadow.
test("value bar renders a flat fill + 1 px separator with derived fill fraction", () => {
  const doc = makeFakeDocument();
  const bar = kit.UI_KIT.valueBar({ kind: "hp", value: 30, max: 120 });
  assert.equal(bar.fraction, 0.25);
  const el = bar.render(doc);
  assert.equal(el.attributes["data-fraction"], "0.250000");

  const fill = findById(el, `${bar.namespace}-fill`);
  const separator = findById(el, `${bar.namespace}-separator`);
  const track = findById(el, `${bar.namespace}-track`);
  assert.ok(fill && separator && track);

  assert.equal(fill.attributes["data-role"], "fill");
  assert.equal(parseFloat(fill.style.width), 25);
  assert.equal(separator.attributes["data-role"], "separator");
  assert.equal(separator.style.width, "1px");
  assert.equal(separator.attributes["data-thickness"], "1px");

  // Derived from value/max, not hand-set.
  const other = kit.UI_KIT.valueBar({ kind: "hp", value: 90, max: 120 });
  const otherEl = other.render(doc);
  const otherFill = findById(otherEl, `${other.namespace}-fill`);
  assert.equal(parseFloat(otherFill.style.width), 75);
  assert.notEqual(fill.style.width, otherFill.style.width);

  // Flat value planes: no gradient and no inner shadow on the bar pieces.
  for (const node of [el, track, fill, separator]) {
    for (const [prop, value] of Object.entries(node.style)) {
      assert.match(prop, /^[a-zA-Z]+$/);
      assert.doesNotMatch(
        String(value),
        /gradient|inset/i,
        `unexpected gradient/shadow: ${prop}=${value}`,
      );
    }
  }
  assert.equal(fill.style.backgroundImage, "none");
  assert.equal(fill.style.boxShadow, "none");
  assert.equal(el.style.backgroundImage, "none");
});

// Criterion 3 — four semantically distinct bars; only wind is bidirectional.
test("HP, shield, delay and wind bars declare distinct unit/range; only wind is bidirectional", () => {
  const presets = kit.VALUE_BAR_PRESETS;
  assert.deepEqual(Object.keys(presets).sort(), ["delay", "hp", "shield", "wind"]);
  const units = new Set();
  for (const [kind, preset] of Object.entries(presets)) {
    assert.equal(preset.kind, kind);
    assert.equal(typeof preset.unit, "string");
    assert.equal(typeof preset.range.min, "number");
    assert.equal(typeof preset.range.max, "number");
    assert.ok(preset.range.min < preset.range.max);
    units.add(preset.unit);
    assert.equal(preset.bidirectional, kind === "wind");
    assert.equal(preset.signed, kind === "wind");
  }
  assert.equal(units.size, 4);
  assert.deepEqual(presets.wind.range, { min: -26, max: 26 });

  const doc = makeFakeDocument();
  const values = { hp: 500, shield: 100, delay: 600, wind: 12 };
  for (const kind of Object.keys(presets)) {
    const bar = kit.UI_KIT.valueBar({ kind, value: values[kind] });
    const el = bar.render(doc);
    assert.equal(el.attributes["data-kind"], kind);
    assert.equal(el.attributes["data-unit"], presets[kind].unit);
    assert.equal(el.attributes["data-min"], String(presets[kind].range.min));
    assert.equal(el.attributes["data-bidirectional"], String(kind === "wind"));
    assert.equal(el.attributes["data-signed"], String(kind === "wind"));
  }

  // Wind shows direction and a signed value; it is the only bidirectional bar.
  const negWrap = makeFakeDocument();
  const negBar = kit.UI_KIT.valueBar({ kind: "wind", value: -12 });
  const negEl = negBar.render(negWrap);
  assert.equal(negEl.attributes["data-direction"], "left");
  assert.equal(
    findById(negEl, `${negBar.namespace}-value`).textContent,
    "-12",
  );
  const posBar = kit.UI_KIT.valueBar({ kind: "wind", value: 12 });
  const posEl = posBar.render(negWrap);
  assert.equal(posEl.attributes["data-direction"], "right");
  assert.equal(
    findById(posEl, `${posBar.namespace}-value`).textContent,
    "+12",
  );
  const hpBar = kit.UI_KIT.valueBar({ kind: "hp", value: 12 });
  const hpEl = hpBar.render(negWrap);
  assert.equal(hpEl.attributes["data-direction"], "unipolar");
});

// Criterion 4 — scarce accent budget enforced (cap 3, fourth refused/demoted).
test("the accent budget caps saturated accents at 3 and demotes a fourth", () => {
  assert.equal(kit.ACCENT_CAP, 3);
  const budget = kit.createAccentBudget();
  assert.equal(budget.cap, 3);

  const a = budget.request("accent.danger", "one");
  const b = budget.request("accent.playerA", "two");
  const c = budget.request("accent.playerB", "three");
  assert.equal(a.granted, true);
  assert.equal(b.granted, true);
  assert.equal(c.granted, true);
  assert.equal(budget.activeCount, 3);

  const fourth = budget.request("accent.heal", "four");
  assert.equal(fourth.granted, false, "a fourth accent must not be silently allowed");
  assert.equal(fourth.demoted, true);
  assert.equal(fourth.token, "accent.neutral");
  assert.equal(budget.activeCount, 3);
  assert.deepEqual([...budget.activeTokens()], [
    "accent.danger",
    "accent.playerA",
    "accent.playerB",
  ]);

  // Releasing one opens a slot again.
  assert.equal(budget.release(a.handle), true);
  assert.equal(budget.activeCount, 2);
  const retry = budget.request("accent.heal", "five");
  assert.equal(retry.granted, true);
  assert.equal(retry.token, "accent.heal");
  assert.equal(budget.activeCount, 3);

  // Non-accent tokens pass through without consuming the accent budget.
  const nonAccent = budget.request("fill.near", "x");
  assert.equal(nonAccent.granted, true);
  assert.equal(nonAccent.counted, false);
  assert.equal(budget.activeCount, 3);

  assert.throws(() => budget.request("no.such.token"));
  assert.throws(() => kit.createAccentBudget(4), RangeError);
});

// Criterion 5 — one DOM id namespace per component; ids unique across instances.
test("every component owns one id namespace and ids stay unique across two instances", () => {
  const doc = makeFakeDocument();
  const options = sampleOptions();
  const instances = [];
  for (const family of kit.UI_FAMILIES) {
    for (let i = 0; i < 2; i++) {
      const inst = kit.UI_KIT[family](options[family]);
      const el = inst.render(doc);
      instances.push({ inst, el });
    }
  }
  const namespaces = new Set(instances.map(({ inst }) => inst.namespace));
  assert.equal(namespaces.size, instances.length, "every instance has its own namespace");

  const allIds = [];
  for (const { inst, el } of instances) {
    assert.match(
      inst.namespace,
      new RegExp(`^ui-${inst.family}-\\d+$`),
      "namespace is family-prefixed",
    );
    const ids = allNodes(el)
      .map((n) => n.id)
      .filter(Boolean);
    assert.ok(ids.length > 0, `${inst.family} produces ids`);
    for (const id of ids) {
      assert.ok(
        id === inst.namespace || id.startsWith(`${inst.namespace}-`),
        `${id} escapes namespace ${inst.namespace}`,
      );
      allIds.push(id);
    }
  }
  assert.equal(new Set(allIds).size, allIds.length, "no two components claim the same id");
});

// Criterion 6 — item slot: icon + our name + delay from items.json, never original.
test("item slot shows the item icon, our name and the table delay, never the original name", () => {
  const raw = JSON.parse(readFileSync(ITEMS_JSON, "utf8"));
  const rawById = new Map(raw.items.map((row) => [row.recordIndex, row]));
  assert.equal(dataItems.length, 12);
  const doc = makeFakeDocument();

  for (const item of dataItems) {
    const rawRow = rawById.get(item.recordIndex);
    assert.ok(rawRow, `item ${item.recordIndex} exists in items.json`);
    assert.equal(item.delay, rawRow.delay, "delay comes from the table");
    assert.notEqual(item.ourName, rawRow.originalName, "display name is ours");

    const slot = kit.UI_KIT.itemSlot({ item });
    const el = slot.render(doc);
    const icon = findById(el, `${slot.namespace}-icon`);
    const name = findById(el, `${slot.namespace}-name`);
    const delay = findById(el, `${slot.namespace}-delay`);
    assert.ok(icon, "item icon element present");
    assert.equal(icon.attributes["data-icon-id"], String(rawRow.iconId));
    assert.equal(name.textContent, item.ourName);
    assert.ok(delay, "delay cost element present");
    assert.equal(delay.attributes["data-delay"], String(rawRow.delay));
    assert.match(delay.textContent, new RegExp(String(rawRow.delay)));

    const text = allText(el);
    assert.ok(text.includes(item.ourName), "slot text uses our name");
    assert.ok(text.includes(String(rawRow.delay)), "slot text shows delay");
    if (rawRow.originalName.length > 1 && !item.ourName.includes(rawRow.originalName)) {
      assert.equal(
        text.includes(rawRow.originalName),
        false,
        `slot text leaks original name ${rawRow.originalName}`,
      );
    }
  }

  // An item with only an originalName cannot be rendered.
  assert.throws(() =>
    kit.UI_KIT.itemSlot({ item: { originalName: "Dual", delay: 600 } }),
  );

  // Delay is optional when absent.
  const noDelay = kit.UI_KIT.itemSlot({ item: { ourName: "Volley", iconId: 1 } });
  const noDelayEl = noDelay.render(doc);
  assert.equal(findById(noDelayEl, `${noDelay.namespace}-delay`), undefined);
  assert.doesNotMatch(allText(noDelayEl), /delay/i);
});

// Criterion 7 — roster list handles 8 players with our team identifiers.
test("roster list renders up to 8 players with our team ids and ready state", () => {
  const doc = makeFakeDocument();
  assert.deepEqual([...kit.TEAM_IDS], ["cinder", "tide"]);
  const players = Array.from({ length: 8 }, (_, i) => ({
    name: `Player ${i + 1}`,
    team: i % 2 === 0 ? "cinder" : "tide",
    ready: i % 2 === 0,
  }));
  const list = kit.UI_KIT.rosterList({ players });
  const el = list.render(doc);
  assert.equal(el.tagName, "UL");
  assert.equal(el.attributes["data-count"], "8");

  const rows = allNodes(el).filter((n) => n.tagName === "LI");
  assert.equal(rows.length, 8);
  rows.forEach((row, i) => {
    assert.equal(row.attributes["data-player-index"], String(i));
    assert.ok(kit.TEAM_IDS.includes(row.attributes["data-team"]));
    const team = findById(el, `${list.namespace}-player-${i}-team`);
    assert.ok(kit.TEAM_IDS.includes(team.textContent), "team named by our identifier");
    const ready = findById(el, `${list.namespace}-player-${i}-ready`);
    assert.equal(ready.textContent, i % 2 === 0 ? "Ready" : "Not ready");
    assert.equal(row.attributes["data-ready"], String(i % 2 === 0));
  });

  assert.throws(() => kit.UI_KIT.rosterList({ players: [...players, players[0]] }), RangeError);
  assert.throws(() =>
    kit.UI_KIT.rosterList({
      players: [{ name: "X", team: "some-other-team", ready: false }],
    }),
  );
});

// Criterion 8 — tooltip keyboard + hover reachable; value text on target too.
test("tooltip is hover/keyboard reachable and the target itself exposes its value", () => {
  const doc = makeFakeDocument();
  const tip = kit.UI_KIT.tooltip({ label: "Wind", value: "+12" });
  const el = tip.render(doc);
  const target = findById(el, `${tip.namespace}-target`);
  const body = findById(el, `${tip.namespace}-body`);
  assert.ok(target && body);
  assert.equal(target.attributes.tabindex, "0");
  assert.equal(target.attributes["aria-describedby"], body.id);
  assert.equal(body.attributes.role, "tooltip");
  assert.equal(target.textContent.includes("+12"), true, "target exposes value as text");
  assert.equal(body.textContent.includes("+12"), true, "tooltip body carries value");
  assert.equal(body.hidden, true);
  assert.equal(body.attributes["aria-hidden"], "true");

  for (const type of ["mouseenter", "mouseleave", "focus", "blur", "keydown"]) {
    assert.ok((target.listeners[type] || []).length > 0, `listener ${type}`);
  }
  fire(target, "mouseenter");
  assert.equal(body.hidden, false);
  assert.equal(body.attributes["aria-hidden"], "false");
  fire(target, "mouseleave");
  assert.equal(body.hidden, true);
  fire(target, "focus");
  assert.equal(body.hidden, false);
  fire(target, "blur");
  assert.equal(body.hidden, true);
  fire(target, "focus");
  fire(target, "keydown", { key: "Escape" });
  assert.equal(body.hidden, true);
  fire(target, "keydown", { key: "Enter" });
  assert.equal(body.hidden, false);
});

// Criterion 9 — no hex literals; every colour resolves from palette.json.
test("UI kit source has no hex literals and every colour is a palette token", () => {
  const files = walk(UI_DIR).filter((f) => f.endsWith(".js") || f.endsWith(".mjs"));
  assert.ok(files.length > 0);
  const hexLiteral = /#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\b/;
  const paletteHexes = new Set(Object.values(paletteMod.TOKENS));
  for (const rel of files) {
    const text = readFileSync(join(UI_DIR, rel), "utf8");
    assert.equal(hexLiteral.test(text), false, `${rel} contains a hex literal`);
    assert.doesNotMatch(text, /\b(?:rgb|rgba|hsl|hsla)\s*\(/, `${rel} contains a colour function`);
    assert.doesNotMatch(text, /from\s+["'][^"']*client\/render/, `${rel} imports the renderer`);
  }

  const doc = makeFakeDocument();
  const options = sampleOptions();
  for (const family of kit.UI_FAMILIES) {
    const inst = kit.UI_KIT[family](options[family]);
    assert.ok(inst.tokens, `${family} declares its palette tokens`);
    for (const token of Object.values(inst.tokens)) {
      assert.ok(Object.hasOwn(paletteMod.TOKENS, token), `${family} token ${token}`);
    }
    const el = inst.render(doc);
    for (const node of allNodes(el)) {
      for (const [prop, value] of Object.entries(node.style)) {
        if (prop === "backgroundColor" || prop === "borderColor" || prop === "color") {
          assert.equal(
            paletteHexes.has(value),
            true,
            `${family} ${node.id || node.tagName}.${prop}=${value} is not a palette colour`,
          );
        }
      }
    }
  }
});
