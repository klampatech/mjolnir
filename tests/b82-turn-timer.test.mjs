// tests/b82-turn-timer.test.mjs — B82: the turn timer counts down.
//
// Criteria 1-4 are proven at the runtime surface: the HUD renders the turn
// window as whole seconds counting down from 0:20 to 0:00 and shows a low-
// time warning state before expiry; boot advances the local tick once per
// second while the battle is mounted and resets it to the full window when
// the server's turn:state names a new turn/active slot. Criterion 5 runs a
// live headless-Chromium match through tests/browser/b82_probe.py
// (fail-closed when Chromium cannot launch) and asserts the rendered
// countdown decreases and then resets on the new turn.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";
import { createHud } from "../client/ui/hud.js";
import {
  TICK_HZ,
  TURN_WINDOW_SECONDS,
  TURN_WINDOW_TICKS,
} from "../shared/turn.js";
import { resolve as resolveToken } from "../art/src/palette.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(REPO, "tests", "browser", "b82_probe.py");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

function allNodes(root, out = []) {
  out.push(root);
  for (const child of root.children || []) allNodes(child, out);
  return out;
}

function findByAttr(root, name, value) {
  return allNodes(root).find((n) => n.attributes?.[name] === value);
}

function timerAt(tick) {
  const root = createHud({
    source: "server",
    mobile: 0,
    shot: "S1",
    angle: 32,
    power: 60,
    tick,
    turn: 0,
    delay: 520,
    players: [],
  }).render(makeFakeDocument());
  return findByAttr(root, "data-element", "turnTimer");
}

// ── 1+2. count down once per second; warn before expiry ────────────────────

test("B82.1 the HUD turn timer counts down in whole seconds from 0:20 and shows a warning state before expiry", () => {
  assert.equal(TURN_WINDOW_TICKS, 400);
  assert.equal(TICK_HZ, 20);
  assert.equal(TURN_WINDOW_SECONDS, 20);

  // The full window starts at 0:20 and holds for one whole second's worth
  // of ticks before dropping to 0:19.
  for (let tick = 0; tick < TICK_HZ; tick += 1) {
    const t = timerAt(tick);
    assert.equal(t.textContent, "0:20", `tick ${tick}: still 0:20`);
    assert.equal(t.attributes["data-remaining-whole-seconds"], "20");
  }
  assert.equal(timerAt(TICK_HZ).textContent, "0:19", "after 1 s the timer reads 0:19");
  assert.equal(timerAt(2 * TICK_HZ).textContent, "0:18", "after 2 s the timer reads 0:18");
  assert.equal(timerAt(10 * TICK_HZ).textContent, "0:10");
  assert.equal(timerAt(19 * TICK_HZ).textContent, "0:01");
  assert.equal(timerAt(399).textContent, "0:01", "still 0:01 at one tick left");
  assert.equal(timerAt(400).textContent, "0:00", "0:00 at expiry");

  // Remaining ticks follow the tick count linearly (20 ticks per second).
  const t40 = timerAt(40);
  assert.equal(t40.attributes["data-remaining-ticks"], "360");
  assert.equal(t40.attributes["data-tick"], "40");

  // Warning state: off in the first 15 s, on during the last 5 s before
  // expiry, and the tick-400 spec warning still fires at exactly 400.
  assert.equal(timerAt(0).attributes["data-time-warning"], "false");
  assert.equal(timerAt(0).attributes["data-warning-state"], "none");
  assert.equal(timerAt(299).attributes["data-time-warning"], "false", "6 s left: no warning yet");
  assert.equal(timerAt(300).attributes["data-time-warning"], "true", "5 s left: warning on");
  assert.equal(timerAt(300).attributes["data-warning-state"], "warning");
  assert.equal(timerAt(300).style.color, resolveToken("accent.danger"));
  assert.equal(timerAt(399).attributes["data-time-warning"], "true", "1 tick left: still warning");
  assert.equal(timerAt(399).attributes["data-warning"], "false", "tick-400 warning not early");
  assert.equal(timerAt(400).attributes["data-warning"], "true", "warning fires at exactly 400");
  assert.equal(timerAt(400).attributes["data-warning-state"], "expired");
  assert.equal(timerAt(400).attributes["data-time-warning"], "false");
  assert.equal(timerAt(0).style.color, resolveToken("design.sun"));
});

