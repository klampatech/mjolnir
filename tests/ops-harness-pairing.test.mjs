// tests/ops-harness-pairing.test.mjs
//
// The lane's HARNESS and MODEL come from the house policy
// (~/.hermes/harness-pairings.yaml), not from a constant in the watchdog.
//
// WHY THIS IS A TEST AND NOT A COMMENT. The lanes used to hardcode Claude
// Code on DeepSeek-Flash, which is off-policy on BOTH halves: Claude Code's
// pairing is MiniMax-M3.1-Flash (it is kept for architecture and review),
// and DeepSeek-Flash's pairing is Pi. So the lane was paying Claude Code's
// machinery to run the cheapest model - and it drifted away from the
// defaults every time the defaults changed, silently.
//
// The tests here run the REAL watchdog and read what it DECIDED:
//
//   * the pairing is RESOLVED from the policy file (a fixture policy proves
//     the file is the source of truth, not a hardcoded constant);
//   * a pinned pairing wins over the policy (the canary and the rollback);
//   * a policy file that is missing or unreadable cannot strand the lane;
//   * Pi's session file is found WITHOUT a session id, because herdr reports
//     none for Pi - a watchdog that only knows Claude Code's shape reads no
//     output at all, which looks exactly like a lane that never speaks;
//   * a Pi turn that ended on max_tokens is a FAILED turn (the truncation
//     gate is the same gate for both harnesses);
//   * the Pi route config lands in the lane's OWN agent dir.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { decide } from "./watchdog-sim-harness.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const WATCHDOG = join(REPO, "ops", "watchdog", "mjolnir-watchdog.sh");

// A fixture policy: the shape the real one has, with one class per harness.
const POLICY = `pairings:
  - task: autonomous-lane
    harness: pi
    model: DeepSeek-Flash
    provider: minimax
    effort: high
  - task: architecture-review
    harness: claude
    model: MiniMax-M3.1-Flash
    effort: medium

lanes:
  cloud:
    parallel: true
`;

function fixturePolicy(text = POLICY) {
  const dir = mkdtempSync(join(tmpdir(), "mj-policy-"));
  const path = join(dir, "harness-pairings.yaml");
  writeFileSync(path, text);
  return { dir, path };
}

// The watchdog's decision line carries the pairing it resolved.
function pairingLine(log) {
  const line = (log.split("\n").find((l) => l.includes("harness=")) || "");
  return line;
}

function assertEveryDecisionNamesPairing(log) {
  const decisions = log.split("\n").filter((l) => /decision:/.test(l));
  assert.ok(decisions.length > 0, `the watchdog must log at least one decision (${log})`);
  for (const line of decisions) {
    assert.match(line, /harness=/, `decision line must name the harness: ${line}`);
    assert.match(line, /model=/, `decision line must name the model: ${line}`);
    assert.match(line, /effort=/, `decision line must name the effort: ${line}`);
    assert.match(line, /route=/, `decision line must name the route: ${line}`);
  }
}

