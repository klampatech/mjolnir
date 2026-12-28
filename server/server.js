// server/server.js
//
// Owned by: B20 — the authoritative game server.
//
// The transport-facing half of the room: decode an inbound protocol frame,
// enforce the server-authoritative direction split (client only sends c2s
// intents), and route the intent to the Room. The server owns the turn
// counter: a client-supplied counter in an inbound frame is stripped by the
// decoder and ignored here; only advanceTurn() (server state) changes it.

import { MESSAGES, ProtocolError, decodeMessage, encodeMessage } from "../shared/protocol.js";
import { Room } from "./room.js";
import { MATCH_TURN_LIMIT } from "../shared/turn.js";

export class GameServer {
  constructor({ room = null } = {}) {
    this.room = room ?? new Room({ turnLimit: MATCH_TURN_LIMIT });
    this.clients = new Map();
    this.outbox = [];
  }

  _normalizeFrame(frame) {
    if (typeof frame === "string") return decodeMessage(frame);
    // Re-encode then decode: validation plus stripping any extra fields (such
    // as a client-supplied turn counter) the client tried to smuggle in.
    return decodeMessage(encodeMessage(frame));
  }

  /**
   * Handle one inbound client frame. The client sends intent only; anything
   * server-to-client is rejected, and extra fields (turn, hp, delay, damage,
   * order) are never read.
   */
  receive(clientId, frame) {
    const message = this._normalizeFrame(frame);
    const def = MESSAGES[message.type];
    if (def.direction === "s2c") {
      throw new ProtocolError(
        `server: ${message.type} is server-to-client only`,
        "INVALID_DIRECTION",
      );
    }

    switch (message.type) {
      case "room:join": {
        const player = this.room.join({
          id: clientId,
          displayName: message.displayName,
        });
        this.clients.set(clientId, player.slot);
        return { type: "room:join", player: { ...player } };
      }
      case "room:team": {
        const player = this.room.changeTeam(clientId, message.team);
        return { type: "room:team", player: { ...player } };
      }
      case "room:ready": {
        const ready = this.room.setReady(clientId, message.ready);
        return { type: "room:ready", ready };
      }
      case "room:itemLock": {
        const locked = this.room.setItemLock(message.locked);
        return { type: "room:itemLock", locked };
      }
      case "room:tankSelect": {
        const player = this.room.selectTank(clientId, message.typeId);
        return { type: "room:tankSelect", player: { ...player } };
      }
      case "turn:shot": {
        // An intent only: the delay term is the table's item delay (B11/B18);
        // U3/U5 stay open. A client-supplied turn counter is not read.
        this.room.lastShotIntent = {
          clientId,
          typeId: message.typeId,
          shot: message.shot,
          angle: message.angle,
          power: message.power,
          itemId: message.itemId,
        };
        return { type: "turn:shot", accepted: true };
      }
      case "chat:message": {
        return { type: "chat:message", text: message.text };
      }
      default:
        throw new ProtocolError(
          `server: ${message.type} is not a client intent`,
          "INVALID_DIRECTION",
        );
    }
  }

  handleInbound(clientId, frame) {
    return this.receive(clientId, frame);
  }

  /** Server-owned turn counter advance. No inbound message can call this. */
  advanceTurn() {
    return this.room.advanceTurn();
  }

  /** One server tick (room's per-tick re-sort + turn-window warning). */
  tick() {
    return this.room.tick();
  }

  snapshot() {
    return this.room.snapshot();
  }
}

export default GameServer;
