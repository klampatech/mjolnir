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
