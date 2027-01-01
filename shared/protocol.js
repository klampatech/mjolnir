// shared/protocol.js
//
// Owned by: B19 — the wire messages (ours, not the original's).
// B10 started the data part in this file (the typeId <-> PROTOCOL tank index
// mapping); this bead adds the message set. One place, one version.
//
// AUTHORITY: legal-stance.md §2 — "The wire protocol | **ours** — a new
// protocol, not the original's". The original's protocol is studied so we
// know what a protocol must carry; we copy none of its fields or identifiers.
//
// Server-authoritative by construction: the client sends INTENT (c2s), the
// server sends STATE (s2c). A client->server message cannot carry an
// authoritative field (HP, delay, turn order, damage) because no message
// definition has one. Item lock is a ROOM feature, not a weather event; the
// weather mask carries no item-lock bit.
//
// Encoding: JSON-compatible text over a WebSocket, with a version byte
// (`version`) and a type tag (`type`) on every message. A named ProtocolError
// is thrown for an unknown type, unsupported version, malformed/truncated
// payload or invalid field.
//
// The simulation is DETERMINISTIC and RENDERER-AGNOSTIC: it must stay
// importable in plain node, with no DOM, no canvas and no network. It takes a
// seeded PRNG; it never reads a clock or a random source.
// See tests/README.md, 'The layout rule'.

import { mobiles } from "./data.js";
import { UNNAMED_EVENT_SLOTS, WEATHER_EFFECTS } from "./weather.js";

// ── B10 data part: typeId <-> PROTOCOL tank index ───────────────────────

/** typeId (the data-file record index) -> PROTOCOL tank index. */
export const TYPE_ID_TO_PROTOCOL_INDEX = Object.freeze(
  Object.fromEntries(mobiles.map((m) => [m.typeId, m.protocolTankIndex])),
);

/** PROTOCOL tank index (the wire order) -> typeId. */
export const PROTOCOL_INDEX_TO_TYPE_ID = Object.freeze(
  Object.fromEntries(mobiles.map((m) => [m.protocolTankIndex, m.typeId])),
);

if (
  Object.keys(TYPE_ID_TO_PROTOCOL_INDEX).length !== mobiles.length ||
  Object.keys(PROTOCOL_INDEX_TO_TYPE_ID).length !== mobiles.length
) {
  throw new Error(
    "protocol: the typeId <-> PROTOCOL tank index mapping is not a bijection",
  );
}

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

/** Resolve a wire tank index to its data-file typeId. */
export function protocolIndexToTypeId(protocolIndex) {
  if (!Number.isInteger(protocolIndex) || !has(PROTOCOL_INDEX_TO_TYPE_ID, protocolIndex)) {
    throw new RangeError(
      `protocol: no mobile has PROTOCOL tank index ${JSON.stringify(protocolIndex)}`,
    );
  }
  return PROTOCOL_INDEX_TO_TYPE_ID[protocolIndex];
}

/** The wire tank index for a data-file typeId. */
export function typeIdToProtocolIndex(typeId) {
  if (!Number.isInteger(typeId) || !has(TYPE_ID_TO_PROTOCOL_INDEX, typeId)) {
    throw new RangeError(
      `protocol: no mobile has typeId ${JSON.stringify(typeId)}`,
    );
  }
  return TYPE_ID_TO_PROTOCOL_INDEX[typeId];
}

/** The frozen mobile row for a typeId (the join key). */
export function mobileByTypeId(typeId) {
  const mobile = mobiles.find((m) => m.typeId === typeId);
  if (!mobile) {
    throw new RangeError(`protocol: no mobile has typeId ${JSON.stringify(typeId)}`);
  }
  return mobile;
}

/** Resolve a wire tank index all the way to the frozen mobile row. */
export function mobileByProtocolIndex(protocolIndex) {
  return mobileByTypeId(protocolIndexToTypeId(protocolIndex));
}

