// tests/weather.test.mjs
//
// B17 — the weather events.
//
// Asserts the seven named effects and their protocol bit positions, the four
// unnamed slots, bitmask enabling, the fact Nightsong heal (8% floor), the
// 2-turn round / 4-entry forecast, per-map weights and wipe-on-new-effect,
// the adaptation labels in spec.md §8.4, and seeded PRNG injection.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  FORECAST_LENGTH,
  MAP_WEATHER_WEIGHTS,
  NIGHTSONG_HEAL_FRACTION,
  ROUND_LENGTH_TURNS,
  UNNAMED_EVENT_SLOTS,
  WEATHER_EFFECTS,
  WEATHER_EFFECT_NAMES,
  WEATHER_RULES,
  activateWeatherEffect,
  advanceWeatherTurn,
  applyNightsongHeal,
  beginWeatherRound,
  chooseWeightedEffect,
  createSeededRng,
  enabledEffects,
  nightsongHeal,
  weatherEffect,
  weatherWeightsForMap,
} from "../shared/weather.js";
import { mobiles } from "../shared/data.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SPEC = join(ROOT, "docs", "thors-hammer-1to1", "spec.md");

// ---------------------------------------------------------------- 1. names + bits
test("seven named effects map to bits 13..19; four unnamed slots at 20..23; no original names", () => {
  assert.deepEqual([...WEATHER_EFFECT_NAMES], [
    "Beacon",
    "Cyclone",
    "Arc",
    "Gale",
    "Warden",
    "Nightsong",
    "Umbra",
  ]);
  assert.equal(WEATHER_EFFECTS.length, 7);
  assert.deepEqual(
    WEATHER_EFFECTS.map((e) => e.protocolBit),
    [13, 14, 15, 16, 17, 18, 19],
  );
  assert.deepEqual(
    WEATHER_EFFECTS.map((e) => e.mask),
    [1 << 13, 1 << 14, 1 << 15, 1 << 16, 1 << 17, 1 << 18, 1 << 19],
  );

  // Four unnamed slots present at bits 20..23 with no name attached.
  assert.equal(UNNAMED_EVENT_SLOTS.length, 4);
  assert.deepEqual(
    UNNAMED_EVENT_SLOTS.map((s) => s.protocolBit),
    [20, 21, 22, 23],
  );
  for (const slot of UNNAMED_EVENT_SLOTS) {
    assert.equal(slot.ourName, null);
  }

  // No original effect name appears anywhere in the export of named effects.
  const originalNames = [
    "armor",
    "force",
    "tornado",
    "lightning",
    "wind",
    "thor",
    "moon",
    "eclipse",
  ];
  const exported = JSON.stringify({
    WEATHER_EFFECTS,
    WEATHER_EFFECT_NAMES,
    UNNAMED_EVENT_SLOTS,
  }).toLowerCase();
  for (const original of originalNames) {
    const regex = new RegExp(`\\b${original}\\b`);
    assert.ok(
      !regex.test(exported),
      `original effect name "${original}" leaked into the weather export`,
    );
  }
});

// ---------------------------------------------------------------- 2. bitmask
test("the effect set is enabled by a bitmask", () => {
  for (const effect of WEATHER_EFFECTS) {
    const enabled = enabledEffects(effect.mask);
    assert.equal(enabled.length, 1, `mask 1<<${effect.protocolBit} should enable one effect`);
    assert.equal(enabled[0].id, effect.id);
    assert.equal(enabled[0].ourName, effect.ourName);
  }

  const several = enabledEffects((1 << 13) | (1 << 15) | (1 << 19));
  assert.deepEqual(several.map((e) => e.ourName), ["Beacon", "Arc", "Umbra"]);

  // No effect bits set: none enabled (including avatar bit 4 / unnamed slots).
  assert.deepEqual(enabledEffects(0), []);
  assert.deepEqual(enabledEffects(1 << 4), []);
  assert.deepEqual(enabledEffects(1 << 20), []);
  assert.deepEqual(enabledEffects((1 << 20) | (1 << 21)), []);
});

