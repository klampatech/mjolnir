// tests/protocol.test.mjs
//
// B19 — the wire protocol.
//
// Asserts one versioned protocol namespace, the ten required messages,
// server-authoritative directions and fields, round-trip encoding/decoding
// with loud named errors, item lock as a room feature with no weather bit,
// and the protocol being ours with no original identifiers.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  MESSAGE_LIST,
  MESSAGE_TYPES,
  MESSAGES,
  PROTOCOL,
  PROTOCOL_VERSION,
  ProtocolError,
  WEATHER_MASK,
  createMessage,
  decodeMessage,
  encodeMessage,
} from "../shared/protocol.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

// ---------------------------------------------------------------- 1. one versioned place
test("the protocol is defined in one place with a single version byte on every message", () => {
  assert.equal(PROTOCOL_VERSION, 1);
  assert.equal(PROTOCOL.version, PROTOCOL_VERSION);
  assert.ok(Object.isFrozen(PROTOCOL));
  assert.ok(Object.isFrozen(PROTOCOL.messages));

  // Whole table reachable from the single exported namespace.
  assert.equal(Object.keys(PROTOCOL.messages).length, 12);
  assert.equal(PROTOCOL.messageList.length, 12);
  assert.equal(MESSAGE_LIST.length, 12);
  for (const type of MESSAGE_TYPES) {
    assert.ok(PROTOCOL.messages[type], `PROTOCOL.messages missing ${type}`);
    assert.equal(PROTOCOL.messages[type], MESSAGES[type]);
    assert.equal(PROTOCOL.messages[type].version, PROTOCOL_VERSION);
  }

  // Every created/decoded message carries the version.
  for (const def of MESSAGE_LIST) {
    assert.equal(def.version, PROTOCOL_VERSION);
  }
  const msg = createMessage("room:ready", { ready: true });
  assert.equal(msg.version, PROTOCOL_VERSION);
  const encoded = encodeMessage(msg);
  assert.equal(JSON.parse(encoded).version, PROTOCOL_VERSION);
  assert.equal(decodeMessage(encoded).version, PROTOCOL_VERSION);

  // No second file defines a message/version table.
  const defFiles = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(m?js)$/.test(entry)) {
        const src = readFileSync(full, "utf8");
        if (/export\s+const\s+PROTOCOL_VERSION\b/.test(src)) {
          defFiles.push(full.slice(ROOT.length + 1));
        }
      }
    }
  };
  for (const dir of ["shared", "server", "client"]) walk(join(ROOT, dir));
  assert.deepEqual(defFiles, ["shared/protocol.js"]);
});

// ---------------------------------------------------------------- 2. message set
test("the message table covers the required grounds plus B71 movement and B86 stage", () => {
  assert.equal(MESSAGE_TYPES.length, 12);
  const categories = MESSAGE_LIST.map((def) => def.category);
  const required = [
    "roomJoin",
    "team",
    "ready",
    "itemLock",
    "tankSelect",
    "stage",
    "turnOrder",
    "shotParams",
    "move",
    "turnState",
    "damageEvents",
    "chat",
  ];
  assert.equal(new Set(categories).size, 12);
  assert.deepEqual([...categories].sort(), [...required].sort());
  assert.equal(new Set(MESSAGE_TYPES).size, 12);
});

// ---------------------------------------------------------------- 3. server-authoritative
test("it is server-authoritative by construction: directions and fields", () => {
  for (const def of MESSAGE_LIST) {
    assert.ok(
      ["c2s", "s2c", "both"].includes(def.direction),
      `${def.type} has no valid direction`,
    );
  }
  const byCategory = Object.fromEntries(
    MESSAGE_LIST.map((def) => [def.category, def]),
  );
  assert.equal(byCategory.turnOrder.direction, "s2c");
  assert.equal(byCategory.turnState.direction, "s2c");
  assert.equal(byCategory.damageEvents.direction, "s2c");
  assert.equal(byCategory.shotParams.direction, "c2s");
  assert.equal(byCategory.team.direction, "c2s");
  assert.equal(byCategory.ready.direction, "c2s");

  // No client->server message carries an authoritative field.
  const authoritative = /^(hp|health|shield|delay|turnOrder|order|damage|damageEvents)$/i;
  for (const def of MESSAGE_LIST) {
    if (def.direction === "s2c") continue;
    for (const field of Object.keys(def.fields)) {
      assert.ok(
        !authoritative.test(field),
        `client->server message ${def.type} carries authoritative field ${field}`,
      );
    }
  }
});

