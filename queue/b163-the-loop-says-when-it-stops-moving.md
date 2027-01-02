# B163 — the loop says when it stops moving

**Lane:** infra · **Tier:** 2 · **Depends on:** B162
**Scorecard:** `queue/scorecards/b163-the-loop-says-when-it-stops-moving-scorecard.md`
**Filed by:** Evo, 2027-01-02, while unblocking the infra lane's B148.

## The gap

There are three lane watchdogs. Each one can only see **itself**: its own
pane, its own agent, its own session, its own queue. That is the right
shape for a lane. But it means **nobody is watching the loop**.

On 2027-01-02 the infra lane rotated its session every two minutes for
nine hours and never once delivered a prompt. Every signal a lane
watchdog can see was healthy:

- the cron was firing, every minute;
- the watchdog was running and logging — the log grew;
- the pane was alive — `herdr agent list` showed the agent;
- the agent's PID kept changing, so it really was rotating;
- and each rotation was **reported successful** by the watchdog.

What was wrong was invisible from inside the lane. The rotation replaced
the *process* but not the *session file*, so every tick resolved the same
dead, bloated session, measured the same 284364 tokens, and rotated
again. Twenty-three rotations in forty-five minutes, zero prompts.
Nothing said so, because nothing was looking.

A watchdog that only knows its own state cannot see that.

## What it looks like

Measured from the live logs on 2027-01-02:

- **infra** — 23 rotations in the last 45 min, **0 prompt deliveries**,
  every one for the same reason: the same session file
  (`2027-01-02T00-03-36-264Z_…jsonl`, 1,238,767 bytes) was resolved every
  tick, so its age grew 2198 → 2318 → 2437 s while the agent it
  described was long dead.
- **logic** — every logic bead's scorecard is terminal. The lane is
  **done**. That is success, and a health check that called it a problem
  would be wrong.
- **art** — waiting on `B148 B161`. The waiting is healthy. But **B161
  has a PLAN row and no brief and no scorecard anywhere on main**, so no
  lane can ever pick it up. That is not healthy waiting; it is a wait
  that can never end.

Three different states, and all three look the same from inside a lane.

## What the bead must fix

1. **One checker that looks at all three lanes and at the loop.** It
   reads each lane's log, the queue and the plan, and classifies every
   lane: `OK`, `EMPTY` (done), `BLOCKED` (waiting on real work),
   `DEAD` (not logging), `LIVELOCK` (rotating, never prompting),
   `STALLED` (frozen session while work waits), `BLOCKED-UNLANDABLE`
   (waiting on a bead that does not exist) and `BLOCKED-NOT-FILED`
   (waiting on a bead that is in the plan but was never filed).
2. **It must be observational.** It never rotates an agent, never
   prompts, never touches a lane's state. A health check that "fixed"
   things would be a second thing to go wrong.
3. **It must not cry wolf.** A done lane and a lane waiting on another
   lane's real work are **not** problems. Loop-wide, "no bead closed for
   N hours" only counts when a **runnable** bead waits — if every open
   bead waits on another, the loop is waiting, not stuck.
4. **It must say it once.** It speaks on the transition and re-arms
   every few hours while a problem persists, so a stuck lane is never
   forgotten and a healthy one is never nagged. Empty stdout means
   silence — the no-agent cron contract.
5. **It must be deployable.** The deployed copy tracks main (B162), so
   adding a NEW watchdog file must not make the gate's own drift stage
   call that file drift, and must not install it before it is merged.
   The file *set* has to come from main too, not from the working tree.
6. **A regression test**, hermetic: a fixture queue, a fixture plan,
   synthetic lane logs, and the real script — proving each
   classification, the dedup, and that it writes nothing to a lane.

## Constraints

- **The deployed copy tracks main.** B162's contract stands: the check
  and the install resolve the same canonical source, and a branch's copy
  is never installed.
- **The queue is read from the canonical ref**, never from a lane's
  working tree — the deployed cron must see the queue as MERGED.
- **It only observes.** No rotation, no prompt, no write into
  `~/.hermes/state/mjolnir-<lane>/`.
- **One bead per commit.** This bead's commit carries the health check,
  its test, its brief, its scorecard, and the sync change that its own
  deployment requires.
