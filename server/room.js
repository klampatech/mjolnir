// server/room.js
//
// Owned by: B20 — rooms, teams, ready, item lock (a match-setup toggle, not a
// weather event). The server owns the room state; the client sends intent.
//
// The turn loop's pure pieces live in shared/turn.js; this module holds the
// room's mutable state and calls into them every tick. No weather module is
// consulted here: toggling item lock changes only the room flag.
//
// The turn counter is a SERVER fact: only advanceTurn() (called by the server
// on its own state) changes it. A client-supplied counter is ignored.

import { mobiles } from "../shared/data.js";
import {
  CONSUMED_DELAY,
  addDelay,
  consumeTurn,
  delayIncrement,
  isValidDelayCell,
} from "../shared/delay.js";
import {
  MATCH_TURN_LIMIT,
  TURN_WINDOW_TICKS,
  isTimeWarningTick,
  isTurnsRemainingNotice,
  sortTurnOrderWithPreview,
  turnsRemaining,
} from "../shared/turn.js";

export const MAX_PLAYERS = 8;
export const TEAMS = Object.freeze(["cinder", "tide"]);

/** Named room error (capacity, duplicate, bad team/tank, unknown player). */
export class RoomError extends Error {
  constructor(message, code = "ROOM_ERROR") {
    super(message);
    this.name = "RoomError";
    this.code = code;
  }
}

function validateTank(typeId) {
  if (typeof typeId !== "number" || !mobiles.some((m) => m.typeId === typeId)) {
    throw new RoomError(
      `room: unknown tank typeId ${JSON.stringify(typeId)}`,
      "INVALID_TANK",
    );
  }
}

export class Room {
  constructor({ id = "room-1", turnLimit = MATCH_TURN_LIMIT } = {}) {
    this.id = id;
    this.turnLimit = turnLimit;
    this.players = [];
    this.teams = { cinder: [], tide: [] };
    this.order = []; // player slot numbers
    this.delays = []; // per-slot accumulated delay cells (B11)
    this.consumed = []; // per-slot: has this slot taken its turn this round? (B44)
    this.retired = new Set(); // B84: slots removed from the turn order (dead by fall)
    this.itemLocked = false;
    this.ready = false;
    this.activeWeather = null; // set by the server's weather owner, never by item lock
    this.turn = 0; // server-owned turn counter
    this.windowTick = 0;
    this.turnWarning = false;
    this.turnExpired = false;
    this.events = [];
    this.lastShotIntent = null;

    // The two guarded preview flags (spec.md §1) live on the room object.
    this.previewGuardA = false;
    this.previewGuardB = false;
    this.pendingShot = null; // { playerId, delay }
  }

  /** A plain snapshot for equality assertions ("rejection leaves room unchanged"). */
  snapshot() {
    return {
      id: this.id,
      turnLimit: this.turnLimit,
      players: this.players.map((p) => ({ ...p })),
      teams: { cinder: [...this.teams.cinder], tide: [...this.teams.tide] },
      order: [...this.order],
      delays: [...this.delays],
      consumed: [...this.consumed],
      retired: [...this.retired].sort((a, b) => a - b),
      itemLocked: this.itemLocked,
      ready: this.ready,
      activeWeather: this.activeWeather,
      turn: this.turn,
      windowTick: this.windowTick,
      turnWarning: this.turnWarning,
      turnExpired: this.turnExpired,
      events: this.events.map((e) => ({ ...e })),
      lastShotIntent: this.lastShotIntent ? { ...this.lastShotIntent } : null,
      previewGuardA: this.previewGuardA,
      previewGuardB: this.previewGuardB,
      pendingShot: this.pendingShot ? { ...this.pendingShot } : null,
    };
  }

