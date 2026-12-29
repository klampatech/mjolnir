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

  async function mountInto(containerId, id, state) {
    const container = doc?.getElementById ? doc.getElementById(containerId) : null;
    if (!container || !id) return;
    try {
      const screen = await instantiateScreen(id, { state, flow, shell, ...handlers });
      const element = screen.render(doc);
      container.replaceChildren(element);
    } catch (err) {
      // A screen that cannot be built must not take the page down with it.
      container.replaceChildren();
      if (globalThis) globalThis.__mjolnirScreenError = String(err?.message ?? err);
    }
  }

  async function syncScreens() {
    const flowState = flow.getState();
    if (flowState.screen !== mounted.screen) {
      mounted.screen = flowState.screen;
      await mountInto("room-mount", flowState.screen, flowState);
      // The canvas IS the battle's view. Every other screen is the view.
      if (canvas && canvas.style) {
        canvas.style.display = flowState.screen === "battle" ? "block" : "none";
      }
    }
    if (flowState.overlay !== mounted.overlay) {
      mounted.overlay = flowState.overlay;
      await mountInto("hud-mount", flowState.overlay, flowState);
    }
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
        syncScreens();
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
