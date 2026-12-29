// shared/data.js
//
// Owned by: B10 — the simulation's data module.
//
// The tables are NEVER copied into code: the source of truth is
// docs/thors-hammer-1to1/tables/{mobiles,items,weather}.json, and
// shared/generated/tables.js is those tables compiled into plain ES
// module syntax by tools/emit-client-tables.mjs.
//
// WHY A GENERATED MODULE AND NOT A FILE READ: this module is in the
// CLIENT's import graph (shared/protocol.js imports it), and it used to
// read the tables with node:fs at import time. A browser cannot read a
// file, so the whole page died with "Access to script at 'node:fs' ...
// blocked by CORS policy". The node-side disk read lives in
// server/tables-from-disk.js, which runs the SAME buildTables() below, so
// the two paths can never disagree about a number.
//
// The simulation is DETERMINISTIC and RENDERER-AGNOSTIC: it must stay
// importable in plain node, with no DOM, no canvas and no network. It takes
// a seeded PRNG; it never reads a clock or a random source.
// See tests/README.md, 'The layout rule'.

import { mobilesDoc, itemsDoc, weatherDoc } from "./generated/tables.js";

const SHOTS = Object.freeze(["S1", "S2", "SS"]);

const ALLOWED_PROVENANCE = new Set([
  "fact",
  "adaptation",
  "oracle-measured",
  "rewrite",
  "period/modern",
]);

// legal-stance.md §4.1 — the rename map for the 16 mobiles. Keyed on typeId,
// which is the join key; originalName is kept only as a guard against drift.
// Display uses ourName. The tables themselves deliberately ship ourName: null.
export const MOBILE_RENAMES = Object.freeze({
  0: Object.freeze({ originalName: "Armor", ourName: "Bastion" }),
  1: Object.freeze({ originalName: "Mage", ourName: "Sable" }),
  2: Object.freeze({ originalName: "Nak", ourName: "Antipode" }),
  3: Object.freeze({ originalName: "Trico", ourName: "Thicket" }),
  4: Object.freeze({ originalName: "Bigfoot", ourName: "Cairn" }),
  5: Object.freeze({ originalName: "Boomer", ourName: "Sweep" }),
  6: Object.freeze({ originalName: "Raon", ourName: "Marshal" }),
  7: Object.freeze({ originalName: "Lightning", ourName: "Zephyr" }),
  8: Object.freeze({ originalName: "JD", ourName: "Lance" }),
  9: Object.freeze({ originalName: "ASate", ourName: "Vesper" }),
  10: Object.freeze({ originalName: "Ice", ourName: "Hoarfrost" }),
  11: Object.freeze({ originalName: "Turtle", ourName: "Carapace" }),
  12: Object.freeze({ originalName: "Grub", ourName: "Maw" }),
  13: Object.freeze({ originalName: "Dragon", ourName: "Wyrm" }),
  14: Object.freeze({ originalName: "Knight", ourName: "Vanguard" }),
  15: Object.freeze({ originalName: "Aduka", ourName: "Backdraft" }),
});

// legal-stance.md §4.2 — the rename map for the 12 items. The stable key is
// the data file's recordIndex (which skips 3); originalName is a guard only.
export const ITEM_RENAMES = Object.freeze({
  0: Object.freeze({ originalName: "Dual", ourName: "Volley" }),
  1: Object.freeze({ originalName: "Teleport", ourName: "Displace" }),
  2: Object.freeze({ originalName: "Dual+", ourName: "Salvo" }),
  4: Object.freeze({ originalName: "Blood", ourName: "Toll" }),
  5: Object.freeze({ originalName: "Energy up 1", ourName: "Windfall" }),
  6: Object.freeze({ originalName: "Energy up 2", ourName: "Surge" }),
  7: Object.freeze({ originalName: "Team Teleport", ourName: "Relay" }),
  8: Object.freeze({ originalName: "Change Wind", ourName: "Veer" }),
  9: Object.freeze({ originalName: "Power up", ourName: "Empower" }),
  10: Object.freeze({ originalName: "Thunder", ourName: "Sparkfall" }),
  11: Object.freeze({ originalName: "Bunge shot", ourName: "Undertow" }),
  12: Object.freeze({ originalName: "1", ourName: "Cipher" }),
});

