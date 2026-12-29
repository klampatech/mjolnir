// tests/b72-the-weather.test.mjs — B72: the weather happens.
//
// The weather module (shared/weather.js) is now driven by the live server:
// weather rounds advance every ROUND_LENGTH_TURNS turns with a FORECAST_LENGTH
// entry forecast, the client receives the server's real mask and forecast,
// the map's weights decide the roll, Nightsong's heal takes effect when it is
// active, and the sequence is deterministic for a given seed.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { GameServer, createHostServer } from "../server/server.js";
import {
  createMessage,
  decodeMessage,
  encodeMessage,
} from "../shared/protocol.js";
import {
  FORECAST_LENGTH,
  ROUND_LENGTH_TURNS,
  WEATHER_EFFECTS,
  advanceWeatherTurn,
  beginWeatherRound,
  chooseWeightedEffect,
  createSeededRng,
  enabledEffects,
  nightsongHeal,
  weatherEffect,
  weatherWeightsForMap,
} from "../shared/weather.js";
import { DEFAULT_MAP } from "../shared/terrain.js";
import { applyServerMessage, createShellState, buildRenderState } from "../client/app.js";
import { createHud } from "../client/ui/hud.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const PROBE = join(REPO, "tests", "browser", "b72_probe.py");
const SERVE = join(REPO, "scripts", "serve.mjs");