  /** Join the room: up to 8 players; the ninth is rejected unchanged. */
  join(options = {}) {
    const {
      id,
      displayName = id,
      team = "cinder",
      typeId = 0,
    } = options;
    if (this.players.length >= MAX_PLAYERS) {
      throw new RoomError(
        `room: full (${MAX_PLAYERS} players)`,
        "ROOM_FULL",
      );
    }
    if (typeof id !== "string" || id.length === 0) {
      throw new RoomError("room: player id must be a non-empty string", "INVALID_PLAYER");
    }
    if (this.players.some((p) => p.id === id)) {
      throw new RoomError(`room: player ${id} is already in the room`, "DUPLICATE_PLAYER");
    }
    if (!TEAMS.includes(team)) {
      throw new RoomError(`room: unknown team ${JSON.stringify(team)}`, "INVALID_TEAM");
    }
    validateTank(typeId);

    const slot = this.players.length;
    const player = {
      id,
      slot,
      displayName,
      team,
      typeId,
      ready: false,
    };
    // All validation is done before any mutation — a rejection is a no-op.
    this.players.push(player);
    this.teams[team].push(id);
    this.order.push(slot);
    this.delays[slot] = 0;
    this.consumed[slot] = false;
    return player;
  }

  /**
   * Remove a player from the room.
   *
   * A player who disconnects used to stay in the room FOREVER: the socket
   * was dropped but the player record stayed, so the room could never be
   * "everyone ready" again and no match could ever start.
   *
   * Slots are the players' index, so removing one re-indexes the players
   * above the gap and the turn order and the delay cells with them.
   */
  leave(playerId) {
    const index = this.players.findIndex((p) => p.id === playerId);
    if (index < 0) return null;
    const [gone] = this.players.splice(index, 1);
    this.teams[gone.team] = this.teams[gone.team].filter((id) => id !== playerId);
    for (let i = index; i < this.players.length; i += 1) {
      this.players[i].slot = i;
    }
    this.order = this.order
      .filter((slot) => slot !== gone.slot)
      .map((slot) => (slot > gone.slot ? slot - 1 : slot));
    this.retired = new Set(
      [...this.retired]
        .filter((slot) => slot !== gone.slot)
        .map((slot) => (slot > gone.slot ? slot - 1 : slot)),
    );
    this.delays.splice(gone.slot, 1);
    this.consumed.splice(gone.slot, 1);
    this._resetRoundIfComplete();
    this.ready = this.players.length > 0 && this.players.every((p) => p.ready);
    return gone;
  }

  player(playerId) {
    const found = this.players.find((p) => p.id === playerId);
    if (!found) {
      throw new RoomError(
        `room: unknown player ${JSON.stringify(playerId)}`,
        "PLAYER_NOT_FOUND",
      );
    }
    return found;
  }

  /** Choose a team for a joining player / change a player's team. */
  changeTeam(playerId, team) {
    if (!TEAMS.includes(team)) {
      throw new RoomError(`room: unknown team ${JSON.stringify(team)}`, "INVALID_TEAM");
    }
    const player = this.player(playerId);
    if (player.team === team) return player;
    this.teams[player.team] = this.teams[player.team].filter((id) => id !== playerId);
    this.teams[team].push(playerId);
    player.team = team;
    return player;
  }

  setTeam(playerId, team) {
    return this.changeTeam(playerId, team);
  }

  /** Tank select: validate the typeId against the table and record it. */
  selectTank(playerId, typeId) {
    validateTank(typeId);
    const player = this.player(playerId);
    player.typeId = typeId;
    return player;
  }

  setTank(playerId, typeId) {
    return this.selectTank(playerId, typeId);
  }

  /** Ready is per-player and independent. */
  setReady(playerId, ready) {
    if (typeof ready !== "boolean") {
      throw new RoomError("room: ready must be a boolean", "INVALID_READY");
    }
    const player = this.player(playerId);
    player.ready = ready;
    this.ready = this.players.length > 0 && this.players.every((p) => p.ready);
    return player.ready;
  }