// ── B19 wire protocol ───────────────────────────────────────────────────

/** The single protocol version byte. Every message carries it. */
export const PROTOCOL_VERSION = 1;

/** The named protocol error: unknown type, version, truncation or fields. */
export class ProtocolError extends Error {
  constructor(message, code = "PROTOCOL_ERROR") {
    super(message);
    this.name = "ProtocolError";
    this.code = code;
  }
}

// Our own weather mask (B17's vocabulary: our seven effect ids at the our
// protocol bits 13..19, and the four unnamed slots at 20..23). No item-lock
// bit exists — item lock is a room feature.
export const WEATHER_MASK = Object.freeze({
  bits: Object.freeze({
    ...Object.fromEntries(WEATHER_EFFECTS.map((e) => [e.id, e.mask])),
    ...Object.fromEntries(
      UNNAMED_EVENT_SLOTS.map((slot, index) => [
        `unnamed${index + 1}`,
        1 << slot.protocolBit,
      ]),
    ),
  }),
});

const FIELD_TYPES = new Set([
  "string",
  "string|null",
  "integer",
  "integer[]",
  "boolean",
  "object",
  "object[]",
  // B129: an optional field (the "?" suffix) may be omitted by the sender;
  // when present it must still satisfy its base type.
  "string?",
]);

function isOptionalFieldType(type) {
  return type.endsWith("?");
}

function fieldBaseType(type) {
  return isOptionalFieldType(type) ? type.slice(0, -1) : type;
}

function checkFieldType(name, type, value) {
  switch (type) {
    case "string":
      return typeof value === "string";
    case "string|null":
      return value === null || typeof value === "string";
    case "integer":
      return Number.isInteger(value);
    case "integer[]":
      return Array.isArray(value) && value.every((v) => Number.isInteger(v));
    case "boolean":
      return typeof value === "boolean";
    case "object":
      return value !== null && typeof value === "object" && !Array.isArray(value);
    case "object[]":
      return (
        Array.isArray(value) &&
        value.every((v) => v !== null && typeof v === "object" && !Array.isArray(v))
      );
    default:
      return false;
  }
}

// The whole message table: B19's ten required messages plus B71's turn:move
// and B86's room:stage (the pre-match stage choice: map + feature toggles).
const MESSAGE_DEFS = [
  Object.freeze({
    type: "room:join",
    group: "room",
    category: "roomJoin",
    direction: "c2s",
    fields: Object.freeze({ roomId: "string", displayName: "string" }),
  }),
  Object.freeze({
    type: "room:team",
    group: "room",
    category: "team",
    direction: "c2s",
    fields: Object.freeze({ team: "string" }),
  }),
  Object.freeze({
    type: "room:ready",
    group: "room",
    category: "ready",
    direction: "c2s",
    fields: Object.freeze({ ready: "boolean" }),
  }),
  Object.freeze({
    type: "room:itemLock",
    group: "room",
    category: "itemLock",
    direction: "c2s",
    fields: Object.freeze({ locked: "boolean" }),
  }),
  Object.freeze({
    type: "room:tankSelect",
    group: "room",
    category: "tankSelect",
    direction: "c2s",
    fields: Object.freeze({ typeId: "integer" }),
  }),
  Object.freeze({
    type: "room:stage",
    group: "room",
    category: "stage",
    direction: "both",
    fields: Object.freeze({ mapId: "string", toggles: "object" }),
  }),
  Object.freeze({
    type: "turn:order",
    group: "turn",
    category: "turnOrder",
    direction: "s2c",
    fields: Object.freeze({ order: "integer[]", activeSlot: "integer" }),
  }),
  Object.freeze({
    type: "turn:shot",
    group: "turn",
    category: "shotParams",
    direction: "c2s",
    fields: Object.freeze({
      typeId: "integer",
      shot: "string",
      angle: "integer",
      power: "integer",
      itemId: "string|null",
    }),
  }),
  Object.freeze({
    type: "turn:move",
    group: "turn",
    category: "move",
    direction: "c2s",
    fields: Object.freeze({ direction: "string" }),
  }),
  Object.freeze({
    type: "turn:state",
    group: "turn",
    category: "turnState",
    direction: "s2c",
    fields: Object.freeze({
      turn: "integer",
      activeSlot: "integer",
      order: "integer[]",
      players: "object[]",
      weatherMask: "integer",
      wind: "object",
      // B129: the recipient's OWN player id, addressed per client by the
      // server (never a broadcast guess and never a slot index). Optional:
      // the shared stateMessage() carries no recipient.
      you: "string?",
    }),
  }),
  Object.freeze({
    type: "battle:damage",
    group: "battle",
    category: "damageEvents",
    direction: "s2c",
    fields: Object.freeze({ events: "object[]" }),
  }),
  Object.freeze({
    type: "chat:message",
    group: "chat",
    category: "chat",
    direction: "both",
    fields: Object.freeze({ text: "string" }),
  }),
];

