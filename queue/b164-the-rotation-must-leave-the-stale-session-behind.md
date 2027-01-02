# B164 — the rotation must leave the stale session behind

**Lane:** infra · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b164-the-rotation-must-leave-the-stale-session-behind-scorecard.md`
**Filed by:** Evo, 2027-01-02, while repairing the infra lane's livelock.

## The gap

A rotation replaces the lane's **process**. It does not replace the lane's
**session file** — and it cannot, because Pi only writes a session file
once it has done something. A freshly started Pi has no session file yet.

So the old session file stays the newest one on disk, and the next tick
resolves it again:

- tick 1 resolves the bloated session, measures 284364 prompt tokens,
  sees them over the 250000 ceiling, and rotates;
- tick 2 resolves the SAME file — the newest matching one is still the old
  one, because the new agent has not written anything yet — measures the
  same 284364 tokens, and rotates again;
- forever.

## What it looks like

On 2027-01-02 the infra lane did exactly this for nine hours:

- **23 rotations in 45 minutes**, and **zero** prompt deliveries.
- Every rotation was reported successful: `action=rotating …` then
  `rotated: a fresh pi session in wXF:p1 (attempt 1)`.
- The agent's PID really did change every time (the process churn was real).
- One session file was resolved every single time:
  `2027-01-02T00-03-36-264Z_01a2d3b5-….jsonl`, 1,238,767 bytes, and its
  measured age grew 2198 → 2318 → 2437 s while the agent it described had
  been dead for hours.

**Everything a lane watchdog can see was green.** The cron was firing, the
log was growing, the pane was alive, the rotation "succeeded". The defect
is only visible from outside the lane — which is why B163's loop health
check now watches for it (≥3 rotations and no prompt delivered in the
lookback window ⇒ LIVELOCK).

## What the bead must fix

1. **A rotation must leave a mark.** Starting an agent stamps an epoch in
   the lane's state dir. The epoch is written BEFORE the agent starts, so
   every session file the new agent writes is newer than it and every
   session file the old agent wrote is older.
2. **The resolver must honour the mark.** A session file older than the
   epoch belongs to an agent that no longer exists, so it is not read. The
   lane then sees no session, no gate fires on the dead record, and it
   prompts the fresh agent.
3. **It must not blind the watchdog.** A session NEWER than the epoch is
   still resolved — that is the live agent's own session.
4. **A regression test.** The bug is what the SECOND tick does, so the
   proof is two ticks in ONE sandbox: the first rotates, the second must
   not.

## Constraints

- **The lane's log appends.** The second tick is judged on the lines it
  ADDED, not on the whole file.
- **The fix is not a rotation policy change.** Rotation is still the cure
  for bloat. The bug was that the cure never took effect.
- **The harness stays hermetic.** The epoch lives in the sandbox's own lane
  state; the real lanes are never touched.