  /** Item lock is a room match-setup toggle — not a weather event. */
  setItemLock(locked) {
    if (typeof locked !== "boolean") {
      throw new RoomError("room: item lock must be a boolean", "INVALID_ITEM_LOCK");
    }
    this.itemLocked = locked;
    return this.itemLocked;
  }

  toggleItemLock() {
    this.itemLocked = !this.itemLocked;
    return this.itemLocked;
  }

  /** Set a player's accumulated delay cell (B11's array is per-slot).
   * A cell is an unsigned 32-bit integer — never negative, never wrapping. */
  setDelay(playerId, delayValue) {
    if (!isValidDelayCell(delayValue)) {
      throw new RoomError(
        "room: delay must be an integer in [0, 2^32)",
        "INVALID_DELAY",
      );
    }
    const player = this.player(playerId);
    this.delays[player.slot] = delayValue;
    return delayValue;
  }

  /** Consume a player's turn: writes the 0xffffffff sentinel (B11). */
  consumePlayerTurn(playerId) {
    const player = this.player(playerId);
    return consumeTurn(this.delays, player.slot);
  }

  /**
   * Apply a shot's table delay cost to the shooter's cell with saturating
   * subtraction (B44): the cell never goes below zero, so a shot that costs
   * more than the player carries leaves the delay at 0 rather than wrapping
   * to 0xffffffff. The shot also consumes the shooter's turn for this round.
   */
  applyShotDelay(playerId, typeId, shot, itemTerm = 0, seconds = 0) {
    const player = this.player(playerId);
    if (!Number.isInteger(itemTerm) || itemTerm < 0) {
      throw new RoomError(
        `room: item delay term must be a non-negative integer (got ${JSON.stringify(itemTerm)})`,
        "INVALID_ITEM_TERM",
      );
    }
    if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
      throw new RoomError(
        `room: seconds must be a finite non-negative number (got ${JSON.stringify(seconds)})`,
        "INVALID_SECONDS",
      );
    }
    // B79: firing ADDS the shot's cost (incl. the whole-second timer term and
    // itemTerm, at the x10 stored scale) to the shooter's accumulated delay.
    const increment = delayIncrement(typeId, shot, seconds, itemTerm);
    const next = addDelay(this.delays, player.slot, increment);
    this.consumed[player.slot] = true;
    this._resetRoundIfComplete();
    return next;
  }

  /**
   * B84: remove a dead mobile's slot from the turn order. Its player record
   * stays in the room (the roster still names it), but the queue never
   * serves it again and the round-completion check treats it as done.
   */
  retireSlot(slot) {
    if (!Number.isInteger(slot) || slot < 0 || slot >= this.players.length) {
      return false;
    }
    const wasInOrder = this.order.includes(slot);
    this.order = this.order.filter((queued) => queued !== slot);
    this.retired.add(slot);
    this._resetRoundIfComplete();
    return wasInOrder;
  }

  /** When every player has taken their turn this round (or retired), a new
   * round begins with the numeric cells still sorted ascending. Zero cells
   * stay eligible, so a player at 0 does not starve. */
  _resetRoundIfComplete() {
    if (this.players.length === 0) return;
    if (
      this.players.every(
        (p) => this.retired.has(p.slot) || this.consumed[p.slot] === true,
      )
    ) {
      this.consumed = this.players.map(() => false);
    }
  }

  setPreviewGuards(guardA, guardB) {
    this.previewGuardA = guardA === true;
    this.previewGuardB = guardB === true;
    return { guardA: this.previewGuardA, guardB: this.previewGuardB };
  }

  setPendingShot(playerId, delay) {
    if (playerId === null) {
      this.pendingShot = null;
      return null;
    }
    this.player(playerId);
    if (typeof delay !== "number" || !Number.isFinite(delay)) {
      throw new RoomError("room: pending delay must be a finite number", "INVALID_DELAY");
    }
    this.pendingShot = { playerId, delay };
    return { ...this.pendingShot };
  }

  /**
   * B70: expire the active player's turn when the 20 s window runs out.
   *
   * Spec U6 (asm/fact, unknowns.md U6 closed): when the countdown reaches 0
   * the queue head is popped and its delay cell is written with the consumed
   * sentinel 0xffffffff — which sorts last — and NO additive delay penalty
   * is added. B44 keeps numeric cells never equal to 0xffffffff (the HUD
   * reads them verbatim), so the sentinel is represented by the per-round
   * `consumed` flag on the retiring head (the same representation shots
   * use); the sort key is CONSUMED_DELAY and the numeric delay cell is left
   * untouched. The order is sorted before any full-round reset so the
   * expired slot moves behind the next player even on the round's last turn.
   * Returns the expired slot, or null when there is no queue head.
   */
  expireTurn() {
    if (this.order.length === 0) return null;
    const expiredSlot = this.order[0];
    if (
      !Number.isInteger(expiredSlot) ||
      expiredSlot < 0 ||
      expiredSlot >= this.players.length
    ) {
      return null;
    }
    // Pop the queue head and place it at the tail: the sentinel sorts last,
    // and even when another slot is already consumed (a tie on the sentinel)
    // the retiring head still moves behind the next player.
    this.order.shift();
    this.order.push(expiredSlot);
    this.consumed[expiredSlot] = true;
    const sortDelays = this.delays.map((value, slot) =>
      this.consumed[slot] ? CONSUMED_DELAY : value,
    );
    sortTurnOrderWithPreview(this.order, sortDelays, {
      roomExists: true,
      guardA: this.previewGuardA,
      guardB: this.previewGuardB,
      localSlot: -1,
      pendingDelay: 0,
    });
    this._resetRoundIfComplete();
    return expiredSlot;
  }

  /**
   * One tick of the turn loop: re-sort the order by accumulated delay
   * (guarded pending-shot preview if both flags are set), advance the turn
   * window tick, and fire the time warning exactly at tick 400.
   * Expiry is read by GameServer.tick(), which passes the turn per U6.
   */
  tick() {
    const localPlayer = this.pendingShot
      ? this.players.find((p) => p.id === this.pendingShot.playerId)
      : null;
    // A player whose turn is consumed this round sorts last — the same
    // ordering the 0xffffffff sentinel represents — without writing the
    // sentinel into the numeric delay cell the HUD displays (B44).
    const sortDelays = this.delays.map((value, slot) =>
      this.consumed[slot] ? CONSUMED_DELAY : value,
    );
    sortTurnOrderWithPreview(this.order, sortDelays, {
      roomExists: true,
      guardA: this.previewGuardA,
      guardB: this.previewGuardB,
      localSlot: localPlayer ? localPlayer.slot : -1,
      pendingDelay: this.pendingShot ? this.pendingShot.delay : 0,
    });

    this.windowTick += 1;
    const warning = isTimeWarningTick(this.windowTick);
    if (warning) {
      this.turnWarning = true;
      this.events.push({ type: "turn-warning", tick: this.windowTick });
    }
    if (this.windowTick >= TURN_WINDOW_TICKS) {
      this.turnExpired = true; // read by GameServer.tick() -> pass per U6
    }
    return { warning, windowTick: this.windowTick, turnExpired: this.turnExpired };
  }

  /** Server-owned turn counter advance (never driven by client input). */
  advanceTurn() {
    this.turn += 1;
    this.windowTick = 0;
    this.turnWarning = false;
    this.turnExpired = false;
    this.events = [];
    return this.turn;
  }

  turnsRemaining(turnNumber = this.turn) {
    return turnsRemaining(turnNumber, this.turnLimit);
  }

  /** The "turns remaining" notice (limit - 10; not limit - 9). */
  turnsRemainingNotice(turnNumber = this.turn) {
    return isTurnsRemainingNotice(turnNumber, this.turnLimit);
  }
}

export default Room;
