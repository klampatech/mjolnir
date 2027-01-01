// tests/b142-b137-probe-turn-swap.test.mjs — B142: the B137 probe survives
// the turn swap.
//
// Criterion 1: set_track resolves the clamp-track element and its box in ONE
//   round trip (wait_box) — the probe never measures an element different
//   from the one it proved. Proved statically (AST audit of b137_probe.py:
//   no locator().bounding_box()) and by behaviour (old two-round-trip pattern
//   measures the replacement element; wait_box returns the proven box).
// Criterion 2: every set_track call site is guarded identically — no
//   try/except: pass hides a failed drag; every call checks its return.
// Criterion 3: all 15 wait_for_function predicates in b137_probe.py are
//   audited; every predicate reading window.__mjolnir null-guards it first
//   and none does a separate read-then-measure.
// Criterion 4 is the five consecutive real-browser runs recorded in the
//   scorecard; the live probe also runs in tests/b137-two-browser-match.test.mjs.
// Criterion 5 is the existing fail-closed test B137.4 (browser cannot launch
//   -> non-zero, no JSON, the failed step is named).

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const PROOF = join(ROOT, "tests", "browser", "b142_turn_swap_proof.py");

function runProof(env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", [PROOF], {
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
      reject(new Error(`b142 proof timed out\n${stdout}\n${stderr}`));
    }, 60000);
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

let proofPromise = null;
function getProof() {
  if (!proofPromise) proofPromise = runProof();
  return proofPromise;
}

test("B142.1: every wait_for_function predicate is guarded and set_track resolves its box in one round trip", async () => {
  const result = await getProof();
  assert.equal(result.status, 0, `b142 proof failed (${result.status}):\n${result.stderr}\n${result.stdout}`);
  let report;
  try {
    report = JSON.parse(result.stdout);
  } catch {
    assert.fail(`b142 proof did not print JSON:\n${result.stdout}\n${result.stderr}`);
  }
  assert.equal(report.ok, true);
  const audit = report.audit;
  assert.equal(audit.wait_for_function_count, 15, "all 15 wait_for_function predicates were audited");
  assert.equal(audit.all_mjolnir_predicates_guarded, true, "every window.__mjolnir predicate null-guards it first");
  assert.equal(audit.set_track_uses_wait_box, true, "set_track resolves its box through wait_box");
  assert.equal(audit.set_track_has_bounding_box, false, "set_track does not measure via a second bounding_box call");
  assert.equal(audit.bounding_box_calls, 0, "b137_probe.py has no separate locator bounding_box measurement");
  assert.equal(audit.set_track_call_sites.length, 3, "all three set_track call sites are present");
  for (const site of audit.set_track_call_sites) {
    assert.equal(site.in_swallowing_try, false, `set_track at line ${site.line} is not inside a swallowing try/except`);
    assert.equal(site.return_checked, true, `set_track at line ${site.line} checks its returned value`);
  }
});

test("B142.2: by behaviour, the old pattern measures the replacement element and wait_box measures the one it proved", async () => {
  const result = await getProof();
  assert.equal(result.status, 0, `b142 proof failed (${result.status}):\n${result.stderr}\n${result.stdout}`);
  const report = JSON.parse(result.stdout);
  const oldPattern = report.behaviour.old_pattern;
  assert.equal(oldPattern.swap_ran_between_round_trips, true);
  assert.equal(oldPattern.measured_box.x, oldPattern.current_element_box.x);
  assert.notEqual(oldPattern.measured_box.x, 10, "the old pattern did not measure the proved element");

  const atomic = report.behaviour.atomic_pattern;
  assert.equal(atomic.swap_ran_during_predicate, true);
  assert.equal(atomic.wait_box.x, 10, "wait_box returned the proved element's x");
  assert.equal(atomic.wait_box.width, 200, "wait_box returned the proved element's width");
  assert.notEqual(atomic.wait_box.width, atomic.current_element_box.width, "wait_box did not measure the replacement");

  const lazy = report.behaviour.lazy_widget;
  assert.ok(lazy.elapsed_seconds >= 0.2, `wait_box waited for the unlaid widget (${lazy.elapsed_seconds}s)`);
  assert.equal(lazy.box.x, 40);
  assert.equal(lazy.box.width, 200);
});

test("B142.3: the proof script fails closed when the browser cannot launch", async () => {
  const result = await runProof({ ...process.env, PLAYWRIGHT_BROWSERS_PATH: "/nonexistent-browser-path" });
  assert.notEqual(result.status, 0, "the proof must fail closed when Chromium cannot launch");
  assert.equal(result.stdout.trim(), "", "a failed proof prints no JSON");
  assert.match(result.stderr, /chromium could not launch|B142 proof FAILED/, "the failure carries a reason");
});