export const MESSAGE_LIST = Object.freeze(
  MESSAGE_DEFS.map((def) => {
    for (const [field, type] of Object.entries(def.fields)) {
      if (!FIELD_TYPES.has(type)) {
        throw new Error(`protocol: unknown field type ${type} on ${def.type}.${field}`);
      }
    }
    return Object.freeze({ ...def, version: PROTOCOL_VERSION });
  }),
);

export const MESSAGES = Object.freeze(
  Object.fromEntries(MESSAGE_LIST.map((def) => [def.type, def])),
);

export const MESSAGE_TYPES = Object.freeze(MESSAGE_LIST.map((def) => def.type));

export const PROTOCOL_GROUPS = Object.freeze(
  [...new Set(MESSAGE_LIST.map((def) => def.group))].sort(),
);

function validateObjectFields(def, payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new ProtocolError(
      `protocol: message ${def.type} payload must be an object`,
      "INVALID_PAYLOAD",
    );
  }
  for (const [field, type] of Object.entries(def.fields)) {
    if (!has(payload, field)) {
      if (isOptionalFieldType(type)) continue;
      throw new ProtocolError(
        `protocol: message ${def.type} is missing field ${field}`,
        "TRUNCATED_PAYLOAD",
      );
    }
    if (!checkFieldType(field, fieldBaseType(type), payload[field])) {
      throw new ProtocolError(
        `protocol: message ${def.type} field ${field} must be ${type}`,
        "INVALID_PAYLOAD",
      );
    }
  }
  return def.fields;
}

/**
 * Build a valid message object carrying the protocol version.
 * @param {string} type
 * @param {object} [payload]
 */
export function createMessage(type, payload = {}) {
  const def = MESSAGES[type];
  if (!def) {
    throw new ProtocolError(
      `protocol: unknown message type ${JSON.stringify(type)}`,
      "UNKNOWN_MESSAGE_TYPE",
    );
  }
  validateObjectFields(def, payload);
  return Object.freeze({
    version: PROTOCOL_VERSION,
    type,
    ...payload,
  });
}

/** Encode a message object to JSON-compatible text with the version byte. */
export function encodeMessage(message) {
  if (!message || typeof message !== "object" || Array.isArray(message)) {
    throw new ProtocolError("protocol: message must be an object", "INVALID_PAYLOAD");
  }
  if (message.version !== PROTOCOL_VERSION) {
    throw new ProtocolError(
      `protocol: unsupported version ${JSON.stringify(message.version)} (expected ${PROTOCOL_VERSION})`,
      "UNSUPPORTED_VERSION",
    );
  }
  const def = MESSAGES[message.type];
  if (!def) {
    throw new ProtocolError(
      `protocol: unknown message type ${JSON.stringify(message.type)}`,
      "UNKNOWN_MESSAGE_TYPE",
    );
  }
  const payload = {};
  for (const field of Object.keys(def.fields)) {
    if (!has(message, field)) {
      if (isOptionalFieldType(def.fields[field])) continue;
      throw new ProtocolError(
        `protocol: message ${def.type} is missing field ${field}`,
        "TRUNCATED_PAYLOAD",
      );
    }
    payload[field] = message[field];
  }
  validateObjectFields(def, payload);
  return JSON.stringify({
    version: PROTOCOL_VERSION,
    type: def.type,
    ...payload,
  });
}

