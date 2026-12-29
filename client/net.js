// client/net.js
//
// Owned by: B23 — the WebSocket network layer.
//
// Opens a WebSocket to the server's endpoint, sends the room-join message
// built from shared/protocol.js on open, and rejects with a named
// NetworkError when the connection fails or the server rejects the join.
// The layer only sends intent and delivers decoded server state; it never
// decides game state.
//
// Importing this module performs no network call and starts no timer.

import {
  ProtocolError,
  createMessage,
  decodeMessage,
  encodeMessage,
} from "../shared/protocol.js";

/** Named network/join error. */
export class NetworkError extends Error {
  constructor(message, code = "NETWORK_ERROR") {
    super(message);
    this.name = "NetworkError";
    this.code = code;
  }
}

/** Build the default WebSocket endpoint for a location-like object.
 * A `?ws=` query parameter names an explicit game-server endpoint (used when
 * the page is served by the static server and the match by the game server). */
export function websocketUrl(location = globalThis.location, path = "/ws") {
  if (location?.search) {
    const params = new URLSearchParams(location.search);
    const override = params.get("ws");
    if (override) return override;
  }
  const protocol = location?.protocol === "https:" ? "wss:" : "ws:";
  const host = location?.host ?? "localhost";
  return `${protocol}//${host}${path}`;
}

export class NetClient {
  constructor({
    url,
    WebSocketImpl = globalThis.WebSocket,
    roomId,
    displayName,
    onState = null,
    onError = null,
    onDisconnect = null,
  } = {}) {
    this.url = url;
    this.WebSocketImpl = WebSocketImpl;
    this.roomId = roomId;
    this.displayName = displayName;
    this.onState = onState;
    this.onError = onError;
    this.onDisconnect = onDisconnect;
    this.ws = null;
    this.joinMessage = null;
    this.joined = false;
    this.disconnected = false;
    this.closing = false;
    this.lastError = null;
    this.lastState = null;
  }

  /**
   * Open the socket and send the room-join message on open. Resolves with the
   * first valid server state message (acceptance); rejects with NetworkError
   * on connection failure or on server rejection/close before acceptance.
   */
  connect() {
    return new Promise((resolve, reject) => {
      this.joined = false;
      this.disconnected = false;
      this.closing = false;
      this.lastError = null;
      if (typeof this.WebSocketImpl !== "function") {
        reject(new NetworkError("WebSocket is not available", "CONNECTION_FAILED"));
        return;
      }

      let settled = false;
      const fail = (message, code) => {
        if (settled) return;
        settled = true;
        const err = new NetworkError(message, code);
        if (typeof this.onError === "function") this.onError(err);
        reject(err);
      };

      let ws;
      try {
        ws = new this.WebSocketImpl(this.url);
      } catch (err) {
        fail(`could not open WebSocket: ${err?.message ?? err}`, "CONNECTION_FAILED");
        return;
      }
      this.ws = ws;

      ws.onopen = () => {
        try {
          this.joinMessage = createMessage("room:join", {
            roomId: this.roomId,
            displayName: this.displayName,
          });
          ws.send(encodeMessage(this.joinMessage));
        } catch (err) {
          fail(`could not send room join: ${err?.message ?? err}`, "JOIN_FAILED");
        }
      };

      ws.onerror = (event) => {
        const detail = event?.message ? `: ${event.message}` : "";
        fail(`WebSocket connection failed${detail}`, "CONNECTION_FAILED");
      };

      ws.onclose = (event) => {
        const reason = event?.reason ? `: ${event.reason}` : "";
        if (!settled) {
          const code = this.joinMessage ? "JOIN_REJECTED" : "CONNECTION_CLOSED";
          fail(`WebSocket closed before join was accepted${reason}`, code);
          return;
        }
        // B53: a socket that closes AFTER the join is never silent. Once the
        // server is gone the session is over — the client signals the loss
        // (onDisconnect) instead of freezing on stale server state.
        if (this.disconnected) return;
        const wasJoined = this.joined;
        this.joined = false;
        this.disconnected = true;
        this.ws = null;
        if (!wasJoined || this.closing) return;
        const err = new NetworkError(
          `connection to the server was lost${reason}`,
          "CONNECTION_LOST",
        );
        this.lastError = err;
        if (typeof this.onDisconnect === "function") this.onDisconnect(err);
      };

      ws.onmessage = (event) => {
        let message;
        try {
          message = decodeMessage(
            typeof event?.data === "string" ? event.data : String(event?.data ?? ""),
          );
        } catch (err) {
          const detail = err instanceof ProtocolError ? err.message : String(err);
          fail(`invalid server frame: ${detail}`, "PROTOCOL_ERROR");
          return;
        }
        if (message.type === "room:join" || message.type === "room:team" ||
            message.type === "room:ready" || message.type === "room:itemLock" ||
            message.type === "room:tankSelect" || message.type === "turn:shot" ||
            message.type === "turn:move") {
          // A server must not send a client intent back as state.
          fail(`server sent client-only message ${message.type}`, "PROTOCOL_ERROR");
          return;
        }
        this.lastState = message;
        if (!settled) {
          settled = true;
          this.joined = true;
          resolve(message);
        }
        if (typeof this.onState === "function") this.onState(message);
      };
    });
  }

  /** Send an intent (a valid client->server message) without mutating state. */
  sendIntent(message) {
    if (!this.ws || !this.joined || typeof this.ws.send !== "function") {
      throw new NetworkError("not connected", "NOT_CONNECTED");
    }
    this.ws.send(encodeMessage(message));
    return message;
  }

  close() {
    this.closing = true;
    if (this.ws && typeof this.ws.close === "function") this.ws.close();
  }
}

export default NetClient;
