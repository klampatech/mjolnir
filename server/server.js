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
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  MESSAGES,
  ProtocolError,
  createMessage,
  decodeMessage,
  encodeMessage,
  mobileByTypeId,
  validateFlightPath,
} from "../shared/protocol.js";
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { muzzlePoint } from "../art/src/mobiles/rig.js";
import { Room } from "./room.js";
import { MATCH_TURN_LIMIT, TICK_HZ, TURN_WINDOW_TICKS } from "../shared/turn.js";
import {
  MOVEMENT_CONSTANTS,
  moveDelta,
  staminaBudgetFor,
  validateDirection,
} from "../shared/movement.js";
import { defaultDbPath } from "./db.js";
import { validateAim } from "../shared/aim.js";
import { groundTiltRadians, tiltedLaunch } from "../shared/tilt.js";
import {
  createProjectile,
  forceMaxFor,
  nativePower,
  stepProjectile,
} from "../shared/ballistics.js";
import {
  WIND_CONSTANTS,
  advanceWind,
  initialWind,
} from "../shared/wind.js";
import { createSeededRng } from "../shared/weather.js";
import {
  advanceWeatherTurn,
  applyNightsongHeal,
  beginWeatherRound,
  weatherEffect,
} from "../shared/weather.js";
import {
  applyItem,
  createItemState,
  getItem,
  itemDelayTerm,
} from "../shared/items.js";
import {
  DAMAGE_CONSTANTS,
  applyDamage,
  canFireShotWithSuperShotLock,
  createCombatant,
  isAlive,
  isOutOfWorld,
  killByFall,
  shotDamage,
  spendOwnTurnForSuperShotLock,
  superShotLockAfterFiring,
  winnerOf,
} from "../shared/damage.js";
import {
  DEFAULT_MAP,
  MAP_BY_ID,
  assignSpawnPositions,
  carveCrater,
  createTerrainForMap,
  surfaceYAtColumn,
} from "../shared/terrain.js";
import {
  DEFAULT_STAGE_TOGGLES,
  isStageWindEnabled,
  normaliseStageToggles,
  planReturnSwap,
  stageForMap,
} from "../shared/stage.js";
import { goldAwardFor } from "./meta.js";
import {
  WARDEN_ORIGIN,
  createWardenState,
  planWardenStrike,
  recordWardenDamage,
  wardenEffectDurationTurns,
  wardenTrigger,
} from "../shared/warden.js";

// ─────────────────────────────────────────────────────────────────────────
// B33 — the WebSocket transport (RFC 6455, zero dependencies) and the live
// match loop. B20's GameServer.receive() stays the single inbound router;
// handleIntent() adds the server-owned match transitions and returns the
// s2c messages to broadcast. The client sends INTENT only; the projectile's
// launch, flight, landing, crater and turn/terrain state are decided here.
// ─────────────────────────────────────────────────────────────────────────

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const CRATER_RADIUS = 4; // cells — our adaptation (spec.md §9)
// B63: the live wind is seeded per match (deterministic: same seed, same
// wind sequence). The seed is fixed; tests may construct GameServer with
// another seed to pin a different wind sequence.
const DEFAULT_WIND_SEED = 9;
// B72: the live weather is seeded per match too (deterministic: the same
// seed rolls the same weather sequence, so a match can be replayed). B112:
// the default seed's forecast keeps the Warden out of the early rounds on
// every map (and keeps Nightsong out of Hollow's early rounds), so ordinary
// matches test other rules without a satellite strike in the first turns.
const DEFAULT_WEATHER_SEED = 2287;
// B64: every live player is issued one starter item at match start. Empower
// is a single-use per-shot item whose declared effect is a turn power bonus
// (+33%) and whose table delay term (150) joins the shot's delay cost — it
// exercises both halves of the item-use path without inventing a rule.
const DEFAULT_MATCH_ITEMS = Object.freeze(["empower"]);

/** The public, display-safe item summary from shared/items.js (no originalName). */
function publicItemSummary(item) {
  return {
    id: item.id,
    ourName: item.ourName,
    delay: item.delay,
    iconId: item.iconId,
    recordIndex: item.recordIndex,
    effectKind: item.effectKind,
  };
}

function wsAccept(key) {
  return createHash("sha1").update(key + WS_GUID).digest("base64");
}

function encodeWsFrame(payload, opcode = 0x1) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), "utf8");
  const len = data.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  header[0] = 0x80 | opcode;
  return Buffer.concat([header, data]);
}

/**
 * B129: address a turn:state frame to one client. The recipient's own
 * player id rides as `you` (the id the room/join state assigned it), so a
 * client never has to guess which row in the broadcast is itself.
 */
export function withPlayerIdentity(message, clientId) {
  if (!message || message.type !== "turn:state") return message;
  const players = Array.isArray(message.players) ? message.players : [];
  if (!players.some((player) => player && player.id === clientId)) return message;
  return createMessage("turn:state", { ...message, you: clientId });
}