function fail(context, rule, detail) {
  throw new Error(`${context}: rule "${rule}" violated — ${detail}`);
}

function assertInteger(value, context, rule, field) {
  if (!Number.isInteger(value)) {
    fail(context, rule, `${field} is not an integer (got ${JSON.stringify(value)})`);
  }
}

function assertRange(value, lo, hi, context, rule, field) {
  assertInteger(value, context, rule, field);
  if (value < lo || value > hi) {
    fail(context, rule, `${field}=${value} is outside ${lo}..${hi}`);
  }
}

function validateBand(band, context, rule, field, maxDegree = 180) {
  if (!band || typeof band !== "object") {
    fail(context, rule, `${field} is missing`);
  }
  assertRange(band.min, 0, maxDegree, context, rule, `${field}.min`);
  assertRange(band.max, 0, maxDegree, context, rule, `${field}.max`);
  if (band.min > band.max) {
    fail(context, rule, `${field}.min=${band.min} is greater than max=${band.max}`);
  }
}

function validateMobiles(doc) {
  if (!doc || typeof doc !== "object" || !Array.isArray(doc.mobiles)) {
    fail("mobiles", "the table has a mobiles array", "expected { mobiles: [...] }");
  }
  const rows = doc.mobiles;
  if (rows.length !== 16) {
    fail("mobiles", "exactly 16 mobiles", `got ${rows.length}`);
  }

  const typeIds = new Set();
  const originalNames = new Set();
  const protocolIndices = new Set();
  let slowCount = 0;
  let rearCount = 0;

  for (const row of rows) {
    if (!row || typeof row !== "object") {
      fail("mobiles", "every row is an object", "encountered a non-object row");
    }
    const id = row.typeId;
    if (!Number.isInteger(id) || id < 0 || id > 15) {
      fail(
        `mobiles typeId ${JSON.stringify(id)}`,
        "typeId is an integer 0..15",
        `got ${JSON.stringify(id)}`,
      );
    }
    const ctx = `mobiles typeId ${id}`;
    if (typeIds.has(id)) {
      fail(ctx, "typeIds are unique", `duplicate typeId ${id}`);
    }
    typeIds.add(id);

    if (typeof row.originalName !== "string" || row.originalName.length === 0) {
      fail(ctx, "originalName is a non-empty string", `got ${JSON.stringify(row.originalName)}`);
    }
    if (originalNames.has(row.originalName)) {
      fail(ctx, "originalNames are unique", `duplicate originalName ${row.originalName}`);
    }
    originalNames.add(row.originalName);

    if (row.ourName !== null) {
      fail(
        ctx,
        "the table's ourName stays null; display names come from legal-stance §4",
        `got ${JSON.stringify(row.ourName)}`,
      );
    }

    if (!Number.isInteger(row.protocolTankIndex) || row.protocolTankIndex < 0 || row.protocolTankIndex > 15) {
      fail(
        ctx,
        "protocolTankIndex is an integer 0..15",
        `got ${JSON.stringify(row.protocolTankIndex)}`,
      );
    }
    if (protocolIndices.has(row.protocolTankIndex)) {
      fail(ctx, "protocolTankIndex values are unique", `duplicate protocolTankIndex ${row.protocolTankIndex}`);
    }
    protocolIndices.add(row.protocolTankIndex);

    assertRange(row.hp, 700, 1200, ctx, "hp is in the original's range 700..1200", "hp");
    assertInteger(row.shield, ctx, "shield is a non-negative integer", "shield");
    if (row.shield < 0) {
      fail(ctx, "shield is a non-negative integer", `shield=${row.shield}`);
    }
    assertInteger(row.shieldRegen, ctx, "shieldRegen is a non-negative integer", "shieldRegen");
    if (row.shieldRegen < 0) {
      fail(ctx, "shieldRegen is a non-negative integer", `shieldRegen=${row.shieldRegen}`);
    }
    assertRange(row.baseDelay, 480, 550, ctx, "baseDelay is in the original's range 480..550", "baseDelay");

    if (row.perSecond !== 10 && row.perSecond !== 12) {
      fail(ctx, "perSecond is 10 or 12", `got ${JSON.stringify(row.perSecond)}`);
    }
    if (row.perSecond === 12) slowCount += 1;

    if (!row.shotCost || typeof row.shotCost !== "object") {
      fail(ctx, "shotCost carries S1, S2 and SS", "shotCost is missing");
    }
    for (const shot of SHOTS) {
      if (!Number.isInteger(row.shotCost[shot])) {
        fail(ctx, "shotCost carries integer S1, S2 and SS", `shotCost.${shot}=${JSON.stringify(row.shotCost[shot])}`);
      }
    }
    // Ordering is checked BEFORE the individual ranges, so a cost below its
    // predecessor names the S1 < S2 < SS rule rather than a range bound.
    if (!(row.shotCost.S1 < row.shotCost.S2)) {
      fail(
        ctx,
        "shotCost S1 < S2 < SS",
        `S1=${row.shotCost.S1}, S2=${row.shotCost.S2}`,
      );
    }
    if (!(row.shotCost.S2 < row.shotCost.SS)) {
      fail(
        ctx,
        "shotCost S1 < S2 < SS",
        `S2=${row.shotCost.S2}, SS=${row.shotCost.SS}`,
      );
    }
    if (row.shotCost.S1 !== 250) {
      fail(ctx, "S1 shot cost is a flat 250", `S1=${row.shotCost.S1}`);
    }
    if (row.shotCost.S2 < 300 || row.shotCost.S2 > 440) {
      fail(ctx, "S2 shot cost is in the original's range 300..440", `S2=${row.shotCost.S2}`);
    }
    if (row.shotCost.SS < 800 || row.shotCost.SS > 840) {
      fail(ctx, "SS shot cost is in the original's range 800..840", `SS=${row.shotCost.SS}`);
    }

    if (!row.aim || typeof row.aim !== "object") {
      fail(ctx, "aim carries S1, S2 and SS", "aim is missing");
    }
    if (!row.trueAngle || typeof row.trueAngle !== "object") {
      fail(ctx, "trueAngle carries S1, S2 and SS", "trueAngle is missing");
    }
    for (const shot of SHOTS) {
      validateBand(row.aim[shot], ctx, "aim bands are ordered and within 0..180", `aim.${shot}`);
      validateBand(row.trueAngle[shot], ctx, "true-angle bands are ordered and within 0..180", `trueAngle.${shot}`);
      const a = row.aim[shot];
      const t = row.trueAngle[shot];
      if (t.min < a.min || t.max > a.max) {
        fail(
          ctx,
          "trueAngle lies inside its aim band",
          `${shot}: true ${t.min}-${t.max} escapes aim ${a.min}-${a.max}`,
        );
      }
    }

    assertRange(row.forceMax, 35, 50, ctx, "forceMax is in the original's range 35..50", "forceMax");
    assertRange(row.gravity, 90, 98, ctx, "gravity is in the original's range 90..98", "gravity");

    if (typeof row.rearFacing !== "boolean") {
      fail(ctx, "rearFacing is a boolean", `got ${JSON.stringify(row.rearFacing)}`);
    }
    if (row.rearFacing) {
      rearCount += 1;
      for (const shot of SHOTS) {
        if (row.aim[shot].min !== 130 || row.aim[shot].max !== 170) {
          fail(
            ctx,
            "a rear-facing mobile carries the 130..170 aim band",
            `${shot}: aim ${row.aim[shot].min}-${row.aim[shot].max}`,
          );
        }
      }
    } else {
      for (const shot of SHOTS) {
        if (row.aim[shot].min === 130 && row.aim[shot].max === 170) {
          fail(
            ctx,
            "a non-rear-facing mobile does not carry the rear-facing band",
            `${shot}: aim 130-170`,
          );
        }
      }
    }

    if (!row.presets || typeof row.presets !== "object") {
      fail(ctx, "presets carry S1, S2 and SS", "presets is missing");
    }
    for (const shot of SHOTS) {
      const expected = row.baseDelay + row.shotCost[shot];
      if (row.presets[shot] !== expected) {
        fail(
          ctx,
          "presets equal baseDelay + shotCost",
          `${shot}: preset ${row.presets[shot]} != ${row.baseDelay}+${row.shotCost[shot]}`,
        );
      }
    }
  }

  if (slowCount !== 1) {
    fail("mobiles", "exactly one mobile has perSecond 12", `found ${slowCount}`);
  }
  if (rearCount !== 2) {
    fail("mobiles", "exactly two mobiles are rear-facing", `found ${rearCount}`);
  }
}