/** Decode JSON text into a validated, versioned message object. */
export function decodeMessage(text) {
  if (typeof text !== "string" || text.length === 0) {
    throw new ProtocolError(
      "protocol: message frame must be a non-empty string",
      "TRUNCATED_PAYLOAD",
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new ProtocolError(
      `protocol: truncated or malformed frame: ${err.message}`,
      "TRUNCATED_PAYLOAD",
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ProtocolError("protocol: frame must be an object", "INVALID_PAYLOAD");
  }
  if (parsed.version !== PROTOCOL_VERSION) {
    throw new ProtocolError(
      `protocol: unsupported version ${JSON.stringify(parsed.version)} (expected ${PROTOCOL_VERSION})`,
      "UNSUPPORTED_VERSION",
    );
  }
  const def = MESSAGES[parsed.type];
  if (!def) {
    throw new ProtocolError(
      `protocol: unknown message type ${JSON.stringify(parsed.type)}`,
      "UNKNOWN_MESSAGE_TYPE",
    );
  }
  const payload = {};
  for (const field of Object.keys(def.fields)) {
    if (!has(parsed, field)) {
      if (isOptionalFieldType(def.fields[field])) continue;
      throw new ProtocolError(
        `protocol: message ${def.type} is missing field ${field}`,
        "TRUNCATED_PAYLOAD",
      );
    }
    payload[field] = parsed[field];
  }
  validateObjectFields(def, payload);
  return Object.freeze({
    version: PROTOCOL_VERSION,
    type: def.type,
    ...payload,
  });
}

// ── B91: the shot outcome's flight path ─────────────────────────────────
//
// The server resolves the whole flight in one tick, so the shot outcome
// (the `shot` event inside battle:damage's open events array) carries the
// positions it actually stepped the projectile through under `path`: the
// launch point first, every 0.05 s tick's position after it, and the landing
// or exit point last. The client draws the arc and animates the shell from
// this path; it never invents a flight.

/** The field a shot outcome carries its server-stepped flight path under. */
export const SHOT_PATH_FIELD = "path";

/** True when `value` is a valid flight path: an array of at least two
 * finite `{ x, y }` positions. */
export function isFlightPath(value) {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    value.every(
      (point) =>
        point !== null &&
        typeof point === "object" &&
        !Array.isArray(point) &&
        typeof point.x === "number" &&
        Number.isFinite(point.x) &&
        typeof point.y === "number" &&
        Number.isFinite(point.y),
    )
  );
}

/** Validate a shot outcome's flight path; throws a named ProtocolError. */
export function validateFlightPath(value) {
  if (!isFlightPath(value)) {
    throw new ProtocolError(
      `protocol: a shot's ${SHOT_PATH_FIELD} must be an array of at least two finite {x,y} positions`,
      "INVALID_PAYLOAD",
    );
  }
  return value;
}

/** The single exported protocol namespace: version, table, encode/decode. */
export const PROTOCOL = Object.freeze({
  version: PROTOCOL_VERSION,
  messages: MESSAGES,
  messageList: MESSAGE_LIST,
  groups: PROTOCOL_GROUPS,
  weatherMask: WEATHER_MASK,
  shotPath: Object.freeze({
    field: SHOT_PATH_FIELD,
    is: isFlightPath,
    validate: validateFlightPath,
  }),
  encode: encodeMessage,
  decode: decodeMessage,
  createMessage,
  ProtocolError,
});
