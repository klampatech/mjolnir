// tests/b129-local-player.test.mjs — B129: the client knows which player it
// is, and the controls are live only on your turn.
//
// Criterion 1: the server tells each client its own player id (turn:state's
//   addressed `you`, from the room/join state), never a slot-index guess.
// Criterion 2: the aim widget and the Fire button are disabled / plainly
//   marked as not yours whenever the turn is another player's, and live on
//   your turn.
// Criterion 3: the turn-order roster marks the local player with a visible
//   "you" affordance.
// Criterion 4: a real two-browser session proves it in headless Chromium
//   (fail-closed): the non-active client cannot move its aim or fire, and the
//   active client's controls are live; the roles swap when the turn passes.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer, withPlayerIdentity } from "../server/server.js";
import {
  ProtocolError,
  createMessage,
  decodeMessage,
  encodeMessage,
} from "../shared/protocol.js";
import {
  applyServerMessage,
  createShellState,
} from "../client/app.js";
import { createAimWidget } from "../client/ui/aim.js";
import { createHud } from "../client/ui/hud.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const PROBE = join(ROOT, "tests", "browser", "b129_probe.py");

function makeFakeDocument() {
  return {
    createElement(tag) {
      return {
        tagName: String(tag).toUpperCase(),
        id: "",
        textContent: "",
        attributes: {},
        children: [],
        listeners: {},
        style: {},
        hidden: false,
        setAttribute(name, value) {
          this.attributes[name] = String(value);
          if (name === "id") this.id = String(value);
        },
        getAttribute(name) {
          return this.attributes[name];
        },
        addEventListener(type, fn) {
          if (!this.listeners[type]) this.listeners[type] = [];
          this.listeners[type].push(fn);
        },
        appendChild(child) {
          this.children.push(child);
          return child;
        },
        replaceChildren() {
          this.children.length = 0;
        },
      };
    },
  };
}

function allNodes(node, out = []) {
  out.push(node);
  for (const child of node.children || []) allNodes(child, out);
  return out;
}

function findByAttr(root, name, value) {
  return allNodes(root).find((n) => n.attributes?.[name] === value);
}

function findAllByAttr(root, name, value) {
  return allNodes(root).filter((n) => n.attributes?.[name] === value);
}

function fireEvent(node, type, event = {}) {
  for (const fn of node.listeners?.[type] ?? []) fn(event);
}

function stateWithYou(you, players) {
  const message = createMessage("turn:state", {
    turn: 0,
    activeSlot: 1,
    order: [1, 0],
    players,
    weatherMask: 0,
    wind: { force: 0, angle: 0 },
    ...(you === undefined ? {} : { you }),
  });
  return message;
}

// ── 1. the wire carries the recipient's own id, optionally ────────────────

test("B129.1 turn:state carries the recipient's own player id as an optional `you` field and round-trips", () => {
  const base = {
    turn: 2,
    activeSlot: 1,
    order: [1, 0],
    players: [
      { id: "c1", slot: 0, displayName: "Alpha", team: "cinder", typeId: 0 },
      { id: "c2", slot: 1, displayName: "Beta", team: "tide", typeId: 5 },
    ],
    weatherMask: 0,
    wind: { force: 0, angle: 0 },
  };
  // The shared state message (no recipient) still validates and omits `you`.
  const plain = createMessage("turn:state", base);
  const plainRound = decodeMessage(encodeMessage(plain));
  assert.equal(plainRound.you, undefined, "no recipient => no you on the wire");

  // An addressed state carries `you` and keeps it through encode/decode.
  const addressed = createMessage("turn:state", { ...base, you: "c2" });
  assert.equal(addressed.you, "c2");
  const wire = JSON.parse(encodeMessage(addressed));
  assert.equal(wire.you, "c2", "the addressed id is on the wire");
  const addressedRound = decodeMessage(encodeMessage(addressed));
  assert.equal(addressedRound.you, "c2");
  assert.deepEqual(addressedRound.players, addressed.players);

  // A non-string `you` is rejected with a named ProtocolError.
  assert.throws(
    () => createMessage("turn:state", { ...base, you: 2 }),
    (err) => err instanceof ProtocolError && err.code === "INVALID_PAYLOAD",
  );
  assert.throws(
    () => decodeMessage(JSON.stringify({ version: 1, type: "turn:state", ...base, you: 2 })),
    (err) => err instanceof ProtocolError && err.code === "INVALID_PAYLOAD",
  );
});

