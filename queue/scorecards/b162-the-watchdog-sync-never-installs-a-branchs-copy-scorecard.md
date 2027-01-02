# B162 scorecard — the watchdog sync never installs a branch's copy

**Bead:** `queue/b162-the-watchdog-sync-never-installs-a-branchs-copy.md`
bead: B162

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `sync-watchdog.sh` fails with a clear message when `origin/main` cannot be resolved — it never installs the working tree's copy | | |
| 2 | if a working-tree fallback is kept for the fresh-clone case, it is used only when the working tree is at main; a branch that is not main is refused, loudly, naming the branch | | |
| 3 | `--check` reports the same thing the install would produce, so the gate's drift stage cannot disagree with the script that fixes it | | |
| 4 | a regression test reproduces the scenario: a worktree on a branch that changes `ops/watchdog/`, with `origin/main` unresolvable, must refuse rather than install that branch's copy | | |
| 5 | the deployed copy still tracks main — a clean `sync-watchdog.sh` from a main checkout installs main's copies | | |
| 6 | the gate's watchdog drift stage still exists and still fails when the deployed copy really does differ from main | | |
| 7 | the art and logic wrappers keep their Claude Code pin and the infra wrapper stays policy-driven — only how the copies are installed changes | | |

**PR:**
**Merge sha:**
**Verdict:**

**Decisions taken**

- The working-tree fallback goes, or is restricted to a working tree that
  is at main. Installing a branch's watchdog into the deployed path is
  precisely the drift the script exists to prevent, and between the lane's
  sync and the next sync the cron is running an unmerged branch.
- The drift stage stays. It caught this.