function attachGameSocket(httpServer, game) {
  const sockets = new Map();
  let seq = 0;

  const broadcast = (messages) => {
    for (const message of messages) {
      const isState = message.type === "turn:state";
      for (const [peerId, peer] of sockets) {
        if (peer.destroyed || !peer.writable) continue;
        const outgoing = isState ? withPlayerIdentity(message, peerId) : message;
        peer.write(encodeWsFrame(encodeMessage(outgoing)));
      }
    }
  };

  httpServer.on("upgrade", (req, socket) => {
    const path = (req.url || "/").split("?")[0];
    const key = req.headers["sec-websocket-key"];
    if (path !== "/ws" || !key) {
      socket.destroy();
      return;
    }
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
        "Upgrade: websocket\r\n" +
        "Connection: Upgrade\r\n" +
        `Sec-WebSocket-Accept: ${wsAccept(key)}\r\n\r\n`,
    );
    socket.setNoDelay?.(true);

    const clientId = `c${++seq}`;
    sockets.set(clientId, socket);
    let buffer = Buffer.alloc(0);
    let fragments = [];
    let fragmentOpcode = 0;

    const sendFrame = (payload, opcode = 0x1) => {
      if (!socket.destroyed && socket.writable) socket.write(encodeWsFrame(payload, opcode));
    };
    const deliver = (text) => {
      try {
        broadcast(game.handleIntent(clientId, text));
      } catch (err) {
        // A malformed frame or a rejected intent closes this client only.
        socket.write(encodeWsFrame(Buffer.alloc(0), 0x8));
        socket.end();
      }
    };

    // A client that is killed outright leaves a half-open socket: the
    // server never sees "close", so the player stays in the room FOREVER
    // and the room can never be "everyone ready" again. A heartbeat fixes
    // it: the server pings, the browser answers with a pong, and a client
    // that has gone quiet for long enough is reaped.
    let lastSeen = Date.now();
    const PING_INTERVAL_MS = 15000;
    const SILENCE_LIMIT_MS = 45000;

    socket.on("data", (chunk) => {
      lastSeen = Date.now();
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 2) {
        const b0 = buffer[0];
        const b1 = buffer[1];
        const fin = (b0 & 0x80) !== 0;
        const opcode = b0 & 0x0f;
        const masked = (b1 & 0x80) !== 0;
        let len = b1 & 0x7f;
        let offset = 2;
        if (len === 126) {
          if (buffer.length < 4) return;
          len = buffer.readUInt16BE(2);
          offset = 4;
        } else if (len === 127) {
          if (buffer.length < 10) return;
          len = Number(buffer.readBigUInt64BE(2));
          offset = 10;
        }
        let maskKey = null;
        if (masked) {
          if (buffer.length < offset + 4) return;
          maskKey = buffer.subarray(offset, offset + 4);
          offset += 4;
        }
        if (buffer.length < offset + len) return;
        const payload = Buffer.from(buffer.subarray(offset, offset + len));
        if (masked) {
          for (let i = 0; i < payload.length; i += 1) payload[i] ^= maskKey[i & 3];
        }
        buffer = buffer.subarray(offset + len);

        if (opcode === 0x8) {
          sendFrame(Buffer.alloc(0), 0x8);
          socket.end();
          return;
        }
        if (opcode === 0x9) {
          sendFrame(payload, 0xa);
          continue;
        }
        if (opcode === 0xa) continue;
        if (opcode === 0x0) {
          fragments.push(payload);
          if (fin) {
            const full = Buffer.concat(fragments);
            fragments = [];
            if (fragmentOpcode === 0x1) deliver(full.toString("utf8"));
          }
          continue;
        }
        if (opcode === 0x1 || opcode === 0x2) {
          if (fin) {
            deliver(payload.toString("utf8"));
          } else {
            fragmentOpcode = opcode;
            fragments = [payload];
          }
        }
      }
    });

    const cleanup = () => {
      if (heartbeat) clearInterval(heartbeat);
      sockets.delete(clientId);
      try {
        broadcast(game.leave(clientId));
      } catch {
        // A departure must never take the socket down with it.
      }
    };
    socket.on("close", cleanup);
    socket.on("error", cleanup);

    const heartbeat = setInterval(() => {
      if (Date.now() - lastSeen > SILENCE_LIMIT_MS) {
        // The client is gone. Dropping the socket runs cleanup, which
        // releases the player.
        socket.destroy();
        return;
      }
      // A ping frame: the browser answers with a pong, which keeps
      // lastSeen fresh.
      sendFrame(Buffer.alloc(0), 0x9);
    }, PING_INTERVAL_MS);
    if (typeof heartbeat.unref === "function") heartbeat.unref();
  });
  // B70: the host's turn clock broadcasts the tick's timeout-pass messages
  // to every connected client.
  return broadcast;
}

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

const REPO_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLIENT_DIR = resolve(REPO_DIR, "client");
const SHARED_DIR = resolve(REPO_DIR, "shared");
const ART_DIR = resolve(REPO_DIR, "art");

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
  // The client's modules import "../shared/*.js" and "../../art/src/*.js",
  // so the browser asks for /shared/protocol.js and /art/src/palette.js —
  // and those directories live OUTSIDE client/. They are served from the
  // repository's shared/ and art/ directories, and nothing else is:
  // server/, tools/, queue/ and docs/ stay private.
  // Three named mounts, and nothing else: the client's own files at the
  // root of the URL space, the shared modules under /shared/, and the art
  // lane's modules under /art/ — because the client imports them.
  const MOUNTS = [
    ["shared/", SHARED_DIR],
    ["art/", ART_DIR],
  ];
  const mount = MOUNTS.find(([prefix]) => rel === prefix.slice(0, -1) || rel.startsWith(prefix));
  const base = mount ? mount[1] : CLIENT_DIR;
  const sub = mount ? rel.slice(mount[0].length) : rel;
  if (sub === "") {
    json(res, 404, { status: "error", error: "not found" });
    return;
  }
  const full = resolve(base, sub);
  // Path-traversal guard: everything served must live under client/ or
  // shared/ — never above them, and never anywhere else in the repository.
  const roots = [CLIENT_DIR, SHARED_DIR, ART_DIR];
  if (!roots.some((root) => full === root || full.startsWith(root + sep))) {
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
  // B33: the same host carries the live match over `/ws`. The game server is
  // built BEFORE the http handler, because /health reports who is playing.
  const game = options.game ?? new GameServer();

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
        // Who is playing right now. A deploy restarts the process and the
        // room lives in memory, so the deploy script reads these to wait
        // for an empty room instead of dropping somebody's match.
        players: game.room.players.length,
        inMatch: game.matchStarted === true,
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
  // B33: the same host carries the live match over `/ws`.
  server.game = game;
  const broadcast = attachGameSocket(server, game);
  // B70: the server owns the turn clock at 20 Hz. A turn whose 20 s window
  // expires is passed by GameServer.tick() and the resulting messages go to
  // every connected client. `server.tick()` is the same step, exposed so
  // tests can drive it without sleeping 20 s. The timer is unref'd so it
  // never holds a test process open, and stops when the host closes.
  server.tick = () => {
    const result = game.tick();
    if (result && Array.isArray(result.messages) && result.messages.length > 0) {
      broadcast(result.messages);
    }
    return result;
  };
  if (options.turnClock !== false) {
    const turnTimer = setInterval(server.tick, Math.max(1, Math.floor(1000 / TICK_HZ)));
    if (typeof turnTimer.unref === "function") turnTimer.unref();
    server.on("close", () => clearInterval(turnTimer));
  }
  return server;
}


