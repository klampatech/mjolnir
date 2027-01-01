// tests/b137-two-browser-match.test.mjs — B137: a real two-browser match
// proves the whole flow.
//
// Criterion 1–4: the probe tests/browser/b137_probe.py drives two real
//   Chromium contexts into one room, picks different mobiles, both ready,
//   plays the whole flow (both players' charged shots, an item, a turn
//   timeout on its own, the weather and moon panel, a result), asserts each
//   client drives only its own mobile, and reads the server's frames
//   (landing, damage, terrain, result) with the two clients agreeing.
// Criterion 5: the committed evidence is a run of at least three
//   consecutive whole matches (--runs 3) all ok with the same sequence, and
//   a failure names the step. This gate runs the probe live (one whole
//   match) and proves the fail-closed path names the failed step.
// Criterion 6: the probe's output is committed as evidence
//   (docs/playtest/b137-two-browser-match.json) and the bar's playtest
//   report carries a measured TRUE row for it (P46).

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const PROBE = join(ROOT, "tests", "browser", "b137_probe.py");
const EVIDENCE = join(ROOT, "docs", "playtest", "b137-two-browser-match.json");
const PLAY_REPORT = join(ROOT, "docs", "playtest", "playtest-matrix.md");
const PLAY_CONTRACT = join(ROOT, "docs", "playtest", "playtest.json");

const REQUIRED_STEPS = [
  "world",
  "launch_browser",
  "open_clients",
  "join_room",
  "pick_mobiles",
  "both_ready",
  "read_weather_and_moon",
  "first_shot_with_item",
  "second_shot_by_other",
  "turn_timeout",
  "play_to_result",
  "result",
  "compare_server_frames",
  "no_errors",
];