// ---------------------------------------------------------------- 4. round-trip + errors
test("every message type round-trips; unknown type and truncated payload throw named errors", () => {
  const fixtures = [
    ["room:join", { roomId: "r-1", displayName: "Tester" }],
    ["room:team", { team: "cinder" }],
    ["room:ready", { ready: true }],
    ["room:itemLock", { locked: true }],
    ["room:tankSelect", { typeId: 2 }],
    ["room:stage", { mapId: "hollow", toggles: { wind: true, return: true } }],
    ["turn:order", { order: [2, 0, 1], activeSlot: 2 }],
    [
      "turn:shot",
      { typeId: 0, shot: "S1", angle: 30, power: 200, itemId: null },
    ],
    ["turn:move", { direction: "right" }],
    [
      "turn:state",
      {
        turn: 4,
        activeSlot: 2,
        order: [2, 0, 1],
        players: [{ slot: 2, hp: 900, delay: 800 }],
        weatherMask: 1 << 13,
        wind: { force: 9, angle: 180 },
      },
    ],
    ["battle:damage", { events: [{ slot: 0, damage: 50 }] }],
    ["chat:message", { text: "hello" }],
  ];
  assert.equal(fixtures.length, MESSAGE_TYPES.length);

  for (const [type, payload] of fixtures) {
    const message = createMessage(type, payload);
    assert.equal(message.version, PROTOCOL_VERSION);
    const encoded = encodeMessage(message);
    assert.equal(typeof encoded, "string");
    const decoded = decodeMessage(encoded);
    assert.deepEqual(decoded, message, `${type} did not round-trip`);
    // decodeMessage/encodeMessage directly too
    assert.deepEqual(decodeMessage(encodeMessage(message)), message);
  }

  // An unknown message type throws a named error with a code.
  assert.throws(
    () => decodeMessage(JSON.stringify({ version: PROTOCOL_VERSION, type: "no:such" })),
    (err) => {
      assert.ok(err instanceof ProtocolError);
      assert.equal(err.name, "ProtocolError");
      assert.equal(err.code, "UNKNOWN_MESSAGE_TYPE");
      assert.match(err.message, /unknown message type/i);
      return true;
    },
  );

  // A truncated payload throws.
  const valid = encodeMessage(createMessage("room:join", { roomId: "r-1", displayName: "T" }));
  assert.throws(
    () => decodeMessage(valid.slice(0, valid.length - 6)),
    (err) => {
      assert.ok(err instanceof ProtocolError);
      assert.equal(err.name, "ProtocolError");
      assert.equal(err.code, "TRUNCATED_PAYLOAD");
      return true;
    },
  );
  // A structurally truncated payload (missing required field) throws too.
  assert.throws(
    () => decodeMessage(JSON.stringify({ version: PROTOCOL_VERSION, type: "room:join", roomId: "r-1" })),
    (err) => {
      assert.ok(err instanceof ProtocolError);
      assert.equal(err.code, "TRUNCATED_PAYLOAD");
      return true;
    },
  );
  // A wrong version throws a named error.
  assert.throws(
    () => decodeMessage(JSON.stringify({ ...createMessage("room:ready", { ready: true }), version: 99 })),
    ProtocolError,
  );
});

// ---------------------------------------------------------------- 5. item lock is room
test("item lock is a room feature and not a weather event; no weather mask item-lock bit", () => {
  const itemLock = MESSAGE_LIST.find((def) => def.category === "itemLock");
  assert.ok(itemLock, "no item-lock message");
  assert.equal(itemLock.group, "room");
  assert.equal(itemLock.type, "room:itemLock");
  assert.ok(Object.keys(itemLock.fields).includes("locked"));

  // No message in a weather group carries an item-lock flag; the weather mask
  // in the protocol table/namespace has no item-lock bit.
  for (const def of MESSAGE_LIST) {
    assert.ok(!/weather/i.test(def.group));
    for (const field of Object.keys(def.fields)) {
      assert.ok(!/item.?lock/i.test(field), `${def.type} carries ${field}`);
    }
  }
  assert.ok(!Object.prototype.hasOwnProperty.call(WEATHER_MASK.bits, "itemLock"));
  for (const [name, bit] of Object.entries(WEATHER_MASK.bits)) {
    assert.ok(!/item.?lock/i.test(name), `weather mask has ${name}`);
    assert.equal(typeof bit, "number");
  }
  assert.equal(PROTOCOL.weatherMask, WEATHER_MASK);
});

// ---------------------------------------------------------------- 6. ours, no original ids
test("the protocol is ours: header names legal-stance §2 and exports no original identifiers", () => {
  const src = readFileSync(join(ROOT, "shared", "protocol.js"), "utf8");
  assert.match(src, /legal-stance\.md\s*§2/);

  const originalIds = [
    "login_packet",
    "FunctionRestrict",
    "AVATAR_ENABLED",
    "EFFECT_FORCE",
    "EFFECT_TORNADO",
    "EFFECT_LIGHTNING",
    "EFFECT_WIND",
    "EFFECT_THOR",
    "EFFECT_MOON",
    "EFFECT_ECLIPSE",
    "EVENT1_ENABLE",
    "EVENT2_ENABLE",
    "EVENT3_ENABLE",
    "EVENT4_ENABLE",
  ];
  const exportedNamesAndFields = [];
  for (const def of MESSAGE_LIST) {
    exportedNamesAndFields.push(def.type);
    for (const field of Object.keys(def.fields)) {
      exportedNamesAndFields.push(field);
    }
  }
  for (const id of originalIds) {
    assert.ok(
      !exportedNamesAndFields.includes(id),
      `exported message/field reuses original identifier ${id}`,
    );
    assert.ok(!MESSAGE_TYPES.includes(id));
  }
  // Also no exported message name/field string contains an original id.
  const joined = exportedNamesAndFields.join(" ");
  for (const id of originalIds) {
    assert.ok(!joined.includes(id), `exported name/field contains ${id}`);
  }
});
