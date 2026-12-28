// shared/protocol.js
//
// Owned by: B19 — the wire messages (ours, not the original's).
// B10 starts the file with the DATA part only: the typeId <-> PROTOCOL tank
// index mapping, which is a fact about the data files, and the join helpers.
// The message set belongs to B19.
//
// Everything keys on typeId. protocolTankIndex is the wire ordering and only
// the wire layer may use it; the data-file record index (typeId) is the join
// key everywhere else. See legal-stance.md §4 and the tank-index note in
// queue/b10-the-simulations-data-module.md.
//
// The simulation is DETERMINISTIC and RENDERER-AGNOSTIC: it must stay
// importable in plain node, with no DOM, no canvas and no network. It takes a
// seeded PRNG; it never reads a clock or a random source.
// See tests/README.md, 'The layout rule'.

import { mobiles } from "./data.js";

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
