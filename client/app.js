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

import { createMessage, isFlightPath } from "../shared/protocol.js";
import { MATCH_TURN_LIMIT, isTurnsRemainingNotice } from "../shared/turn.js";
import {
  DEFAULT_STAGE_TOGGLES,
  normaliseStageToggles,
} from "../shared/stage.js";
import {
  DEFAULT_MAP,
  MAP_BY_ID,
  assignSpawnPositions,
  carveCrater,
  createTerrainForMap,
  surfaceYAtColumn,
} from "../shared/terrain.js";
import { DEFAULT_THEME, themeFor } from "../art/src/themes/index.js";
import { sceneFor } from "../art/src/scenes/index.js";
import { placeProps } from "../art/src/scenes/props.js";

// ------------------------------------------------------------------ B40: screens
// The screen registry and the flow state machine. The modules themselves live
// in client/ui/ and are loaded only through the guarded dynamic import below
// (this module stays importable and testable without a DOM).

export const BOOT_SCREEN = "title";

export const SCREEN_REGISTRY = Object.freeze([
  Object.freeze({ id: "title", kind: "screen", titleKey: "title.play" }),
  Object.freeze({ id: "loading", kind: "screen", titleKey: "loading.title" }),
  Object.freeze({ id: "serverSelect", kind: "screen", titleKey: "serverSelect.title" }),
  Object.freeze({ id: "roomList", kind: "screen", titleKey: "roomList.title" }),
  Object.freeze({ id: "readyRoom", kind: "screen", titleKey: "readyRoom.title" }),
  Object.freeze({ id: "battle", kind: "screen", titleKey: "battle.title" }),
  Object.freeze({ id: "results", kind: "screen", titleKey: "results.title" }),
  Object.freeze({ id: "store", kind: "screen", titleKey: "store.title" }),
  Object.freeze({ id: "settings", kind: "screen", titleKey: "settings.title" }),
  Object.freeze({ id: "help", kind: "screen", overlayCapable: true, titleKey: "help.title" }),
  Object.freeze({ id: "chat", kind: "overlay", titleKey: "chat.title" }),
  Object.freeze({ id: "notice", kind: "overlay", titleKey: "notice.title" }),
  Object.freeze({ id: "pause", kind: "overlay", titleKey: "pause.title" }),
  Object.freeze({ id: "spectator", kind: "overlay", titleKey: "spectator.title" }),
]);

export const SCREEN_IDS = Object.freeze(SCREEN_REGISTRY.map((entry) => entry.id));
export const OVERLAY_IDS = Object.freeze(
  SCREEN_REGISTRY.filter((entry) => entry.kind === "overlay").map((entry) => entry.id),
);

// The flow graph. Every node is reachable from the boot screen and every
// node has a way out (a screen can be left; an overlay can be closed or
// dismissed back to the screen underneath).
export const FLOW_TRANSITIONS = Object.freeze({
  title: Object.freeze(["loading", "serverSelect", "settings", "help", "store"]),
  serverSelect: Object.freeze(["roomList", "title"]),
  loading: Object.freeze(["roomList", "serverSelect", "title"]),
  roomList: Object.freeze(["readyRoom", "title"]),
  readyRoom: Object.freeze(["battle", "roomList"]),
  battle: Object.freeze([
    "results",
    "pause",
    "chat",
    "help",
    "spectator",
    "notice",
  ]),
  results: Object.freeze(["title", "loading", "readyRoom", "roomList"]),
  store: Object.freeze(["title", "roomList"]),
  settings: Object.freeze(["title"]),
  help: Object.freeze(["title", "battle"]),
  chat: Object.freeze(["battle"]),
  notice: Object.freeze(["battle"]),
  pause: Object.freeze(["battle", "settings", "help", "title"]),
  spectator: Object.freeze(["battle", "results", "title"]),
});

function registryEntry(id) {
  return SCREEN_REGISTRY.find((entry) => entry.id === id) ?? null;
}

/**
 * The client screen flow: a pure state machine over the registry. Boot
 * lands on the title screen. Overlays are held beside the screen underneath
 * (opening help in a battle never leaves the match).
 */
