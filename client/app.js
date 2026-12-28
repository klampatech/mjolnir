// client/app.js
//
// Owned by: B23 — the client shell's pure state and view logic.
//
// The client sends INTENT and renders SERVER STATE, and never decides
// anything: a fire intent is an outbound protocol message and changes no
// rendered state; applying a server message makes the rendered state exactly
// that message's contents. Canvas 2D is the default and the fallback —
// ?renderer=three may be tried, and if it cannot initialise the 2D path is
// selected with identical behaviour.
//
// This module is importable and testable without a DOM: no DOM access and no
// network at import time, and no clock/random branch. The art lane's
// renderer/UI directories are referenced ONLY through guarded dynamic
// imports (see loadRendererModule), never static imports.
//
// The simulation is DETERMINISTIC and RENDERER-AGNOSTIC.
// See tests/README.md, 'The layout rule'.

import { createMessage } from "../shared/protocol.js";
import { MATCH_TURN_LIMIT, isTurnsRemainingNotice } from "../shared/turn.js";
import {
  DEFAULT_MAP,
  assignSpawnPositions,
  carveCrater,
  createTerrain,
} from "../shared/terrain.js";

/** The shell's initial state. Pure data; no DOM. */
export function createShellState(overrides = {}) {
  return {
    renderer: "2d",
    rendererFallback: false,
    connection: "disconnected",
    roomId: null,
    players: [],
    teams: { left: [], right: [] },
    ready: {},
    turnOrder: [],
    turn: 0,
    turnCounter: 0,
    activeSlot: null,
    weatherMask: 0,
    turnNotice: false,
    serverState: null,
    damageEvents: [],
    // B33: server-owned terrain + crater ops rendered by the client shell.
    terrain: null,
    craters: [],
    shotResults: [],
    ...overrides,
  };
}

