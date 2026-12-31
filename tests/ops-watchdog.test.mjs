// tests/ops-watchdog.test.mjs
//
// The lane watchdog's done-predicate (ops/watchdog/scorecard-done.sh).
//
// A bead is DONE when every numbered row is PASS/MANUAL, OR when it is a
// closed terminal failure (Status failed + Verdict ☑ failed + a recorded
// 40-hex Merge sha). The second arm exists because B39 failed honestly on
// 2026-12-28 and the old all-PASS-only picker re-dispatched it every tick
// forever. A bare FAIL row must still keep a bead open.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { decide } from "./watchdog-sim-harness.mjs";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const HELPER = join(REPO, "ops", "watchdog", "scorecard-done.sh");
const WATCHDOG = join(REPO, "ops", "watchdog", "mjolnir-watchdog.sh");
const MODEL_ID = join(REPO, "ops", "watchdog", "macmini-model-id.sh");
const WINDOW = join(REPO, "ops", "watchdog", "macmini-window.sh");

function isDone(content) {
  const r = spawnSync("bash", [HELPER], { input: content, encoding: "utf8" });
  return r.status === 0;
}

const PASS_CARD = `# Bxx scorecard
bead: Bxx
**Status:** closed

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | one | PASS | ok |
| 2 | two | MANUAL | host cannot check |
`;

test("all-PASS/MANUAL scorecard is done", () => {
  assert.equal(isDone(PASS_CARD), true);
});

test("a FAIL row without terminal closure keeps the bead open", () => {
  const card = `# Bxx scorecard
bead: Bxx
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | one | PASS | ok |
| 2 | two | FAIL | still being worked |
`;
  assert.equal(isDone(card), false);
});

test("closed terminal failure with a merge sha is done", () => {
  const card = `# Bxx scorecard
bead: Bxx
**Status:** failed — blocked on unobtainable binaries; rows 1-5 FAIL with reason

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | one | FAIL | reason |
| 2 | two | PASS | ok |

**Merge sha:** \`f3cb723bc915d70297b6449baf0097d72c007088\`
**Verdict:** ☑ failed — reason: unobtainable
`;
  assert.equal(isDone(card), true);
});

test("a terminal-failure verdict without a recorded merge sha is still open", () => {
  const card = `# Bxx scorecard
bead: Bxx
**Status:** failed — not merged yet

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | one | FAIL | reason |

**Merge sha:** — (recorded in the follow-up docs commit)
**Verdict:** ☑ failed — reason: unobtainable
`;
  assert.equal(isDone(card), false);
});

test("the real B39 scorecard stays honest and reads as terminal", () => {
  const card = readFileSync(
    join(REPO, "queue", "scorecards", "b39-the-original-server-binary-scorecard.md"),
    "utf8",
  );
  const failRows = card.match(/^\| [0-9]+ \|.*\| FAIL \|/gm) || [];
  assert.equal(failRows.length, 5, "B39 rows 1-5 stay FAIL");
  assert.match(card, /^\*\*Verdict:\*\* ☑ failed/m);
  assert.match(card, /^\*\*Merge sha:\*\* `[0-9a-f]{40}`/m);
  assert.equal(isDone(card), true);
});

test("the watchdog uses scorecard-done.sh and both shell scripts parse", () => {
  const src = readFileSync(WATCHDOG, "utf8");
  assert.match(src, /"\$WATCHDOG_DIR\/scorecard-done\.sh"/);
  for (const f of [HELPER, WATCHDOG]) {
    const r = spawnSync("bash", ["-n", f], { encoding: "utf8" });
    assert.equal(r.status, 0, `${f} must parse: ${r.stderr}`);
  }
});

// ---------------------------------------------------------------------------
// The macmini fallback's model id (2026-12-30).
//
// The lane fell back to the Mac mini's qwen4 on 2026-12-29 and 2026-12-30
// and broke both times. The watchdog read the model id from the router's
// /active, which reports WHATEVER chat model is resident - and during
// Tone's handover that is Tone's retired `qwen/qwen4-35b-a3b` (131,072
// tokens). So the lane was told to name that catalogue entry, LM Studio
// JIT-loaded it as a second ~27 GB instance, and the keeper's one-model
// guard evicted it every 150 s - killing the lane's in-flight Anthropic
// stream each time ("Model unloaded by user or API request", 21 times in
// one window).
//
// The rule these tests pin: NAME THE RESIDENT MODEL, and identify "ours" by
// its WINDOW (the engine's loaded context length), never by a name.