// ---------------------------------------------------------------- 3. Nightsong fact
test("Nightsong heals 8% of max HP (floor) and spec.md §8.3 marks the Moon row fact", () => {
  assert.equal(NIGHTSONG_HEAL_FRACTION, 0.08);
  for (const mobile of mobiles) {
    const expected = Math.floor(0.08 * mobile.hp);
    assert.equal(nightsongHeal(mobile.hp), expected, `typeId ${mobile.typeId} heal`);
    assert.ok(Number.isInteger(nightsongHeal(mobile.hp)));

    const target = { hp: mobile.hp - expected - 5, maxHp: mobile.hp };
    const before = target.hp;
    const applied = applyNightsongHeal(target);
    assert.equal(applied, expected);
    assert.equal(target.hp, before + expected);
    assert.ok(target.hp <= target.maxHp, "heal must never exceed max HP");
  }

  // Already-full target never exceeds maxHp.
  const full = { hp: 1000, maxHp: 1000 };
  assert.equal(applyNightsongHeal(full), 0);
  assert.equal(full.hp, 1000);

  // spec.md §8.3 Moon row is fact.
  const spec = readFileSync(SPEC, "utf8");
  const section = spec.split(/^### 8\.3 /m)[1].split(/^### /m)[0];
  const row = section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) => line.split("|").slice(1, -1).map((c) => c.trim()))
    .find((cells) => /Moon/i.test(cells[0]));
  assert.ok(row, "spec.md §8.3 has no Moon row");
  assert.equal(row[3], "fact");
});

// ---------------------------------------------------------------- 4. rounds + forecast
test("a weather round is 2 turns and the forecast has 4 entries with the active one first", () => {
  assert.equal(WEATHER_RULES.roundLengthTurns, 2);
  assert.equal(ROUND_LENGTH_TURNS, 2);
  assert.equal(WEATHER_RULES.forecastLength, 4);
  assert.equal(FORECAST_LENGTH, 4);

  const state = beginWeatherRound({
    mapId: "hollow",
    rng: createSeededRng(1234),
  });
  assert.equal(state.mapId, "hollow");
  assert.equal(state.roundLengthTurns, 2);
  assert.equal(state.forecast.length, 4);
  assert.equal(state.active, state.forecast[0]);
  assert.deepEqual([...state.upcoming], state.forecast.slice(1));
  assert.equal(state.upcoming.length, 3);
  for (const id of state.forecast) {
    assert.ok(
      WEATHER_EFFECT_NAMES.includes(weatherEffect(id).ourName),
      `forecast entry ${id} is not a named weather effect`,
    );
  }

  // A full round is 2 turns; advancing triggers a new round with a fresh
  // 4-entry forecast, active first.
  const rng = createSeededRng(99);
  const turn1 = advanceWeatherTurn(state, rng);
  assert.equal(turn1.turnInRound, 1);
  assert.equal(turn1.round, state.round);
  const nextRound = advanceWeatherTurn(turn1, rng);
  assert.equal(nextRound.round, state.round + 1);
  assert.equal(nextRound.turnInRound, 0);
  assert.equal(nextRound.forecast.length, 4);
  assert.equal(nextRound.active, nextRound.forecast[0]);
});

// ---------------------------------------------------------------- 4b. forecast is a promise
test("the forecast names the next effect before it arrives: forecast[1] becomes the next active", () => {
  const rng = createSeededRng(2026);
  const state = beginWeatherRound({ mapId: "hollow", rng, round: 1 });
  // The three announced entries stay at the head of the next forecast in
  // order, and one fresh entry is drawn to keep the length at 4.
  let current = state;
  for (let round = 0; round < 5; round += 1) {
    const forecast = current.forecast;
    assert.equal(forecast.length, FORECAST_LENGTH);
    const turn1 = advanceWeatherTurn(current, rng);
    assert.equal(turn1.active, current.active, "same active effect during the round");
    const next = advanceWeatherTurn(turn1, rng);
    assert.equal(next.active, forecast[1], "the forecast's second entry arrives next");
    assert.deepEqual(
      [...next.forecast.slice(0, 3)],
      [forecast[1], forecast[2], forecast[3]],
      "the announced entries stay at the head of the new forecast in order",
    );
    assert.equal(next.forecast.length, FORECAST_LENGTH, "one fresh entry appends");
    assert.equal(next.forecast[0], next.active);
    current = next;
  }
});