// ── 3+4+5. live browser: countdown decreases then resets on the new turn ───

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
      try {
        child.kill("SIGTERM");
      } catch {
        /* gone */
      }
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
    child.stderr.on("data", (chunk) => {
      err += chunk.toString();
    });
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
  try {
    child.kill("SIGTERM");
  } catch {
    /* gone */
  }
  await Promise.race([exited, sleep(2000)]);
  if (child.exitCode === null) {
    try {
      child.kill("SIGKILL");
    } catch {
      /* gone */
    }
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
      try {
        child.kill("SIGKILL");
      } catch {
        /* gone */
      }
      reject(new Error(`b82 browser probe timed out\n${stdout}\n${stderr}`));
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
    `b82 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
  );
  const line = probe.stdout.trim().split("\n").filter(Boolean).pop();
  try {
    return JSON.parse(line);
  } catch {
    assert.fail(`b82 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
  }
}

test("B82.2 a real browser: the live turn timer counts down once per second and resets on the new turn for both clients", async () => {
  const staticServer = await startStaticServer();
  const gameServer = await startGameServer();
  try {
    const port = gameServer.address().port;
    const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
    const url = `${staticServer.base}/?ws=${ws}`;
    const probe = await runProbe([PROBE, url], 60000);
    const report = parseProbe(probe);

    assert.deepEqual(report.errors.console_errors, [], "zero console errors");
    assert.deepEqual(report.errors.page_errors, [], "zero page errors");
    assert.deepEqual(report.errors.unhandled_rejections, [], "zero unhandled rejections");
    assert.deepEqual(report.errors.bad_responses, [], "no failed asset requests");
    assert.deepEqual(report.errors.failed_requests, [], "no failed requests");

    for (const key of ["page1", "page2"]) {
      const before = report.before[key];
      const decreased = report.decreased[key];
      const mid = report.mid[key];
      const reset = report.reset[key];

      // Criterion 1: mounted at the full window and counting down.
      assert.ok(
        before.remainingTicks <= TURN_WINDOW_TICKS && before.remainingTicks >= TURN_WINDOW_TICKS - 20,
        `${key}: starts at the full 20 s window (remaining ${before.remainingTicks})`,
      );
      assert.match(before.text, /^0:(20|19)$/, `${key}: starts at 0:20 (${before.text})`);
      assert.equal(before.turn, before.shellTurn, `${key}: timer turn is the server's turn`);
      assert.equal(decreased.remainingTicks, before.remainingTicks - TICK_HZ, `${key}: one step is one second (20 ticks)`);
      assert.ok(decreased.tick > before.tick, `${key}: local tick advanced`);
      assert.notEqual(decreased.text, before.text, `${key}: the rendered countdown text changed`);
      assert.equal(decreased.wholeSeconds, before.wholeSeconds - 1, `${key}: rendered seconds drop by one`);
      assert.equal(mid.remainingTicks, before.remainingTicks - 2 * TICK_HZ, `${key}: two seconds later, two steps down`);
      assert.equal(mid.turn, before.turn, `${key}: still the same turn`);
      assert.equal(mid.shellTurn, before.shellTurn, `${key}: server turn unchanged before the shot`);
      assert.equal(mid.activeSlot, 1, `${key}: slot 1 is the active player's turn`);

      // Criterion 3/4: the shot advanced the server turn; the timer reset
      // to the full window and follows the new turn/active slot.
      assert.ok(reset.shellTurn > mid.shellTurn, `${key}: the server advanced the turn`);
      assert.equal(reset.turn, reset.shellTurn, `${key}: timer data-turn follows the server's turn`);
      assert.equal(reset.activeSlot, 0, `${key}: the new turn is slot 0's`);
      assert.ok(
        reset.remainingTicks > mid.remainingTicks,
        `${key}: the timer reset upward on the new turn (${mid.remainingTicks} -> ${reset.remainingTicks})`,
      );
      assert.ok(reset.remainingTicks >= TURN_WINDOW_TICKS - TICK_HZ, `${key}: reset to the full window`);
      assert.match(reset.text, /^0:(20|19)$/, `${key}: the new turn starts at 0:20 (${reset.text})`);
      assert.equal(reset.warning, "false", `${key}: reset turn is not in the expiry warning`);
      assert.equal(reset.timeWarning, "false", `${key}: reset turn is not in the low-time warning`);
    }
  } finally {
    await stopGameServer(gameServer);
    await stopStaticServer(staticServer);
  }
});
