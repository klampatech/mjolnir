# B164 scorecard — the rotation must leave the stale session behind

**Bead:** `queue/b164-the-rotation-must-leave-the-stale-session-behind-scorecard.md`
bead: B164

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | starting an agent stamps an epoch in the lane's state dir, and a session file older than that epoch is not resolved | PASS | `ops/watchdog/mjolnir-watchdog.sh`: `start_agent()` writes `$STATE_DIR/session_epoch` with `python3 -c 'import time; print(time.time())'` BEFORE the agent is started (so the new agent's own first session file can never fall on the wrong side of the line), and `resolve_pi_session_file()` passes the epoch into its resolver, which skips any file with `mtime <= epoch`. A new `session_epoch()` helper reads the file and fails closed to 0 on anything that is not a number, so a corrupt file cannot blind the watchdog. B164.1 asserts the epoch file exists after the rotation, and the second tick's own log line reports `age=46s` — the watchdog's value for "no session resolved" (SETTLE_SEC+1), against `age=600s` for the stale session in tick 1. |
| 2 | the tick after a bloat rotation does not read the stale session and does not rotate again | PASS | `tests/b164-stale-session.test.mjs` B164.1 drives the REAL watchdog twice in one sandbox: tick 1 resolves the bloated session (`the prompt is 284364 tokens`, over the 250000 ceiling), rotates (`action=rotating the lane's session (prompt bloat (284364 tokens))` → `rotated: a fresh pi session`), and stamps the epoch; tick 2, in the same sandbox with the same bloated file still on disk, adds lines that contain NO `the prompt is N tokens` and NO `action=rotating` — the stale record is not read and the lane moves on (`held: min-gap not reached`, the tick after a rotation). The lane's log appends, so tick 2 is judged on the lines it ADDED. |
| 3 | a session NEWER than the epoch is still resolved — the fix must not blind the watchdog to the agent it is running | PASS | B164.2 puts the epoch BEHIND the harness's session file (which the harness writes ten minutes in the past so the settle window does not hold the lane) and asserts the next tick still reports `the prompt is N tokens`. So the resolver reads a live session and ignores only an abandoned one. |
| 4 | the regression test drives the real script, hermetically, and the shared harness still supports the old one-shot use | PASS | `tests/b164-stale-session.test.mjs` runs the real `ops/watchdog/mjolnir-watchdog.sh` through `tests/watchdog-sim-harness.mjs`, whose `herdr` and `curl` are shadowed by bash FUNCTIONS injected through BASH_ENV and whose `$HOME` is a `mkdtemp` sandbox — the real lanes, the real herdr server and the real pool are never touched. The harness gained two additive, optional changes: `decide({ sandbox })` reuses a sandbox so two ticks can share state, and `makeLaneRepo()` is idempotent so a reused sandbox's "origin" remote is not re-added. Every other caller of `decide()` is unaffected — they pass no sandbox and still get a fresh one. |

**PR:** #367 — https://github.com/klampatech/mjolnir/pull/367
**Merge sha:** f3d13505b822393f08a312c9bc2c6f346c7dd2b3
**Verdict:** PASS — a rotation now leaves the stale session behind, and the infra lane delivered a prompt for B148 for the first time in nine hours.

**Decisions taken**

- **The epoch is written before the agent starts**, not after. Written after,
  a session file the new agent created in the gap would be OLDER than the
  epoch and would be ignored — the watchdog would be blind to its own agent.
- **The epoch is a float, not whole seconds.** `time.time()` and the file's
  `mtime` are both fractional, so a session written in the same second as
  the epoch is still ordered correctly.
- **The fix is in the resolver, not the bloat gate.** Excluding the
  abandoned session fixes the truncated-turn gate and the bead-boundary
  gate at the same time: they read the same dead record, and any of them
  could have spun on it forever.
- **The delivery proof is unchanged.** After a rotation there is no session
  file to grow, so the proof falls back to the agent's status — which is
  exactly what it already did, because the new agent never wrote to the
  old file either.