export function createScreenFlow(options = {}) {
  const initial = options.initial ?? BOOT_SCREEN;
  if (!SCREEN_IDS.includes(initial)) {
    throw new RangeError(`unknown boot screen "${initial}"`);
  }
  let state = Object.freeze({ screen: initial, overlay: null, result: null });

  const api = {
    getState() {
      return state;
    },
    get screen() {
      return state.screen;
    },
    get overlay() {
      return state.overlay;
    },
    activeViews() {
      return state.overlay ? [state.screen, state.overlay] : [state.screen];
    },
    canGo(target) {
      if (!SCREEN_IDS.includes(target)) return false;
      const from = state.overlay ?? state.screen;
      const edges = FLOW_TRANSITIONS[from] ?? [];
      return edges.includes(target);
    },
    go(target) {
      if (!SCREEN_IDS.includes(target)) return false;
      const entry = registryEntry(target);
      if (state.overlay) {
        const edges = FLOW_TRANSITIONS[state.overlay] ?? [];
        if (!edges.includes(target)) return false;
        if (target === state.screen) {
          state = Object.freeze({ ...state, overlay: null });
          return true;
        }
        if (entry && (entry.kind === "overlay" || entry.overlayCapable)) {
          state = Object.freeze({ ...state, overlay: target });
          return true;
        }
        state = Object.freeze({ ...state, screen: target, overlay: null });
        return true;
      }
      const edges = FLOW_TRANSITIONS[state.screen] ?? [];
      if (!edges.includes(target)) return false;
      if (entry && entry.kind === "overlay") {
        state = Object.freeze({ ...state, overlay: target });
        return true;
      }
      if (entry && entry.overlayCapable && state.screen !== "title") {
        state = Object.freeze({ ...state, overlay: target });
        return true;
      }
      state = Object.freeze({ ...state, screen: target, overlay: null });
      return true;
    },
    openOverlay(id) {
      if (!SCREEN_IDS.includes(id)) return false;
      const entry = registryEntry(id);
      if (!entry || !(entry.kind === "overlay" || entry.overlayCapable)) return false;
      state = Object.freeze({ ...state, overlay: id });
      return true;
    },
    closeOverlay() {
      if (!state.overlay) return false;
      state = Object.freeze({ ...state, overlay: null });
      return true;
    },
    enterResults(payload) {
      if (state.screen !== "battle" || state.overlay !== null) return false;
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) return false;
      state = Object.freeze({
        ...state,
        screen: "results",
        overlay: null,
        result: clonePlain(payload),
      });
      return true;
    },
  };
  return api;
}

// B94: the resolved screen module is cached after its first successful
// import. Every battle re-render mounts the battle screen again, and in
// Chromium each `await import()` of an already-loaded module still took
// 50-150 ms, leaving the HUD a message behind the server; a cached module
// renders in ~5 ms. A failed import is never cached (the guarded fallback
// must keep working). The namespace is the module itself — nothing is
// copied or mutated.
const screenModuleCache = new Map();

async function loadScreenModule(name) {
  if (screenModuleCache.has(name)) return screenModuleCache.get(name);
  try {
    const module = await import(`./ui/${name}.js`);
    if (module && typeof module.createScreen === "function") {
      screenModuleCache.set(name, module);
    }
    return module;
  } catch (err) {
    return null;
  }
}

/**
 * B53: load a screen module into the browser's module cache ahead of time.
 * A connection-loss notice must be renderable even after the game host (which
 * may also be serving the page) has gone away — a dynamic import at that
 * moment would fail on the dead server and log a resource error.
 */
export async function preloadScreen(id) {
  if (!SCREEN_IDS.includes(id)) return false;
  const module = await loadScreenModule(id);
  return Boolean(module && typeof module.createScreen === "function");
}

/** Load one screen module through the guarded dynamic import and build it. */
export async function instantiateScreen(id, options = {}) {
  if (!SCREEN_IDS.includes(id)) {
    throw new RangeError(`unknown screen "${id}"`);
  }
  const module = await loadScreenModule(id);
  if (!module || typeof module.createScreen !== "function") {
    throw new Error(`screen "${id}" has no createScreen`);
  }
  return module.createScreen(options);
}

