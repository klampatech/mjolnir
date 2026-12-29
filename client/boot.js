// client/boot.js
//
// Owned by: B23 — the boot sequence that wires the shell, the renderer
// selection and the network layer together.
//
// Importing this module performs no network call and no DOM work: boot() is
// called explicitly, and in a browser the auto-boot below runs only once the
// DOM is present. The shell state itself lives in client/app.js and is
// importable without a DOM.

import {
  buildRenderState,
  createShell,
  createScreenFlow,
  FLOW_TRANSITIONS,
  instantiateScreen,
  selectRenderer,
} from "./app.js";
import { NetClient, websocketUrl } from "./net.js";
import { getAimClamp } from "../shared/aim.js";

/**
 * Wire the client shell: select the renderer (Canvas 2D default/fallback),
 * create the shell state, and connect the WebSocket network layer.
 */
export async function boot(options = {}) {
  const {
    document: doc = globalThis.document,
    location: loc = globalThis.location,
    WebSocketImpl = globalThis.WebSocket,
    search = loc?.search ?? "",
    roomId = "lobby",
    displayName = "Player",
    url = websocketUrl(loc),
    loaders = {},
    connect = true,
  } = options;

  const canvas = doc?.getElementById ? doc.getElementById("game-canvas") : null;
  const renderer = await selectRenderer({ search, canvas, loaders });
  const shell = createShell({ renderer: renderer.id, rendererFallback: renderer.id === "2d" && /renderer=three/.test(search) });
  if (canvas && canvas.dataset) canvas.dataset.renderer = renderer.id;

  // ── the screens ──────────────────────────────────────────────────────────
  //
  // The shell had the screen registry and the flow, and the screen modules
  // existed, but NOTHING mounted a screen: the page showed a canvas and
  // nothing else. So the title screen — the first thing a player sees —
  // was never on the page.
  const flow = createScreenFlow();

  const handlers = {
    onPlay: () => flow.go("loading"),
    onStore: () => flow.go("store"),
    onSettings: () => flow.go("settings"),
    onHelp: () => flow.go("help"),
    onOpenHelp: () => flow.openOverlay("help"),
    onOpenChat: () => flow.openOverlay("chat"),
    onOpenSpectator: () => flow.openOverlay("spectator"),
    onPause: () => flow.openOverlay("pause"),
    onResume: () => flow.closeOverlay(),
    onDismiss: () => flow.closeOverlay(),
    onClose: () => flow.closeOverlay(),
    onCancel: () => flow.closeOverlay(),
    onBack: () => (flow.overlay ? flow.closeOverlay() : flow.go("title")),
    onJoin: () => flow.go("readyRoom"),
    onCreate: () => flow.go("readyRoom"),
    onLeave: () => flow.go("roomList"),
    onPlayAgain: () => flow.go("title"),
    onCredits: () => {},
    onSignIn: () => {},
    onSend: () => {},
    onChange: () => {},
    onChannelChange: () => {},
    onEquip: () => {},
  };

  const mounted = { screen: null, overlay: null };

  // ── the battle frame: the canvas with the HUD layered on top ──────────────
  //
  // The battle screen used to mount below the canvas, in normal flow, so
  // the frame a player saw was the canvas alone. B43 wraps the canvas in a
  // positioned stage and mounts the battle HUD into an overlay over it.
  let battleOverlay = null;
  if (doc && canvas && typeof doc.createElement === "function") {
    const parent = canvas.parentNode ?? (doc.getElementById ? doc.getElementById("app") : null);
    if (parent && typeof parent.insertBefore === "function" && typeof parent.appendChild === "function") {
      const stage = doc.createElement("div");
      stage.setAttribute("id", "battle-stage");
      stage.style.position = "relative";
      stage.style.display = "inline-block";
      stage.style.maxWidth = "100%";
      stage.style.lineHeight = "0";
      parent.insertBefore(stage, canvas);
      stage.appendChild(canvas);
      battleOverlay = doc.createElement("div");
      battleOverlay.setAttribute("id", "battle-overlay");
      battleOverlay.style.position = "absolute";
      battleOverlay.style.left = "0";
      battleOverlay.style.top = "0";
      battleOverlay.style.width = "100%";
      battleOverlay.style.height = "100%";
      battleOverlay.style.pointerEvents = "none";
      battleOverlay.style.lineHeight = "normal";
      stage.appendChild(battleOverlay);
    }
  }

  // The player's local aim input and power. These are INPUTS, not outcomes:
  // the widget clamps the pointer into the mobile's clamp and builds a
  // turn:shot intent; the server still decides everything that follows.
  const localAim = { mobile: null, shot: "S1", angle: null, power: 60 };

  function battleState() {
    const s = shell.getState();
    const players = Array.isArray(s.players) ? s.players : [];
    const activeSlot = s.activeSlot;
    const active =
      players.find((player) => player.slot === activeSlot) ??
      players.find((player) => player.slot === s.turnOrder?.[0]) ??
      players[0] ??
      null;
    const mobile = active && Number.isInteger(active.typeId) ? active.typeId : 0;
    const shot = localAim.shot;
    if (localAim.mobile !== mobile || localAim.angle === null) {
      let band;
      try {
        band = getAimClamp(mobile, shot);
      } catch (err) {
        band = getAimClamp(0, shot);
      }
      localAim.mobile = mobile;
      localAim.angle = band.min + Math.floor((band.max - band.min) / 2);
    }
    const wind = active?.wind ?? s.wind ?? { force: 0, angle: 0 };
    return {
      mobile,
      shot,
      angle: localAim.angle,
      power: localAim.power,
      tick: s.tick ?? 0,
      turn: s.turn ?? 0,
      delay: active?.delay ?? 0,
      wind,
      item: active?.item ?? null,
      items: Array.isArray(active?.items) ? active.items : null,
      forecast: active?.forecast ?? null,
      players,
      activeSlot: activeSlot ?? null,
      hp: active?.hp,
      shield: active?.shield,
      source: "server",
    };
  }

  const battleHandlers = {
    onAimChange: ({ angle, power }) => {
      localAim.angle = angle;
      localAim.power = power;
    },
    onFire: (message) => {
      if (net && typeof net.sendIntent === "function") net.sendIntent(message);
      return message;
    },
  };

  async function mountInto(containerId, id, state, extra = {}) {
    const container =
      id === "battle" && battleOverlay
        ? battleOverlay
        : doc?.getElementById
          ? doc.getElementById(containerId)
          : null;
    if (!container || !id) return;
    try {
      const screen = await instantiateScreen(id, { state, flow, shell, ...handlers, ...extra });
      const element = screen.render(doc);
      if (id === "battle" && element?.style) {
        element.style.position = "absolute";
        element.style.left = "0";
        element.style.top = "0";
        element.style.height = "100%";
      }
      container.replaceChildren(element);
    } catch (err) {
      // A screen that cannot be built must not take the page down with it.
      container.replaceChildren();
      if (globalThis) globalThis.__mjolnirScreenError = String(err?.message ?? err);
    }
  }

  async function syncScreens() {
    const flowState = flow.getState();
    const screenChanged = flowState.screen !== mounted.screen;
    if (screenChanged) {
      mounted.screen = flowState.screen;
      // The canvas IS the battle's view. Every other screen is the view.
      if (canvas && canvas.style) {
        canvas.style.display = flowState.screen === "battle" ? "block" : "none";
      }
    }
    // The battle HUD re-renders from the server state on every server
    // message (turn, delay, HP, roster), not only when the screen changes.
    if (screenChanged || flowState.screen === "battle") {
      const battle = flowState.screen === "battle";
      await mountInto(
        "room-mount",
        flowState.screen,
        battle ? battleState() : flowState,
        battle ? battleHandlers : {},
      );
    }
    if (flowState.overlay !== mounted.overlay) {
      mounted.overlay = flowState.overlay;
      await mountInto("hud-mount", flowState.overlay, flowState);
    }
  }

  let syncChain = Promise.resolve();
  function requestSync() {
    syncChain = syncChain.then(syncScreens, syncScreens);
    return syncChain;
  }

  // The server drives the flow: joining the room, reading up, and the turn
  // order are the three moments a player passes through.
  const FLOW_BY_MESSAGE = {
    "room:join": "roomList",
    "room:ready": "readyRoom",
    "turn:order": "battle",
  };

  /** The shortest path between two screens, over the flow's own edges. */
  function pathBetween(from, to) {
    if (from === to) return [to];
    const queue = [[from]];
    const seen = new Set([from]);
    while (queue.length) {
      const path = queue.shift();
      const head = path[path.length - 1];
      for (const next of FLOW_TRANSITIONS[head] ?? []) {
        if (seen.has(next)) continue;
        if (next === to) return [...path, next];
        seen.add(next);
        queue.push([...path, next]);
      }
    }
    return [];
  }

  /**
   * Walk the flow to a screen. The flow only allows its own edges, so a
   * jump from "title" to "battle" is walked through the screens in between
   * — the state machine is the contract, and it is not bypassed.
   */
  function advanceTo(target) {
    const path = pathBetween(flow.screen, target);
    if (!path.length) return false;
    for (const step of path.slice(1)) flow.go(step);
    return true;
  }

  const messages = [];
  let lastRendered = null;
  let lastRenderError = null;

  const draw = () => {
    if (!canvas || !renderer.instance || typeof renderer.instance.render !== "function") {
      return;
    }
    try {
      lastRendered = buildRenderState(shell.getState());
      renderer.instance.render(lastRendered);
      lastRenderError = null;
    } catch (err) {
      lastRenderError = String(err?.message ?? err);
    }
  };
  const publishConnection = () => {
    if (canvas && canvas.dataset) {
      canvas.dataset.connection = shell.getState().connection;
    }
  };

  let net = null;
  if (connect) {
    net = new NetClient({
      url,
      WebSocketImpl,
      roomId,
      displayName,
      onState: (message) => {
        messages.push(message);
        shell.receive(message);
        publishConnection();
        const target = FLOW_BY_MESSAGE[message?.type];
        if (target) advanceTo(target);
        requestSync();
        draw();
      },
      onError: () => {
        shell.setConnection("error");
        publishConnection();
      },
    });
    shell.setConnection("connecting");
    publishConnection();
    try {
      await net.connect();
      shell.setConnection("connected");
      publishConnection();
    } catch (err) {
      shell.setConnection("error");
      publishConnection();
      throw err;
    }
  }
  draw();
  await syncScreens();

  const api = {
    shell,
    flow,
    renderer,
    net,
    canvas,
    messages,
    aim: localAim,
    render: draw,
    getLastRendered: () => lastRendered,
    getLastRenderError: () => lastRenderError,
  };
  if (typeof globalThis === "object" && globalThis) {
    globalThis.__mjolnir = api;
  }
  return api;
}

export default boot;

// Browser auto-boot: only when a real DOM exists (never at import in node).
if (typeof window !== "undefined" && typeof document !== "undefined") {
  const start = () => {
    boot().catch((err) => {
      // A failed boot leaves the explicit error state; no clock/random branch.
      globalThis.__mjolnirBootError = String(err?.stack ?? err);
    });
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    queueMicrotask(start);
  }
}
