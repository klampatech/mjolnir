# B143 scorecard — the lane's log says which harness it runs on

**Bead:** `queue/b143-the-lane-log-says-which-harness-it-runs-on.md`
bead: B143

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | every `decision:` line names the pairing — harness, model, effort and route | PASS | `ops/watchdog/mjolnir-watchdog.sh` now appends `pairing_fields()`/`pairing_note()` to every `decision:` message through the single `log()` wrapper, covering every early exit and later branch. Proved behaviourally by `tests/ops-harness-pairing.test.mjs` B143: `assertEveryDecisionNamesPairing()` reads the real watchdog's log from `tests/watchdog-sim-harness.mjs` and asserts every `decision:` line carries `harness=`, `model=`, `effort=` and `route=` for the empty-queue, idle and mismatch runs. Observed empty-queue line: `decision: status=idle age=600s busy=0 action=queue-empty pane=wXE:p1 harness=pi model=DeepSeek-Flash effort=high route=pool-a`. |
| 2 | a harness mismatch is visible on every tick, including with an empty queue, and the log says the rotation waits for work | PASS | `pairing_note()` appends `| the pane is running a <running> agent and the lane wants <wanted> — rotating onto it when a bead lands` to every decision line while the pane's harness differs from the policy. Behavioural proof (real watchdog in the simulation harness): empty-queue mismatch log line reads `... action=queue-empty pane=wXE:p1 harness=pi model=DeepSeek-Flash effort=high route=pool-a | the pane is running a claude agent and the lane wants pi — rotating onto it when a bead lands` (B143 test: mismatch is visible even with an empty queue); the non-empty/idle mismatch run asserts every decision line keeps the mismatch visible, and a matching harness asserts no `rotating onto it`. No pinning changed, so the rotation still waits for work while the queue is empty. |
| 3 | the proof is behavioural: the real watchdog runs in the simulation harness and its log is read | PASS | `tests/ops-harness-pairing.test.mjs` B143 tests call `decide()` from `tests/watchdog-sim-harness.mjs` (spawns the real `ops/watchdog/mjolnir-watchdog.sh` in a sandbox; the harness gained `makeLaneRepo(..., { withBead: false })` so the empty-queue fixture is a real committed empty repo) and assert on the watchdog log file's `decision:` lines, never a source grep. The empty-queue, non-empty idle, mismatch, and matching-harness runs all pass (`node --test tests/ops-harness-pairing.test.mjs`: 17/17). |
| 4 | the art and logic lanes stay pinned to Claude Code, the infra lane stays on the policy's pairing, and no queue, scorecard or bar membership changes | PASS | `ops/watchdog/mjolnir-art-watchdog.sh` and `mjolnir-logic-watchdog.sh` still export `MJOLNIR_HARNESS="claude:DeepSeek-Flash:high"`; `mjolnir-infra-watchdog.sh` still has no pin and takes the policy pairing; none of those wrappers changed. The change touches only `ops/watchdog/mjolnir-watchdog.sh`, `tests/ops-harness-pairing.test.mjs`, `tests/watchdog-sim-harness.mjs`, this scorecard, `docs/PLAN.md` and `progress.txt`; no queue membership or other scorecard changed. |

**PR:** #346, #348
**Merge sha:** 277d84f0c69ca61afdf92a00342e853741b08e99
**Verdict:** closed — merged with the gate green at c7c968f (local-CI marker written 2027-01-01T16:26:02-06:00); merge commit 277d84f

**Decisions taken**

**Decisions taken**

- **The wrapper, not 23 call-site edits.** Every `log()` call whose message starts with `decision:` now appends the pairing automatically, so the guarantee holds for the watchdog's early exits and any future decision line. A mismatch that is already the message's own subject (the rotation line) gets the plain pairing fields rather than repeating the mismatch sentence.
- **Empty-queue fixture commits an empty repo.** The simulation's `makeLaneRepo` now supports `withBead: false` with `git commit --allow-empty`, because `origin/main` must exist for the picker while the queue is genuinely empty.
- **No pinning changed.** The art/logic wrappers keep their Claude Code pin and the infra wrapper stays policy-driven; B143 only made the resolved pairing and any mismatch visible in the log.
- **PR #346 merged before the completion commit.** The first PR merged the early `d389b5b` snapshot (via a marker written at 15:58) at 16:01, before the wrapper hardening, behavioural tests and scorecard updates were committed. Follow-up PR #348 landed the complete bead on top of main at c7c968f (gate green, 845/845 tests, marker 16:26:02); this scorecard records #348's merge sha `277d84f`.