function validateItems(doc) {
  if (!doc || typeof doc !== "object" || !Array.isArray(doc.items)) {
    fail("items", "the table has an items array", "expected { items: [...] }");
  }
  const rows = doc.items;
  if (rows.length !== 12) {
    fail("items", "exactly 12 populated item rows", `got ${rows.length}`);
  }

  const recordIndices = new Set();
  const originalNames = new Set();

  for (const row of rows) {
    if (!row || typeof row !== "object") {
      fail("items", "every row is an object", "encountered a non-object row");
    }
    const id = row.recordIndex;
    if (!Number.isInteger(id) || id < 0 || id > 99) {
      fail(
        `items recordIndex ${JSON.stringify(id)}`,
        "recordIndex is an integer 0..99",
        `got ${JSON.stringify(id)}`,
      );
    }
    const ctx = `items recordIndex ${id}`;
    if (recordIndices.has(id)) {
      fail(ctx, "recordIndex values are unique", `duplicate recordIndex ${id}`);
    }
    recordIndices.add(id);

    if (typeof row.originalName !== "string" || row.originalName.length === 0) {
      fail(ctx, "originalName is a non-empty string", `got ${JSON.stringify(row.originalName)}`);
    }
    if (originalNames.has(row.originalName)) {
      fail(ctx, "originalNames are unique", `duplicate originalName ${row.originalName}`);
    }
    originalNames.add(row.originalName);

    if (row.ourName !== null) {
      fail(
        ctx,
        "the table's ourName stays null; display names come from legal-stance §4",
        `got ${JSON.stringify(row.ourName)}`,
      );
    }

    assertInteger(row.delay, ctx, "delay is a non-negative integer", "delay");
    if (row.delay < 0) {
      fail(ctx, "delay is a non-negative integer", `delay=${row.delay}`);
    }
    assertInteger(row.iconId, ctx, "iconId is a non-negative integer", "iconId");
    if (row.iconId < 0) {
      fail(ctx, "iconId is a non-negative integer", `iconId=${row.iconId}`);
    }
    if (typeof row.effect !== "string" || row.effect.length <= 3) {
      fail(ctx, "effect is a non-empty description", `got ${JSON.stringify(row.effect)}`);
    }
    if (typeof row.provenance !== "string" || row.provenance.length === 0) {
      fail(ctx, "provenance is recorded on every row", `got ${JSON.stringify(row.provenance)}`);
    }
  }
}