/** Deep-copy plain protocol/state data. */
function clonePlain(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

/**
 * Apply a server message to the shell state and return the new state.
 * The rendered state becomes EXACTLY the server message's contents; a player
 * not present in a room state message is not rendered.
 */
export function applyServerMessage(state, message) {
  const next = { ...state, serverState: clonePlain(message) };
  switch (message.type) {
    case "turn:state": {
      const players = Array.isArray(message.players)
        ? message.players.map((player) => ({ ...player }))
        : [];
      const teams = { left: [], right: [] };
      const ready = {};
      for (const player of players) {
        const id = player.id ?? String(player.slot);
        const team = player.team === "right" ? "right" : "left";
        teams[team].push(id);
        ready[id] = Boolean(player.ready);
        if (player.ready !== undefined) player.ready = Boolean(player.ready);
      }
      next.players = players;
      next.teams = teams;
      next.ready = ready;
      next.turnOrder = Array.isArray(message.order) ? [...message.order] : [];
      next.turn = message.turn;
      next.turnCounter = message.turn;
      next.activeSlot = message.activeSlot;
      next.weatherMask = message.weatherMask;
      next.turnNotice = isTurnsRemainingNotice(message.turn, MATCH_TURN_LIMIT);
      break;
    }
    case "turn:order": {
      next.turnOrder = Array.isArray(message.order) ? [...message.order] : [];
      next.activeSlot = message.activeSlot;
      break;
    }
    case "battle:damage": {
      const events = Array.isArray(message.events)
        ? message.events.map((event) => ({ ...event }))
        : [];
      next.damageEvents = events;
      // B19's message table is exactly ten messages, so terrain sync and
      // crater operations ride as typed entries in battle:damage's open
      // events array. The client applies the crater op with the same shared
      // carve the server used; a terrain event carries the initial grid.
      let terrain = next.terrain;
      const craters = [...(next.craters ?? [])];
      const shotResults = [...(next.shotResults ?? [])];
      for (const event of events) {
        if (event.type === "terrain" && Array.isArray(event.heights)) {
          terrain = {
            cols: event.cols,
            rows: event.rows,
            cellSize: event.cellSize,
            heights: [...event.heights],
          };
        } else if (event.type === "crater") {
          if (terrain) {
            terrain = { ...terrain, heights: [...terrain.heights] };
            carveCrater(
              terrain,
              { col: event.col, row: event.row },
              event.radius,
              event.seed ?? 0,
            );
          }
          craters.push({ ...event });
        } else if (event.type === "shot") {
          shotResults.push({ ...event });
        }
      }
      next.terrain = terrain;
      next.craters = craters;
      next.shotResults = shotResults;
      break;
    }
    default:
      break;
  }
  return next;
}

/**
 * Build the client's fire INTENT from shared/protocol.js. It is outbound
 * only: it takes no shell state and changes no rendered state. The server's
 * next turn:state message is what changes what is shown.
 */
export function fireIntent(params) {
  return createMessage("turn:shot", params);
}

/** The rendered state is exactly the last server message. */
export function renderedState(state) {
  return state.serverState;
}

/**
 * Build the plain-data frame input for the renderer from the shell state.
 * Pure and deterministic: the same shell state always yields the same frame
 * input; no DOM, no clock, no random source.
 */
export function buildRenderState(state = {}) {
  const terrain = state.terrain ?? createTerrain();
  const heights = terrain.heights;
  const cellSize = terrain.cellSize;
  const players = Array.isArray(state.players) ? state.players : [];
  const placements =
    players.length > 0
      ? assignSpawnPositions(DEFAULT_MAP.id, players.length, "ordered", 0)
          .placements
      : [];
  const mobiles = players.map((player, index) => {
    const placement = placements[index % placements.length];
    const col = Math.max(
      0,
      Math.min(heights.length - 1, Math.floor(placement.x / cellSize)),
    );
    return {
      id: player.id ?? String(player.slot),
      typeId: Number.isInteger(player.typeId) ? player.typeId : player.slot ?? 0,
      x: placement.x,
      y: heights[col] * cellSize - 12,
      seatColor: player.team === "right" ? "#4DA6FF" : "#FF4D4D",
    };
  });
  return {
    camera: { x: 0, y: 0 },
    progress: Math.max(0, Math.min(1, (state.turn ?? 0) / MATCH_TURN_LIMIT)),
    weather: state.weatherMask ?? 0,
    terrain: { heights },
    mobiles,
    projectiles: [],
  };
}

/** Create a shell controller over the pure state. No DOM, no network. */
export function createShell(overrides = {}) {
  let state = createShellState(overrides);
  return {
    getState() {
      return state;
    },
    renderedState() {
      return renderedState(state);
    },
    fire(params) {
      // Sending intent never mutates the rendered state.
      return fireIntent(params);
    },
    receive(message) {
      state = applyServerMessage(state, message);
      return state;
    },
    setConnection(status) {
      state = { ...state, connection: status };
      return state;
    },
    setRenderer(renderer, fallback = false) {
      state = { ...state, renderer, rendererFallback: fallback };
      return state;
    },
  };
}

/** The renderer requested by a query string: "2d" by default. */
export function requestedRenderer(search = "") {
  const params = new URLSearchParams(search);
  return params.get("renderer") === "three" ? "three" : "2d";
}

// Guarded dynamic imports of the art lane's renderer modules. These are the
// ONLY references into the art lane's directories — never static imports.
async function loadRendererModule(name) {
  try {
    if (name === "three") {
      return await import("./render/three.js");
    }
    return await import("./render/canvas2d.js");
  } catch (err) {
    return null;
  }
}

async function tryInitialise(loader, canvas) {
  if (typeof loader !== "function") return null;
  try {
    const module = await loader();
    if (!module) return null;
    let instance = null;
    if (typeof module.init === "function") {
      instance = await module.init(canvas);
    } else if (typeof module.mount === "function") {
      instance = await module.mount(canvas);
    }
    return { module, instance };
  } catch (err) {
    return null;
  }
}

/**
 * Select the renderer for a query string. Canvas 2D is the default and the
 * fallback: ?renderer=three is attempted first, and if it cannot initialise
 * (missing module or a thrown init) the 2D renderer is selected. The selected
 * result for the 2D path is identical with and without the parameter.
 */
export async function selectRenderer({
  search = "",
  canvas = null,
  loaders = {},
} = {}) {
  const requested = requestedRenderer(search);
  const load2d = loaders["2d"] ?? (() => loadRendererModule("2d"));
  const load3d = loaders["three"] ?? (() => loadRendererModule("three"));

  if (requested === "three") {
    const three = await tryInitialise(load3d, canvas);
    if (three) {
      return Object.freeze({ id: "three", module: three.module, instance: three.instance });
    }
  }

  const two = await tryInitialise(load2d, canvas);
  if (!two) {
    throw new Error("client: the 2D renderer could not be initialised");
  }
  return Object.freeze({ id: "2d", module: two.module, instance: two.instance });
}