const SEED_FOR_EFFECT = {
  beacon: 7,
  cyclone: 12,
  arc: 14,
  gale: 1,
  warden: 2,
  nightsong: 30,
  umbra: 4,
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startMatch(options = {}) {
  const game = new GameServer(options);
  game.receive("c1", createMessage("room:join", { roomId: "r1", displayName: "One" }));
  game.receive("c2", createMessage("room:join", { roomId: "r1", displayName: "Two" }));
  game.receive("c1", createMessage("room:tankSelect", { typeId: 0 })); // Bastion
  game.receive("c2", createMessage("room:tankSelect", { typeId: 5 })); // Sweep
  game.receive("c1", createMessage("room:ready", { ready: true }));
  const out = game.handleIntent("c2", createMessage("room:ready", { ready: true }));
  const state = out.find((m) => m.type === "turn:state");
  assert.ok(state, "the match start emits turn:state");
  return { game, state };
}

function stateOf(messages) {
  return messages.find((m) => m.type === "turn:state");
}

/** Fire the active player's harmless pass shot (no damage, advances a turn). */
function firePass(game) {
  const slot = game.activeSlot();
  const id = slot === 0 ? "c1" : "c2";
  const typeId = game.room.player(id).typeId;
  const [angle, power] = slot === 1 ? [45, 60] : [10, 50];
  const out = game.handleIntent(
    id,
    createMessage("turn:shot", { typeId, shot: "S1", angle, power, itemId: null }),
  );
  assert.ok(stateOf(out), "the pass emits turn:state");
  return out;
}

function expectedWeatherSequence(mapId, seed, rounds) {
  const rng = createSeededRng(seed);
  const weights = weatherWeightsForMap(mapId);
  let forecast = [];
  for (let i = 0; i < FORECAST_LENGTH; i += 1) {
    forecast.push(chooseWeightedEffect(weights, rng));
  }
  const out = [{ active: forecast[0], forecast: [...forecast] }];
  for (let round = 1; round < rounds; round += 1) {
    forecast = [
      forecast[1],
      forecast[2],
      forecast[3],
      chooseWeightedEffect(weights, rng),
    ];
    out.push({ active: forecast[0], forecast: [...forecast] });
  }
  return out;
}

// ── 1. weather rounds advance with ROUND_LENGTH_TURNS / FORECAST_LENGTH ─────

test("B72.1 a match runs weather rounds: the server advances every ROUND_LENGTH_TURNS using FORECAST_LENGTH", () => {
  const seed = 17;
  const { game, state } = startMatch({ weatherSeed: seed });
  assert.equal(ROUND_LENGTH_TURNS, 2);
  assert.equal(FORECAST_LENGTH, 4);

  const forecast0 = state.players[0].forecast;
  assert.equal(forecast0.length, FORECAST_LENGTH, "turn:state announces a 4-entry forecast");
  assert.equal(game.weather.round, 1);
  assert.equal(game.weather.turnInRound, 0);
  assert.equal(game.weather.active, forecast0[0], "the forecast head is the active effect");
  assert.equal(state.weatherMask, weatherEffect(forecast0[0]).mask);
  const active0 = game.weather.active;

  // After one turn the weather keeps the same active effect (round is 2 turns).
  const afterOne = firePass(game);
  assert.equal(game.weather.round, 1);
  assert.equal(game.weather.turnInRound, 1);
  assert.equal(game.weather.active, active0, "the round holds for ROUND_LENGTH_TURNS turns");
  const state1 = stateOf(afterOne);
  assert.equal(state1.weatherMask, weatherEffect(active0).mask);

  // After the second turn a new round begins: a new 4-entry forecast and the
  // next announced effect becomes active.
  const afterTwo = firePass(game);
  assert.equal(game.weather.round, 2);
  assert.equal(game.weather.turnInRound, 0);
  assert.equal(game.weather.forecast.length, FORECAST_LENGTH);
  assert.equal(game.weather.active, game.weather.forecast[0]);
  assert.equal(game.weather.active, forecast0[1], "the forecast's second entry arrives");
  const state2 = stateOf(afterTwo);
  assert.deepEqual(state2.players[0].forecast, [...game.weather.forecast]);
  assert.equal(state2.weatherMask, weatherEffect(game.weather.active).mask);

  // The server advances through shared/weather.js with the seeded PRNG.
  const rng = createSeededRng(seed);
  const r1 = beginWeatherRound({ mapId: DEFAULT_MAP.id, rng, round: 1 });
  const r2 = advanceWeatherTurn(advanceWeatherTurn(r1, rng), rng);
  assert.deepEqual([...game.weather.forecast], [...r2.forecast]);
});

// ── 2. the mask the client receives is the server's real mask ───────────────

test("B72.2 turn:state carries the server's real weather mask and the client shell stores it", () => {
  const { game, state } = startMatch({ weatherSeed: 9 });
  const active = weatherEffect(game.weather.active);
  assert.notEqual(state.weatherMask, 0, "the mask is not a constant zero");
  assert.equal(state.weatherMask, active.mask);
  assert.deepEqual(
    enabledEffects(state.weatherMask).map((e) => e.id),
    [active.id],
    "exactly the active effect is enabled by the mask",
  );

  // The mask survives the wire encoding (it is a declared turn:state field).
  const wire = decodeMessage(encodeMessage(state));
  assert.equal(wire.weatherMask, active.mask);

  // The client shell keeps the server's mask and forecast; the renderer's
  // weather input is that mask and the HUD's forecast is that forecast.
  const shell = applyServerMessage(createShellState(), wire);
  assert.equal(shell.weatherMask, state.weatherMask);
  assert.equal(buildRenderState(shell).weather, state.weatherMask);
  const activePlayer = wire.players.find((p) => p.slot === wire.activeSlot);
  assert.deepEqual(activePlayer.forecast, [...game.weather.forecast]);
  assert.deepEqual(
    shell.players.find((p) => p.slot === wire.activeSlot).forecast,
    activePlayer.forecast,
  );
});

// ── 3. each effect's own rule takes effect when it is active ────────────────

test("B72.3 each effect is active, masked and forecast by its own rule; Nightsong heals 8% of maxHp", () => {
  for (const effect of WEATHER_EFFECTS) {
    const seed = SEED_FOR_EFFECT[effect.id];
    const { game, state } = startMatch({ weatherSeed: seed });
    assert.equal(game.weather.active, effect.id, `${effect.id} is active for seed ${seed}`);
    assert.equal(state.weatherMask, effect.mask, `${effect.id} sets its protocol bit`);
    assert.deepEqual(
      enabledEffects(state.weatherMask).map((e) => e.id),
      [effect.id],
      `${effect.id}: a new type wipes the others (exactly one active)`,
    );
    assert.deepEqual([...game.weather.activeEffects], [effect.id]);
    for (const player of state.players) {
      assert.equal(player.forecast[0], effect.id, `${effect.id} heads the forecast`);
      assert.equal(player.forecast.length, FORECAST_LENGTH);
    }
  }

  // Nightsong's own rule (the one fact in the weather area): every living
  // combatant heals floor(0.08 × maxHp), capped at maxHp. Seed 9's forecast
  // starts [beacon, nightsong, ...] so Nightsong becomes active in round 2.
  const { game } = startMatch({ weatherSeed: 9 });
  assert.equal(game.weather.active, "beacon");
  const c1 = game.combatants.get("c1");
  const c2 = game.combatants.get("c2");
  c1.hp = 500;
  c2.hp = 990; // near full: the heal must cap at maxHp
  const max1 = c1.maxHp;
  const max2 = c2.maxHp;

  const afterOne = firePass(game);
  assert.equal(game.weather.active, "beacon");
  assert.ok(!afterOne.some((m) => m.type === "battle:damage" && m.events.some((e) => e.type === "damage")));
  assert.equal(c1.hp, 500, "Nightsong's rule does not run while another effect is active");

  const afterTwo = firePass(game);
  assert.equal(game.weather.active, "nightsong");
  assert.ok(!afterTwo.some((m) => m.type === "battle:damage" && m.events.some((e) => e.type === "damage")));
  assert.equal(c1.hp, Math.min(max1, 500 + nightsongHeal(max1)), "Nightsong healed 8% of maxHp");
  assert.equal(c2.hp, max2, "the heal never exceeds maxHp");
  const finalState = stateOf(afterTwo);
  assert.equal(finalState.players.find((p) => p.id === "c1").hp, c1.hp);
});

// ── 4. the map's weights decide what can roll ───────────────────────────────

test("B72.4 weatherWeightsForMap decides the roll: the server's sequence matches its map's weights", () => {
  const seed = 17;
  for (const mapId of ["hollow", "wyrmspire"]) {
    const { game } = startMatch({ mapId, weatherSeed: seed });
    assert.equal(game.weather.mapId, mapId);
    const expected = expectedWeatherSequence(mapId, seed, 5);
    assert.equal(game.weather.active, expected[0].active);
    assert.deepEqual([...game.weather.forecast], expected[0].forecast);
    for (let round = 1; round < expected.length; round += 1) {
      firePass(game);
      firePass(game);
      assert.equal(game.weather.round, round + 1);
      assert.equal(game.weather.active, expected[round].active, `${mapId} round ${round + 1} active`);
      assert.deepEqual([...game.weather.forecast], expected[round].forecast, `${mapId} round ${round + 1} forecast`);
    }
  }
  // The map table is not a single shared distribution: the same seed rolls a
  // different sequence on a different map.
  const hollow = expectedWeatherSequence("hollow", seed, 5).map((r) => r.active);
  const wyrmspire = expectedWeatherSequence("wyrmspire", seed, 5).map((r) => r.active);
  assert.notDeepEqual(hollow, wyrmspire, "each map's weights shape its own roll");

  // Over many seeded draws, the observed frequencies follow the map's weights.
  const weights = weatherWeightsForMap("warmtower");
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  const rng = createSeededRng(20261229);
  const counts = Object.fromEntries(Object.keys(weights).map((id) => [id, 0]));
  const draws = 2000;
  for (let i = 0; i < draws; i += 1) {
    counts[chooseWeightedEffect(weights, rng)] += 1;
  }
  for (const [id, weight] of Object.entries(weights)) {
    const expectedShare = weight / total;
    assert.ok(
      Math.abs(counts[id] / draws - expectedShare) < 0.03,
      `${id}: observed ${(counts[id] / draws).toFixed(3)} vs weight share ${expectedShare.toFixed(3)}`,
    );
  }
});

// ── 5. the client SHOWS the active weather and the forecast ─────────────────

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

function forecastEntries(root) {
  return allNodes(root)
    .filter((n) => n.attributes?.["data-forecast-entry"] !== undefined)
    .sort(
      (a, b) =>
        Number(a.attributes["data-forecast-entry"]) -
        Number(b.attributes["data-forecast-entry"]),
    )
    .map((n) => ({
      id: n.attributes["data-effect-id"],
      active: n.attributes["data-active"],
      text: n.textContent,
    }));
}

test("B72.5 the HUD renders the server's active weather and 4-entry forecast with our names", () => {
  const { game, state } = startMatch({ weatherSeed: 9 });
  const active = state.players.find((p) => p.slot === state.activeSlot);
  const hud = createHud({
    source: "server",
    mobile: active.typeId,
    shot: "S1",
    angle: 45,
    power: 60,
    turn: state.turn,
    delay: active.delay,
    wind: state.wind,
    forecast: active.forecast,
    players: state.players,
    activeSlot: state.activeSlot,
  });
  const root = hud.render(makeFakeDocument());
  const strip = findByAttr(root, "data-element", "forecastStrip");
  assert.ok(strip, "forecast strip rendered");
  assert.equal(strip.attributes["data-length"], String(FORECAST_LENGTH));
  const entries = forecastEntries(root);
  assert.equal(entries.length, FORECAST_LENGTH);
  assert.equal(entries[0].active, "true", "the active effect is entry 0");
  assert.equal(entries[1].active, "false");
  const expected = [...game.weather.forecast];
  entries.forEach((entry, index) => {
    assert.equal(entry.id, expected[index]);
    assert.equal(entry.text, weatherEffect(expected[index]).ourName, "our name, not the original's");
  });

  // The next effect is named in the forecast before it arrives: entry 1 is
  // Nightsong, and after the weather round advances it is the active entry.
  assert.equal(entries[1].text, "Nightsong");
  firePass(game);
  firePass(game);
  assert.equal(game.weather.active, "nightsong");
  const nextActive = game.stateMessage().players.find((p) => p.slot === game.activeSlot());
  const hudAfter = createHud({
    source: "server",
    mobile: nextActive.typeId,
    shot: "S1",
    angle: 45,
    power: 60,
    wind: game.stateMessage().wind,
    forecast: nextActive.forecast,
    players: game.stateMessage().players,
    activeSlot: game.stateMessage().activeSlot,
  }).render(makeFakeDocument());
  const afterEntries = forecastEntries(hudAfter);
  assert.equal(afterEntries[0].active, "true");
  assert.equal(afterEntries[0].text, "Nightsong", "the forecast named the effect before it arrived");
});

// ── 6. deterministic for a given seed ───────────────────────────────────────

test("B72.6 the weather is deterministic for a given seed (same seed, same match)", () => {
  const run = (seed) => {
    const { game } = startMatch({ weatherSeed: seed });
    const states = [game.stateMessage()];
    for (let i = 0; i < 6; i += 1) {
      states.push(stateOf(firePass(game)));
    }
    return {
      weather: states.map((s) => ({
        turn: s.turn,
        weatherMask: s.weatherMask,
        forecast: [...s.players[0].forecast],
      })),
      trace: states.map((s) => [s.turn, s.weatherMask, s.players[0].forecast.join(",")]),
    };
  };
  const a = run(9);
  const b = run(9);
  assert.deepEqual(a.trace, b.trace, "the same seed replays the same weather");

  const c = run(30);
  assert.notDeepEqual(a.trace, c.trace, "a different seed rolls different weather");

  // The sequence advances one weather turn per server turn (6 passes = 3
  // full weather rounds plus the current round's turn).
  const masks = a.weather.map((w) => w.weatherMask);
  assert.ok(masks.every((m) => m !== 0), "every state carries a real mask");
  assert.ok(new Set(masks).size > 1, "the mask changes across rounds");
});

// ── 7. a full weather round on a seeded room ────────────────────────────────

test("B72.7 a full weather round on a seeded room: mask changed, forecast announced, rule took effect", () => {
  const { game, state } = startMatch({ weatherSeed: 9 });
  const round1 = {
    active: game.weather.active,
    mask: state.weatherMask,
    forecast: [...game.weather.forecast],
  };
  assert.equal(round1.active, "beacon");
  assert.equal(round1.mask, weatherEffect("beacon").mask);
  assert.equal(round1.forecast.length, FORECAST_LENGTH);
  const announced = round1.forecast[1];
  assert.equal(announced, "nightsong", "the forecast names Nightsong before it arrives");

  const target = game.combatants.get("c2");
  target.hp = 500;
  const beforeHp = target.hp;

  // A full weather round is ROUND_LENGTH_TURNS turns.
  firePass(game);
  assert.equal(game.weather.round, 1, "still in the same weather round after 1 turn");
  const second = firePass(game);
  assert.equal(game.weather.round, 2, "a new round begins after ROUND_LENGTH_TURNS turns");

  const round2State = stateOf(second);
  assert.notEqual(round2State.weatherMask, round1.mask, "the mask changed");
  assert.equal(game.weather.active, announced, "the forecast's announced effect arrived");
  assert.equal(round2State.weatherMask, weatherEffect(announced).mask);
  assert.deepEqual(round2State.players[0].forecast, [...game.weather.forecast]);
  assert.equal(game.weather.forecast.length, FORECAST_LENGTH);
  assert.equal(
    target.hp,
    Math.min(target.maxHp, beforeHp + nightsongHeal(target.maxHp)),
    "the active effect's rule took effect (Nightsong healed 8% of maxHp)",
  );
  assert.equal(
    round2State.players.find((p) => p.id === "c2").hp,
    target.hp,
    "the healed HP is in the state the client receives",
  );
});

// ── 5 (browser). the served client SHOWS the weather in real Chromium ──────

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVE, "--port", "0"], {
      cwd: REPO,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill("SIGTERM"); } catch { /* gone */ }
      reject(new Error(`timed out starting serve.mjs\n${out}\n${err}`));
    }, 8000);
    child.stdout.on("data", (chunk) => {
      out += chunk.toString();
      const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
      if (m && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ child, port: Number(m[1]), base: `http://127.0.0.1:${m[1]}` });
      }
    });
    child.stderr.on("data", (chunk) => { err += chunk.toString(); });
    child.on("error", (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(e);
    });
    child.on("exit", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`serve.mjs exited (${code ?? signal})\n${err}`));
    });
  });
}

