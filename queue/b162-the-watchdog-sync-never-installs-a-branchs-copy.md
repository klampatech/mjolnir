# B162 — the watchdog sync never installs a branch's copy

**Lane:** infra · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b162-the-watchdog-sync-never-installs-a-branchs-copy-scorecard.md`
**Filed by:** Evo, 2027-01-01, while unblocking PR #349.

## The gap

`scripts/sync-watchdog.sh` installs the deployed watchdogs at
`~/.hermes/scripts/`. It is the repo's own instruction — the watchdog's
prompt says *"run `./scripts/sync-watchdog.sh` so the deployed watchdog
matches main"* — and the gate's **watchdog drift** stage checks the
result. So the script and the check are a pair, and they are supposed to
keep the deployed copy equal to main's.

The script resolves main's copy like this:

```sh
canonical() {
  local name="$1" out="$TMP/$1"
  if git -C "$ROOT" show "origin/main:ops/watchdog/$name" >"$out" 2>/dev/null; then
    echo "$out"
  else
    echo "$SRC/$name"          # <-- the WORKING TREE
  fi
}
```

**The fallback is the bug.** When `origin/main` cannot be resolved from
the directory the script is run in, it installs **whatever is in the
working tree** into the deployed path. A lane runs the script from **its
own branch**, on a bead that changes the watchdog. The working tree is
then that branch's copy — the lane's in-progress work, not main — and it
goes straight into the deployed path, where the cron runs it.

The fallback was written for "a fresh clone, a network-less box". A lane
mid-bead is neither, and the script cannot tell the difference.

## What it looks like

Observed twice today, on PRs that had nothing to do with the watchdog:

- **PR #344** — the drift stage failed, then passed on a rerun of the
  same branch.
- **PR #349** — the drift stage failed **twice**:

  ```
  DRIFT: mjolnir-art-watchdog.sh differs from main's copy
  DRIFT: mjolnir-infra-watchdog.sh differs from main's copy
  DRIFT: mjolnir-logic-watchdog.sh differs from main's copy
  ```

  and at the same moment, running the same check by hand from the main
  checkout said *"every deployed watchdog matches main's copy"*.

**The three that drifted are exactly the three that differ between main
and the branch** — `git diff origin/main <branch> -- ops/watchdog/` names
`mjolnir-art-watchdog.sh`, `mjolnir-infra-watchdog.sh` and
`mjolnir-logic-watchdog.sh`, and **not** `mjolnir-watchdog.sh`. The main
watchdog never drifted because the branch never changed it. That is the
signature of the working-tree fallback.

The cost is not only a red gate. Between the lane's sync and the next
sync from main, the **cron is running a watchdog from an unmerged
branch**. The deployed watchdog is not main's copy, and the gate's own
drift stage is what catches it.

## What the bead must fix

1. **`sync-watchdog.sh` never installs a branch's copy.** When
   `origin/main` cannot be resolved, the script **fails with a clear
   message** naming the reason — it does not fall back to the working
   tree.
2. **If a working-tree fallback is kept for the fresh-clone case**, it is
   only used when the working tree is **at main** (or there is no origin
   at all). A branch that is not main is refused, loudly, with the
   branch name in the message.
3. **`--check` is honest.** The check reports the same thing the install
   would produce, so the gate's drift stage cannot disagree with the
   script that fixes it.
4. **The lane's instruction is safe.** The watchdog's prompt tells a lane
   to run the script after merging; that must never be a way to put an
   unmerged branch into the deployed path.
5. **A regression test.** The scenario is reproducible in a test: a
   worktree on a branch that changes `ops/watchdog/`, with `origin/main`
   unresolvable, must not install that branch's copy — it must refuse.

## Constraints

- **The deployed copy tracks main.** That is the whole point of the
  script, and of the gate's drift stage.
- **The gate's watchdog drift stage stays.** It is what caught this. The
  fix is to stop creating the drift, not to stop looking for it.
- **The three lane wrappers keep their own pinning.** The art and logic
  wrappers stay pinned to Claude Code and the infra wrapper stays
  policy-driven; this bead touches only how the copies are *installed*.