// ── 2. the server addresses each client with its own id ───────────────────

test("B129.2 the server tells each client its own player id from its room:join — the two clients get different ids and never a slot", () => {
  const game = new GameServer();
  game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "Alpha" }));
  game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Beta" }));

  const toC1 = game.stateMessageFor("c1");
  const toC2 = game.stateMessageFor("c2");
  assert.equal(toC1.you, "c1", "client c1 is told its own id");
  assert.equal(toC2.you, "c2", "client c2 is told its own id");
  assert.notEqual(toC1.you, toC2.you, "the two clients are told different ids");
  // The ids are the room's player ids, not slot indices (0/1).
  assert.ok(toC1.players.some((p) => p.id === toC1.you && p.slot === 0));
  assert.ok(toC2.players.some((p) => p.id === toC2.you && p.slot === 1));
  assert.equal(toC1.you, "c1");
  assert.notEqual(toC1.you, "0");
  // The shared broadcast state carries no recipient.
  assert.equal(game.stateMessage().you, undefined);
  // A non-player recipient gets no `you`.
  assert.equal(withPlayerIdentity(game.stateMessage(), "c9").you, undefined);

  // The addressed message survives the wire protocol unchanged.
  const round = decodeMessage(encodeMessage(toC2));
  assert.equal(round.you, "c2");

  // The stamp persists after the match starts and the turn changes.
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 }));
  game.receive("c2", createMessage("room:tankSelect", { typeId: 5 }));
  game.receive("c1", createMessage("room:ready", { ready: true }));
  game.handleIntent("c2", createMessage("room:ready", { ready: true }));
  assert.equal(game.stateMessageFor("c1").you, "c1");
  assert.equal(game.stateMessageFor("c2").you, "c2");
});

// ── 3. the client reads its identity from the room state, never a slot ────

test("B129.3 the client stores the server's `you` as its own id — the id, not a slot index or join position", () => {
  const players = [
    { id: "c2", slot: 0, displayName: "Beta", team: "cinder", typeId: 5 },
    { id: "c1", slot: 1, displayName: "Alpha", team: "tide", typeId: 0 },
  ];
  const shell = applyServerMessage(
    createShellState(),
    stateWithYou("c1", players),
  );
  assert.equal(shell.selfPlayerId, "c1");
  assert.equal(
    shell.players.find((p) => p.id === shell.selfPlayerId).slot,
    1,
    "the client's own row is the one whose id is `you`, at slot 1 (not the last/first index guess)",
  );

  // The same player list addressed to c2 gives c2.
  const shell2 = applyServerMessage(createShellState(), stateWithYou("c2", players));
  assert.equal(shell2.selfPlayerId, "c2");

  // A later state without `you` (e.g. the shared broadcast shape) keeps it.
  const kept = applyServerMessage(shell, stateWithYou(undefined, players));
  assert.equal(kept.selfPlayerId, "c1");

  // Without a `you` ever received, the client has no identity (it does not guess).
  const unknown = applyServerMessage(createShellState(), stateWithYou(undefined, players));
  assert.equal(unknown.selfPlayerId, null);

  // boot.js no longer guesses identity from the last player or slot index.
  const bootSrc = readFileSync(join(ROOT, "client", "boot.js"), "utf8");
  assert.ok(!bootSrc.includes("ownSlot"), "the old ownSlot guess is gone");
  assert.match(bootSrc, /selfPlayerId/, "boot reads the server's selfPlayerId");
  assert.match(bootSrc, /isMyTurnNow/, "boot gates the controls on own-turn");
});

// ── 4. the aim widget and Fire are inert off-turn, live on-turn ───────────