function runProbe(args, { timeoutMs = 180000, env = process.env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", args, {
      cwd: ROOT,
      env,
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
      reject(new Error(`b137 browser probe timed out\n${stdout}\n${stderr}`));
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

function assertRunEvidence(run, label) {
  assert.equal(run.ok, true, `${label}: run ok`);
  const steps = run.steps.map((s) => s.name);
  for (const step of REQUIRED_STEPS) {
    assert.ok(steps.includes(step), `${label}: step ${step} was recorded`);
  }
  for (const step of run.steps) {
    assert.equal(step.ok, true, `${label}: step ${step.name} passed`);
    assert.equal(typeof step.seconds, "number", `${label}: step ${step.name} has a duration`);
  }

  // Criterion 1: two clients, one room, different mobiles, both ready.
  assert.equal(run.room.players.length, 2, `${label}: one room with two players`);
  assert.deepEqual(
    run.room.players.map((p) => p.displayName).sort(),
    ["Alpha", "Beta"],
    `${label}: the two clients are Alpha and Beta`,
  );
  const picked = run.picks.map((p) => [p.slot, p.typeId]);
  assert.deepEqual(picked, [[0, 0], [1, 5]], `${label}: different mobiles picked`);
  assert.equal(run.started.screen, "battle", `${label}: the match started`);
  assert.equal(run.started.activeSlot, 1, `${label}: slot 1 (the lower delay) is active first`);

  // Criterion 3: each client drives its own mobile only, roles swap.
  assert.equal(run.offTurnInert.slot, 0, `${label}: the off-turn client is slot 0 first`);
  assert.equal(run.offTurnInert.inert, true);
  assert.equal(run.offTurnInert.before.widgetMyTurn, "false");
  assert.equal(run.offTurnInert.before.fireDisabled, true);
  assert.equal(run.offTurnInert.before.turnOwnerText, "Not your turn");
  assert.equal(run.offTurnInert.after.widgetAngle, run.offTurnInert.before.widgetAngle);
  assert.deepEqual(run.offTurnInert.after.sent, []);
  assert.equal(run.offTurnInert.after.turn, run.offTurnInert.before.turn);
  assert.equal(run.rolesSwapped.newActiveSlot, 0);
  assert.equal(run.rolesSwapped.oldActiveSlot, 1);
  assert.equal(run.rolesSwapped.before.widgetMyTurn, "false");
  assert.equal(run.rolesSwapped.after.widgetAngle, run.rolesSwapped.before.widgetAngle);
  assert.deepEqual(run.rolesSwapped.after.sent, []);
  assert.equal(run.rolesSwapped.after.turn, run.rolesSwapped.before.turn);
  // Each client's own identity matches its own slot.
  for (const [name, ident, slot] of [
    ["page1", run.identity.page1, 0],
    ["page2", run.identity.page2, 1],
  ]) {
    assert.equal(ident.selfSlot, slot, `${label}: ${name} owns slot ${slot}`);
    assert.equal(ident.lastStateYou, ident.selfPlayerId, `${label}: ${name} is addressed its own id`);
    assert.deepEqual(ident.selfRows, [String(slot)], `${label}: ${name} marks its own roster row`);
  }
  assert.notEqual(run.identity.page1.selfPlayerId, run.identity.page2.selfPlayerId);

  // Criterion 2: the whole flow was played.
  const shots = run.shots;
  assert.ok(shots.length >= 3, `${label}: at least three shots were played`);
  const slotsFired = new Set(shots.map((s) => s.slot));
  assert.deepEqual([...slotsFired].sort(), [0, 1], `${label}: both players aimed and fired a shot`);
  for (const shot of shots) {
    assert.equal(shot.intent.angle, shot.server.shot.angle, `${label}: shot ${shot.index} angle resolved as aimed`);
    assert.equal(shot.intent.power, shot.server.shot.power, `${label}: shot ${shot.index} power resolved as charged`);
    assert.ok(shot.charge.barAtRelease > 0, `${label}: shot ${shot.index} charged before releasing`);
    assert.equal(shot.charge.barAtRelease, shot.server.shot.power, `${label}: shot ${shot.index} bar matches the server power`);
  }
  const first = shots[0];
  assert.equal(first.slot, 1);
  assert.equal(first.intent.itemId, "empower", `${label}: an item was used on the first shot`);
  assert.equal(first.server.shot.itemId, "empower", `${label}: the server resolved the item`);
  assert.ok(first.server.damage !== null, `${label}: the first shot's server frames carry damage`);
  assert.ok(first.terrainChangedColumns.length > 0, `${label}: the first shot carved terrain`);
  assert.equal(run.weatherAndMoon.agree, true, `${label}: the two clients agree on weather and moon`);
  assert.ok(run.weatherAndMoon.moon.text, `${label}: the moon panel was read`);
  assert.ok(run.weatherAndMoon.forecastStrip.entries.length > 0, `${label}: the forecast strip was read`);
  assert.equal(
    run.weatherAndMoon.forecastStrip.entries.map((e) => e.effectId).join(","),
    run.weatherAndMoon.serverForecast.join(","),
    `${label}: the forecast strip matches the server forecast`,
  );
  assert.notEqual(run.weatherAndMoon.weatherMask, 0, `${label}: weather is active`);
  const timeout = run.timeout;
  assert.equal(timeout.intentsSent, 0, `${label}: the timeout sent no intent`);
  assert.equal(timeout.shotResultsAfter, timeout.shotResultsBefore, `${label}: the timeout fired no shot`);
  assert.ok(timeout.elapsedSeconds >= 19, `${label}: the turn window (20 s) really elapsed (${timeout.elapsedSeconds} s)`);
  assert.ok(timeout.timerTexts.includes("0:20"), `${label}: the turn timer started at 0:20`);
  assert.ok(run.result.agree, `${label}: the two clients agree on the result`);
  assert.equal(run.result.screen, "results", `${label}: the results screen is shown`);
  assert.ok(run.result.serverResult.winner, `${label}: the result names a winner`);
  assert.equal(run.result.serverResult.rule, "last-standing", `${label}: the server's victory rule`);
  assert.equal(run.result.resultsScreen.winner, run.result.serverResult.winner, `${label}: the results screen names the server's winner`);

  // Criterion 4: the server's frames were read and the two clients agree.
  assert.ok(run.frames.shots === shots.length, `${label}: every shot's server frames were compared`);
  for (const key of ["damage", "crater", "fall", "item", "timeout", "result"]) {
    assert.equal(run.frames.saw[key], true, `${label}: the match measured ${key}`);
  }
  assert.equal(run.frames.finalTerrainEqual, true, `${label}: the clients agree on the final terrain`);
  assert.equal(run.frames.finalTurnStateEqual, true, `${label}: the clients agree on the final turn state`);
  assert.equal(run.frames.shotsCompared, shots.length);
  for (const shot of shots) {
    const landing = shot.server.shot.landing;
    assert.ok(landing && Number.isFinite(landing.x) && Number.isFinite(landing.y), `${label}: shot ${shot.index} has a server landing`);
    assert.ok(landing.col >= 0 && landing.col < 128, `${label}: shot ${shot.index} landing col is in the map`);
    assert.ok(shot.server.shot.pathLength >= 2, `${label}: shot ${shot.index} carries the server flight path`);
    assert.deepEqual(shot.clientsAgree, { shot: true, damage: true, terrain: true, turnState: true });
  }

  // No console/page errors anywhere.
  for (const key of ["console_errors", "page_errors", "bad_responses", "failed_requests", "unhandled_rejections"]) {
    assert.deepEqual(run.errors[key], [], `${label}: ${key}`);
  }
  assert.deepEqual(run.errors.console_messages, [], `${label}: console messages`);
}

test("B137.1: the probe exists, is fail-closed, names its steps, and its committed evidence is three consecutive whole matches", () => {
  assert.ok(existsSync(PROBE), "tests/browser/b137_probe.py is missing");
  const src = readFileSync(PROBE, "utf8");
  assert.match(src, /--runs/, "the probe supports consecutive runs");
  assert.match(src, /B137 step '\{name\}' FAILED|B137 probe failed at step/, "a failure names the step");
  for (const step of REQUIRED_STEPS) {
    assert.ok(src.includes(`"${step}"`), `the probe records the step ${step}`);
  }

  assert.ok(existsSync(EVIDENCE), "docs/playtest/b137-two-browser-match.json is missing");
  const evidence = JSON.parse(readFileSync(EVIDENCE, "utf8"));
  assert.equal(evidence.probe, "b137-two-browser-match");
  assert.equal(evidence.ok, true);
  assert.ok(evidence.runsRequested >= 3, "the evidence ran at least three consecutive times");
  assert.equal(evidence.runsCompleted, evidence.runsRequested);
  assert.equal(evidence.allRunsOk, true);
  assert.ok(evidence.runs.length >= 3);
  assert.deepEqual(evidence.runs.map((r) => r.run), evidence.runs.map((_, i) => i + 1), "the runs are consecutive 1..N");
  for (const run of evidence.runs) {
    assertRunEvidence(run, `evidence run ${run.run}`);
  }
  // Criterion 5: the three runs followed the same deterministic sequence.
  const sig = (run) =>
    JSON.stringify(
      run.shots.map((s) => [
        s.slot,
        s.server.shot.angle,
        s.server.shot.power,
        s.server.shot.landing.col,
        s.server.shot.itemId,
        Boolean(s.server.result),
      ]),
    );
  const firstSig = sig(evidence.runs[0]);
  for (const run of evidence.runs) {
    assert.equal(sig(run), firstSig, `run ${run.run} followed the same deterministic shot sequence`);
  }
});

test("B137.2: the playtest report carries the measured TRUE row for the two-browser match (P46)", () => {
  const md = readFileSync(PLAY_REPORT, "utf8");
  const row = md
    .split("\n")
    .find((line) => /^\|\s*P46\s*\|/.test(line));
  assert.ok(row, "the playtest matrix has a P46 row");
  assert.match(row, /\*\*TRUE\*\*/, "P46 is measured TRUE");
  assert.match(row, /two-browser/i, "P46 names the two-browser match");
  assert.match(row, /whole flow/i, "P46 names the whole flow");
  assert.match(row, /b137_probe\.py/, "P46 names the probe that measured it");
  assert.match(row, /result/i, "P46's evidence names the result");
  assert.match(row, /timed out|timeout/i, "P46's evidence names the timeout");
  assert.match(row, /item/i, "P46's evidence names the item");

  const contract = JSON.parse(readFileSync(PLAY_CONTRACT, "utf8"));
  assert.ok(contract.propositions >= 46);
  assert.equal(contract.false, 0, "the playtest contract reports zero FALSE propositions");
  assert.equal(contract.propositions, contract.true + contract.false + contract.notEstablished);
});

test("B137.3: a real two-browser match plays the whole flow live (one run, real Chromium, fail-closed)", async () => {
  const probe = await runProbe([PROBE, "--runs", "1"], { timeoutMs: 180000 });
  assert.equal(
    probe.status,
    0,
    `b137 browser probe failed (${probe.status}):\n${probe.stderr}\n${probe.stdout}`,
  );
  let report;
  try {
    report = JSON.parse(probe.stdout);
  } catch {
    assert.fail(`b137 probe did not print JSON:\n${probe.stdout}\n${probe.stderr}`);
  }
  assert.equal(report.ok, true);
  assert.equal(report.runs.length, 1);
  assertRunEvidence(report.runs[0], "live run");
});

test("B137.4: the probe fails closed when the browser cannot launch, and the failure names the step", async () => {
  const probe = await runProbe([PROBE, "--runs", "1"], {
    timeoutMs: 60000,
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: "/nonexistent-browser-path" },
  });
  assert.notEqual(probe.status, 0, "the probe must fail closed when Chromium cannot launch");
  assert.equal(probe.stdout.trim(), "", "a failed probe prints no JSON");
  assert.match(probe.stderr, /B137 step '([a-z_]+)' FAILED/, "the failure names the step");
  assert.match(probe.stderr, /chromium could not launch/, "the failure carries the reason");
});
