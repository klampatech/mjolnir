# B163 scorecard — the loop says when it stops moving

**Bead:** `queue/b163-the-loop-says-when-it-stops-moving.md`
bead: B163

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | there is one checker that looks at all three lanes AND at the loop, and it only observes: it never rotates an agent, never prompts, and never writes into a lane's state | PASS | `ops/watchdog/mjolnir-lane-health.sh` reads each lane's `watchdog.log`, the queue and the plan, and classifies every lane plus the loop as a whole. B163.8 runs the real script against a fixture lane state and asserts the lane's state directory and its `watchdog.log` are byte-identical before and after, and that nothing new was written into the lane's directory. The script's own header states the observational contract; there is no `start_agent`/`rotate_agent`/`kill` call anywhere in it. |
| 2 | a lane that rotates and never delivers a prompt is reported as LIVELOCK, with the count and the reason | PASS | B163.1 drives the real script with four rotation lines in the lookback window and no prompt line, and asserts the report names `livelocked`, gives the count (`rotated its session 4 times`), states that no prompt was delivered, and names the reason (`prompt bloat (284364 tokens)`). The reason is read from the rotation's own parenthetical — `action=rotating the lane's session (prompt bloat (284364 tokens))` and `(model route pool-a -> macmini)` — with the token on the causing decision line (`decision: the prompt is 284364 tokens (ceiling 250000)`) as the fallback, which is the real watchdog's log shape. |
| 3 | a lane whose every bead's scorecard is terminal is reported as DONE and a lane waiting on another lane's real, in-flight bead is reported as WAITING — neither is called a problem | PASS | B163.1 asserts the report says `the lane is done` for a lane with only terminal scorecards and `waiting on another lane` for a lane held on `B902`, which has a brief; B163.2 asserts a healthy loop produces neither `livelocked`, `stalled`, `not logging`, `never filed` nor `cannot land`, and heads the report `Mjölnir's lanes.` rather than `Mjölnir's loop is stuck.` |
| 4 | a lane waiting on a bead it can never get is reported, and a bead that is in the plan but was never filed is distinguished from one that does not exist at all | PASS | B163.6 asserts a lane held on `B904` (a PLAN row with no brief) is reported as `never filed` and names `B904`, and that the report does NOT say `cannot land`; and that a lane held on `B905` (in neither the plan nor the queue) is reported as `cannot land` and names `B905`, and does NOT say `never filed`. The two are different defects and the report says which one it is. |
| 5 | a lane whose watchdog stopped logging is reported as DEAD, and a lane with a frozen session while a runnable bead waits is reported as STALLED | PASS | B163.3 writes a lane log whose last entry is 120 minutes old and asserts the report says `not logging` and `stopped logging \d+ min ago`. B163.7 writes `decision: status=working age=99999s` and asserts the report says `stalled` and names the frozen session. |
| 6 | loop-wide, a loop that has closed no bead while a RUNNABLE bead waits is reported as stuck, and a loop whose every open bead waits on another stays quiet | PASS | B163.5 gives the fixture queue a scorecard commit 10 hours old with two runnable beads and asserts the report says `closed no bead for 10 h` and `while 2 bead(s) sit runnable`. Runnable is the watchdog's own rule re-stated: a bead is runnable only when it is open and every dependency it waits on is terminal (`runnable_beads` in the script), so a blocked bead never proves the loop is stuck. B163.2's fixture has a runnable bead and a recent commit and stays quiet. |
| 7 | it says it once, not on every tick: it speaks on the transition, re-arms for a problem that persists, and empty stdout means silence | PASS | B163.4 runs the identical state three times and asserts the first run reports the livelock and the second and third print nothing. The script keeps its state in `$HEALTH_STATE/state.txt` and speaks when a lane's status changes, when a problem has not been spoken for `MJOLNIR_HEALTH_REANNOUNCE_H` (default 6) hours, or when the loop's no-progress flag flips. |
| 8 | a NEW watchdog file can be added without the gate's own drift stage going red, and the file set that gets deployed is main's set — never a branch's | PASS | `scripts/sync-watchdog.sh` now resolves the canonical FILE SET as well as the canonical CONTENT: in `origin` mode it enumerates `git ls-tree --name-only origin/main ops/watchdog/` instead of the working tree's `*.sh`, so a branch-only file is neither reported as drift nor installed. Verified on this branch: with `ops/watchdog/mjolnir-lane-health.sh` present and not on main, `./scripts/sync-watchdog.sh --check` prints `every deployed watchdog matches main's copy` and exits 0, and the file is NOT present in `~/.hermes/scripts/`. B162's own contract is unchanged: the deployed content is still `git show origin/main:ops/watchdog/<name>` and a branch that changes `ops/watchdog/` is still refused when `origin/main` cannot be resolved (`tests/b162-watchdog-sync.test.mjs` stays green). B78.8, which pins that the sync covers `ops/watchdog/`, stays green unchanged: the working-tree loop is still literally there, as the genuine fallback for the fresh-local-clone case, and the origin path enumerates main's own listing. |

**PR:** #365 — https://github.com/klampatech/mjolnir/pull/365
**Merge sha:** 621bfc5d77907513f435a08b597991c8f20432e2
**Verdict:** PASS — the loop now says when it stops moving.

**Decisions taken**

- The health check is a **no-agent** cron job: the script runs directly and
  its stdout is delivered verbatim, with empty stdout meaning silence.
  An agent would cost tokens every tick to say nothing.
- `BLOCKED-NOT-FILED` and `BLOCKED-UNLANDABLE` are separate states
  because they are fixed differently: B161 needs a brief filed (art lane),
  a bead that is in neither the plan nor the queue needs a decision.
- The loop-wide stall rule requires a **runnable** bead. Without that
  word the check would fire every night, because a queue where every bead
  waits on another is the plan working, not failing.
- The reason for a rotation is read from the rotation's own parenthetical
  rather than from the word "rotating", so `prompt bloat (284364 tokens)`
  and `model route pool-a -> macmini` are told apart.