function requireProvenance(section, context) {
  if (!section || typeof section !== "object") {
    fail(context, "section exists", "missing");
  }
  const p = section.provenance;
  if (!ALLOWED_PROVENANCE.has(p)) {
    fail(
      context,
      "every section carries a known provenance class",
      `got ${JSON.stringify(p)}`,
    );
  }
}

function validateWeather(doc) {
  if (!doc || typeof doc !== "object") {
    fail("weather", "the table is an object", "expected a weather document");
  }

  for (const section of [
    "stageHazards",
    "clientHazardRenderTypes",
    "serverProtocolEffects",
    "wind",
    "weatherEvents",
    "classicEventNames",
    "ballistics",
  ]) {
    requireProvenance(doc[section], `weather.${section}`);
  }

  // Stage hazards: three types, eight spawn slots each.
  const hazardTypes = doc.stageHazards.hazardTypes;
  if (!Array.isArray(hazardTypes) || hazardTypes.length !== 3) {
    fail(
      "weather.stageHazards",
      "three stage hazard types",
      `got ${Array.isArray(hazardTypes) ? hazardTypes.length : JSON.stringify(hazardTypes)}`,
    );
  }
  for (const h of hazardTypes) {
    if (typeof h.id !== "string" || h.id.length === 0) {
      fail("weather.stageHazards", "every hazard type has an id", `got ${JSON.stringify(h.id)}`);
    }
    if (h.spawnSlots !== 8) {
      fail(`weather.stageHazards.hazardTypes[${h.id}]`, "each hazard type has 8 spawn slots", `got ${h.spawnSlots}`);
    }
  }

  const toggles = doc.stageHazards.featureToggles;
  if (!Array.isArray(toggles) || toggles.length !== 8) {
    fail(
      "weather.stageHazards",
      "eight stage feature toggles",
      `got ${Array.isArray(toggles) ? toggles.length : JSON.stringify(toggles)}`,
    );
  }
  const toggleIds = new Set();
  for (const t of toggles) {
    if (typeof t.id !== "string" || t.id.length === 0) {
      fail("weather.stageHazards.featureToggles", "every toggle has an id", `got ${JSON.stringify(t.id)}`);
    }
    if (toggleIds.has(t.id)) {
      fail(`weather.stageHazards.featureToggles[${t.id}]`, "feature toggle ids are unique", "duplicate id");
    }
    toggleIds.add(t.id);
  }

  // Client hazard render types: unique, ascending layer keys.
  const renderTypes = doc.clientHazardRenderTypes.types;
  if (!Array.isArray(renderTypes) || renderTypes.length === 0) {
    fail("weather.clientHazardRenderTypes", "render types are a non-empty array", "got none");
  }
  const layerKeys = new Set();
  let previousKey = -Infinity;
  for (const t of renderTypes) {
    if (!Number.isInteger(t.layerKey)) {
      fail(
        `weather.clientHazardRenderTypes.types[${JSON.stringify(t.id)}]`,
        "layerKey is an integer",
        `got ${JSON.stringify(t.layerKey)}`,
      );
    }
    if (layerKeys.has(t.layerKey)) {
      fail(
        `weather.clientHazardRenderTypes.types[${t.id}]`,
        "layer keys are unique",
        `duplicate layerKey ${t.layerKey}`,
      );
    }
    if (t.layerKey < previousKey) {
      fail(
        `weather.clientHazardRenderTypes.types[${t.id}]`,
        "layer keys are in ascending order",
        `${t.layerKey} follows ${previousKey}`,
      );
    }
    layerKeys.add(t.layerKey);
    previousKey = t.layerKey;
  }

  // Wind.
  const wind = doc.wind;
  for (const field of ["initialForce", "eventForceRange", "wireForceRange"]) {
    const r = wind[field];
    if (!r || typeof r !== "object") {
      fail("weather.wind", "wind force ranges exist", `missing ${field}`);
    }
    if (!Number.isFinite(r.min) || !Number.isFinite(r.max) || r.min > r.max) {
      fail("weather.wind", "wind force ranges are ordered", `${field}: ${JSON.stringify(r)}`);
    }
  }
  if (wind.initialForce.max > wind.eventForceRange.max) {
    fail(
      "weather.wind",
      "the initial force range sits inside the event force range",
      `initial max ${wind.initialForce.max} > event max ${wind.eventForceRange.max}`,
    );
  }
  if (wind.eventForceRange.max > wind.wireForceRange.max) {
    fail(
      "weather.wind",
      "the event force range sits inside the wire force range",
      `event max ${wind.eventForceRange.max} > wire max ${wind.wireForceRange.max}`,
    );
  }
  const cycle = wind.perTurnOscillation?.cycle;
  if (!Array.isArray(cycle) || cycle.length !== 8) {
    fail(
      "weather.wind.perTurnOscillation",
      "the oscillation cycle has 8 steps",
      `got ${Array.isArray(cycle) ? cycle.length : JSON.stringify(cycle)}`,
    );
  }
  for (const step of cycle) {
    if (step !== -1 && step !== 0 && step !== 1) {
      fail("weather.wind.perTurnOscillation", "oscillation steps are -1, 0 or +1", `got ${JSON.stringify(step)}`);
    }
  }
  const dist = wind.perTurnDisturbance;
  if (!dist || typeof dist !== "object") {
    fail("weather.wind", "the per-turn disturbance exists", "missing perTurnDisturbance");
  }
  if (!(dist.skipChance >= 0 && dist.skipChance <= 1)) {
    fail("weather.wind.perTurnDisturbance", "skipChance is in 0..1", `got ${JSON.stringify(dist.skipChance)}`);
  }
  for (const field of ["forceDelta", "angleDeltaDegrees"]) {
    const r = dist[field];
    if (!r || typeof r !== "object" || !Number.isFinite(r.min) || !Number.isFinite(r.max) || r.min > r.max) {
      fail("weather.wind.perTurnDisturbance", "disturbance ranges are ordered", `${field}: ${JSON.stringify(r)}`);
    }
  }

  // Weather events.
  const eventTypes = doc.weatherEvents.types;
  if (!Array.isArray(eventTypes) || eventTypes.length === 0) {
    fail("weather.weatherEvents", "event types are a non-empty array", "got none");
  }
  const eventIds = new Set();
  for (const t of eventTypes) {
    if (typeof t.id !== "string" || t.id.length === 0) {
      fail("weather.weatherEvents.types", "every event type has an id", `got ${JSON.stringify(t.id)}`);
    }
    if (eventIds.has(t.id)) {
      fail(`weather.weatherEvents.types[${t.id}]`, "event type ids are unique", "duplicate id");
    }
    eventIds.add(t.id);
    if (typeof t.label !== "string" || t.label.length <= 2) {
      fail(`weather.weatherEvents.types[${t.id}]`, "every event type has a label", `got ${JSON.stringify(t.label)}`);
    }
    if (typeof t.randomizable !== "boolean") {
      fail(`weather.weatherEvents.types[${t.id}]`, "randomizable is a boolean", `got ${JSON.stringify(t.randomizable)}`);
    }
  }
  for (const t of eventTypes) {
    if (t.randomizable && !eventIds.has(t.id)) {
      fail(`weather.weatherEvents.types[${t.id}]`, "a randomizable event type exists", "unknown id");
    }
  }
  const randomType = eventTypes.find((t) => t.id === "random");
  if (randomType && randomType.randomizable) {
    fail("weather.weatherEvents.types[random]", "the random event is not itself randomizable", "randomizable=true");
  }
  const numbers = doc.weatherEvents.numbers;
  if (!numbers || typeof numbers !== "object") {
    fail("weather.weatherEvents", "weather numbers exist", "missing numbers");
  }
  for (const [key, group] of Object.entries(numbers)) {
    if (!group || !ALLOWED_PROVENANCE.has(group.provenance)) {
      fail(
        `weather.weatherEvents.numbers[${key}]`,
        "every weather number group carries a provenance class",
        `got ${JSON.stringify(group?.provenance)}`,
      );
    }
  }

  // Ballistics constants.
  const b = doc.ballistics;
  if (b.stepSeconds !== 0.05) {
    fail("weather.ballistics", "the simulation step is 0.05 s (20 Hz)", `got ${JSON.stringify(b.stepSeconds)}`);
  }
  if (b.ticksPerSecond !== 20) {
    fail("weather.ballistics", "the simulation ticks at 20 Hz", `got ${JSON.stringify(b.ticksPerSecond)}`);
  }
  if (b.fixedPointFractionalBits !== 8) {
    fail("weather.ballistics", "fixed point uses 8 fractional bits", `got ${JSON.stringify(b.fixedPointFractionalBits)}`);
  }
  if (b.sineLutEntries !== 360) {
    fail("weather.ballistics", "the sine LUT has 360 entries", `got ${JSON.stringify(b.sineLutEntries)}`);
  }
  if (typeof b.power !== "string" || !b.power.includes("10 * forceMax")) {
    fail("weather.ballistics", "the power scale is 10 * forceMax", `got ${JSON.stringify(b.power)}`);
  }
}

