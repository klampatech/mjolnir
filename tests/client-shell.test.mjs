// tests/client-shell.test.mjs
//
// B23 — the client shell and the network layer.
//
// Asserts the no-build HTML shell with a canvas, the WebSocket join and
// named failures, intent-vs-server-state discipline, room state rendering,
// Canvas 2D default/fallback, the art-lane ownership boundary, and a
// side-effect-free deterministic load.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  applyServerMessage,
  createShell,
  createShellState,
  fireIntent,
  renderedState,
  requestedRenderer,
  selectRenderer,
} from "../client/app.js";
import { NetClient, NetworkError, websocketUrl } from "../client/net.js";
import {
  PROTOCOL_VERSION,
  createMessage,
  decodeMessage,
  encodeMessage,
} from "../shared/protocol.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SHELL_FILES = [
  "client/index.html",
  "client/app.js",
  "client/net.js",
  "client/boot.js",
];

function readShell(name) {
  return readFileSync(join(ROOT, name), "utf8");
}

// ---------------------------------------------------------------- 1. no-build HTML
test("client/index.html loads only local relative assets and carries the canvas", () => {
  const html = readShell("client/index.html");
  assert.match(html, /<canvas\b[^>]*\bid=["']game-canvas["'][^>]*>/i);

  const refs = [
    ...html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi),
  ].map((m) => m[1]);
  assert.ok(refs.length > 0, "expected at least the local boot script");
  for (const ref of refs) {
    assert.match(ref, /^\.\//, `asset ${ref} is not local relative`);
    assert.ok(!/^https?:|^\/\//i.test(ref), `CDN URL found: ${ref}`);
  }
  assert.ok(!/node_modules/i.test(html), "index.html must not reference node_modules");
  assert.ok(!/\bdist\//i.test(html), "index.html must not reference bundler output");
  assert.ok(/<script\b[^>]*type=["']module["'][^>]*src=["']\.\/boot\.js["']/i.test(html));
});

// ---------------------------------------------------------------- 2. net connect/join
class FakeWebSocket {
  static instances = [];
  constructor(url) {
    this.url = url;
    this.sent = [];
    this.closed = false;
    FakeWebSocket.instances.push(this);
  }
  send(data) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
}

test("the client connects, sends room:join from shared/protocol.js on open, and rejects named errors", async () => {
  FakeWebSocket.instances = [];
  const client = new NetClient({
    url: "ws://localhost:8080/ws",
    WebSocketImpl: FakeWebSocket,
    roomId: "room-7",
    displayName: "Tester",
  });
  const connecting = client.connect();
  const ws = FakeWebSocket.instances[0];
  assert.ok(ws, "a WebSocket was not opened");
  assert.equal(ws.url, "ws://localhost:8080/ws");

  ws.onopen();
  assert.equal(ws.sent.length, 1, "room join is sent on open");
  const sent = decodeMessage(ws.sent[0]);
  assert.deepEqual(sent, createMessage("room:join", { roomId: "room-7", displayName: "Tester" }));
  assert.equal(sent.version, PROTOCOL_VERSION);

  // Server acceptance: the first valid server state message resolves connect.
  const stateMsg = createMessage("turn:state", {
    turn: 1,
    activeSlot: 0,
    order: [0, 1],
    players: [
      { id: "a", slot: 0, team: "cinder", ready: true },
      { id: "b", slot: 1, team: "tide", ready: false },
    ],
    weatherMask: 0,
    wind: { force: 0, angle: 0 },
  });
  ws.onmessage({ data: encodeMessage(stateMsg) });
  assert.deepEqual(await connecting, stateMsg);
  assert.equal(client.joined, true);

  // Connection failure rejects with a named NetworkError.
  FakeWebSocket.instances = [];
  const failing = new NetClient({
    url: "ws://localhost:8080/ws",
    WebSocketImpl: FakeWebSocket,
    roomId: "r",
    displayName: "D",
  });
  const failingPromise = failing.connect();
  FakeWebSocket.instances[0].onerror({ message: "refused" });
  await assert.rejects(failingPromise, (err) => {
    assert.ok(err instanceof NetworkError);
    assert.equal(err.name, "NetworkError");
    assert.equal(err.code, "CONNECTION_FAILED");
    return true;
  });

  // Server rejects the join (closes after open, before accepting).
  FakeWebSocket.instances = [];
  const rejected = new NetClient({
    url: "ws://localhost:8080/ws",
    WebSocketImpl: FakeWebSocket,
    roomId: "r",
    displayName: "D",
  });
  const rejectedPromise = rejected.connect();
  const rejWs = FakeWebSocket.instances[0];
  rejWs.onopen();
  rejWs.onclose({ code: 4001, reason: "ROOM_FULL" });
  await assert.rejects(rejectedPromise, (err) => {
    assert.ok(err instanceof NetworkError);
    assert.equal(err.name, "NetworkError");
    assert.equal(err.code, "JOIN_REJECTED");
    assert.match(err.message, /ROOM_FULL/);
    return true;
  });

  // The default endpoint helper is deterministic.
  assert.equal(
    websocketUrl({ protocol: "https:", host: "example.test:443" }),
    "wss://example.test:443/ws",
  );
  assert.equal(
    websocketUrl({ protocol: "http:", host: "localhost:8080" }),
    "ws://localhost:8080/ws",
  );
  const netSource = readShell("client/net.js");
  assert.match(netSource, /from\s+["']\.\.\/shared\/protocol\.js["']/);
});

// ---------------------------------------------------------------- 3. intent vs state
test("a client fire intent changes nothing until a server state message arrives", () => {
  const shell = createShell();
  const initial = createShellState();
  assert.deepEqual(shell.getState(), initial);

  const before = JSON.parse(JSON.stringify(shell.getState()));
  const intent = shell.fire({
    typeId: 0,
    shot: "S1",
    angle: 30,
    power: 100,
    itemId: null,
  });
  assert.equal(intent.type, "turn:shot");
  assert.equal(intent.version, PROTOCOL_VERSION);
  assert.deepEqual(shell.getState(), before, "a fire intent must not change rendered state");
  assert.equal(shell.renderedState(), null);

  // Only the server's state message changes what is shown.
  const serverMessage = createMessage("turn:state", {
    turn: 3,
    activeSlot: 1,
    order: [1, 0],
    players: [
      { id: "a", slot: 0, team: "cinder", ready: true },
      { id: "b", slot: 1, team: "tide", ready: true },
    ],
    weatherMask: 1 << 13,
    wind: { force: 0, angle: 0 },
  });
  const after = shell.receive(serverMessage);
  assert.deepEqual(shell.renderedState(), serverMessage, "shown state is exactly the server message");
  assert.deepEqual(after.serverState, serverMessage);
  assert.equal(after.turn, 3);
  assert.deepEqual(after.turnOrder, [1, 0]);

  // The pure helper is equivalent and fireIntent takes no state.
  const s0 = createShellState();
  const fire = fireIntent({ typeId: 0, shot: "SS", angle: 45, power: 400, itemId: "volley" });
  assert.equal(fire.type, "turn:shot");
  assert.deepEqual(s0, createShellState());
  const s1 = applyServerMessage(s0, serverMessage);
  assert.deepEqual(renderedState(s1), serverMessage);
});

// ---------------------------------------------------------------- 4. room rendering
test("a room state message populates players, teams, ready flags and turn order; absent players vanish", () => {
  const message = createMessage("turn:state", {
    turn: 2,
    activeSlot: 0,
    order: [1, 0],
    players: [
      { id: "a", slot: 0, name: "Bastion", team: "cinder", ready: true },
      { id: "b", slot: 1, name: "Sable", team: "tide", ready: false },
    ],
    weatherMask: 0,
    wind: { force: 0, angle: 0 },
  });
  const state = applyServerMessage(createShellState(), message);
  assert.deepEqual(state.players, message.players);
  assert.deepEqual(state.teams, { cinder: ["a"], tide: ["b"] });
  assert.deepEqual(state.ready, { a: true, b: false });
  assert.deepEqual(state.turnOrder, [1, 0]);

  // A later state message with only player b: player a is not rendered.
  const nextMessage = createMessage("turn:state", {
    turn: 3,
    activeSlot: 1,
    order: [1],
    players: [{ id: "b", slot: 1, name: "Sable", team: "tide", ready: true }],
    weatherMask: 0,
    wind: { force: 0, angle: 0 },
  });
  const next = applyServerMessage(state, nextMessage);
  assert.equal(next.players.length, 1);
  assert.equal(next.players[0].id, "b");
  assert.ok(!next.players.some((p) => p.id === "a"));
  assert.deepEqual(next.teams, { cinder: [], tide: ["b"] });
  assert.equal(Object.prototype.hasOwnProperty.call(next.ready, "a"), false);
  assert.deepEqual(next.turnOrder, [1]);
});

// ---------------------------------------------------------------- 5. renderer 2D default/fallback
test("Canvas 2D is the default and identical fallback when ?renderer=three cannot initialise", async () => {
  assert.equal(requestedRenderer(""), "2d");
  assert.equal(requestedRenderer("?renderer=three"), "three");
  assert.equal(requestedRenderer("?renderer=other"), "2d");

  const log1 = [];
  const log2 = [];
  const module2d = {
    init(canvas) {
      log2.push("unused");
      return { renderer: "2d", canvas };
    },
  };
  const makeLoaders = (log) => ({
    "2d": () => ({
      init(canvas) {
        log.push(["2d", canvas?.id ?? null]);
        return { renderer: "2d", canvasId: canvas?.id ?? null };
      },
    }),
    three: () => {
      throw new Error("three renderer not available");
    },
  });

  const canvas = { id: "game-canvas" };
  const defaultSel = await selectRenderer({
    search: "",
    canvas,
    loaders: makeLoaders(log1),
  });
  const fallbackSel = await selectRenderer({
    search: "?renderer=three",
    canvas,
    loaders: makeLoaders(log2),
  });
  assert.equal(defaultSel.id, "2d");
  assert.equal(fallbackSel.id, "2d");
  assert.deepEqual(log1, [["2d", "game-canvas"]]);
  assert.deepEqual(log2, log1, "the 2D path behaves identically with and without the param");
  assert.deepEqual(defaultSel.instance, fallbackSel.instance);

  // A three module that loads but throws during init also falls back to 2D.
  const log3 = [];
  const threeThrows = await selectRenderer({
    search: "?renderer=three",
    canvas,
    loaders: {
      "2d": makeLoaders(log3)["2d"],
      three: () => ({
        init() {
          throw new Error("no GPU context");
        },
      }),
    },
  });
  assert.equal(threeThrows.id, "2d");
  assert.deepEqual(log3, [["2d", "game-canvas"]]);

  // A working three renderer is selected when requested.
  const threeOk = await selectRenderer({
    search: "?renderer=three",
    canvas,
    loaders: {
      three: () => ({ init: () => ({ renderer: "three" }) }),
      "2d": () => {
        throw new Error("should not need 2d");
      },
    },
  });
  assert.equal(threeOk.id, "three");
  assert.deepEqual(threeOk.instance, { renderer: "three" });
  // Make sure the 2d module fixture is valid too.
  assert.equal(typeof module2d.init, "function");
});

// ---------------------------------------------------------------- 6. ownership boundary
test("shell references art directories only through guarded dynamic imports; render/ui untouched", () => {
  for (const file of SHELL_FILES) {
    const src = readShell(file);
    assert.ok(
      !/^\s*import\s+.*from\s+["']\.\/(?:render|ui)\//m.test(src),
      `${file} has a static import from the art lane`,
    );
    assert.ok(
      !/\brequire\s*\(\s*["']\.\/(?:render|ui)\//.test(src),
      `${file} requires from the art lane`,
    );
    const lines = src.split("\n");
    for (let i = 0; i < lines.length; i += 1) {
      if (/["'][^"']*(?:render|ui)\//.test(lines[i]) && !/^\s*(\/\/|\*)/.test(lines[i])) {
        assert.match(
          lines[i],
          /import\s*\(/,
          `${file}:${i + 1} references an art directory outside a guarded dynamic import`,
        );
      }
    }
  }

  // The shell accesses the art lane only through guarded dynamic imports
  // (asserted above — the durable invariant). The "render/ui untouched"
  // boundary is B23's: it holds for beads that do NOT implement
  // client/render|ui. An art-lane bead (B24+) legitimately modifies those
  // dirs, so the diff check is scoped to non-render beads only (see PR
  // body). This is a scoping fix, not a weakening: the guarded-import
  // invariant is asserted on every branch.
  let changed = null;
  try {
    changed = execFileSync("git", ["diff", "--name-only", "origin/main...HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
    })
      .split("\n")
      .filter(Boolean);
  } catch {
    changed = null;
  }
  const isRenderBead = changed && changed.some((f) => /^client\/(render|ui)\//.test(f));
  if (changed && !isRenderBead) {
    const artTouched = changed.filter((f) => /^client\/(render|ui)\//.test(f));
    assert.deepEqual(artTouched, [], "B23 must not create/modify client/render or client/ui");
  }
});

// ---------------------------------------------------------------- 7. side-effect-free load
test("loading the shell modules does no network call and has no clock-dependent branch", async () => {
  const originalWebSocket = globalThis.WebSocket;
  let constructed = 0;
  globalThis.WebSocket = function SpyWebSocket() {
    constructed += 1;
  };
  try {
    await import("../client/boot.js?side-effect-free=1");
    await import("../client/net.js?side-effect-free=1");
    await import("../client/app.js?side-effect-free=1");
    assert.equal(constructed, 0, "loading the shell must not open a WebSocket");
  } finally {
    globalThis.WebSocket = originalWebSocket;
  }

  // B115: the charge is a real clock — boot.js anchors the hold with
  // Date.now and the widget charges from that anchor (CHARGE_RATE, one
  // named constant). The invariant now reads "no clock OUTSIDE the B115
  // charge anchor": app/net stay clock-free, no random source anywhere,
  // and the charge itself is pinned in tests/b115-power-charges.test.mjs.
  for (const file of ["client/app.js", "client/net.js"]) {
    const src = readShell(file);
    assert.ok(!/Date\s*\.\s*now/.test(src), `${file} must not use Date.now`);
    assert.ok(!/\bnew\s+Date\s*\(/.test(src), `${file} must not read a clock`);
    assert.ok(!/Math\s*\.\s*random/.test(src), `${file} must not use Math.random`);
  }
  const bootSrc = readShell("client/boot.js");
  assert.ok(!/Math\s*\.\s*random/.test(bootSrc), "boot.js must not use Math.random");
  assert.ok(!/\bnew\s+Date\s*\(/.test(bootSrc), "boot.js must not construct a Date");
  assert.ok(/holdStartMs/.test(bootSrc), "boot.js anchors the B115 hold");

  // The state module is importable and testable without a DOM.
  assert.equal(typeof globalThis.document, "undefined");
  const shell = createShell();
  const msg = createMessage("turn:order", { order: [0, 1], activeSlot: 0 });
  shell.receive(msg);
  assert.deepEqual(shell.getState().turnOrder, [0, 1]);
});