function modelId(registry, env = {}) {
  const r = spawnSync("bash", [MODEL_ID], {
    input: JSON.stringify(registry),
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  return { id: r.stdout.trim(), status: r.status };
}

function registry(entries) {
  return {
    models: [
      { type: "llm", publisher: "x", loaded_instances: entries },
      { type: "embedding", publisher: "y", loaded_instances: [{ id: "embed@q8_0", config: { context_length: 2048 } }] },
    ],
  };
}

const OURS = { id: "imprintlabs/swift-qwen4-35b-a3b", config: { context_length: 1048576 } };
const TONES = { id: "qwen/qwen4-35b-a3b", config: { context_length: 131072 } };

test("the resident chat model is named when it is ours", () => {
  const r = modelId(registry([OURS]));
  assert.equal(r.id, "imprintlabs/swift-qwen4-35b-a3b");
  assert.equal(r.status, 0);
});

test("Tone's retired model is REFUSED - it is a foreign catalogue entry", () => {
  // Naming it makes LM Studio JIT-load a second 27 GB model onto a 40 GiB
  // budget, which the keeper then evicts out from under the lane's
  // in-flight request. The lane must not be told to name it.
  const r = modelId(registry([TONES]));
  assert.equal(r.id, "");
  assert.notEqual(r.status, 0);
});

test("a box with TWO resident chat models is refused (it is mid-recovery)", () => {
  const r = modelId(registry([OURS, TONES]));
  assert.equal(r.id, "");
  assert.notEqual(r.status, 0);
});

test("no resident chat model at all is refused", () => {
  const r = modelId(registry([]));
  assert.equal(r.id, "");
  assert.notEqual(r.status, 0);
});

test("ours is a WINDOW, not a name: a renamed build is still accepted", () => {
  const renamed = { id: "someone-else/swift-qwen4-35b-a3b-v2", config: { context_length: 1048576 } };
  const r = modelId(registry([renamed]));
  assert.equal(r.id, "someone-else/swift-qwen4-35b-a3b-v2");
});

test("the watchdog reads the ENGINE's registry, never the router's /active", () => {
  const src = readFileSync(WATCHDOG, "utf8");
  const body = src.slice(src.indexOf("macmini_model_id() {"));
  assert.match(body, /MACMINI_LMSTUDIO\/api\/v1\/models/);
  assert.doesNotMatch(body, /MACMINI_ROUTER\/active/);
  assert.match(src, /"\$WATCHDOG_DIR\/macmini-model-id\.sh"/);
});

test("the retired id is not hardcoded anywhere in the watchdog", () => {
  const src = readFileSync(WATCHDOG, "utf8");
  const settings = src.slice(src.indexOf("write_route_settings() {"));
  assert.doesNotMatch(settings, /qwen\/qwen4-35b-a3b/);
});

test("the lane WAITS for the handover instead of parking on a false 'no model'", () => {
  // Parking the lane while the keeper is 20 s away from handing over is a
  // false "no model": on 2026-12-29 it parked the logic lane three times
  // (12:33, 13:13, 13:48) while the box was seconds from being usable.
  const src = readFileSync(WATCHDOG, "utf8");
  assert.match(src, /macmini_reachable/);
  assert.match(src, /MACMINI_WAIT_SEC/);
  // ...but inside Tone's window the box is HIS, so that case parks.
  assert.match(src, /! in_tone_window && macmini_reachable/);
});

test("the macmini route's settings take the id from the gated helper", () => {
  // write_route_settings must not read a model id by any other route.
  const src = readFileSync(WATCHDOG, "utf8");
  const body = src.slice(src.indexOf("write_route_settings() {"));
  assert.match(body, /id=\$\(macmini_model_id\)/);
  assert.doesNotMatch(body, /\/active/);
});

// ---------------------------------------------------------------------------
// Tone's window (2026-12-31).
//
// The Mac mini's GPU belongs to Tone's fork bot 08:00-12:00 CST on weekdays.
// The rule that protects it had a hole: the watchdog stopped a lane from
// ENTERING the Mac mini inside the window, but nothing ever EVICTED a lane
// that was already on it. On 2026-12-31 the art lane had been on
// `macmini` since 00:37; at 08:01 the window opened and the watchdog
// correctly wanted the lane off it - but the agent was mid-turn, so the
// switch was deferred on every tick for 54 minutes (51 requests into Tone's
// GPU) while the log said "waiting". Two defects, one fix:
//
//   1. an already-on lane is now evicted when the window opens;
//   2. the mid-turn wait is BOUNDED by a grace, so "waiting" always ends.
//
// The rule and its grace live in macmini-window.sh so they can be exercised.

function windowAnswer(cmd, env = {}) {
  const r = spawnSync("bash", [WINDOW, cmd], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  return r.stdout.trim();
}

test("the Tone window is on, and the grace inside it is the SHORT one", () => {
  assert.equal(windowAnswer("tone", { MJOLNIR_TONE_WINDOW: "1" }), "1");
  assert.equal(windowAnswer("tone", { MJOLNIR_TONE_WINDOW: "0" }), "0");
  // Inside the window the lane comes off the box IMMEDIATELY; outside it the
  // turn in flight is our own work and is worth finishing.
  const tone = Number(windowAnswer("grace", { MJOLNIR_TONE_WINDOW: "1" }));
  const ours = Number(windowAnswer("grace", { MJOLNIR_TONE_WINDOW: "0" }));
  assert.ok(ours > 0, "outside the window the grace must be positive seconds");
  assert.ok(tone < ours, "the grace inside Tone's window must be the SHORTER one");
});

test("a lane ALREADY on the Mac mini is evicted when the window opens", () => {
  // The hole: the `CUR_ROUTE = macmini` branch said "stay" with no window
  // check, so an already-on lane was never moved off Tone's GPU. The
  // eviction is decided BEFORE the quota case, so it holds on every path.
  const src = readFileSync(WATCHDOG, "utf8");
  assert.match(
    src,
    /in_tone_window[\s\S]{0,120}TONE_EVICT=1[\s\S]{0,120}NEW_ROUTE=pool-a/,
    "an already-on lane must be sent to the pool when the window opens",
  );
  // ...and the quota case must NOT be able to put it back on the Mac mini:
  // the eviction branch has to short-circuit BEFORE the macmini branch.
  const quotaCase = src.slice(src.indexOf('case "$quota_rc" in'));
  const evictAt = quotaCase.indexOf('if [ "$TONE_EVICT" = "1" ]; then');
  const macminiAt = quotaCase.indexOf('elif [ "$CUR_ROUTE" = "macmini" ]; then');
  assert.ok(evictAt >= 0, "the quota case must branch on TONE_EVICT");
  assert.ok(macminiAt >= 0, "the quota case must still know the macmini branch");
  assert.ok(
    evictAt < macminiAt,
    "the eviction must short-circuit BEFORE the quota case can re-assert macmini",
  );
});

test("the mid-turn wait for a route switch is BOUNDED, not unbounded", () => {
  // "Waiting" is only honest if it ends. The wait is counted in a state
  // file across ticks and forced once the grace expires.
  const src = readFileSync(WATCHDOG, "utf8");
  assert.match(src, /SWITCH_WAIT_FILE/, "the wait must be counted across ticks");
  assert.match(src, /macmini_grace/, "the wait must be bounded by the grace");
  assert.match(
    src,
    /rotating it off now/,
    "when the grace expires the lane must be rotated off the box",
  );
});

test("the Tone-window helper fails CLOSED, never open", () => {
  // Fail-open would be the exact bug this whole change exists to fix: an
  // unknown window must keep the Mac mini OFF limits, because "the window
  // is open" is the answer that lets a lane talk to Tone's GPU.
  const src = readFileSync(WATCHDOG, "utf8");
  const fn = src.slice(src.indexOf("in_tone_window() {"));
  const body = fn.slice(0, fn.indexOf("\n}\n"));
  assert.match(body, /treating the window as CLOSED/, "an unknown window must be treated as closed");
  assert.doesNotMatch(body, /\|\| return 1\s*$/m, "a failed helper must not read as 'window open'");
});

test("the watchdog reads Tone's window from the tested helper", () => {
  const src = readFileSync(WATCHDOG, "utf8");
  assert.match(src, /macmini-window\.sh/);
  // The clock is the helper's business - the watchdog must not keep its own
  // copy of the rule, or the two drift and the tests pin the wrong one.
  const fn = src.slice(src.indexOf("in_tone_window() {"));
  assert.match(fn.slice(0, 900), /TONE_WINDOW_HELPER/);
  assert.doesNotMatch(fn.slice(0, 900), /date \+%H/);
});

test("inside Tone's window the eviction is NOT deferred", () => {
  // The grace inside the window is ZERO: the box is Tone's, so the lane
  // comes off it now. A turn in flight is not worth one more second of
  // contention against someone else's GPU.
  const tone = Number(windowAnswer("grace", { MJOLNIR_TONE_WINDOW: "1" }));
  assert.equal(tone, 0, "the grace inside Tone's window must be zero seconds");
});

// ---------------------------------------------------------------------------
// The behavioural proof. The tests above read the watchdog's SOURCE; this one
// runs the REAL script and reads what it DECIDED. The harness is hermetic —
// `herdr` and `curl` are shadowed by bash functions injected through
// BASH_ENV, and the watchdog's STATE_DIR comes from a sandboxed $HOME — so
// nothing here touches the real herdr server, the real lanes, or the pool.
//
// The scenario is the one that actually happened on 2026-12-31: the art lane
// was ALREADY on the Mac mini when Tone's window opened, the agent was
// mid-turn, and the watchdog deferred the switch on every tick for 54
// minutes while the lane fired 51 requests into Tone's GPU.

test("BEHAVIOUR: a lane already on the Mac mini LEAVES it when Tone's window opens", () => {
  const { log } = decide({ watchdog: WATCHDOG, window: 1, route: "macmini", pending: 3600 });
  assert.match(log, /Tone's window is open/, "the lane must be told it is leaving");
  assert.match(log, /switching the model route macmini -> pool-a/, "it must move to the pool");
  // The unbounded wait was the bug: it must NOT still be waiting.
  assert.doesNotMatch(log, /but the agent is mid-turn — waiting/, "the wait must not be unbounded");
});

test("BEHAVIOUR: outside Tone's window the Mac mini is ours and the lane waits", () => {
  // The window must not fire when it is not open — otherwise the fix would
  // cost us the fallback for the whole day.
  const { log } = decide({ watchdog: WATCHDOG, window: 0, route: "macmini", pending: 0 });
  assert.doesNotMatch(log, /Tone's window is open/, "the eviction must not fire outside the window");
  assert.match(log, /mid-turn/, "the lane should still be waiting for its turn to finish");
});

test("BEHAVIOUR: the old watchdog would have waited forever (the bug, pinned)", () => {
  // The regression itself, pinned by RUNNING the pre-fix script. It is taken
  // from git history (the version before this fix), so it cannot rot and it
  // cannot be quietly "fixed" alongside the new code: the old script really
  // did wait forever, and this asserts it. A merge commit moves origin/main~1
  // past the fix, so search the script's history for the newest version that
  // carries the tone-window helper WITHOUT the fix's eviction log.
  const history = spawnSync(
    "git",
    ["rev-list", "origin/main", "--", "ops/watchdog/mjolnir-watchdog.sh"],
    { encoding: "utf8", cwd: REPO },
  );
  const FIXED_LOG = "Tone's window is open — leaving it";
  let before = { status: 1, stdout: "" };
  if (history.status === 0) {
    for (const rev of history.stdout.split("\n").filter(Boolean)) {
      const out = spawnSync(
        "git",
        ["show", `${rev}:ops/watchdog/mjolnir-watchdog.sh`],
        { encoding: "utf8", cwd: REPO },
      );
      if (
        out.status === 0 &&
        out.stdout.includes("in_tone_window()") &&
        !out.stdout.includes(FIXED_LOG)
      ) {
        before = out;
        break;
      }
    }
  }
  if (before.status !== 0 || !before.stdout.includes("in_tone_window()")) {
    // The historical commit is not reachable here (a shallow clone, or a
    // rebase). Do not fail the suite for a missing archaeology - the
    // behavioural tests above still pin the fixed behaviour.
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), "mj-old-watchdog-"));
  try {
    const old = join(dir, "mjolnir-watchdog.sh");
    writeFileSync(old, before.stdout);
    const { log } = decide({ watchdog: old, window: 1, route: "macmini", pending: 3600 });
    assert.match(
      log,
      /but the agent is mid-turn — waiting/,
      "the pre-fix watchdog must be shown waiting forever",
    );
    assert.doesNotMatch(
      log,
      /Tone's window is open/,
      "the pre-fix watchdog must be shown NOT evicting the lane",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