function renameRows(mobilesDoc, itemsDoc) {
  for (const row of mobilesDoc.mobiles) {
    const rename = MOBILE_RENAMES[row.typeId];
    if (!rename) {
      fail(
        `mobiles typeId ${row.typeId}`,
        "legal-stance §4.1 supplies a display name for every typeId",
        "no rename entry",
      );
    }
    if (rename.originalName !== row.originalName) {
      fail(
        `mobiles typeId ${row.typeId}`,
        "the legal-stance rename map matches the table's originalName",
        `table ${JSON.stringify(row.originalName)} != map ${JSON.stringify(rename.originalName)}`,
      );
    }
    row.ourName = rename.ourName;
  }

  for (const row of itemsDoc.items) {
    const rename = ITEM_RENAMES[row.recordIndex];
    if (!rename) {
      fail(
        `items recordIndex ${row.recordIndex}`,
        "legal-stance §4.2 supplies a display name for every recordIndex",
        "no rename entry",
      );
    }
    if (rename.originalName !== row.originalName) {
      fail(
        `items recordIndex ${row.recordIndex}`,
        "the legal-stance rename map matches the table's originalName",
        `table ${JSON.stringify(row.originalName)} != map ${JSON.stringify(rename.originalName)}`,
      );
    }
    row.ourName = rename.ourName;
  }
}