export class GameServer {
  constructor({
    room = null,
    windSeed = DEFAULT_WIND_SEED,
    weatherSeed = DEFAULT_WEATHER_SEED,
    mapId = DEFAULT_MAP.id,
    stageToggles = DEFAULT_STAGE_TOGGLES,
  } = {}) {
    this.room = room ?? new Room({ turnLimit: MATCH_TURN_LIMIT });
    this.clients = new Map();
    this.outbox = [];
    // B68: the terrain is the selected map's seeded level profile, never a
    // flat slab. createTerrainForMap validates the map id.
    this.mapId = mapId;
    // B33: the server owns the terrain and the shot outcome.
    this.terrain = createTerrainForMap(mapId);
    // B86: the stage's feature toggles (shared/stage.js); the chosen stage
    // reaches the server through the room:stage intent before the match.
    this.stageToggles = normaliseStageToggles(stageToggles, DEFAULT_STAGE_TOGGLES);
    this.matchStarted = false;
    this.lastShot = null;
    // B51: the server owns every combatant's HP/shield (shared/damage.js),
    // the match result once it is decided, and the damage each player dealt.
    this.combatants = new Map(); // player id -> combatant (shared/damage.js)
    this.damageDealt = new Map(); // shooter player id -> damage dealt to opponents
    this.matchEnded = false;
    this.result = null;
    // B63: the server owns the wind. Before a match starts it is calm; the
    // seeded per-match wind is rolled in startMatch() and advanced once per
    // turn through shared/wind.js.
    this.windSeed = windSeed;
    this.windRng = null;
    this.windTurn = 0;
    this.wind = initialWind(0, 90);
    // B72: the server owns the weather round (shared/weather.js). Before a
    // match starts there is no weather; startMatch() seeds the first round
    // and advanceTurn() advances it once per turn.
    this.weatherSeed = weatherSeed;
    this.weatherRng = null;
    this.weather = null;
    // B64: player id -> owned item ids (issued at match start).
    this.inventories = new Map();
    // B71: player id -> remaining stamina for the match.
    this.stamina = new Map();
    // B85: player id -> remaining own-turn lock on the super shot (SS).
    this.superShotLocks = new Map();
    // B112: the match carries the Warden's level and the damage the laser
    // itself has delivered (the effect is active while the weather is).
    this.warden = createWardenState();
  }

  /** B112: the Warden state the clients receive on every player row. */
  _wardenState() {
    const w = this.warden ?? createWardenState();
    const active = Boolean(
      w.active && this.weather && this.weather.active === "warden",
    );
    let turnsRemaining = 0;
    if (active && this.weather) {
      const duration =
        Number.isInteger(this.weather.roundLengthTurns) && this.weather.roundLengthTurns > 0
          ? this.weather.roundLengthTurns
          : w.playersAtStart;
      turnsRemaining = Math.max(0, duration - (this.weather.turnInRound ?? 0));
    }
    w.turnsRemaining = turnsRemaining;
    return {
      active,
      level: w.level,
      damageDelivered: w.damageDelivered,
      playersAtStart: w.playersAtStart,
      turnsRemaining,
    };
  }

  /** B64: a fresh list of the default match item ids for a player. */
  _issueDefaultItems(playerId) {
    this.inventories.set(playerId, [...DEFAULT_MATCH_ITEMS]);
  }

  /** B64: public item summaries owned by a player, in issue order. */
  _inventoryItems(playerId) {
    const ids = this.inventories.get(playerId) ?? [];
    return ids.map((id) => publicItemSummary(getItem(id)));
  }

  /** B64: consume one owned item after it is used on a shot. */
  _consumeItem(playerId, itemId) {
    const ids = this.inventories.get(playerId) ?? [];
    const index = ids.indexOf(itemId);
    if (index < 0) return false;
    ids.splice(index, 1);
    return true;
  }

  /** B85: one of a player's OWN turns passed — count the SS lock down. */
  _spendOwnTurnLock(playerId) {
    const remaining = this.superShotLocks.get(playerId) ?? 0;
    if (remaining <= 0) return 0;
    const next = spendOwnTurnForSuperShotLock(remaining);
    this.superShotLocks.set(playerId, next);
    return next;
  }

  /** B64: does this player own the item id? Returns the resolved catalogue row or null. */
  _ownedItem(playerId, itemId) {
    if (typeof itemId !== "string" || itemId.length === 0) return null;
    let item;
    try {
      item = getItem(itemId);
    } catch {
      return null;
    }
    const ids = this.inventories.get(playerId) ?? [];
    return ids.includes(item.id) ? item : null;
  }

  /** B63: roll the match's initial wind from the seeded PRNG (shared/wind.js).
   * B86: the stage's Wind toggle off keeps the stage calm. */
  _seedWind() {
    if (!isStageWindEnabled(this.stageToggles)) {
      this.windRng = null;
      this.wind = initialWind(0, 90);
      this.windTurn = 0;
      return;
    }
    this.windRng = createSeededRng(this.windSeed);
    const { min, max } = WIND_CONSTANTS.initialForce;
    const force = Math.min(max, min + Math.floor(this.windRng() * (max - min + 1)));
    const angle = Math.floor(this.windRng() * 360);
    this.wind = initialWind(force, angle);
    this.windTurn = 0;
  }

  /** B63: advance the wind one step through shared/wind.js (one per turn).
   * B86: Wind off keeps the stage calm across turns. */
  _advanceWind() {
    if (!isStageWindEnabled(this.stageToggles)) {
      this.wind = initialWind(0, 90);
      return;
    }
    if (!this.windRng) return;
    const next = advanceWind(this.wind, {
      turnIndex: this.windTurn,
      rng: this.windRng,
    });
    this.windTurn += 1;
    this.wind = Object.freeze({ force: next.force, angle: next.angle });
  }

  /** B72: seed the match's first weather round from the seeded PRNG. */
  _seedWeather() {
    this.weatherRng = createSeededRng(this.weatherSeed);
    this.weather = beginWeatherRound({
      mapId: this.mapId,
      rng: this.weatherRng,
      round: 1,
    });
    this._applyWeatherEffect(this.weather.active);
  }

  /** B72: advance the weather one turn (a new round every ROUND_LENGTH_TURNS). */
  _advanceWeather() {
    if (!this.weatherRng || !this.weather) return;
    const previousRound = this.weather.round;
    const next = advanceWeatherTurn(this.weather, this.weatherRng);
    this.weather = next;
    if (next.round !== previousRound) {
      this._applyWeatherEffect(next.active);
    }
  }

  /**
   * B72: apply the active effect's own rule from shared/weather.js.
   *
   * shared/weather.js defines one stateful per-effect rule: Nightsong heals
   * every living combatant 8% of maxHp (the Moon fact, applyNightsongHeal).
   * The other effects' rules in the module are the mask bit, the single
   * active effect, the forecast and the per-map weights — all carried by the
   * weather state the server advances and the mask/forecast it transmits.
   */
  _applyWeatherEffect(effectId) {
    if (this.warden) this.warden.active = effectId === "warden";
    if (effectId === "nightsong") {
      for (const combatant of this.combatants.values()) {
        if (isAlive(combatant)) applyNightsongHeal(combatant);
      }
    }
    if (effectId === "warden" && this.warden) {
      // B112: the Warden's effect lasts the number of players at the start
      // of the game (spec.md §8.5, period / adaptation). The weather round
      // carries the duration; every other effect keeps ROUND_LENGTH_TURNS.
      const players =
        this.warden.playersAtStart > 0
          ? this.warden.playersAtStart
          : Math.max(1, this.room.players.length);
      const duration = wardenEffectDurationTurns(players);
      this.warden.active = true;
      this.warden.turnsRemaining = duration;
      if (this.weather) {
        this.weather = Object.freeze({
          ...this.weather,
          roundLengthTurns: duration,
        });
      }
    }
  }

