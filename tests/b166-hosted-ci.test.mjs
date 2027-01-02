// tests/b166-hosted-ci.test.mjs — B166: the gate runs on GitHub Actions.
//
// The hosted run is the MERGE gate: the merge wrapper reads the `gate`
// check's conclusion on the PR's head commit, and merges only when it is
// green. The local suite stays as the lane's inner loop.
//
// Three things this pins:
//   1. the workflow runs THE gate script — one definition of green, not a
//      second copy of the rules;
//   2. the browser the probes launch is pinned, so a pixel assertion means
//      the same thing on a runner as it does on this box;
//   3. the host-only stage is off ONLY where it must be. On this host it
//      stays on by default — a gate that quietly drops a check is worse
//      than one that fails.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const WF = join(ROOT, ".github", "workflows", "gate.yml");
const REQ = join(ROOT, "requirements-ci.txt");
const GATE = join(ROOT, "scripts", "gate.sh");

test("B166.1 the workflow runs THE gate script, on a runner, with the deps it needs", () => {
  assert.ok(existsSync(WF), "there is no .github/workflows/gate.yml");
  const wf = readFileSync(WF, "utf8");
  for (const needle of [
    "runs-on: ubuntu-24.04",
    'node-version: "22"',
    'python-version: "3.13"',
    "pip install -r requirements-ci.txt",
    "playwright install --with-deps chromium firefox webkit",
    "./scripts/gate.sh",
    "pull_request",
    "contents: read",
  ]) {
    assert.ok(wf.includes(needle), `the workflow is missing: ${needle}`);
  }
  // Every engine the probes launch must be installed. The probes iterate
  // the engines and fail closed when one cannot launch, so a runner with
  // only chromium is not "less coverage" — it is a different gate that
  // fails on a missing browser.
  const probe = readFileSync(join(ROOT, "tests", "browser", "b95_probe.py"), "utf8");
  const engines = (probe.match(/ENGINES = \{([^}]*)\}/) || [])[1] || "";
  for (const engine of engines.split(",").map((e) => e.trim().split(":").pop().replace(/["']/g, ""))) {
    if (!engine) continue;
    assert.ok(
      wf.includes(engine),
      `the workflow does not install ${engine}, and the probes fail closed when it cannot launch`,
    );
  }

  // The runner image is PINNED. `ubuntu-latest` drifted to ubuntu26.04 and
  // playwright 1.60.0 cannot install chromium there — and a floating image
  // makes every pixel threshold a moving target.
  assert.ok(
    !/runs-on:\s*ubuntu-latest/.test(wf),
    "the workflow floats its runner image — pin it, so a threshold means the same thing on every run",
  );

  // ONE definition of green: the workflow must not carry its own copy of
  // the rules. It may call scripts/gate.sh and nothing else that decides.
  const gateCalls = wf.match(/\.\/scripts\/gate\.sh/g) || [];
  assert.equal(gateCalls.length, 1, "the workflow should run the gate script once");
  assert.ok(
    !/node --test/.test(wf),
    "the workflow runs the suite directly — it must run the gate script, so the two cannot drift",
  );
});

test("B166.2 the browser and the imaging library are pinned, so a pixel assertion travels", () => {
  assert.ok(existsSync(REQ), "there is no requirements-ci.txt");
  const req = readFileSync(REQ, "utf8");
  assert.match(req, /^playwright==\d+\.\d+\.\d+/m, "playwright is not pinned");
  assert.match(req, /^pillow==\d+\.\d+\.\d+/m, "pillow is not pinned");
  // playwright pins the bundled chromium, and the probes use playwright's
  // OWN chromium (p.chromium.launch(), no executable_path) — so the pin IS
  // the renderer.
  const probes = readFileSync(join(ROOT, "tests", "browser", "b118_probe.py"), "utf8");
  assert.match(probes, /p\.chromium\.launch\(\)/, "the probe no longer launches playwright's chromium");
  assert.ok(
    !/executable_path/.test(probes),
    "the probe now names a chromium executable — the pin would no longer decide the rendering",
  );
});

test("B166.3 the host-only stage is skipped where there is no deployment, and only there", () => {
  const gate = readFileSync(GATE, "utf8");
  const m = gate.match(/if \[ ("[^"]*") != ("[^"]*"[^)]*?) \]; then/);
  assert.ok(m, "the drift stage has no explicit host-check guard");
  // The guard, taken from the file itself, defaults to CHECKING.
  const expr = m[0];
  const cmd = expr.replace(/; then$/, "; then echo SKIP; else echo CHECK; fi");
  const bare = { ...process.env };
  delete bare.MJOLNIR_HOST_CHECKS;
  const off = spawnSync("bash", ["-c", cmd], { env: bare, encoding: "utf8" });
  const on = spawnSync("bash", ["-c", cmd], {
    env: { ...bare, MJOLNIR_HOST_CHECKS: "0" },
    encoding: "utf8",
  });
  assert.equal(off.stdout.trim(), "CHECK", "the host check must run by default");
  assert.equal(on.stdout.trim(), "SKIP", "MJOLNIR_HOST_CHECKS=0 must skip it");
  // and the workflow is the thing that turns it off
  const wf = readFileSync(WF, "utf8");
  assert.match(wf, /MJOLNIR_HOST_CHECKS:\s*"0"/, "the workflow does not turn the host checks off");
});

test("B166.4 the host-only checks SKIP off the host, and the flag defaults to ON", () => {
  // The convention itself: MJOLNIR_HOST_CHECKS=0 means "not the lanes' host",
  // and the DEFAULT is on, so a check is never skipped by accident.
  const helper = readFileSync(join(ROOT, "tests", "host-only.mjs"), "utf8");
  assert.match(
    helper,
    /process\.env\.MJOLNIR_HOST_CHECKS !== "0"/,
    "the host-only helper must default to ON (only an explicit 0 skips)",
  );

  // Both host-dependent checks must go through it.
  for (const f of ["b28-deploy.test.mjs", "b48-playtest.test.mjs"]) {
    const src = readFileSync(join(ROOT, "tests", f), "utf8");
    assert.match(src, /hostOnly\(/, `${f} does not use the host-only helper`);
    assert.match(src, /from "\.\/host-only\.mjs"/, `${f} does not import it`);
  }

  // And it must actually SKIP off the host — a skip, not a pass, and
  // certainly not a failure.
  const env = { ...process.env, MJOLNIR_HOST_CHECKS: "0" };
  // A nested `node --test` inherits NODE_TEST_CONTEXT from the runner and
  // then reports nothing where the parent expects TAP.
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(
    process.execPath,
    ["--test", "tests/b28-deploy.test.mjs", "tests/b48-playtest.test.mjs"],
    { cwd: ROOT, encoding: "utf8", env },
  );
  assert.match(r.stdout, /^# fail 0$/m, "a host-only check failed off the host:\n" + r.stdout.slice(-2000));
  const skipped = Number((r.stdout.match(/^# skipped (\d+)$/m) || [])[1] || 0);
  assert.ok(skipped >= 1, "no host-only check skipped off the host");
});

test("B166.5 the browser probe waits for the frame it seeked, instead of guessing a delay", () => {
  const probe = readFileSync(join(ROOT, "tests", "browser", "b95_probe.py"), "utf8");
  assert.match(probe, /def settled_shot\(/, "the probe has no settle helper");
  // The old way: a fixed wait, then hope.
  assert.ok(
    !/page\.wait_for_timeout\(120\)\s*\n\s*page\.screenshot/.test(probe),
    "the probe still screenshots straight after a fixed wait",
  );
  assert.match(probe, /def capture_moments\(/, "the probe has no coherence check");
  assert.match(
    probe,
    /capture_moments\(page, duration, shot_a, shot_b, shot_seam, report\)/,
    "the three moments are not captured through the coherence check",
  );
  assert.match(
    probe,
    /seam\["mean"\] <= 1 and colour\["mean"\] >= 5/,
    "the coherence check does not require the seam to match A AND B to differ from A",
  );
});
