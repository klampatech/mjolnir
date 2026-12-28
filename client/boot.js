// client/boot.js
//
// Owned by: B23 — the boot sequence that wires the shell, the renderer
// selection and the network layer together.
//
// Importing this module performs no network call and no DOM work: boot() is
// called explicitly, and in a browser the auto-boot below runs only once the
// DOM is present. The shell state itself lives in client/app.js and is
// importable without a DOM.

import { createShell, selectRenderer } from "./app.js";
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

  let net = null;
  if (connect) {
    net = new NetClient({
      url,
      WebSocketImpl,
      roomId,
      displayName,
      onState: (message) => shell.receive(message),
      onError: () => shell.setConnection("error"),
    });
    shell.setConnection("connecting");
    try {
      await net.connect();
      shell.setConnection("connected");
    } catch (err) {
      shell.setConnection("error");
      throw err;
    }
  }

  return { shell, renderer, net, canvas };
}

export default boot;

// Browser auto-boot: only when a real DOM exists (never at import in node).
if (typeof window !== "undefined" && typeof document !== "undefined") {
  const start = () => {
    boot().catch(() => {
      // A failed boot leaves the explicit error state; no clock/random branch.
    });
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    queueMicrotask(start);
  }
}