  /** B72: the client receives the server's real weather mask. */
  weatherMask() {
    if (!this.weather) return 0;
    return weatherEffect(this.weather.active).mask;
  }

  /** B86: the stage model (hazards, toggles, return pads) both ends read. */
  stageModel() {
    return stageForMap(this.mapId, this.stageToggles);
  }

  /** B86: the authoritative stage message (map id + feature toggles). */
  stageMessage() {
    return createMessage("room:stage", {
      mapId: this.mapId,
      toggles: { ...this.stageToggles },
    });
  }

  /** B86: is a room:stage intent legal? Only before the round starts. */
  stageIsLegal(message) {
    if (this.matchStarted || this.matchEnded) return false;
    if (!message || typeof message.mapId !== "string") return false;
    if (!MAP_BY_ID[message.mapId]) return false;
    try {
      normaliseStageToggles(message.toggles ?? {}, this.stageToggles);
    } catch {
      return false;
    }
    return true;
  }

  /** B86: apply a pre-match stage choice (map and/or feature toggles). */
  setStage(mapId, toggles = {}) {
    if (this.matchStarted || this.matchEnded) {
      throw new RangeError(
        "server: the stage cannot change after the match starts",
      );
    }
    if (typeof mapId !== "string" || !MAP_BY_ID[mapId]) {
      throw new RangeError(
        `server: unknown stage map ${JSON.stringify(mapId)}`,
      );
    }
    const nextToggles = normaliseStageToggles(toggles, this.stageToggles);
    const mapChanged = mapId !== this.mapId;
    if (mapChanged) {
      this.mapId = mapId;
      this.terrain = createTerrainForMap(mapId);
    }
    this.stageToggles = nextToggles;
    return { mapId: this.mapId, toggles: this.stageToggles, mapChanged };
  }

  /** The spawn placements for the room's current player count (deterministic). */
  _placements() {
    return assignSpawnPositions(
      this.mapId,
      Math.max(1, this.room.players.length),
      "ordered",
      0,
    ).placements;
  }

