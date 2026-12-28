// tests/tables.test.mjs
//
// The table invariants are the one suite that must never go quiet: the
// numbers in docs/thors-hammer-1to1/tables/ are the project's foundation,
// and every downstream rule is built on them.
//
// The checks themselves live in thors-hammer-tables.mjs, which is a
// standalone script with its own report. This wrapper makes it a
// node:test case so that `node --test tests/` — the gate's command —
// discovers it. It runs the script as a child process and asserts the
// exit code, so a single failing invariant fails the suite.
//
// NEVER weaken an assertion here to make the suite pass. A weakened
// invariant is a silent wrong answer, and it is exactly what the scorecard
// gate exists to prevent.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "thors-hammer-tables.mjs");

test("the transcribed tables satisfy their invariants", () => {
  const r = spawnSync(process.execPath, [SCRIPT], {
    encoding: "utf8",
    timeout: 60_000,
  });

  if (r.status !== 0) {
    const detail = `${r.stdout || ""}\n${r.stderr || ""}`.trim();
    assert.fail(
      `the table invariants failed (exit ${r.status}).\n${detail}\n` +
        "Do NOT weaken an assertion to make this pass.",
    );
  }

  // The script prints "N/N checks passed". Assert it actually ran some.
  const m = /(\d+)\/(\d+) checks passed/.exec(r.stdout || "");
  assert.ok(m, `the table script printed no result line:\n${r.stdout}`);
  const [passed, total] = [Number(m[1]), Number(m[2])];
  assert.ok(total > 0, "the table script ran zero checks");
  assert.equal(passed, total, `only ${passed}/${total} table invariants passed`);
});