async function stopStaticServer(server) {
  const { child } = server;
  if (child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  try { child.kill("SIGTERM"); } catch { /* gone */ }
  await Promise.race([exited, sleep(2000)]);
  if (child.exitCode === null) {
    try { child.kill("SIGKILL"); } catch { /* gone */ }
  }
}

async function startGameServer() {
  const server = createHostServer({ host: "127.0.0.1", port: 0, turnClock: false });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return server;
}

async function stopGameServer(server) {
  await new Promise((resolve) => {
    server.closeAllConnections?.();
    server.close(() => resolve());
  });
}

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
      try { child.kill("SIGKILL"); } catch { /* gone */ }
      reject(new Error(`b72 browser probe timed out\n${stdout}\n${stderr}`));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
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
    `b72 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
  );
  const line = probe.stdout.trim().split("\n").filter(Boolean).pop();
  try {
    return JSON.parse(line);
  } catch {
    assert.fail(`b72 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
  }
}

test("B72.5b a real headless browser SHOWS the active weather and the forecast, and the forecast names the effect before it arrives", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 120000);
    const report = parseProbe(probe);

    assert.deepEqual(report.errors.console_errors, [], "console errors");
    assert.deepEqual(report.errors.page_errors, [], "page errors");
    assert.deepEqual(report.errors.unhandled_rejections, [], "unhandled rejections");
    assert.deepEqual(report.errors.bad_responses, [], "4xx/5xx responses");
    assert.deepEqual(report.errors.failed_requests, [], "failed requests");

    const { before, after } = report;
    for (const key of ["page1", "page2"]) {
      const b = before[key];
      assert.equal(b.entries.length, FORECAST_LENGTH, `${key}: 4 forecast entries shown`);
      b.entries.forEach((entry, index) => {
        assert.equal(entry.active, index === 0 ? "true" : "false");
        assert.equal(
          entry.text,
          weatherEffect(entry.id).ourName,
          `${key}: forecast entry ${index} shows our name`,
        );
        assert.equal(entry.id, before.state.forecast[index]);
      });
      assert.equal(b.mask, weatherEffect(b.entries[0].id).mask, `${key}: real server mask`);
      assert.notEqual(b.mask, 0);

      const a = after[key];
      assert.equal(a.entries.length, FORECAST_LENGTH);
      a.entries.forEach((entry, index) => {
        assert.equal(entry.active, index === 0 ? "true" : "false");
        assert.equal(entry.text, weatherEffect(entry.id).ourName);
        assert.equal(entry.id, after.state.forecast[index]);
      });
      assert.equal(a.mask, weatherEffect(a.entries[0].id).mask);
    }

    // The mask changed across the full weather round and the new active
    // effect is the one the previous forecast named second — shown in the
    // DOM before it arrived.
    assert.notEqual(before.state.mask, after.state.mask, "the mask changed");
    assert.equal(before.page1.entries.length, 4);
    const forecastSecond = before.page1.entries[1].text;
    assert.equal(after.page1.entries[0].text, forecastSecond, "the forecast named the effect before it arrived");
    assert.equal(after.state.forecast[0], before.page1.entries[1].id);
    assert.equal(after.state.mask, weatherEffect(after.state.forecast[0]).mask);
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});