  /**
   * Keep the combatant map aligned with the room. A player who joins mid-match
   * (a reload) gets a fresh combatant from its mobile's table HP/shield; a
   * player who left is removed; existing combatants keep their current HP.
   */
  _syncCombatants() {
    const placements = this._placements();
    const ids = new Set(this.room.players.map((player) => player.id));
    for (const id of [...this.combatants.keys()]) {
      if (!ids.has(id)) {
        this.combatants.delete(id);
        this.damageDealt.delete(id);
      }
    }
    for (const player of this.room.players) {
      const placement =
        placements.find((p) => p.playerIndex === player.slot) ?? placements[0];
      let combatant = this.combatants.get(player.id);
      if (!combatant) {
        combatant = createCombatant(player.typeId, {
          id: player.id,
          side: placement.side,
          x: placement.x,
          y: placement.y,
        });
        this.combatants.set(player.id, combatant);
        if (!this.damageDealt.has(player.id)) this.damageDealt.set(player.id, 0);
      } else {
        // Slots can re-index after a departure; the side follows while a
        // moved combatant's position (B71) is preserved.
        combatant.side = placement.side;
        if (!Number.isFinite(combatant.x) || !Number.isFinite(combatant.y)) {
          combatant.x = placement.x;
          combatant.y = placement.y;
        }
      }
    }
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
        // B51: a player who reconnects mid-match gets a combatant from its
        // mobile's table HP/shield (a reload must not leave it without HP).
        if (this.matchStarted && !this.matchEnded) {
          this._syncCombatants();
          // B64: a mid-match (re)join is issued the starter item as well.
          if (!this.inventories.has(clientId)) this._issueDefaultItems(clientId);
          // B71: a mid-match (re)join gets its mobile's stamina budget.
          if (!this.stamina.has(clientId)) {
            this.stamina.set(clientId, staminaBudgetFor(player.typeId));
          }
        }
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
      case "room:stage": {
        // B86: a pre-match stage choice (map + feature toggles). The server
        // validates and stores it; the authoritative room:stage broadcast is
        // emitted by handleIntent().
        this.setStage(message.mapId, message.toggles);
        return this.stageMessage();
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
      case "turn:move": {
        // B71: an intent only; the server decides position/stamina and
        // answers with turn:state. Validate the direction shape here.
        validateDirection(message.direction);
        return { type: "turn:move", direction: message.direction };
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
    // B51: once the match is decided the turn queue has stopped.
    if (this.matchEnded) return this.room.turn;
    const turn = this.room.advanceTurn();
    // B63: the wind advances once per turn; the next shot uses the new wind.
    this._advanceWind();
    // B72: the weather advances once per turn; a new round starts every
    // ROUND_LENGTH_TURNS turns.
    this._advanceWeather();
    return turn;
  }

  /**
   * One server tick (room's per-tick re-sort + turn-window warning).
   *
   * B70: before a match starts the window does not run (lobby time is not
   * turn time). When the window reaches TURN_WINDOW_TICKS in a live match,
   * the server passes the turn to the next player: the retiring head's turn
   * is consumed per spec U6 (the 0xffffffff sentinel, no additive delay),
   * the turn and wind advance, no shot is fired on the player's behalf, and
   * the returned `messages` (turn:order + turn:state) tell every client the
   * new active player. The live host broadcasts those messages.
   */
  tick() {
    // B51: once the match is declared, the queue stops ticking.
    if (this.matchEnded) {
      return {
        warning: false,
        windowTick: this.room.windowTick,
        turnExpired: this.room.turnExpired,
        stopped: true,
      };
    }
    if (!this.matchStarted) {
      return {
        warning: false,
        windowTick: this.room.windowTick,
        turnExpired: false,
      };
    }
    const result = this.room.tick();
    if (result.turnExpired === true && result.windowTick >= TURN_WINDOW_TICKS) {
      const expiredSlot = this.room.expireTurn();
      // B85: the expired turn is one of the retiring player's own turns, so
      // a locked super shot counts down even when the turn passes by timeout.
      const expiredPlayer = this.room.players.find((p) => p.slot === expiredSlot);
      if (expiredPlayer) this._spendOwnTurnLock(expiredPlayer.id);
      this.advanceTurn();
      return {
        ...result,
        turnExpired: true,
        passed: true,
        expiredSlot,
        nextSlot: this.activeSlot(),
        messages: [this.orderMessage(), this.stateMessage()],
      };
    }
    return result;
  }

  snapshot() {
    return this.room.snapshot();
  }

  // ── B33: the live match over the wire ─────────────────────────────────

  activeSlot() {
    return this.room.order.length > 0 ? this.room.order[0] : 0;
  }

  /** The authoritative room state as a valid s2c `turn:state` message. */
  stateMessage() {
    const wardenState = this._wardenState();
    const players = this.room.players.map((player) => {
      const combatant = this.combatants.get(player.id);
      const items = this._inventoryItems(player.id);
      return {
        ...player,
        delay: (() => {
          const cell = this.room.delays[player.slot];
          return Number.isInteger(cell) && cell !== 0xffffffff
            ? Math.floor(cell / 10)
            : 0;
        })(),
        // B85: the super-shot lock is broadcast to both clients on every
        // player row (0 = unlocked; 1..4 = that many own turns left).
        ssLock: this.superShotLocks.get(player.id) ?? 0,
        ...(combatant
          ? {
              hp: combatant.hp,
              maxHp: combatant.maxHp,
              shield: combatant.shield,
              alive: combatant.alive,
              x: combatant.x,
              y: combatant.y,
              stamina: this.stamina.get(player.id) ?? 0,
              maxStamina: staminaBudgetFor(player.typeId),
            }
          : { stamina: 0, maxStamina: staminaBudgetFor(player.typeId) }),
        // B116: the facing the mobile currently has (left/right), so the
        // client draws the same facing the server launches the shot with.
        facing: combatant
          ? combatant.side === "left"
            ? "right"
            : "left"
          : null,
        // B63: the server's wind rides once at the top level; B64: each
        // player's item inventory is authoritative server state (the HUD
        // renders item + items verbatim).
        item: items.length > 0 ? items[0] : null,
        items,
        // B72: the server's weather forecast (active effect first, then the
        // announced upcoming effects) — the HUD's forecast strip renders it
        // verbatim. It rides on each player row the HUD already reads.
        forecast: this.weather ? [...this.weather.forecast] : null,
        // B112: the Warden's match state (active while the warden weather
        // effect is active, its level, the laser's recorded damage and the
        // effect's turns remaining) — the client draws the level in the sky.
        warden: { ...wardenState },
      };
    });
    return createMessage("turn:state", {
      turn: this.room.turn,
      activeSlot: this.activeSlot(),
      order: [...this.room.order],
      players,
      mapId: this.mapId,
      weatherMask: this.weatherMask(),
      wind: { force: this.wind.force, angle: this.wind.angle },
    });
  }

  /** B129: the room state addressed to one client — the broadcast state plus
   * `you`, that client's own player id (from its room:join). */
  stateMessageFor(clientId) {
    return withPlayerIdentity(this.stateMessage(), clientId);
  }

  orderMessage() {
    return createMessage("turn:order", {
      order: [...this.room.order],
      activeSlot: this.activeSlot(),
    });
  }

  terrainMessage() {
    return createMessage("battle:damage", {
      events: [
        {
          type: "terrain",
          mapId: this.mapId,
          cols: this.terrain.cols,
          rows: this.terrain.rows,
          cellSize: this.terrain.cellSize,
          heights: [...this.terrain.heights],
        },
      ],
    });
  }

  /** Start the match when every player is ready: seed each delay cell from
   * its mobile's baseDelay and re-sort the turn order by delay. Every player
   * becomes a combatant with the table's HP/shield (shared/damage.js). */
  startMatch() {
    this.matchStarted = true;
    this.matchEnded = false;
    this.result = null;
    this.combatants = new Map();
    this.damageDealt = new Map();
    this.inventories = new Map();
    this.superShotLocks = new Map();
    // B112: the match carries the Warden's level from level 1 / 0 damage;
    // the effect's duration is the player count at the start of the game.
    this.warden = createWardenState({ playersAtStart: this.room.players.length });
    for (const player of this.room.players) {
      this._issueDefaultItems(player.id);
    }
    this.stamina = new Map();
    for (const player of this.room.players) {
      const mobile = mobileByTypeId(player.typeId);
      // B79: the stored delay cell is 10 x the displayed delay (spec.md §2).
      this.room.setDelay(player.id, mobile.baseDelay * 10);
      this.stamina.set(player.id, staminaBudgetFor(player.typeId));
    }
    this._syncCombatants();
    this._seedWind();
    this._seedWeather();
    this.room.tick();
    return this.orderMessage();
  }

  /** Resolve a turn:shot intent on the server: launch, fly, land, carve,
   * consume the shooter's turn and advance the server-owned turn counter. */
  resolveShot(clientId, message) {
    const player = this.room.player(clientId);
    validateAim(message.typeId, message.shot, message.angle);

    const cell = this.terrain.cellSize;
    const placements = this._placements();
    const placement =
      placements.find((p) => p.playerIndex === player.slot) ?? placements[0];
    const shooter = this.combatants.get(clientId);
    const anchorX = shooter ? shooter.x : placement.x;
    const anchorSide = shooter ? shooter.side : placement.side;
    const anchorCol = Math.max(
      0,
      Math.min(this.terrain.cols - 1, Math.floor(anchorX / cell)),
    );
    const anchorY = shooter
      ? shooter.y
      : placement.y ?? surfaceYAtColumn(this.terrain.heights, anchorCol);
    // B91: the shot launches from the gun's muzzle, not the tank's ground
    // anchor. The muzzle is the art data's barrel pivot + muzzleDistance
    // along the aimed barrel, mirrored by facing and tilted by the aim
    // angle — the SAME computation the renderer draws the flash with
    // (art/src/mobiles/rig.js muzzlePoint, spec.md §5). The art supplies
    // only where the gun is; the rules of the shot are unchanged.
    const facingRight = anchorSide === "left";
    const facing = facingRight ? "right" : "left";
    // B101/B102: the aim is the player's own frame; the ballistics read the
    // world frame. B102: the ground tilts the shot — the shared tilt samples
    // the surface 25 units either side (interpolated, ±0.8 rad); the world
    // angle is the B101 mapping minus the tilt in degrees (may leave
    // 0..180; sinDeg takes any degree). The aim clamp/band/quantiser still
    // read the AIM. The shell leaves the TILTED barrel: the muzzle offset is
    // rotated by the tilt before the anchor is added. The aim stays on the wire.
    const tiltRad = groundTiltRadians(this.terrain.heights, anchorX);
    const uprightMuzzle = muzzlePoint(BY_TYPE_ID[message.typeId], {
      x: anchorX,
      y: anchorY,
      facing,
      angle: message.angle,
    });
    const { launch, worldTheta: worldAngle } = tiltedLaunch({
      anchor: { x: anchorX, y: anchorY },
      muzzle: uprightMuzzle,
      aim: message.angle,
      facingRight,
      tiltRad,
    });
    const launchX = launch.x;
    const launchY = launch.y;

    // B64: resolve the selected item on this shot from the player's owned
    // inventory; its structured effect (shared/items.js) modifies the shot.
    const item =
      message.itemId !== null && message.itemId !== undefined
        ? this._ownedItem(clientId, message.itemId)
        : null;
    if (message.itemId !== null && message.itemId !== undefined && !item) {
      throw new RangeError(
        `server: player ${clientId} does not own item ${JSON.stringify(message.itemId)}`,
      );
    }
    const itemEffect = item ? applyItem(item, createItemState()) : createItemState();

    // B62: the client's aim power is the UI 0..100 percent; the ballistics
    // integrator takes the native integer P. Convert through the B13 adapter
    // (nativePower(percent, forceMaxFor(typeId))) — never pass the percent
    // straight in as P (max reach ~120 px, far short of the ~650 px gap).
    // B64: a power-for-turn item effect scales the native P for this shot.
    const basePower = nativePower(message.power, forceMaxFor(message.typeId));
    const power =
      itemEffect.powerBonusFraction > 0
        ? Math.max(1, Math.round(basePower * (1 + itemEffect.powerBonusFraction)))
        : basePower;
    const projectile = createProjectile({
      typeId: message.typeId,
      theta: worldAngle,
      power,
      position: { x: launchX, y: launchY },
      wind: { force: this.wind.force, angle: this.wind.angle },
    });

    // B75: a shot that leaves the world is a MISS — it is recorded as
    // out-of-bounds (its exit point is still on the shot event) and it does
    // not carve a crater, move the terrain or deal blast damage. Only a
    // shot that hit the terrain inside the world carves at its surface.
    // B91: the flight path is the positions the server actually stepped
    // through — the launch point first, each 0.05 s tick's position after
    // it, the landing/exit point last. The client plays this path back; it
    // computes nothing itself.
    const path = [{ x: launchX, y: launchY }];
    let landing = null;
    const maxTicks = 4000;
    for (let i = 0; i < maxTicks; i += 1) {
      stepProjectile(projectile);
      const px = projectile.position.x / 256;
      const py = projectile.position.y / 256;
      path.push({ x: px, y: py });
      const c = Math.floor(px / cell);
      const r = Math.floor(py / cell);
      if (c < 0 || c >= this.terrain.cols || r >= this.terrain.rows) {
        landing = { x: px, y: py, col: c, row: r, outOfBounds: true };
        break;
      }
      if (r >= this.terrain.heights[c]) {
        landing = { x: px, y: py, col: c, row: r, outOfBounds: false };
        break;
      }
    }
    if (!landing) {
      const last = path[path.length - 1];
      const px = last.x;
      const py = last.y;
      const c = Math.floor(px / cell);
      const r = Math.floor(py / cell);
      const outOfBounds =
        c < 0 || c >= this.terrain.cols || r >= this.terrain.rows;
      landing = { x: px, y: py, col: c, row: r, outOfBounds };
    }
    validateFlightPath(path);

    const seed = this.room.turn;
    const crater = landing.outOfBounds
      ? null
      : {
          col: landing.col,
          row: landing.row,
          radius: CRATER_RADIUS,
          seed,
        };
    if (crater) {
      carveCrater(
        this.terrain,
        { col: crater.col, row: crater.row },
        crater.radius,
        seed,
      );
    }

    const outcome = {
      typeId: message.typeId,
      shot: message.shot,
      angle: message.angle,
      worldAngle,
      power: message.power,
      itemId: message.itemId ?? null,
      nativePower: power,
      launch: { x: launchX, y: launchY },
      landing: { ...landing },
      path,
      outOfBounds: landing.outOfBounds,
      ticks: projectile.ticks,
      timeSeconds: projectile.timeSeconds,
      crater,
    };
    this.lastShot = { clientId, ...outcome };

    // B51: the blast hurts every living combatant inside the shared blast
    // radius. The distance falloff, the two-component damage and the
    // false-angle multiplier are shared/damage.js's rule (B15), never
    // re-implemented here. B75: an out-of-bounds shot deals no damage.
    const hits = [];
    const falls = [];
    let anyDeath = false;
    const worldHeight = this.terrain.rows * cell;
    // B84: the crater removed ground. A living mobile whose ground under
    // its column was lowered FALLS to the new surface; a mobile with no
    // solid ground left under its column falls out of the world (the
    // water) and is DEAD outright — the spec's §10 row 6 instant dead
    // state, not a fall-damage number (`SimulateMobileFrame.c:321-336`).
    // B112: the Warden's hole can remove ground too, so the same pass runs
    // again after the Warden's carve.
    const settleFalls = () => {
      for (const target of this.room.players) {
        const combatant = this.combatants.get(target.id);
        if (!combatant || !isAlive(combatant)) continue;
        const col = Math.max(
          0,
          Math.min(this.terrain.cols - 1, Math.floor(combatant.x / cell)),
        );
        const fromY = combatant.y;
        if (this.terrain.heights[col] >= this.terrain.rows) {
          const toY = worldHeight;
          combatant.y = toY;
          const fellDead = killByFall(combatant);
          if (fellDead) {
            anyDeath = true;
            this.room.retireSlot(target.slot);
          }
          falls.push({
            id: target.id,
            slot: target.slot,
            fromY,
            toY,
            dead: fellDead,
          });
          continue;
        }
        const toY = surfaceYAtColumn(this.terrain.heights, col);
        if (isOutOfWorld(toY, worldHeight)) {
          combatant.y = worldHeight;
          const fellDead = killByFall(combatant);
          if (fellDead) {
            anyDeath = true;
            this.room.retireSlot(target.slot);
          }
          falls.push({
            id: target.id,
            slot: target.slot,
            fromY,
            toY: worldHeight,
            dead: fellDead,
          });
        } else if (toY > fromY) {
          combatant.y = toY;
          falls.push({
            id: target.id,
            slot: target.slot,
            fromY,
            toY,
            dead: false,
          });
        }
      }
    };
    if (!landing.outOfBounds) {
      for (const target of this.room.players) {
        const combatant = this.combatants.get(target.id);
        if (!combatant || !isAlive(combatant)) continue;
        const distance = Math.hypot(
          combatant.x - landing.x,
          combatant.y - landing.y,
        );
        let amount = shotDamage(
          message.typeId,
          message.shot,
          message.angle,
          distance,
        );
        if (itemEffect.damageBonusFraction > 0) {
          amount *= 1 + itemEffect.damageBonusFraction;
        }
        if (amount <= 0) continue;
        const hpBefore = combatant.hp;
        const shieldBefore = combatant.shield;
        const applied = applyDamage(combatant, amount);
        if (applied <= 0) continue;
        // A player's score is the damage its shots dealt to opponents (ours;
        // server-computed from the shared damage rule, never a client guess).
        if (target.id !== clientId) {
          this.damageDealt.set(
            clientId,
            (this.damageDealt.get(clientId) ?? 0) + applied,
          );
        }
        const dead = !isAlive(combatant);
        if (dead) anyDeath = true;
        hits.push({
          id: target.id,
          slot: target.slot,
          damage: applied,
          hpBefore,
          hpAfter: combatant.hp,
          shieldBefore,
          shieldAfter: combatant.shield,
          dead,
        });
      }
    }

    // B112: the Warden's rule — when the weather effect is active and the
    // shot hit the land or a player inside the map, the satellite fires at
    // the point of impact. The server plans the strike through
    // shared/warden.js (target, first thing the beam meets, level damage,
    // hole) and applies the damage through shared/damage.js; the client
    // receives the event and plays it back.
    let wardenEvent = null;
    let wardenCrater = null;
    if (this.warden && this.warden.active && !landing.outOfBounds) {
      const trigger = wardenTrigger({ landing, active: true });
      if (trigger) {
        const entries = [];
        for (const target of this.room.players) {
          const c = this.combatants.get(target.id);
          if (!c || !isAlive(c)) continue;
          entries.push({
            id: target.id,
            slot: target.slot,
            x: c.x,
            y: c.y,
            alive: true,
          });
        }
        const level = this.warden.level;
        const plan = planWardenStrike({
          target: trigger.target,
          terrain: this.terrain,
          combatants: entries,
          origin: WARDEN_ORIGIN,
          level,
          seed,
        });
        const wardenHits = [];
        let recorded = 0;
        for (const hitId of plan.hitIds) {
          const target = entries.find((entry) => entry.id === hitId);
          const combatant = this.combatants.get(hitId);
          if (!target || !combatant || !isAlive(combatant)) continue;
          const hpBefore = combatant.hp;
          const shieldBefore = combatant.shield;
          const applied = applyDamage(combatant, plan.damage);
          if (applied <= 0) continue;
          recorded += applied;
          const dead = !isAlive(combatant);
          if (dead) anyDeath = true;
          wardenHits.push({
            id: target.id,
            slot: target.slot,
            damage: applied,
            hpBefore,
            hpAfter: combatant.hp,
            shieldBefore,
            shieldAfter: combatant.shield,
            dead,
          });
        }
        // Only the damage the laser itself delivered counts towards the
        // ladder — the shell's own damage is not recorded here.
        if (recorded > 0) recordWardenDamage(this.warden, recorded);
        if (plan.crater) {
          carveCrater(
            this.terrain,
            { col: plan.crater.col, row: plan.crater.row },
            plan.crater.radius,
            plan.crater.seed,
          );
          wardenCrater = {
            col: plan.crater.col,
            row: plan.crater.row,
            radius: plan.crater.radius,
            seed: plan.crater.seed,
            source: "warden",
          };
        }
        wardenEvent = {
          type: "warden",
          target: { ...plan.target },
          hitPoint: { ...plan.hitPoint },
          duration: plan.duration,
          level,
          nextLevel: this.warden.level,
          damage: plan.damage,
          damageDelivered: this.warden.damageDelivered,
          stoppedBy: plan.stoppedBy,
          hits: wardenHits,
        };
      }
    }

    // B84/B112: settle any living mobile the shot's and the Warden's holes
    // lowered the ground beneath. The blast and the beam resolve on the
    // positions at impact (before the fall), matching the spec's blast rule.
    if (!landing.outOfBounds) settleFalls();

    // The shot costs the table's delay (shotCost) plus the used item's
    // delay term (B64; the item's itemTerm joins the shot cost): deduct it
    // from the shooter's cell, saturating at 0 — never wrapping to
    // 0xffffffff (B44). The item is single-use and leaves the inventory.
    const itemTerm = item ? itemDelayTerm(item) : 0;
    // B79: the spec's timer term is ((400 - timer) / 20) whole seconds spent
    // this turn; room.windowTick counts elapsed ticks at TICK_HZ.
    const seconds = Math.floor(this.room.windowTick / TICK_HZ);
    this.room.applyShotDelay(clientId, message.typeId, message.shot, itemTerm, seconds);
    if (item) this._consumeItem(clientId, item.id);
    // B85: firing the SS arms the lock for the shooter's next 4 own turns;
    // any other own shot counts one locked own turn down.
    if (message.shot === "SS") {
      this.superShotLocks.set(clientId, superShotLockAfterFiring());
    } else {
      this._spendOwnTurnLock(clientId);
    }
    this.advanceTurn();
    this.room.tick();

    // B51: a death is the trigger to ask the shared victory rule who is
    // last standing (shared/damage.js winnerOf). No result is emitted while
    // more than one combatant lives.
    const resultPayload = anyDeath ? this._decideWinner() : null;

    const events = [{ type: "shot", ...outcome }];
    if (crater) events.push({ type: "crater", ...crater });
    if (hits.length > 0) events.push({ type: "damage", hits });
    if (falls.length > 0) events.push({ type: "fall", falls });
    if (wardenEvent) events.push(wardenEvent);
    if (wardenCrater) events.push({ type: "crater", ...wardenCrater });
    if (resultPayload) events.push({ type: "result", ...resultPayload });

    return [
      createMessage("battle:damage", { events }),
      this.orderMessage(),
      this.stateMessage(),
    ];
  }

  /**
   * B51: declare the match winner. The rule is shared/damage.js `winnerOf`
   * (last-standing; DAMAGE_CONSTANTS.victoryRule, spec.md §10 verdict ours)
   * — called, never re-invented here. The result payload is the contract the
   * results screen reads: winner, scores, goldEarned. The turn queue stops.
   */
  _decideWinner() {
    const winner = winnerOf([...this.combatants.values()]);
    if (!winner) return null;
    const winnerPlayer = this.room.players.find(
      (player) => player.id === winner.id,
    );
    if (!winnerPlayer) return null;
    this.matchEnded = true;
    this.room.order = []; // the turn queue stops
    const payload = {
      winner: winnerPlayer.displayName,
      winnerId: winner.id,
      scores: this.room.players.map((player) => ({
        name: player.displayName,
        score: Math.round(this.damageDealt.get(player.id) ?? 0),
      })),
      goldEarned: goldAwardFor("win"),
      rule: DAMAGE_CONSTANTS.victoryRule,
    };
    this.result = payload;
    return payload;
  }

  /**
   * A client disconnected: drop it from the room and tell the others.
   *
   * Without this the player record stayed in the room forever and the
   * match could never start — one closed tab could hold the whole room
   * hostage.
   */
  leave(clientId) {
    const slot = this.clients.get(clientId);
    this.clients.delete(clientId);
    if (slot === undefined) return [];
    this.room.leave(clientId);
    this.inventories.delete(clientId);
    this.stamina.delete(clientId);
    this.superShotLocks.delete(clientId);
    if (this.room.players.length === 0) {
      this.matchStarted = false;
      this.matchEnded = false;
      this.result = null;
      this.combatants.clear();
      this.damageDealt.clear();
      this.inventories.clear();
      this.stamina.clear();
      this.superShotLocks.clear();
      this.weather = null;
      this.weatherRng = null;
      this.warden = createWardenState();
    } else if (this.matchStarted) {
      this._syncCombatants();
    }
    return [this.stateMessage()];
  }

  /**
   * B49: is this turn:shot legal to resolve? The server owns the turn —
   * only the player at the head of the queue (the lowest live cells) may
   * fire, and the aim must be inside the mobile's clamp. A forged intent
   * (out-of-turn, out-of-range angle, bad shot type) is refused: nothing
   * is recorded, nothing mutates, nothing broadcasts, and the client stays
   * connected. A malformed frame still closes the client (B33).
   */
  shotIsLegal(clientId, message) {
    // B51: a decided match's turn queue has stopped — no further shot is legal.
    if (this.matchEnded) return false;
    const active = this.room.players.find((p) => p.slot === this.activeSlot());
    if (!active || active.id !== clientId) return false;
    try {
      validateAim(message.typeId, message.shot, message.angle);
    } catch {
      return false;
    }
    // B85: the super shot is locked for the shooter's next 4 own turns after
    // an SS shot; S1/S2 (and items, movement) remain available.
    if (
      !canFireShotWithSuperShotLock(
        this.superShotLocks.get(clientId) ?? 0,
        message.shot,
      )
    ) {
      return false;
    }
    // B64: an item on the shot must be owned by this player (the server
    // keeps the inventory; a forged itemId is refused like a forged shot).
    if (message.itemId !== null && message.itemId !== undefined) {
      if (!this._ownedItem(clientId, message.itemId)) return false;
    }
    return true;
  }

  /**
   * B71: is this turn:move legal? Only the active player may walk, the
   * direction must be left/right, stamina must cover the cost, and the
   * target must stay on the map and not climb into solid ground.
   */
  moveIsLegal(clientId, message) {
    if (this.matchEnded || !this.matchStarted) return false;
    const active = this.room.players.find((p) => p.slot === this.activeSlot());
    if (!active || active.id !== clientId) return false;
    try {
      validateDirection(message.direction);
    } catch {
      return false;
    }
    const combatant = this.combatants.get(clientId);
    if (!combatant || !isAlive(combatant)) return false;
    if (
      (this.stamina.get(clientId) ?? 0) < MOVEMENT_CONSTANTS.staminaCostPerMove
    ) {
      return false;
    }
    const cell = this.terrain.cellSize;
    const targetX = combatant.x + moveDelta(message.direction);
    if (targetX < 0 || targetX >= this.terrain.cols * cell) return false;
    const targetCol = Math.floor(targetX / cell);
    if (targetCol < 0 || targetCol >= this.terrain.cols) return false;
    const targetY = surfaceYAtColumn(this.terrain.heights, targetCol);
    // A step may descend or climb at most one cell; higher ground is solid.
    if (combatant.y - targetY > MOVEMENT_CONSTANTS.maxClimbPixels) return false;
    return true;
  }

  /** B71: apply a legal move and return the authoritative turn:state.
   * B86: if the Return stage toggle is on and the mover steps onto a return
   * pad with another player on the matching pad, the two swap positions; the
   * swap event carries both endpoints for the client. */
  resolveMove(clientId, message) {
    if (!this.moveIsLegal(clientId, message)) return null;
    const combatant = this.combatants.get(clientId);
    const targetX = combatant.x + moveDelta(message.direction);
    const targetCol = Math.floor(targetX / this.terrain.cellSize);
    combatant.x = targetX;
    combatant.y = surfaceYAtColumn(this.terrain.heights, targetCol);
    // B116: the direction faces the mobile the way the original's ←/→ did:
    // moving right faces right, moving left faces left. `side` is the spawn
    // side convention (side "left" faces right), so the facing flips with
    // the step direction; the server's shot launch reads the same side.
    combatant.side = message.direction === "left" ? "right" : "left";
    this.stamina.set(
      clientId,
      (this.stamina.get(clientId) ?? 0) - MOVEMENT_CONSTANTS.staminaCostPerMove,
    );
    const positions = this.room.players
      .map((player) => {
        const cell = this.combatants.get(player.id);
        if (!cell) return null;
        return { id: player.id, slot: player.slot, x: cell.x, y: cell.y };
      })
      .filter(Boolean);
    const swap = planReturnSwap({
      mapId: this.mapId,
      toggles: this.stageToggles,
      moverId: clientId,
      positions,
    });
    let event = null;
    if (swap) {
      for (const entry of swap.swaps) {
        const cell = this.combatants.get(entry.id);
        if (!cell) continue;
        cell.x = entry.toX;
        cell.y = entry.toY;
      }
      event = { type: "return", ...swap };
    }
    return { state: this.stateMessage(), event };
  }

  /**
   * The transport-facing intent path: run B20's receive() and return the
   * server-owned s2c messages to broadcast after the transition.
   */
  handleIntent(clientId, frame) {
    const message = this._normalizeFrame(frame);
    if (message.type === "turn:shot" && !this.shotIsLegal(clientId, message)) {
      return [];
    }
    if (message.type === "turn:move" && !this.moveIsLegal(clientId, message)) {
      return [];
    }
    if (message.type === "room:stage" && !this.stageIsLegal(message)) {
      return [];
    }
    this.receive(clientId, message);
    const out = [];
    switch (message.type) {
      case "room:join":
        out.push(this.stageMessage(), this.stateMessage(), this.terrainMessage());
        break;
      case "room:stage":
        // B86: the chosen stage reaches the server; the authoritative stage,
        // room state and (when the map changed) fresh terrain go to everyone.
        out.push(this.stageMessage(), this.stateMessage(), this.terrainMessage());
        break;
      case "room:ready":
        if (this.room.ready && !this.matchStarted) {
          out.push(this.startMatch(), this.stateMessage());
        } else {
          out.push(this.stateMessage());
        }
        break;
      case "room:team":
      case "room:tankSelect":
      case "room:itemLock":
        out.push(this.stateMessage());
        break;
      case "turn:shot":
        out.push(...this.resolveShot(clientId, message));
        break;
      case "turn:move": {
        const resolved = this.resolveMove(clientId, message);
        if (resolved) {
          if (resolved.event) {
            out.push(
              createMessage("battle:damage", { events: [resolved.event] }),
            );
          }
          out.push(resolved.state);
        }
        break;
      }
      default:
        break;
    }
    return out;
  }
}

export default GameServer;

// Direct execution (`node server/server.js`, as the systemd unit runs it):
// bind from the environment and serve. Tests import createHostServer.
const invokedDirectly =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const argv = process.argv.slice(2);
  const argOf = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : undefined;
  };
  const host = argOf("--host");
  const port = argOf("--port");
  const server = createHostServer({
    ...(host !== undefined ? { host } : {}),
    ...(port !== undefined ? { port: Number(port) } : {}),
  });
  server.listen(server.port, server.host, () => {
    const addr = server.address();
    console.log(`mjolnir listening on http://${addr.address}:${addr.port}`);
  });
  const shutdown = () => process.exit(0);
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
