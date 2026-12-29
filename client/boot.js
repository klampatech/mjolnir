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
import { TOKENS } from "../art/src/palette.js";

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

  // The stylesheet reads the SAME palette the components do: art/palette.json
  // is published as CSS custom properties, so a colour has one home and the
  // stylesheet cannot drift from the art.
  const root = doc?.documentElement;
  if (root && root.style && typeof root.style.setProperty === "function") {
    for (const [token, hex] of Object.entries(TOKENS)) {
      root.style.setProperty(`--mjolnir-${token.replace(".", "-")}`, hex);
    }
  }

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

  // Every flow change repaints the page.
  //
  // Without this the title screen's PLAY button moved the flow to
  // "loading" and NOTHING changed on the page: the screen was only ever
  // re-mounted when the SERVER sent a message, so a click looked dead.
  // The flow moves; the page must follow it.
  function navigate(change) {
    change();
    reconcile();
    return syncScreens();
  }

  const handlers = {
    onPlay: () => navigate(() => flow.go("loading")),
    onStore: () => navigate(() => flow.go("store")),
    onSettings: () => navigate(() => flow.go("settings")),
    onHelp: () => navigate(() => flow.go("help")),
    onOpenHelp: () => navigate(() => flow.openOverlay("help")),
    onOpenChat: () => navigate(() => flow.openOverlay("chat")),
    onOpenSpectator: () => navigate(() => flow.openOverlay("spectator")),
    onPause: () => navigate(() => flow.openOverlay("pause")),
    onResume: () => navigate(() => flow.closeOverlay()),
    onDismiss: () => navigate(() => flow.closeOverlay()),
    onClose: () => navigate(() => flow.closeOverlay()),
    onCancel: () => navigate(() => flow.closeOverlay()),
    onBack: () =>
      navigate(() => (flow.overlay ? flow.closeOverlay() : flow.go("title"))),
    onJoin: () => navigate(() => flow.go("readyRoom")),
    onCreate: () => navigate(() => flow.go("readyRoom")),
    onLeave: () => navigate(() => flow.go("roomList")),
    onPlayAgain: () => navigate(() => flow.go("title")),
    onCredits: () => {},
    onSignIn: () => {},
    onSend: () => {},
    onChange: () => {},
    onChannelChange: () => {},
    onEquip: () => {},
    // The room screen's buttons emit PROTOCOL MESSAGES ("room:ready",
    // "room:team"); they go to the server, never to the client state.
    onIntent: (message) => {
      try {
        net.sendIntent(message);
      } catch (err) {
        if (globalThis) globalThis.__mjolnirIntentError = String(err?.message ?? err);
      }
    },
  };

  const mounted = { screen: null, overlay: null };

  /**
   * The room's state as the screens read it: the players with the names
   * the room screen shows, and the local player's slot. Every number of
   * it comes from the server's "turn:state" — the client computes none.
   */
  function roomStateFor(shellState) {
    const players = (shellState.players ?? []).map((player) => ({
      ...player,
      name: player.displayName ?? player.name ?? "?",
    }));
    const localSlot = players.findIndex(
      (player) => player.displayName === displayName,
    );
    return {
      ...shellState,
      players,
      localSlot: localSlot >= 0 ? localSlot : 0,
    };
  }

  async function mountInto(containerId, id, state) {
    const container = doc?.getElementById ? doc.getElementById(containerId) : null;
    if (!container || !id) return;
    try {
      const screen = await instantiateScreen(id, {
        state,
        roomState: roomStateFor(shell.getState()),
        handlers,
        flow,
        shell,
        ...handlers,
      });
      const element = screen.render(doc);
      container.replaceChildren(element);
    } catch (err) {
      // A screen that cannot be built must not take the page down with it.
      container.replaceChildren();
      if (globalThis) globalThis.__mjolnirScreenError = String(err?.message ?? err);
    }
  }

  /**
   * Move the flow as far as the server's news allows.
   *
   * The title screen waits for the player: the client joins the room the
   * moment the socket opens, so the room's state is already known when
   * PLAY is pressed, and a flow that followed the messages alone would
   * walk past the title screen before the player ever saw it.
   */
  function reconcile() {
    const screen = flow.screen;
    if (screen === "title") return;
    if (screen === "loading" && roomKnown) {
      advanceTo("readyRoom");
      return;
    }
    if (screen === "readyRoom" && matchStarted) {
      advanceTo("battle");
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

  // The server drives the flow, by the messages it ACTUALLY sends.
  //
  // The client sends intent (room:join, room:ready) and the server answers
  // with STATE: "turn:state" carries the room's players, teams, ready flags
  // and the turn order, and "turn:order" means the match is running. The
  // client never receives "room:join" or "room:ready" back — those are
  // client->server types, and the client's guard rightly rejects a server
  // that sends one.
  const FLOW_BY_MESSAGE = {
    "turn:state": "readyRoom",
    "turn:order": "battle",
  };

  // What the server has told us. The client joins the room as soon as the
  // socket opens, so the room's state arrives BEFORE the player has
  // pressed PLAY — the flow must not move on that alone, or the title
  // screen is skipped and the player never sees it.
  let roomKnown = false;
  let matchStarted = false;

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
        if (message?.type === "turn:state") roomKnown = true;
        if (message?.type === "turn:order") matchStarted = true;
        reconcile();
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