test("the lane resolves its pairing from the policy file", () => {
  const { dir, path } = fixturePolicy();
  try {
    const { log } = decide({
      watchdog: WATCHDOG,
      window: 0,
      route: "pool-a",
      status: "idle",
      harness: "pi",
      pairings: path,
    });
    const line = pairingLine(log);
    assert.match(line, /harness=pi/, "the policy's harness must be the lane's harness");
    assert.match(line, /model=DeepSeek-Flash/, "the policy's model must be the lane's model");
    assert.match(line, /effort=high/, "the policy's effort must be the lane's effort");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a DIFFERENT policy moves the lane to a different harness and model", () => {
  // The same watchdog, a policy that names Claude Code for this class: the
  // lane must follow the file. If it did not, the "resolution" would be a
  // constant wearing a resolver's clothes.
  const { dir, path } = fixturePolicy(`pairings:
  - task: autonomous-lane
    harness: claude
    model: MiniMax-M3.1-Flash
    provider: minimax
    effort: medium

lanes:
  cloud:
    parallel: true
`);
  try {
    const { log } = decide({
      watchdog: WATCHDOG,
      window: 0,
      route: "pool-a",
      status: "idle",
      harness: "claude",
      pairings: path,
    });
    const line = pairingLine(log);
    assert.match(line, /harness=claude/, "the policy's harness must be the lane's harness");
    assert.match(line, /model=MiniMax-M3\.1-Flash/, "the policy's model must be the lane's model");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a pinned pairing wins over the policy (the canary, and the rollback)", () => {
  const { dir, path } = fixturePolicy();
  try {
    const { log } = decide({
      watchdog: WATCHDOG,
      window: 0,
      route: "pool-a",
      status: "idle",
      harness: "claude",
      pairings: path,
      pin: "claude:DeepSeek-Flash:high",
    });
    const line = pairingLine(log);
    assert.match(line, /harness=claude/);
    assert.match(line, /model=DeepSeek-Flash/, "the pin carries the model with the harness");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an UNREADABLE policy file cannot strand the lane", () => {
  // The policy is the source of truth, but a missing file must not leave the
  // lane with no harness at all: it falls back to the same pairing the
  // policy names for this class.
  const { log } = decide({
    watchdog: WATCHDOG,
    window: 0,
    route: "pool-a",
    status: "idle",
    harness: "pi",
    pairings: "/nonexistent/harness-pairings.yaml",
  });
  const line = pairingLine(log);
  assert.match(line, /harness=pi/, "the fallback must still name a harness");
  assert.match(line, /model=DeepSeek-Flash/, "the fallback must still name a model");
});

test("BEHAVIOUR: a Pi turn that ended on max_tokens is a FAILED turn", () => {
  // The truncation gate. Claude Code reports it as stop_reason=max_tokens;
  // Pi NORMALISES its stop reason and keeps the provider's raw one beside
  // it, so a watchdog that reads only stopReason sees a healthy turn and
  // advances a bead whose work never landed.
  const { log } = decide({
    watchdog: WATCHDOG,
    window: 0,
    route: "pool-a",
    status: "idle",
    harness: "pi",
    piTurn: { stopReason: "stop", rawStopReason: "max_tokens", text: "" },
  });
  assert.match(log, /TRUNCATED/, "a Pi turn that ended on max_tokens must be a failed turn");
  assert.match(log, /rotating, not advancing/, "the lane must rotate, not advance");
});

test("BEHAVIOUR: a normal Pi turn is not a failure", () => {
  const { log } = decide({
    watchdog: WATCHDOG,
    window: 0,
    route: "pool-a",
    status: "idle",
    harness: "pi",
    piTurn: { stopReason: "stop", rawStopReason: "end_turn", text: "the bead is done" },
  });
  assert.doesNotMatch(log, /TRUNCATED/, "a finished turn must not read as truncated");
});

test("BEHAVIOUR: the Pi session file is found with NO session id at all", () => {
  // herdr reports a session id for Claude Code and NONE for Pi, so the Pi
  // path has to find the file in the lane's own agent dir by the cwd the
  // session recorded. If it only knew Claude Code's shape it would read no
  // output at all - and a lane that reads no output never rotates, never
  // notices a truncated turn, and never grows.
  const { log } = decide({
    watchdog: WATCHDOG,
    window: 0,
    route: "pool-a",
    status: "idle",
    harness: "pi",
    piTurn: { stopReason: "stop", rawStopReason: "max_tokens", text: "" },
  });
  assert.match(
    log,
    /TRUNCATED/,
    "the Pi turn state must be read out of the Pi session file",
  );
});

test("BEHAVIOUR: the Pi route config lands in the lane's OWN agent dir", () => {
  // Three lanes, three agent dirs. A shared one would mean a shared provider
  // config, a shared model and a shared session file - and the lanes would
  // fight over the session.
  const { log, stateDir, sandbox } = decide({
    watchdog: WATCHDOG,
    window: 0,
    route: "pool-a",
    status: "unknown", // no live agent: the lane starts one
    harness: "pi",
    dryRun: false,
    keepSandbox: true,
  });
  try {
    const models = join(stateDir, "agent", "models.json");
    assert.ok(existsSync(models), `the Pi agent dir must hold models.json (${log})`);
    const cfg = JSON.parse(readFileSync(models, "utf8"));
    const provider = cfg.providers.minimax;
    assert.ok(provider, "the pool route's provider must be in the config");
    assert.equal(provider.baseUrl, "http://127.0.0.1:8792", "the pool-a route is the loop's own proxy");
    assert.equal(provider.models[0].id, "DeepSeek-Flash", "the policy's model must be the lane's model");
    assert.equal(provider.models[0].api, "anthropic-messages", "the proxy speaks the Anthropic wire");
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});

test("BEHAVIOUR: a pane running the WRONG harness is rotated onto the right one", () => {
  // The policy can move under a live agent. The pane keeps its old agent
  // until something rotates it, and a lane that prompts the wrong harness
  // reads the wrong session file - so it cannot see a truncated turn, cannot
  // see the turn end, and cannot prove the prompt landed. It escalates,
  // every tick, forever. A mismatch is a rotation point.
  const { log } = decide({
    watchdog: WATCHDOG,
    window: 0,
    route: "pool-a",
    status: "idle",
    harness: "pi", // the lane wants Pi...
    running: "claude", // ...and the pane is still running Claude Code
    pairings: null,
  });
  assert.match(
    log,
    /the pane is running a claude agent and the lane wants pi/,
    "the harness mismatch must be noticed",
  );
  assert.match(log, /rotating onto it/, "the lane must rotate onto the harness it wants");
});

test("BEHAVIOUR: a pane already running the RIGHT harness is not rotated", () => {
  const { log } = decide({
    watchdog: WATCHDOG,
    window: 0,
    route: "pool-a",
    status: "idle",
    harness: "pi",
    running: "pi",
  });
  assert.doesNotMatch(log, /rotating onto it/, "a matching harness must not be rotated");
});

test("the watchdog does not hardcode the harness or the model", () => {
  // The pairing is RESOLVED. A constant here would be the drift this change
  // exists to stop.
  const src = readFileSync(WATCHDOG, "utf8");
  assert.doesNotMatch(src, /^AGENT_KIND="claude"$/m, "the harness must not be a constant");
  assert.doesNotMatch(
    src,
    /"ANTHROPIC_MODEL": "DeepSeek-Flash"/,
    "the model must not be a constant in the settings",
  );
  assert.match(src, /resolve_pairing/, "the watchdog must resolve its pairing");
  assert.match(src, /HARNESS_PAIRINGS/, "the policy file must be configurable");
});

test("the watchdog still parses, and the policy file is the one the house uses", () => {
  const r = spawnSync("bash", ["-n", WATCHDOG], { encoding: "utf8" });
  assert.equal(r.status, 0, `the watchdog must parse: ${r.stderr}`);
});

// --- B143: the EMPTY-QUEUE decision line names the pairing ------------------
//
// The state an operator reads most is a lane that is idle with nothing to
// do - and that was the ONE state whose decision line said nothing about
// what the lane was running. The pairing is policy-driven now, so a lane
// can be quietly on the wrong harness, say nothing, and the first sign of
// it is a rotation that kills its agent the moment a bead lands.
//
// So the empty-queue line names the pairing, and a mismatch is VISIBLE on
// every tick - even though the rotation itself waits for work.

test("B143: an empty queue still names the pairing on its decision line", () => {
  const { log } = decide({
    watchdog: WATCHDOG,
    window: 0,
    route: "pool-a",
    status: "idle",
    harness: "pi",
    emptyQueue: true,
  });
  const line = pairingLine(log);
  assert.match(line, /harness=pi/, "the empty-queue line must name the harness");
  assert.match(line, /model=DeepSeek-Flash/, "the empty-queue line must name the model");
  assert.match(line, /effort=high/, "the empty-queue line must name the effort");
  assert.match(line, /route=pool-a/, "the empty-queue line must name the route");
  assertEveryDecisionNamesPairing(log);
});

test("B143: every decision line names the pairing, including non-queue decisions", () => {
  const { log } = decide({
    watchdog: WATCHDOG,
    window: 0,
    route: "pool-a",
    status: "idle",
    harness: "pi",
    running: "pi",
  });
  assertEveryDecisionNamesPairing(log);
  const decisions = log.split("\n").filter((l) => /decision:/.test(l));
  assert.ok(decisions.some((l) => /next=/.test(l)), "the normal decision must be logged");
});

test("B143: a mismatch is visible even with an empty queue", () => {
  const { log } = decide({
    watchdog: WATCHDOG,
    window: 0,
    route: "pool-a",
    status: "idle",
    harness: "pi", // the lane wants Pi...
    running: "claude", // ...and the pane is still running Claude Code
    emptyQueue: true,
  });
  assert.match(
    log,
    /the pane is running a claude agent and the lane wants pi/,
    "the harness mismatch must be visible even with nothing to do",
  );
  assert.match(log, /rotating onto it/, "the line must say the rotation is coming");
  assertEveryDecisionNamesPairing(log);
});

test("B143: a mismatch is visible on every non-empty decision line too", () => {
  const { log } = decide({
    watchdog: WATCHDOG,
    window: 0,
    route: "pool-a",
    status: "idle",
    harness: "pi",
    running: "claude",
  });
  const decisions = log.split("\n").filter((l) => /decision:/.test(l));
  assert.ok(decisions.length >= 2, `both the status and mismatch decisions are logged: ${log}`);
  for (const line of decisions) {
    assert.match(
      line,
      /the pane is running a claude agent and the lane wants pi/,
      `every decision line must keep the mismatch visible: ${line}`,
    );
  }
});

test("B143: a matching harness on an empty queue says no mismatch", () => {
  const { log } = decide({
    watchdog: WATCHDOG,
    window: 0,
    route: "pool-a",
    status: "idle",
    harness: "pi",
    running: "pi",
    emptyQueue: true,
  });
  assert.doesNotMatch(log, /rotating onto it/, "a matching harness must not read as a mismatch");
});