test("B129.4 the aim widget cannot move its aim or fire when it is not your turn, and is live on your turn", () => {
  const offDoc = makeFakeDocument();
  let firedOff = null;
  let holdOff = 0;
  const off = createAimWidget({
    mobile: 5,
    shot: "S1",
    angle: 50,
    power: 60,
    isMyTurn: false,
    onFire: (message) => { firedOff = message; },
    onHoldStart: () => { holdOff += 1; },
    measure: () => ({ left: 0, width: 320 }),
  });
  const offRoot = off.render(offDoc);
  assert.equal(offRoot.attributes["data-is-my-turn"], "false");
  assert.equal(offRoot.attributes["data-enabled"], "false");
  const offTrack = findByAttr(offRoot, "data-role", "clamp-track");
  const offFire = findByAttr(offRoot, "data-role", "fire");
  assert.equal(offFire.attributes.disabled, "", "Fire is disabled off-turn");
  assert.equal(offFire.attributes["aria-disabled"], "true");
  assert.equal(offFire.attributes["data-state"], "not-your-turn");
  assert.match(offFire.attributes["aria-label"], /not your turn/i);
  const offOwner = findByAttr(offRoot, "data-role", "turn-owner");
  assert.equal(offOwner.textContent, "Not your turn", "the aim widget is plainly marked not yours");
  assert.equal(offOwner.attributes["data-owner"], "other");

  // Pointer drag/click, arrow keys and the drag power path cannot move the aim.
  fireEvent(offTrack, "pointerdown", { clientX: 300 });
  fireEvent(offTrack, "pointermove", { clientX: 5 });
  fireEvent(offTrack, "click", { clientX: 300 });
  fireEvent(offTrack, "keydown", { key: "ArrowRight", preventDefault() {} });
  fireEvent(offTrack, "keydown", { key: "ArrowLeft", preventDefault() {} });
  assert.deepEqual(off.getCurrent(), { angle: 50, power: 60 }, "off-turn aim unchanged");
  assert.equal(off.setAim(80, 90).angle, 50, "off-turn setAim is refused");
  assert.deepEqual(off.getCurrent(), { angle: 50, power: 60 });

  // Pressing Fire cannot begin a hold or produce a shot intent.
  fireEvent(offFire, "pointerdown", { preventDefault() {} });
  assert.equal(holdOff, 0, "off-turn Fire cannot start a charge");
  assert.equal(off.fire(), null, "off-turn fire emits nothing");
  assert.equal(off.endHold(), null, "off-turn release emits nothing");
  assert.equal(firedOff, null);
  assert.equal(offRoot.attributes["data-angle"], "50");

  // On your turn everything is live.
  const onDoc = makeFakeDocument();
  let firedOn = null;
  const on = createAimWidget({
    mobile: 5,
    shot: "S1",
    angle: 50,
    power: 60,
    isMyTurn: true,
    onFire: (message) => { firedOn = message; },
    measure: () => ({ left: 0, width: 320 }),
  });
  const onRoot = on.render(onDoc);
  assert.equal(onRoot.attributes["data-is-my-turn"], "true");
  assert.equal(onRoot.attributes["data-enabled"], "true");
  const onTrack = findByAttr(onRoot, "data-role", "clamp-track");
  const onFire = findByAttr(onRoot, "data-role", "fire");
  assert.equal(onFire.attributes.disabled, undefined, "Fire is enabled on your turn");
  assert.equal(onFire.attributes["data-enabled"], "true");
  assert.equal(onFire.attributes["aria-disabled"], "false");
  const onOwner = findByAttr(onRoot, "data-role", "turn-owner");
  assert.equal(onOwner.textContent, "Your turn");
  assert.equal(onOwner.attributes["data-owner"], "self");
  fireEvent(onTrack, "pointermove", { clientX: 280 });
  assert.notEqual(on.getCurrent().angle, 50, "on-turn aim follows the pointer");
  const shot = on.fire();
  assert.equal(shot.type, "turn:shot", "on-turn fire builds the intent");
  assert.equal(firedOn, shot, "on-turn fire hands the intent to the caller");
});

// ── 5. the HUD shows the live/disabled controls and marks "you" ───────────

