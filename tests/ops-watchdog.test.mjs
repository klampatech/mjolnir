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
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const HELPER = join(REPO, "ops", "watchdog", "scorecard-done.sh");
const WATCHDOG = join(REPO, "ops", "watchdog", "mjolnir-watchdog.sh");
const MODEL_ID = join(REPO, "ops", "watchdog", "macmini-model-id.sh");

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
