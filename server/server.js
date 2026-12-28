// server/server.js
//
// Owned by: B20 — the authoritative game server.
//
// The transport-facing half of the room: decode an inbound protocol frame,
// enforce the server-authoritative direction split (client only sends c2s
// intents), and route the intent to the Room. The server owns the turn
// counter: a client-supplied counter in an inbound frame is stripped by the
// decoder and ignored here; only advanceTurn() (server state) changes it.

import { createServer as createHttpServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { MESSAGES, ProtocolError, decodeMessage, encodeMessage } from "../shared/protocol.js";
import { Room } from "./room.js";
import { MATCH_TURN_LIMIT } from "../shared/turn.js";
import { defaultDbPath } from "./db.js";

// ─────────────────────────────────────────────────────────────────────────
// B28 — the bind/config surface (host, port, env reads, /health).
// Additive: GameServer above is B20's and is untouched. One codebase, two
// environments, one config difference: the tailnet DEV host binds to
// loopback and is never exposed by the reverse proxy; the PUBLIC host
// binds per its environment file and is served by deploy/nginx.conf,
// which terminates TLS on 443 and forwards the WebSocket upgrade headers
// (B19's wire protocol rides the same socket). Secrets come from the
// environment file the unit reads or the process environment — never from
// a tracked file. See docs/OPERATIONS.md.
// ─────────────────────────────────────────────────────────────────────────

/** Documented defaults — with no configuration the server binds loopback. */
export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_PORT = 8788;

const CLIENT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "client");

const CONTENT_TYPES = Object.freeze({
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
});

/**
 * The server's dependencies. A dep whose check() throws or returns falsy
 * makes /health report "degraded" — it never crashes the process. The
 * accounts DB is the one real dependency: a missing file is a fresh
 * install (healthy); a corrupt one is degraded.
 */
function defaultDeps(env) {
  return [
    {
      name: "accounts-db",
      check: () => {
        const path = defaultDbPath(env);
        if (!existsSync(path)) return true; // fresh install — nothing to read yet
        JSON.parse(readFileSync(path, "utf8")); // corrupt file → throws → degraded
        return true;
      },
    },
  ];
}

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(text),
    "cache-control": "no-store",
  });
  res.end(text);
}

function serveStatic(req, res) {
  const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const full = resolve(CLIENT_DIR, rel);
  // Path-traversal guard: everything served must live under client/.
  if (full !== CLIENT_DIR && !full.startsWith(CLIENT_DIR + sep)) {
    json(res, 403, { status: "error", error: "forbidden" });
    return;
  }
  if (!existsSync(full)) {
    json(res, 404, { status: "error", error: "not found" });
    return;
  }
  const ext = full.slice(full.lastIndexOf("."));
  res.writeHead(200, { "content-type": CONTENT_TYPES[ext] || "application/octet-stream" });
  res.end(readFileSync(full));
}

/**
 * Build the host server. Host/port come from the options, then the
 * environment (MJOLNIR_HOST / MJOLNIR_PORT), then the documented defaults.
 * Dependencies can be injected for tests; the default set is the accounts
 * DB probe. Returns the http.Server (not yet listening).
 */
export function createHostServer(options = {}) {
  const env = options.env || process.env;
  const host = options.host ?? env.MJOLNIR_HOST ?? DEFAULT_HOST;
  const port = options.port ?? Number(env.MJOLNIR_PORT ?? DEFAULT_PORT);
  const deps = options.deps ?? defaultDeps(env);
  const startedAt = Date.now();

  const server = createHttpServer((req, res) => {
    const path = (req.url || "/").split("?")[0];
    if (req.method === "GET" && path === "/health") {
      const failed = [];
      for (const dep of deps) {
        try {
          if (!dep.check()) failed.push(dep.name);
        } catch {
          failed.push(dep.name); // a throwing dependency degrades; it never crashes
        }
      }
      const body = {
        status: failed.length === 0 ? "ok" : "degraded",
        uptimeMs: Date.now() - startedAt,
        ...(failed.length ? { failed } : {}),
      };
      json(res, failed.length === 0 ? 200 : 503, body);
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      json(res, 405, { status: "error", error: "method not allowed" });
      return;
    }
    serveStatic(req, res);
  });

  server.host = host;
  server.port = port;
  return server;
}

// Direct execution (`node server/server.js`, as the systemd unit runs it):
// bind from the environment and serve. Tests import createHostServer.
const invokedDirectly =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const server = createHostServer();
  server.listen(server.port, server.host, () => {
    const addr = server.address();
    console.log(`mjolnir listening on http://${addr.address}:${addr.port}`);
  });
  const shutdown = () => process.exit(0);
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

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