function checkDisplayNames(mobiles, items) {
  const originalNames = new Set([
    ...mobiles.map((m) => m.originalName),
    ...items.map((i) => i.originalName),
  ]);
  const seen = new Set();
  for (const row of [...mobiles, ...items]) {
    if (typeof row.ourName !== "string" || row.ourName.length === 0) {
      fail("rename", "every row has a non-empty ourName", `got ${JSON.stringify(row.ourName)}`);
    }
    if (originalNames.has(row.ourName)) {
      fail(
        "rename",
        "no ourName equals any originalName",
        `${JSON.stringify(row.ourName)} is still an original name`,
      );
    }
    if (seen.has(row.ourName)) {
      fail("rename", "ourNames are unique", `duplicate ${JSON.stringify(row.ourName)}`);
    }
    seen.add(row.ourName);
  }
}

function deepFreeze(value) {
  if (value === null || typeof value !== "object") return value;
  for (const key of Object.keys(value)) {
    deepFreeze(value[key]);
  }
  return Object.freeze(value);
}

function buildData(mobilesDoc, itemsDoc, weatherDoc) {
  validateMobiles(mobilesDoc);
  validateItems(itemsDoc);
  validateWeather(weatherDoc);

  renameRows(mobilesDoc, itemsDoc);
  checkDisplayNames(mobilesDoc.mobiles, itemsDoc.items);

  return deepFreeze({
    mobiles: mobilesDoc.mobiles,
    items: itemsDoc.items,
    weather: weatherDoc,
  });
}

/**
 * Validate, rename and freeze three table documents.
 *
 * This is the ONE place a table becomes the simulation's data. Both the
 * browser-safe path (the generated module, below) and the node-side disk
 * read (server/tables-from-disk.js) go through it, so the two cannot
 * disagree about a number.
 */
export function buildTables(mobilesDoc, itemsDoc, weatherDoc) {
  // The rename step fills in a display name on every row, so it works on
  // COPIES: a module's exported bindings are not ours to mutate, and a
  // mutated export makes the generated module drift from the JSON table it
  // was compiled from.
  return buildData(
    { ...mobilesDoc, mobiles: mobilesDoc.mobiles.map((row) => ({ ...row })) },
    { ...itemsDoc, items: itemsDoc.items.map((row) => ({ ...row })) },
    weatherDoc,
  );
}

/** The tables, validated, renamed and frozen. */
export const data = buildTables(mobilesDoc, itemsDoc, weatherDoc);
export const { mobiles, items, weather } = data;
export default data;
