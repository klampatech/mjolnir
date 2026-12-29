// tests/b53-server-restart.test.mjs — B53: the client recovers or fails
// honestly on a server restart.
//
// Criterion 1: on a server restart mid-session the client never freezes
// silently on stale state — it surfaces an honest failure (a visible notice
// overlay + connection 'disconnected'). Proved in a real headless Chromium
// probe (two clients in a live battle, the host killed and restarted) plus
// the network layer's named CONNECTION_LOST signal.
// Criterion 2: zero console errors / unhandled rejections across the
// recovery.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { NetClient, NetworkError } from "../client/net.js";
import { createMessage, encodeMessage } from "../shared/protocol.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const PROBE = join(REPO, "tests", "browser", "b53_probe.py");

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

function stateMessage(turn = 1) {
  return createMessage("turn:state", {
    turn,
    activeSlot: 0,
    order: [0, 1],
    players: [
      { id: "a", slot: 0, team: "cinder", ready: true },
      { id: "b", slot: 1, team: "tide", ready: true },
    ],
    weatherMask: 0,
    wind: { force: 0, angle: 0 },
  });
}

// ── criterion 1: the network layer signals a post-join loss ────────────────

test("B53.1 a socket closing after join signals a named CONNECTION_LOST instead of freezing", async () => {
  FakeWebSocket.instances = [];
  const disconnects = [];
  const errors = [];
  const states = [];
  const client = new NetClient({
    url: "ws://localhost:8080/ws",
    WebSocketImpl: FakeWebSocket,
    roomId: "lobby",
    displayName: "Tester",
    onState: (m) => states.push(m),
    onError: (e) => errors.push(e),
    onDisconnect: (e) => disconnects.push(e),
  });
  const connecting = client.connect();
  const ws = FakeWebSocket.instances[0];
  ws.onopen();
  ws.onmessage({ data: encodeMessage(stateMessage(1)) });
  await connecting;
  assert.equal(client.joined, true);
  assert.equal(client.disconnected, false);
  assert.equal(states.length, 1);

  // The server restarts: the established socket closes (code 1006, no reason).
  ws.onclose({ code: 1006, reason: "" });

  assert.equal(disconnects.length, 1, "onDisconnect fired once");
  assert.equal(errors.length, 0, "the first-error hook is not re-fired after join");
  assert.ok(disconnects[0] instanceof NetworkError);
  assert.equal(disconnects[0].code, "CONNECTION_LOST");
  assert.equal(client.joined, false);
  assert.equal(client.disconnected, true);
  assert.equal(client.lastError, disconnects[0]);
  assert.equal(states.length, 1, "no phantom server state invented");

  // Sending after the loss is a named refusal, never a throw from a dead socket.
  assert.throws(
    () =>
      client.sendIntent(
        createMessage("room:team", { team: "tide" }),
      ),
    (err) => {
      assert.ok(err instanceof NetworkError);
      assert.equal(err.code, "NOT_CONNECTED");
      return true;
    },
  );

  // A second close event for the same dead socket does not double-notify.
  ws.onclose({ code: 1006, reason: "" });
  assert.equal(disconnects.length, 1);
});

test("B53.2 pre-join close still rejects JOIN_REJECTED and a deliberate close does not signal loss", async () => {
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
    assert.equal(err.code, "JOIN_REJECTED");
    return true;
  });

  FakeWebSocket.instances = [];
  const disconnects = [];
  const client = new NetClient({
    url: "ws://localhost:8080/ws",
    WebSocketImpl: FakeWebSocket,
    roomId: "r",
    displayName: "D",
    onDisconnect: (e) => disconnects.push(e),
  });
  const connecting = client.connect();
  const ws = FakeWebSocket.instances[0];
  ws.onopen();
  ws.onmessage({ data: encodeMessage(stateMessage(1)) });
  await connecting;

  client.close();
  assert.equal(ws.closed, true);
  ws.onclose({ code: 1000, reason: "client closed" });
  assert.equal(disconnects.length, 0, "a deliberate close is not a server loss");
  assert.equal(client.joined, false);
  assert.equal(client.disconnected, true);
});

// ── criteria 1 & 2: the real browser restart ──────────────────────────────

function runProbe(args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", args, {
      cwd: REPO,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill("SIGKILL");
      } catch {
        /* gone */
      }
      reject(new Error(`b53 browser probe timed out\n${stdout}\n${stderr}`));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on("exit", (status) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

function parseProbe(probe) {
  assert.equal(
    probe.status,
    0,
    `b53 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
  );
  const line = probe.stdout.trim().split("\n").filter(Boolean).pop();
  try {
    return JSON.parse(line);
  } catch {
    assert.fail(`b53 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
  }
}

test("B53.3 a real browser: two clients in a live battle survive a host restart with an honest failure notice and zero console errors", async () => {
  const probe = await runProbe([PROBE], 120000);
  const report = parseProbe(probe);

  // Criterion 2: zero console errors / unhandled rejections / broken assets.
  assert.deepEqual(report.errors.console_errors, [], "console errors");
  assert.deepEqual(report.errors.page_errors, [], "page errors");
  assert.deepEqual(report.errors.unhandled_rejections, [], "unhandled rejections");
  assert.deepEqual(report.errors.bad_responses, [], "4xx/5xx responses");
  assert.deepEqual(report.errors.failed_requests, [], "failed requests");

  for (const key of ["page1", "page2"]) {
    const before = report.before[key];
    assert.equal(before.screen, "battle", `${key}: in the battle before the restart`);
    assert.equal(before.connection, "connected", `${key}: connected before the restart`);
    assert.equal(before.notice, false, `${key}: no notice before the restart`);
    assert.equal(before.players, 2, `${key}: both players in the match`);
  }

  // Criterion 1: after the restart the client surfaces an honest failure —
  // a visible notice overlay and a disconnected status, never stale 'connected'.
  for (const key of ["page1", "page2"]) {
    const after = report.after[key];
    assert.notEqual(after.connection, "connected", `${key}: must not claim connected`);
    assert.equal(after.connection, "disconnected", `${key}: connection is disconnected`);
    assert.equal(after.canvasConnection, "disconnected", `${key}: canvas publishes the loss`);
    assert.equal(after.overlay, "notice", `${key}: the notice overlay is open in the flow`);
    assert.equal(after.notice, true, `${key}: the notice overlay is mounted`);
    assert.equal(after.noticeVisible, true, `${key}: the notice is visible in the viewport`);
    assert.equal(after.noticeSeverity, "danger");
    assert.equal(after.noticeId, "connection-lost");
    assert.match(after.noticeText ?? "", /connection to the server was lost/i);
    assert.match(after.connectionError ?? "", /connection to the server was lost/i);
  }

  // Dismissing the notice removes the overlay cleanly.
  assert.equal(report.dismissed.overlay, null);
  assert.equal(report.dismissed.notice, false);

  // A Fire intent after the loss is refused without an unhandled error.
  assert.equal(report.post_loss_fire.intentError, "not connected");

  assert.deepEqual(report.errors.console_errors, [], "console errors after dismiss/fire");
  assert.deepEqual(report.errors.page_errors, [], "page errors after dismiss/fire");
  assert.deepEqual(report.errors.unhandled_rejections, [], "unhandled rejections after dismiss/fire");
});