test("B129.5 the HUD disables the aim and Fire off-turn, enables them on-turn, and marks the local player's roster row with a visible you", () => {
  const players = [
    { id: "c1", slot: 0, displayName: "Alpha", team: "cinder", typeId: 0, delay: 520, hp: 1000, ready: true },
    { id: "c2", slot: 1, displayName: "Beta", team: "tide", typeId: 5, delay: 480, hp: 1000, ready: true },
  ];
  const base = {
    source: "server",
    mobile: 5,
    shot: "S1",
    angle: 45,
    power: 60,
    turn: 0,
    players,
    activeSlot: 1,
    turnOrder: [1, 0],
    selfSlot: 0,
  };

  // Not my turn: slot 1 is active, I am slot 0.
  const offRoot = createHud({ ...base, isMyTurn: false }).render(makeFakeDocument());
  assert.equal(offRoot.attributes["data-is-my-turn"], "false");
  const offAim = findByAttr(offRoot, "data-family", "aimWidget");
  assert.equal(offAim.attributes["data-is-my-turn"], "false");
  const offFire = findByAttr(offRoot, "data-role", "fire");
  assert.equal(offFire.attributes.disabled, "", "Fire is disabled when it is not my turn");
  assert.equal(offFire.attributes["data-enabled"], "false");
  const offOwner = findByAttr(offRoot, "data-role", "turn-owner");
  assert.equal(offOwner.textContent, "Not your turn");
  assert.equal(offOwner.attributes["data-owner"], "other");
  const rowsOff = findAllByAttr(offRoot, "data-role", "roster-player");
  const selfRow = rowsOff.find((r) => r.attributes["data-player-slot"] === "0");
  const otherRow = rowsOff.find((r) => r.attributes["data-player-slot"] === "1");
  assert.equal(selfRow.attributes["data-self"], "true");
  assert.equal(otherRow.attributes["data-self"], "false");
  const selfTag = findByAttr(selfRow, "data-role", "self-tag");
  assert.ok(selfTag, "the local row carries a visible you tag");
  assert.equal(selfTag.textContent, "you");
  assert.equal(selfTag.attributes["data-player-slot"], "0");
  assert.ok(!findByAttr(otherRow, "data-role", "self-tag"), "only the local row is marked you");
  assert.match(selfRow.attributes["aria-label"], /· you/);

  // My turn: slot 0 is active and I am slot 0.
  const onRoot = createHud({ ...base, activeSlot: 0, isMyTurn: true }).render(makeFakeDocument());
  assert.equal(onRoot.attributes["data-is-my-turn"], "true");
  const onAim = findByAttr(onRoot, "data-family", "aimWidget");
  assert.equal(onAim.attributes["data-is-my-turn"], "true");
  const onFire = findByAttr(onRoot, "data-role", "fire");
  assert.equal(onFire.attributes.disabled, undefined, "Fire is enabled on my turn");
  assert.equal(onFire.attributes["data-enabled"], "true");
  assert.equal(onFire.attributes["data-state"], "ready");
  // B136: the accessible name carries the binding.
  assert.equal(onFire.attributes["aria-label"], "Fire (Space)");
  const onOwner = findByAttr(onRoot, "data-role", "turn-owner");
  assert.equal(onOwner.textContent, "Your turn");
  assert.equal(onOwner.attributes["data-owner"], "self");
});

// ── 6. the real two-browser session ───────────────────────────────────────