// ---------------------------------------------------------------- 5. per-map weights + wipe
test("weights are per map and activating a new effect wipes the previous one", () => {
  const a = weatherWeightsForMap("hollow");
  const b = weatherWeightsForMap("harbour-town");
  assert.deepEqual({ ...a }, { ...MAP_WEATHER_WEIGHTS.hollow });
  assert.notDeepEqual(a, b, "map B weights must differ from map A");
  assert.equal(Object.keys(a).length, 7);

  // Every map has frozen weights keyed by our ids.
  for (const mapId of Object.keys(MAP_WEATHER_WEIGHTS)) {
    const weights = weatherWeightsForMap(mapId);
    assert.ok(Object.isFrozen(weights));
    assert.deepEqual(Object.keys(weights).sort(), [...WEATHER_EFFECTS.map((e) => e.id)].sort());
  }

  let state = beginWeatherRound({ mapId: "hollow", rng: createSeededRng(7) });
  const previous = state.active;
  const next = previous === "umbra" ? "beacon" : "umbra";
  state = activateWeatherEffect(state, next);
  assert.equal(state.active, next);
  assert.deepEqual([...state.activeEffects], [next]);
  assert.equal(state.activeEffects.length, 1, "exactly one effect is active at a time");
  assert.ok(!state.activeEffects.includes(previous), "the previous effect is deactivated");
  assert.equal(state.forecast[0], next, "the new effect is first in the forecast");

  // Activating again keeps exactly one active and wipes the one before.
  const third = next === "arc" ? "gale" : "arc";
  state = activateWeatherEffect(state, third);
  assert.deepEqual([...state.activeEffects], [third]);
  assert.equal(state.activeEffects.length, 1);
  assert.ok(!state.activeEffects.includes(next));
});

// ---------------------------------------------------------------- 6. spec labels adaptation
test("spec.md §8.4's round, forecast, per-map weights and wipe rows are adaptations", () => {
  const spec = readFileSync(SPEC, "utf8");
  const section = spec.split(/^### 8\.4 /m)[1].split(/^### |^## /m)[0];
  assert.ok(section, "spec.md §8.4 not found");
  const rows = section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) => line.split("|").slice(1, -1).map((c) => c.trim()));

  const checks = [
    ["round length", /weather round is 2 total turns/i],
    ["forecast length", /forecast shows 4 entries/i],
    ["per-map weights", /weights are per map/i],
    ["new type wipes the others", /new type wipes the others/i],
  ];
  for (const [name, pattern] of checks) {
    const row = rows.find((cells) => pattern.test(cells[0]));
    assert.ok(row, `spec.md §8.4 has no ${name} row`);
    assert.equal(row[3], "adaptation", `spec.md §8.4 ${name} row must be adaptation`);
  }
});

// ---------------------------------------------------------------- 7. seeded PRNG passed in
test("randomisation is seeded and the PRNG is passed in, with no global clock/random", () => {
  const weights = weatherWeightsForMap("hollow");
  const a = chooseWeightedEffect(weights, createSeededRng(424242));
  const b = chooseWeightedEffect(weights, createSeededRng(424242));
  assert.equal(a, b, "same seed must produce the same effect choice");

  const roundA = beginWeatherRound({ mapId: "hollow", rng: createSeededRng(42) });
  const roundB = beginWeatherRound({ mapId: "hollow", rng: createSeededRng(42) });
  assert.deepEqual(roundA.forecast, roundB.forecast);

  // The rng is mandatory and passed in, not owned by the module.
  assert.throws(() => chooseWeightedEffect(weights), TypeError);
  assert.throws(() => beginWeatherRound({ mapId: "hollow" }), TypeError);
  assert.throws(() => advanceWeatherTurn(roundA), TypeError);

  const src = readFileSync(join(ROOT, "shared", "weather.js"), "utf8");
  assert.ok(!/Math\s*\.\s*random\s*\(/.test(src), "weather.js must not call Math.random()");
  assert.ok(!/Date\s*\.\s*now\s*\(/.test(src), "weather.js must not call Date.now()");
  assert.ok(!/\bMath\s*\.\s*random\b/.test(src), "weather.js must not reference Math.random");
  assert.ok(!/\bDate\s*\.\s*now\b/.test(src), "weather.js must not reference Date.now");
});
