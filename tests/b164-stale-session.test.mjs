// tests/b164-stale-session.test.mjs — B164: the rotation must leave the
// stale session behind.
//
// THE BUG. A rotation replaces the lane's PROCESS, but Pi only writes its
// session file once it has done something. So the old session file stays
// the newest one on disk, and the next tick resolves it again, measures the
// same 284364 tokens, and rotates again — forever. On 2027-01-02 the infra
// lane rotated 23 times in 45 minutes and delivered no prompt at all, and
// every visible signal was green.
//
// THE FIX. Starting an agent stamps the epoch in the lane's state dir. A
// session file older than the epoch belongs to an agent that no longer
// exists, so the resolver does not read it: the lane sees no session, no
// gate fires on the dead record, and it goes on to prompt the fresh agent.
//
// The proof is two ticks in ONE sandbox, because the bug is what the SECOND
// tick does. The first tick rotates; the second must not. The lane's log
// APPENDS, so the second tick is judged on the lines it ADDED.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { decide } from "./watchdog-sim-harness.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const WATCHDOG = join(HERE, "..", "ops", "watchdog", "mjolnir-watchdog.sh");

// A turn whose prompt is past the prefill ceiling (250000).
const BLOATED = { input: 100, cacheRead: 284264, text: "done" };

function tick(extra = {}) {
  return decide({
    watchdog: WATCHDOG,
    window: 0,
    route: "pool-a",
    harness: "pi",
    pin: "pi:DeepSeek-Flash:high",
    status: "idle",
    piTurn: BLOATED,
    dryRun: false,
    keepSandbox: true,
    ...extra,
  });
}

const lines = (s) => s.split("\n").filter(Boolean);

test("B164.1 the tick after a bloat rotation does not read the stale session, so the lane stops rotating and moves on", () => {
  const t1 = tick();
  try {
    // Tick 1: the bloated session IS the live one, so it is resolved, the
    // bloat gate fires, and the lane rotates.
    const m = t1.log.match(/the prompt is (\d+) tokens/);
    assert.ok(m, `tick 1 did not report the prompt size:\n${t1.log}`);
    assert.ok(
      Number(m[1]) > 250000,
      `the fixture turn is not over the prefill ceiling (got ${m[1]})`,
    );
    assert.match(
      t1.log,
      /action=rotating the lane's session \(prompt bloat/,
      "tick 1 rotates for bloat",
    );
    assert.match(t1.log, /rotated: a fresh pi session/, "the rotation succeeded");
    assert.ok(
      existsSync(join(t1.stateDir, "session_epoch")),
      "starting the agent stamped the epoch in the lane's state",
    );
    const before = lines(t1.log).length;

    // Tick 2: the SAME sandbox, so the epoch tick 1 wrote is still there and
    // the same bloated session file is still on disk. The lane's log
    // APPENDS, so the second tick is judged on the lines it ADDED.
    const t2 = tick({ sandbox: t1.sandbox });
    const added = lines(t2.log).slice(before).join("\n");
    assert.ok(added.length > 0, `tick 2 logged nothing:\n${t2.log}`);
    assert.doesNotMatch(
      added,
      /the prompt is \d+ tokens/,
      `tick 2 read the stale session again:\n${added}`,
    );
    assert.doesNotMatch(
      added,
      /action=rotating/,
      `tick 2 rotated again — the livelock is not fixed:\n${added}`,
    );
    // The watchdog reports age=46s (SETTLE_SEC+1) when NO session resolves.
    // The stale one resolved as age=600s. So this is the signature of the
    // stale session being ignored.
    assert.match(
      added,
      /age=4\d+s/,
      `tick 2 did not report the no-session age:\n${added}`,
    );
  } finally {
    rmSync(t1.sandbox, { recursive: true, force: true });
  }
});

test("B164.2 a session NEWER than the epoch is still resolved — the fix must not blind the watchdog", () => {
  const t1 = tick();
  try {
    // The harness writes the Pi session ten minutes in the past (so the
    // settle window does not hold the lane). Put the epoch BEHIND that
    // session, which is what a live agent's own session looks like, and the
    // watchdog must still read it.
    const epochPath = join(t1.stateDir, "session_epoch");
    const epoch = Number(readFileSync(epochPath, "utf8").trim());
    writeFileSync(epochPath, String(epoch - 1200));
    const t2 = tick({ sandbox: t1.sandbox });
    assert.match(
      t2.log,
      /the prompt is \d+ tokens/,
      `a session newer than the epoch was NOT resolved:\n${t2.log}`,
    );
  } finally {
    rmSync(t1.sandbox, { recursive: true, force: true });
  }
});