function runProbe(args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", args, {
      cwd: ROOT,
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
      reject(new Error(`b129 browser probe timed out\n${stdout}\n${stderr}`));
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

test("B129.6 real two-browser session: the non-active client cannot move its aim or fire, the active client's controls are live, and the roles swap on the next turn", async () => {
  const probe = await runProbe([PROBE], 150000);
  assert.equal(
    probe.status,
    0,
    `b129 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
  );
  let report;
  try {
    report = JSON.parse(probe.stdout.trim());
  } catch {
    assert.fail(`b129 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
  }
  assert.equal(report.ok, true);

  // Zero console/page errors anywhere in the two-browser session.
  assert.deepEqual(report.errors.console_errors, [], "console errors");
  assert.deepEqual(report.errors.page_errors, [], "page errors");
  assert.deepEqual(report.errors.bad_responses, [], "4xx/5xx responses");
  assert.deepEqual(report.errors.failed_requests, [], "failed requests");
  assert.deepEqual(report.errors.unhandled_rejections, [], "unhandled rejections");

  // ── 1. each client knows its own player id from the join state ──────────
  const { page1: id1, page2: id2 } = report.identity;
  for (const [name, id, expectedName] of [
    ["page1", id1, "Alpha"],
    ["page2", id2, "Beta"],
  ]) {
    assert.equal(typeof id.selfPlayerId, "string", `${name}: a server-assigned id string`);
    assert.ok(id.selfPlayerId.length > 0, `${name}: id is non-empty`);
    assert.equal(id.lastStateYou, id.selfPlayerId, `${name}: the addressed turn:state carries its id`);
    assert.deepEqual(id.yous, [id.selfPlayerId], `${name}: every addressed state names only its own id`);
    assert.equal(typeof id.selfSlot, "number", `${name}: the id resolves to a player row`);
    const row = id.slots.find((p) => p.id === id.selfPlayerId);
    assert.ok(row, `${name}: own id is one of the room's player ids`);
    assert.equal(row.slot, id.selfSlot, `${name}: own slot is the slot of the id, never a guess`);
    assert.equal(id.selfDisplayName, expectedName, `${name}: identity is the right player`);
  }
  assert.notEqual(id1.selfPlayerId, id2.selfPlayerId, "the two clients have different own ids");
  assert.notEqual(id1.selfSlot, id2.selfSlot, "the two clients own different players");
  assert.deepEqual(
    id1.slots.map((p) => p.id).sort(),
    id2.slots.map((p) => p.id).sort(),
    "both clients see the same room players",
  );

  // ── 2. the roster marks the local player with a visible "you" ───────────
  for (const [name, id] of [["page1", id1], ["page2", id2]]) {
    assert.deepEqual(id.selfRows, [String(id.selfSlot)], `${name}: exactly its own row is data-self`);
    assert.equal(id.selfTags.length, 1, `${name}: exactly one visible you tag`);
    assert.equal(id.selfTags[0].text, "you", `${name}: the tag says you`);
    assert.equal(id.selfTags[0].slot, String(id.selfSlot), `${name}: the tag sits on the local row`);
  }
  assert.notEqual(id1.selfRows[0], id2.selfRows[0], "the two pages mark different rows");

  // ── 3. the non-active client's controls are disabled and inert ──────────
  const startP1 = report.controls_start.page1;
  const startP2 = report.controls_start.page2;
  const offStart = id1.selfSlot === 1 ? startP2 : startP1;
  const onStart = id1.selfSlot === 1 ? startP1 : startP2;
  assert.equal(offStart.widgetMyTurn, "false", "non-active: aim widget not mine");
  assert.equal(offStart.widgetEnabled, "false", "non-active: aim widget disabled");
  assert.equal(offStart.fireDisabled, true, "non-active: Fire button disabled");
  assert.equal(offStart.fireAriaDisabled, "true", "non-active: Fire aria-disabled");
  assert.equal(offStart.fireEnabled, "false", "non-active: Fire data-enabled false");
  assert.equal(offStart.fireState, "not-your-turn", "non-active: Fire plainly marked not yours");
  assert.match(offStart.fireLabel, /not your turn/i, "non-active: Fire accessible name says not your turn");
  assert.equal(offStart.turnOwnerText, "Not your turn", "non-active: the aim widget is visibly marked not yours");
  assert.equal(offStart.turnOwner, "other");
  assert.equal(onStart.turnOwnerText, "Your turn", "active: the aim widget is visibly marked yours");
  assert.equal(onStart.turnOwner, "self");
  assert.equal(onStart.widgetMyTurn, "true", "active: aim widget is mine");
  assert.equal(onStart.widgetEnabled, "true", "active: aim widget enabled");
  assert.equal(onStart.fireDisabled, false, "active: Fire button enabled");
  assert.equal(onStart.fireAriaDisabled, "false", "active: Fire aria-disabled false");
  assert.equal(onStart.fireState, "ready", "active: Fire ready");

  const off = report.phases.not_my_turn;
  assert.equal(off.slot, id1.selfSlot, "page1 (slot 0) is the client whose turn it is not");
  assert.equal(off.before.widgetMyTurn, "false");
  assert.equal(off.during_hold.widgetMyTurn, "false");
  assert.equal(off.after.widgetMyTurn, "false");
  assert.equal(off.during_hold.fireDisabled, true);
  assert.equal(off.after.fireDisabled, true);
  // The real pointer drag, arrow keys, Space hold and Fire click moved nothing.
  assert.equal(off.after.widgetAngle, off.before.widgetAngle, "non-active: aim angle unchanged");
  assert.equal(off.during_hold.widgetAngle, off.before.widgetAngle, "non-active: aim unchanged during input");
  assert.equal(off.after.localAngle, off.before.localAngle, "non-active: local aim unchanged");
  assert.equal(off.after.widgetPower, off.before.widgetPower, "non-active: power unchanged");
  assert.equal(off.during_hold.fillPower, off.before.fillPower, "non-active: bar did not charge");
  assert.equal(off.during_hold.fillPower, off.before.fillPower, "non-active: bar stayed put");
  assert.equal(off.during_hold.holdStartMs, null, "non-active: Space did not start a hold");
  assert.equal(off.after.holdStartMs, null, "non-active: Fire click did not start a hold");
  assert.deepEqual(off.after.sent, [], "non-active: no turn:shot intent was ever emitted");
  assert.equal(off.after.turn, off.before.turn, "non-active: server turn unchanged");
  assert.equal(off.after.shotResults, off.before.shotResults, "non-active: no shot resolved");
  assert.equal(off.after.messages, off.before.messages, "non-active: no server messages moved");

  // ── 4. the active client's controls are live and fire for real ──────────
  const on = report.phases.my_turn;
  assert.equal(on.before.widgetMyTurn, "true");
  assert.equal(on.before.fireDisabled, false);
  assert.equal(on.before.fireState, "ready");
  assert.notEqual(on.after_aim.widgetAngle, on.before.widgetAngle, "active: pointer moved the aim");
  assert.equal(on.after_aim.localAngle, on.after_aim.widgetAngle, "active: local aim followed");
  assert.equal(on.during_hold.holdStartMs !== null || on.during_hold.fillPower === 33, true, "active: the charge started");
  assert.equal(on.during_hold.fillPower, 33, "active: the bar charged to the shown power");
  assert.equal(on.during_hold.widgetPower, 33, "active: the widget shows 33");
  assert.equal(on.after_fire.turn, on.before.turn + 1, "active: the server advanced the turn");
  assert.equal(on.after_fire.shotResults, on.before.shotResults + 1, "active: the shot resolved");
  const fired = on.after_fire.sent.filter((m) => m.type === "turn:shot");
  assert.equal(fired.length, 1, "active: exactly one turn:shot intent was emitted");
  assert.equal(fired[0].power, 33, "active: the intent carried the charged power");
  assert.equal(fired[0].angle, on.after_aim.widgetAngle, "active: the intent carried the aimed angle");
  assert.ok(on.after_fire.lastShot, "active: the server's shot event arrived");
  assert.equal(on.after_fire.lastShot.power, 33, "active: the server resolved power 33");
  assert.equal(on.after_fire.lastShot.angle, on.after_aim.widgetAngle, "active: the server resolved the aimed angle");

  // ── 5. after the turn passes, the roles swap ────────────────────────────
  const swap = report.phases.swapped;
  assert.equal(swap.new_active_slot, swap.old_active_before ? swap.old_active_before.activeSlot : null);
  assert.equal(swap.old_active_before.widgetMyTurn, "false", "swapped: the old active client is now inert");
  assert.equal(swap.old_active_before.fireDisabled, true);
  assert.equal(swap.old_active_after.widgetAngle, swap.old_active_before.widgetAngle, "swapped: its aim cannot move");
  assert.deepEqual(
    swap.old_active_after.sent.filter((m) => m.type === "turn:shot"),
    [],
    "swapped: it cannot fire",
  );
  assert.equal(swap.old_active_after.turn, swap.old_active_before.turn, "swapped: no turn advance");
  assert.equal(swap.new_active_now.widgetMyTurn, "true", "swapped: the other client is now live");
  assert.equal(swap.new_active_now.widgetEnabled, "true");
  assert.equal(swap.new_active_now.fireDisabled, false);
  assert.equal(swap.new_active_now.fireState, "ready");
});
