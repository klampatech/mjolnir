// tests/b165-gate-python-path.test.mjs — B165: the tools must not inherit a
// foreign Python's site-packages.
//
// THE BUG. The browser probes spawn a bare "python3". The Hermes runtime
// exports a PYTHONPATH pointing at a Python 3.14 venv's site-packages, while
// "python3" on this box is /usr/bin/python3 — 3.13. So 3.13 finds PIL 13.0.0
// (built for cp314), tries to load its _imaging extension, and dies:
//
//   ImportError: cannot import name '_imaging' from 'PIL'
//
// Every "real browser" test fails on that — 25 of them — with a stack trace
// that says nothing about the real problem. The lane's agent inherits the
// same PYTHONPATH, so the lane could not get a green gate either.
//
// THE FIX. The gate runs its unit suite with the caller's PYTHONPATH
// dropped, and the watchdog drops it before it starts an agent.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const HERE = dirname(fileURLToPath(import.meta.url));
const gate = readFileSync(join(HERE, "..", "scripts", "gate.sh"), "utf8");
const watchdog = readFileSync(
  join(HERE, "..", "ops", "watchdog", "mjolnir-watchdog.sh"),
  "utf8",
);

test("B165.1 the gate's unit suite runs with the caller's PYTHONPATH dropped", () => {
  const m = gate.match(/if (env -u PYTHONPATH) node --test tests\/ >/);
  assert.ok(
    m,
    "the gate's unit suite does not drop PYTHONPATH:\n" +
      gate.split("\n").filter((l) => l.includes("node --test tests/")).join("\n"),
  );
});

test("B165.2 the watchdog drops PYTHONPATH before it starts an agent", () => {
  assert.match(
    watchdog,
    /^unset PYTHONPATH$/m,
    "the watchdog does not drop PYTHONPATH for the agent it starts",
  );
  // it must come before the agent is started
  const unsetAt = watchdog.search(/^unset PYTHONPATH$/m);
  const startAt = watchdog.search(/^start_agent\(\) \{/m);
  assert.ok(unsetAt >= 0 && startAt >= 0, "could not locate both sites");
  assert.ok(
    unsetAt < startAt,
    "the watchdog drops PYTHONPATH after it starts the agent",
  );
});

test("B165.3 the sanitization really does clear the variable for a child process", () => {
  const dir = mkdtempSync(join(tmpdir(), "b165-"));
  const fake = join(dir, "python3");
  writeFileSync(fake, '#!/bin/sh\nprintf "%s" "${PYTHONPATH-<unset>}"\n');
  chmodSync(fake, 0o755);
  const out = spawnSync("env", ["-u", "PYTHONPATH", fake], {
    env: { ...process.env, PYTHONPATH: "/poison/site-packages" },
    encoding: "utf8",
  });
  assert.equal(out.status, 0, out.stderr);
  assert.notEqual(
    out.stdout.trim(),
    "/poison/site-packages",
    "the child still saw the poisoned PYTHONPATH",
  );
  assert.ok(
    out.stdout.trim() === "" || out.stdout.trim() === "<unset>",
    `the child still saw a PYTHONPATH: ${JSON.stringify(out.stdout)}`,
  );
});