/** The shell's initial state. Pure data; no DOM. */
export function createShellState(overrides = {}) {
  return {
    renderer: "2d",
    rendererFallback: false,
    connection: "disconnected",
    roomId: null,
    players: [],
    teams: { cinder: [], tide: [] },
    ready: {},
    turnOrder: [],
    turn: 0,
    turnCounter: 0,
    activeSlot: null,
    // B129: the server's own answer to "which player am I" — the `you`
    // field of the addressed turn:state (the id assigned at room:join).
    selfPlayerId: null,
    weatherMask: 0,
    wind: { force: 0, angle: 0 },
    // B86: the server's stage choice (mapId + feature toggles); the stage
    // screen renders these and the shared/stage.js hazards.
    stageToggles: DEFAULT_STAGE_TOGGLES,
    turnNotice: false,
    serverState: null,
    damageEvents: [],
    // B33: server-owned terrain + crater ops rendered by the client shell.
    terrain: null,
    craters: [],
    shotResults: [],
    // B132: each player's position in the PREVIOUS server state, so the
    // mobile's `moving` flag and walk phase come from actual displacement.
    previousPositions: {},
    // B40: the server's result payload and the server notices in arrival
    // order; both are read from the server, never computed locally.
    serverResult: null,
    notices: [],
    // B112: the Warden's match state (the server's player-row `warden`
    // payload) and the latest server Warden event the client plays back.
    wardenState: null,
    wardenEvent: null,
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
  // B132: remember where every mobile was BEFORE this server message; the
  // render state compares the new x against it to derive movement.
  const previousPositions = {};
  for (const player of Array.isArray(state.players) ? state.players : []) {
    const key = player?.id ?? String(player?.slot);
    if (Number.isFinite(player?.x) && Number.isFinite(player?.y)) {
      previousPositions[key] = { x: player.x, y: player.y };
    }
  }
  const next = { ...state, serverState: clonePlain(message), previousPositions };
  switch (message.type) {
    case "turn:state": {
      const players = Array.isArray(message.players)
        ? message.players.map((player) => ({ ...player }))
        : [];
      const teams = { cinder: [], tide: [] };
      const ready = {};
      for (const player of players) {
        const id = player.id ?? String(player.slot);
        const team = player.team === "tide" ? "tide" : "cinder";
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
      // B129: the server addresses each client's copy of turn:state with its
      // own player id. Keep the last server-issued id when a state frame
      // omits it (the shared stateMessage carries no recipient).
      if (typeof message.you === "string" && message.you.length > 0) {
        next.selfPlayerId = message.you;
      }
      if (typeof message.mapId === "string" && MAP_BY_ID[message.mapId]) {
        next.mapId = message.mapId;
      }
      // B63: the wind is the server's per-turn state; the HUD renders it
      // verbatim (never a client-side roll).
      next.wind = message.wind ? clonePlain(message.wind) : { force: 0, angle: 0 };
      next.turnNotice = isTurnsRemainingNotice(message.turn, MATCH_TURN_LIMIT);
      // B112: the Warden's match state rides on every player row (like the
      // forecast); the shell keeps the server's value verbatim.
      const wardenRow = players.find(
        (player) => player && player.warden && typeof player.warden === "object",
      )?.warden;
      if (wardenRow) next.wardenState = clonePlain(wardenRow);
      break;
    }
    case "turn:order": {
      next.turnOrder = Array.isArray(message.order) ? [...message.order] : [];
      next.activeSlot = message.activeSlot;
      break;
    }
    case "room:stage": {
      // B86: the server's authoritative stage choice — the map and the
      // eight feature toggles. Both ends read the same stage model.
      if (typeof message.mapId === "string" && MAP_BY_ID[message.mapId]) {
        next.mapId = message.mapId;
      }
      try {
        next.stageToggles = normaliseStageToggles(
          message.toggles ?? {},
          next.stageToggles ?? DEFAULT_STAGE_TOGGLES,
        );
      } catch {
        // A malformed toggle object never corrupts the rendered state.
        next.stageToggles = next.stageToggles ?? DEFAULT_STAGE_TOGGLES;
      }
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
      let serverResult = state.serverResult ?? null;
      const notices = [...(state.notices ?? [])];
      // B81: the roster updates on battle:damage too — a damage hit carries
      // the server's post-hit HP/shield/alive for each combatant it hit, so
      // bind those onto the shell's players (the following turn:state is
      // still the authority and overwrites them with its own values).
      const players = Array.isArray(state.players)
        ? state.players.map((player) => ({ ...player }))
        : [];
      let playersChanged = false;
      for (const event of events) {
        if (event.type === "damage" && Array.isArray(event.hits)) {
          for (const hit of event.hits) {
            const target = players.find(
              (player) =>
                (hit?.id !== undefined && player?.id === hit.id) ||
                (hit?.slot !== undefined && player?.slot === hit.slot),
            );
            if (!target) continue;
            if (typeof hit.hpAfter === "number") target.hp = hit.hpAfter;
            if (typeof hit.shieldAfter === "number") target.shield = hit.shieldAfter;
            if (typeof hit.dead === "boolean") target.alive = !hit.dead;
            playersChanged = true;
          }
        } else if (event.type === "fall" && Array.isArray(event.falls)) {
          // B84: the crater removed the ground; bind the server's fall to the
          // shell players (new y, and the instant dead state on a fall out
          // of the world — no HP damage number).
          for (const fall of event.falls) {
            const target = players.find(
              (player) =>
                (fall?.id !== undefined && player?.id === fall.id) ||
                (fall?.slot !== undefined && player?.slot === fall.slot),
            );
            if (!target) continue;
            if (typeof fall.toY === "number") target.y = fall.toY;
            if (fall.dead) target.alive = false;
            playersChanged = true;
          }
        } else if (event.type === "return" && Array.isArray(event.swaps)) {
          // B86: the Return stage toggle swapped two players' positions.
          // Bind both endpoints so both clients see the swap on the event
          // frame as well as in the following turn:state.
          for (const swap of event.swaps) {
            const target = players.find(
              (player) =>
                (swap?.id !== undefined && player?.id === swap.id) ||
                (swap?.slot !== undefined && player?.slot === swap.slot),
            );
            if (!target) continue;
            if (typeof swap.toX === "number") target.x = swap.toX;
            if (typeof swap.toY === "number") target.y = swap.toY;
            playersChanged = true;
          }
        } else if (event.type === "result") {
          // The server's result payload rides as a typed entry in the open
          // events array; the results screen renders exactly this payload.
          let payload = event;
          if (event.result && typeof event.result === "object" && !Array.isArray(event.result)) {
            payload = event.result;
          } else {
            const { type: _resultType, ...rest } = event;
            payload = rest;
          }
          serverResult = clonePlain(payload);
        } else if (event.type === "notice") {
          const { type: _noticeType, ...rest } = event;
          notices.push(clonePlain(rest));
        } else if (event.type === "terrain" && Array.isArray(event.heights)) {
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
        } else if (event.type === "warden") {
          // B112: the server's Warden strike event — the client plays it
          // back and computes nothing. The hits update the roster's HP/
          // shield/dead like a blast hit; the next turn:state is authority.
          next.wardenEvent = clonePlain(event);
          if (Array.isArray(event.hits)) {
            for (const hit of event.hits) {
              const target = players.find(
                (player) =>
                  (hit?.id !== undefined && player?.id === hit.id) ||
                  (hit?.slot !== undefined && player?.slot === hit.slot),
              );
              if (!target) continue;
              if (typeof hit.hpAfter === "number") target.hp = hit.hpAfter;
              if (typeof hit.shieldAfter === "number") target.shield = hit.shieldAfter;
              if (typeof hit.dead === "boolean") target.alive = !hit.dead;
              playersChanged = true;
            }
          }
          if (Number.isInteger(event.nextLevel)) {
            next.wardenState = {
              ...(next.wardenState && typeof next.wardenState === "object" ? next.wardenState : {}),
              level: event.nextLevel,
            };
          }
        }
      }
      next.terrain = terrain;
      next.craters = craters;
      next.shotResults = shotResults;
      next.serverResult = serverResult;
      next.notices = notices;
      if (playersChanged) next.players = players;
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

/** Build the client's move INTENT (B71) — the server decides the result. */
export function moveIntent(direction) {
  return createMessage("turn:move", { direction });
}

/** Build the client's stage INTENT (B86) — the server decides the stage. */
export function stageIntent(mapId, toggles = DEFAULT_STAGE_TOGGLES) {
  return createMessage("room:stage", {
    mapId,
    toggles: normaliseStageToggles(toggles),
  });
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
export function buildRenderState(state = {}, renderOverrides = {}) {
  // B89: the barrel aims with the player's real aim, and the shot's own
  // recoil / kick / flash are a pure function of seconds-since-shot;
  // both ride the render overrides (the simulation never sees them).
  const aimOverride =
    renderOverrides && typeof renderOverrides === "object"
      ? renderOverrides.aim ?? null
      : null;
  const shotFxOverride =
    renderOverrides && typeof renderOverrides === "object"
      ? renderOverrides.shotFx ?? null
      : null;
  // B68: the renderer reads the selected map's seeded height profile (or the
  // server's synced terrain when one has arrived), so picture and simulation
  // agree.
  const requestedStage = state.mapId ?? state.serverState?.mapId ?? DEFAULT_MAP.id;
  const stage = MAP_BY_ID[requestedStage] ? requestedStage : DEFAULT_MAP.id;
  const terrain = state.terrain ?? createTerrainForMap(stage);
  const heights = terrain.heights;
  const cellSize = terrain.cellSize;
  const players = Array.isArray(state.players) ? state.players : [];
  const placements =
    players.length > 0
      ? assignSpawnPositions(stage, players.length, "ordered", 0).placements
      : [];
  // B84: a fall is animated by the client from the server's fall event
  // (fromY -> toY); during the animation the renderer is handed an override
  // for that mobile's y and draws it even while the shell already holds the
  // instant dead state. Without an override, dead mobiles are not drawn.
  const mobileOverrides =
    renderOverrides && typeof renderOverrides === "object"
      ? renderOverrides.mobiles ?? null
      : null;
  const overrideFor = (player, index) => {
    if (!mobileOverrides) return null;
    const key = player.id ?? String(player.slot);
    return (
      mobileOverrides[key] ??
      (player.slot !== undefined ? mobileOverrides[player.slot] : undefined) ??
      mobileOverrides[index] ??
      null
    );
  };
  const mobiles = players
    .map((player, index) => ({ player, index }))
    .filter(({ player, index }) => {
      const override = overrideFor(player, index);
      if (override && typeof override.alive === "boolean") return override.alive;
      return player.alive !== false;
    })
    .map(({ player, index }) => {
      const placement = placements[index % placements.length];
      const override = overrideFor(player, index);
      const id = player.id ?? String(player.slot);
      const serverX = Number.isFinite(player.x) ? player.x : placement.x;
      const col = Math.max(
        0,
        Math.min(heights.length - 1, Math.floor(serverX / cellSize)),
      );
      const serverY =
        override && Number.isFinite(override.y)
          ? override.y
          : Number.isFinite(player.y)
            ? player.y
            : surfaceYAtColumn(heights, col);
      // B132: the mobile's frame position (a move playback override when the
      // client is walking it between two server states, otherwise the server
      // x) and its ACTUAL displacement from the previous position — there is
      // no hand-set `moving` flag. A frame whose x did not change is still.
      const x = override && Number.isFinite(override.x) ? override.x : serverX;
      const previous = state.previousPositions?.[id];
      const previousX =
        override && Number.isFinite(override.previousX)
          ? override.previousX
          : previous && Number.isFinite(previous.x)
            ? previous.x
            : x;
      const displacement = x - previousX;
      const moving = Math.abs(displacement) > 1e-6;
      const walkDistance =
        override && Number.isFinite(override.walkDistance)
          ? Math.abs(override.walkDistance)
          : Math.abs(displacement);
      return {
        id,
        typeId: Number.isInteger(player.typeId) ? player.typeId : player.slot ?? 0,
        x,
        y: serverY,
        moving,
        walkDistance,
        // B116: the server's facing when it sends one (a move turns the
        // mobile); the spawn side is the fallback for a state without it.
        facing:
          player.facing ?? (placement.side === "left" ? "right" : "left"),
        seatColor: player.team === "tide" ? "#4DA6FF" : "#FF4D4D",
      };
    });
  // B58/B91: the trajectory is the SERVER's last shot payload — its
  // launch, landing, angle AND the flight path the server actually stepped
  // the projectile through. The client computes no flight path and invents
  // no arc: the renderer draws the server's path, and the projectile
  // playback below samples that same path.
  const shots = Array.isArray(state.shotResults) ? state.shotResults : [];
  const lastShot = shots.length > 0 ? shots[shots.length - 1] : null;
  const shotPath =
    lastShot && isFlightPath(lastShot.path)
      ? lastShot.path.map((point) => ({ x: point.x, y: point.y }))
      : null;
  const trajectory =
    lastShot && lastShot.launch && lastShot.landing
      ? {
          typeId: lastShot.typeId,
          shot: lastShot.shot,
          angle: lastShot.angle,
          power: lastShot.power,
          launch: { ...lastShot.launch },
          landing: { ...lastShot.landing },
          ticks: lastShot.ticks,
          timeSeconds: lastShot.timeSeconds,
          path: shotPath,
        }
      : null;
  // B91: the projectile is a PLAYBACK of the server's flight path. The
  // elapsed time is a render override supplied by the caller (boot's
  // playback timer); the shell's position is sampled from the server's
  // path — it is never simulated, aimed or interpolated from two endpoints.
  const flightOverride =
    renderOverrides &&
    typeof renderOverrides === "object" &&
    renderOverrides.flight &&
    typeof renderOverrides.flight === "object"
      ? renderOverrides.flight
      : null;
  let projectiles = [];
  if (shotPath && flightOverride && Number.isFinite(flightOverride.seconds)) {
    const span = shotPath.length - 1;
    const duration = Number.isFinite(lastShot.timeSeconds)
      ? lastShot.timeSeconds
      : span * 0.05;
    const seconds = Math.max(0, Math.min(duration, flightOverride.seconds));
    const ticksElapsed = duration > 0 ? (seconds / duration) * span : span;
    const index = Math.max(0, Math.min(span, Math.floor(ticksElapsed)));
    const next = Math.min(span, index + 1);
    const frac = ticksElapsed - Math.floor(ticksElapsed);
    const from = shotPath[index];
    const to = shotPath[next];
    projectiles = [
      {
        id: `shot-${shots.length - 1}`,
        typeId: lastShot.typeId,
        x: from.x + (to.x - from.x) * frac,
        y: from.y + (to.y - from.y) * frac,
        // B92: the shell's own motion is a pure function of the flight's
        // elapsed seconds; the trail designs ride the recent path points
        // behind the shell (the server's path, never an invented arc).
        seconds,
        trail: shotPath.slice(Math.max(0, index - 5), index + 1),
      },
    ];
  }

  // B90: the scene paints the level theme the SERVER's map names. The map
  // list (shared/terrain.js MAPS, synced from the server's mapId) carries
  // the theme id; art/src/themes/ holds the generated theme data. Both
  // clients in a room read the same server map, so they paint one theme.
  // (B89's interim cycle — the six themes across the eleven maps in order —
  // is superseded: each map NAMES its theme.)
  const map = MAP_BY_ID[stage] ?? DEFAULT_MAP;
  const theme = themeFor(map.theme) ?? DEFAULT_THEME;
  // B104: the scene is resolved by its id (the map's theme id), and its
  // surface props are anchored to the map's original column heights — a
  // carved column drops its prop.
  const scene = sceneFor(theme.id);
  const surfaceProps = scene
    ? placeProps(scene.props, map.heights ?? heights)
    : Object.freeze([]);
  const wardenFiring =
    renderOverrides && typeof renderOverrides === "object" && renderOverrides.wardenFiring !== undefined
      ? Boolean(renderOverrides.wardenFiring)
      : state.wardenFiring === true ||
        (state.warden && typeof state.warden === "object" && state.warden.firing === true);
  // B112: the Warden is the `warden` weather effect, present while active;
  // the server's match state carries the active flag and the level shown
  // next to the satellite. An undefined active flag keeps the art fixtures
  // (no server state) drawing the satellite as B124 did.
  const wardenState =
    state.wardenState && typeof state.wardenState === "object" ? state.wardenState : null;
  const wardenActiveOverride =
    renderOverrides && typeof renderOverrides === "object"
      ? renderOverrides.wardenActive
      : undefined;
  const wardenActive =
    wardenActiveOverride !== undefined
      ? Boolean(wardenActiveOverride)
      : wardenState
        ? wardenState.active === true
        : undefined;
  const wardenLevel =
    renderOverrides && Number.isInteger(renderOverrides.wardenLevel)
      ? renderOverrides.wardenLevel
      : wardenState && Number.isInteger(wardenState.level)
        ? wardenState.level
        : null;
  const wardenPlayback =
    renderOverrides &&
    typeof renderOverrides === "object" &&
    renderOverrides.warden &&
    typeof renderOverrides.warden === "object"
      ? renderOverrides.warden
      : null;
  return {
    camera: { x: 0, y: 0 },
    progress: Math.max(0, Math.min(1, (state.turn ?? 0) / MATCH_TURN_LIMIT)),
    weather: state.weatherMask ?? 0,
    stage,
    sceneId: scene ? scene.id : theme.id,
    terrain: { heights },
    aim: aimOverride,
    shotFx: shotFxOverride,
    theme,
    mobiles,
    projectiles,
    trajectory,
    surfaceProps,
    wardenFiring,
    wardenActive,
    wardenLevel,
    warden: wardenPlayback,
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
    move(direction) {
      // B71: movement is intent only — the server answers with turn:state.
      return moveIntent(direction);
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
