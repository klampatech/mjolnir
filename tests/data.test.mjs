// tests/data.test.mjs
//
// B10 — the simulation's data module.
//
// Asserts the runtime surface of shared/data.js and the data part of
// shared/protocol.js: the loader reads the generated tables from disk,
// validates every row, fills ourName from the legal stance, exposes the data
// frozen, and follows a regenerated table with no change to shared/.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  items,
  mobiles,
  weather,
} from "../shared/data.js";
// loadTables reads the JSON tables straight from disk, so it lives on the
// node side of the line: shared/data.js is in the CLIENT's import graph
// and must carry no node built-in.
import { loadTables } from "../server/tables-from-disk.js";
import {
  PROTOCOL_INDEX_TO_TYPE_ID,
  TYPE_ID_TO_PROTOCOL_INDEX,
  mobileByProtocolIndex,
  mobileByTypeId,
  protocolIndexToTypeId,
  typeIdToProtocolIndex,
} from "../shared/protocol.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const TABLES = join(ROOT, "docs", "thors-hammer-1to1", "tables");
const LEGAL_STANCE = join(ROOT, "docs", "thors-hammer-1to1", "legal-stance.md");

const diskMobiles = JSON.parse(readFileSync(join(TABLES, "mobiles.json"), "utf8"));
const diskItems = JSON.parse(readFileSync(join(TABLES, "items.json"), "utf8"));
const diskWeather = JSON.parse(readFileSync(join(TABLES, "weather.json"), "utf8"));

/** Parse the authoritative rename tables out of legal-stance.md §4.1/§4.2. */
function readLegalRenames() {
  const text = readFileSync(LEGAL_STANCE, "utf8");
  const section = (heading) =>
    text.split(new RegExp(`^### ${heading} `, "m"))[1].split(/^### /m)[0];

  const mobileRows = new Map();
  for (const line of section("4\\.1").split("\n")) {
    const m = /^\|\s*(\d+)\s*\|\s*([^|]+?)\s*\|\s*\*\*(.+?)\*\*\s*\|/.exec(line);
    if (m) mobileRows.set(Number(m[1]), m[3].trim());
  }

  const itemRows = new Map();
  for (const line of section("4\\.2").split("\n")) {
    const m = /^\|\s*(\d+)\s*\|\s*([^|]+?)\s*\|\s*\*\*(.+?)\*\*\s*\|/.exec(line);
    if (m) {
      const original = m[2].trim().replace(/^`|`$/g, "");
      itemRows.set(original, m[3].trim());
    }
  }

  return { mobileRows, itemRows };
}

/** Build a temporary table dir from the real tables, with mobiles mutated. */
function makeFixture(mutateMobiles) {
  const dir = mkdtempSync(join(tmpdir(), "mjolnir-b10-"));
  const doc = JSON.parse(JSON.stringify(diskMobiles));
  mutateMobiles(doc);
  writeFileSync(join(dir, "mobiles.json"), JSON.stringify(doc, null, 2));
  copyFileSync(join(TABLES, "items.json"), join(dir, "items.json"));
  copyFileSync(join(TABLES, "weather.json"), join(dir, "weather.json"));
  return dir;
}

// ---------------------------------------------------------------- 1. runtime + frozen
test("the loader reads all three tables from disk and exposes them frozen", () => {
  assert.equal(mobiles.length, 16);
  assert.equal(items.length, 12);

  assert.ok(Object.isFrozen(mobiles), "mobiles export is not frozen");
  assert.ok(Object.isFrozen(items), "items export is not frozen");
  assert.ok(Object.isFrozen(weather), "weather export is not frozen");

  for (const row of mobiles) {
    assert.ok(Object.isFrozen(row), `mobile typeId ${row.typeId} row is not frozen`);
    assert.ok(Object.isFrozen(row.aim), `mobile typeId ${row.typeId} aim is not frozen`);
    assert.ok(Object.isFrozen(row.aim.S1), `mobile typeId ${row.typeId} aim.S1 is not frozen`);
    assert.ok(Object.isFrozen(row.shotCost), `mobile typeId ${row.typeId} shotCost is not frozen`);
  }
  for (const row of items) {
    assert.ok(Object.isFrozen(row), `item recordIndex ${row.recordIndex} row is not frozen`);
  }
  assert.ok(Object.isFrozen(weather.wind), "weather.wind is not frozen");
  assert.ok(Object.isFrozen(weather.wind.initialForce), "weather wind range is not frozen");
  assert.ok(Object.isFrozen(weather.weatherEvents.types[0]), "weather event row is not frozen");

  // Strict mode: assignment to a frozen property or a frozen array throws.
  assert.throws(() => { mobiles[0].hp = 1; }, TypeError);
  assert.throws(() => { mobiles[0].aim.S1.min = 0; }, TypeError);
  assert.throws(() => { mobiles.push({}); }, TypeError);
  assert.throws(() => { items[0].delay = 999; }, TypeError);
  assert.throws(() => { weather.wind.initialForce.max = 99; }, TypeError);
  assert.throws(() => { weather.weatherEvents.types[0].label = "x"; }, TypeError);

  // The exported rows mirror the JSON on disk; the only addition is ourName,
  // filled from legal-stance.md §4 (never by editing the tables).
  const { mobileRows, itemRows } = readLegalRenames();
  const expectedMobiles = diskMobiles.mobiles.map((row) => ({
    ...row,
    ourName: mobileRows.get(row.typeId),
  }));
  const expectedItems = diskItems.items.map((row) => ({
    ...row,
    ourName: itemRows.get(row.originalName),
  }));
  assert.deepEqual(mobiles, expectedMobiles);
  assert.deepEqual(items, expectedItems);
  assert.deepEqual(weather, diskWeather);

  // The on-disk tables themselves were not edited: their ourName stays null.
  for (const row of diskMobiles.mobiles) {
    assert.equal(row.ourName, null, `mobiles.json typeId ${row.typeId} ourName was edited`);
  }
  for (const row of diskItems.items) {
    assert.equal(row.ourName, null, `items.json recordIndex ${row.recordIndex} ourName was edited`);
  }
});

// ---------------------------------------------------------------- 2. names
test("display uses ourName from the legal stance; originalName is only a join key", () => {
  const { mobileRows, itemRows } = readLegalRenames();

  assert.equal(mobileRows.size, 16, "legal-stance §4.1 should name 16 mobiles");
  assert.deepEqual(
    mobileRows.get(0),
    "Bastion",
    "legal-stance §4.1 typeId 0 should be Bastion",
  );
  assert.deepEqual(
    mobileRows.get(15),
    "Backdraft",
    "legal-stance §4.1 typeId 15 should be Backdraft",
  );

  // Every mobile carries the ourName named in legal-stance §4.1, and the
  // full list is Bastion ... Backdraft in typeId order.
  const expectedNames = [];
  for (let typeId = 0; typeId < 16; typeId += 1) {
    const name = mobileRows.get(typeId);
    expectedNames.push(name);
    const mobile = mobiles.find((m) => m.typeId === typeId);
    assert.ok(mobile, `no mobile with typeId ${typeId}`);
    assert.equal(mobile.ourName, name, `typeId ${typeId} display name mismatch`);
    assert.equal(typeof mobile.originalName, "string");
    assert.ok(mobile.originalName.length > 0);
  }
  assert.deepEqual(mobiles.map((m) => m.ourName), expectedNames);
  assert.equal(expectedNames[0], "Bastion");
  assert.equal(expectedNames[expectedNames.length - 1], "Backdraft");

  // The item names come from §4.2 as well.
  for (const item of items) {
    assert.equal(
      item.ourName,
      itemRows.get(item.originalName),
      `item ${item.originalName} display name mismatch`,
    );
  }

  // No ourName equals any originalName in either table.
  const originalNames = new Set([
    ...diskMobiles.mobiles.map((m) => m.originalName),
    ...diskItems.items.map((i) => i.originalName),
  ]);
  for (const row of [...mobiles, ...items]) {
    assert.ok(
      !originalNames.has(row.ourName),
      `ourName ${JSON.stringify(row.ourName)} equals an originalName`,
    );
  }

  // ourName is filled from the legal stance, not read from the table:
  // every raw row on disk carries null.
  for (const row of diskMobiles.mobiles) assert.equal(row.ourName, null);
  for (const row of diskItems.items) assert.equal(row.ourName, null);
});

// ---------------------------------------------------------------- 3. protocol join
test("typeId is the join key and the PROTOCOL tank index differs for 13, 14 and 15", () => {
  // The trap: typeId 13 -> PROTOCOL index 14 (Wyrm), 14 -> 15 (Vanguard),
  // 15 -> 13 (Backdraft).
  assert.equal(typeIdToProtocolIndex(13), 14);
  assert.equal(typeIdToProtocolIndex(14), 15);
  assert.equal(typeIdToProtocolIndex(15), 13);
  assert.equal(protocolIndexToTypeId(14), 13);
  assert.equal(protocolIndexToTypeId(15), 14);
  assert.equal(protocolIndexToTypeId(13), 15);

  assert.equal(mobileByTypeId(13).ourName, "Wyrm");
  assert.equal(mobileByTypeId(14).ourName, "Vanguard");
  assert.equal(mobileByTypeId(15).ourName, "Backdraft");

  // The other 13 rows have protocol index === typeId.
  for (const mobile of mobiles) {
    if (mobile.typeId <= 12) {
      assert.equal(
        mobile.protocolTankIndex,
        mobile.typeId,
        `typeId ${mobile.typeId} (${mobile.ourName}) protocol index should equal typeId`,
      );
      assert.equal(typeIdToProtocolIndex(mobile.typeId), mobile.typeId);
      assert.equal(protocolIndexToTypeId(mobile.typeId), mobile.typeId);
    }
  }

  // An explicit lookup by PROTOCOL index 13 resolves to typeId 15 (Backdraft),
  // not typeId 13 (Wyrm).
  assert.equal(protocolIndexToTypeId(13), 15);
  assert.equal(PROTOCOL_INDEX_TO_TYPE_ID[13], 15);
  assert.equal(mobileByProtocolIndex(13).typeId, 15);
  assert.equal(mobileByProtocolIndex(13).ourName, "Backdraft");
  assert.equal(TYPE_ID_TO_PROTOCOL_INDEX[15], 13);

  // The mapping is a bijection in both directions for all 16 rows.
  assert.equal(Object.keys(TYPE_ID_TO_PROTOCOL_INDEX).length, 16);
  assert.equal(Object.keys(PROTOCOL_INDEX_TO_TYPE_ID).length, 16);
  for (const mobile of mobiles) {
    assert.equal(
      protocolIndexToTypeId(typeIdToProtocolIndex(mobile.typeId)),
      mobile.typeId,
      `round-trip failed for typeId ${mobile.typeId}`,
    );
  }
});

// ---------------------------------------------------------------- 4. validation
test("the loader validates every row and refuses a bad table with the rule and typeId", () => {
  // Feed a mutated table: typeId 3's S2 cost below its S1 cost (250).
  const dir = makeFixture((doc) => {
    const row = doc.mobiles.find((m) => m.typeId === 3);
    assert.ok(row, "fixture should contain typeId 3");
    row.shotCost.S2 = 200;
  });
  try {
    assert.throws(
      () => loadTables(dir),
      (err) => {
        assert.ok(err instanceof Error, "expected an Error");
        assert.match(err.message, /typeId 3/, "error must name the offending typeId 3");
        assert.match(
          err.message,
          /shotCost S1 < S2 < SS/,
          "error must name the violated rule",
        );
        assert.match(err.message, /rule/, "error must say it is a rule violation");
        return true;
      },
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- 5. no copy in shared
test("the simulation reads its numbers from the tables and holds no copy", () => {
  const canonicalGravity = mobiles[0].gravity;
  assert.equal(canonicalGravity, diskMobiles.mobiles[0].gravity);
  assert.equal(canonicalGravity, 98);

  // A fixture table with one changed gravity (still within the 90..98 range)
  // changes the exported value with no edit to shared/.
  const dir = makeFixture((doc) => {
    doc.mobiles[0].gravity = 91;
  });
  try {
    const fixture = loadTables(dir);
    assert.equal(fixture.mobiles[0].gravity, 91);
    assert.notEqual(fixture.mobiles[0].gravity, canonicalGravity);
    assert.ok(Object.isFrozen(fixture.mobiles));
    assert.ok(Object.isFrozen(fixture.mobiles[0]));
    // The canonical export was loaded from the real table and is untouched.
    assert.equal(mobiles[0].gravity, 98);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- 6. determinism
test("shared/data.js and shared/protocol.js are deterministic (no clock, no random)", () => {
  for (const name of ["data.js", "protocol.js"]) {
    const src = readFileSync(join(ROOT, "shared", name), "utf8");
    assert.ok(
      !/Date\s*\.\s*now\s*\(/.test(src),
      `shared/${name} must not call Date.now()`,
    );
    assert.ok(
      !/Math\s*\.\s*random\s*\(/.test(src),
      `shared/${name} must not call Math.random()`,
    );
    assert.ok(
      !/\bDate\s*\.\s*now\b/.test(src),
      `shared/${name} must not reference Date.now`,
    );
    assert.ok(
      !/\bMath\s*\.\s*random\b/.test(src),
      `shared/${name} must not reference Math.random`,
    );
  }
});
