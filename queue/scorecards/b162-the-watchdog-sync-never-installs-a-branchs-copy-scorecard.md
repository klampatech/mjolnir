# B162 scorecard — the watchdog sync never installs a branch's copy

**Bead:** `queue/b162-the-watchdog-sync-never-installs-a-branchs-copy.md`
bead: B162

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `sync-watchdog.sh` fails with a clear message when `origin/main` cannot be resolved — it never installs the working tree's copy | PASS | `scripts/sync-watchdog.sh` resolves the canonical source once before touching `$DST`: if `git rev-parse --verify origin/main^{commit}` fails it calls `die()` (stderr `sync-watchdog: ...`, exit 2) before `mkdir -p "$DST"` or any `install`. On a branch with an `origin` remote but no resolvable `origin/main`, the message is `sync-watchdog: origin/main cannot be resolved (branch '<branch>'): refusing to install the working tree's copy; fetch origin/main or run from main`; B162.1 proves the deployed copy stays main's and no file is created when `$HOME/.hermes` is empty. A missing `ops/watchdog/<name>` on `origin/main` also dies rather than falling back. |
| 2 | if a working-tree fallback is kept for the fresh-clone case, it is used only when the working tree is at main; a branch that is not main is refused, loudly, naming the branch | PASS | The fallback is kept ONLY when there is no `origin` remote at all AND `git symbolic-ref --short HEAD` is `main` (the fresh local repo case); otherwise `die()` names the branch (e.g. `branch 'feature/no-origin', not main: refusing to install the working tree's copy`). B162.3 runs a no-origin fixture on `main` (installs the working copy), then creates `feature/no-origin` that changes `ops/watchdog/mjolnir-watchdog.sh`: the sync exits non-zero, stderr names `feature/no-origin` and `origin/main`, and the deployed copy stays main's. B162.1 covers the origin-exists-but-unresolvable branch and names `feature/watchdog-copy`. |
| 3 | `--check` reports the same thing the install would produce, so the gate's drift stage cannot disagree with the script that fixes it | PASS | Both modes share the same preflight and per-file canonical-source selection; when `origin/main` cannot be resolved both install and `--check` exit 2 with the same stderr refusal and write nothing. When it resolves, `--check` compares `$DST/$name` against the exact `git show origin/main:ops/watchdog/$name` stream the install would write. B162.1 asserts both install and `--check` refuse identically on the branch; B162.2 asserts `--check` is green after install, reports `DRIFT: mjolnir-watchdog.sh` after tampering, and is green again after install restores main. |
| 4 | a regression test reproduces the scenario: a worktree on a branch that changes `ops/watchdog/`, with `origin/main` unresolvable, must refuse rather than install that branch's copy | PASS | `tests/b162-watchdog-sync.test.mjs` B162.1 builds a hermetic fixture repo with `origin` remote, deploys main's copy, checks out `feature/watchdog-copy`, appends a branch-only marker to `ops/watchdog/mjolnir-watchdog.sh`, deletes `refs/remotes/origin/main`, and runs the real script with a temp `$HOME`: non-zero exit, stderr names `origin/main` and `feature/watchdog-copy`, the deployed file is unchanged, and with `$HOME/.hermes` removed no deployed file is created. All fixture state lives in `mkdtemp` dirs removed afterwards; the real `~/.hermes/scripts` is untouched. |
| 5 | the deployed copy still tracks main — a clean `sync-watchdog.sh` from a main checkout installs main's copies | PASS | B162.2 installs from `origin/main` (even while the working tree is on a feature branch that modifies the watchdog) and asserts every deployed `*.sh` equals `git show origin/main:ops/watchdog/<name>` byte-for-byte, then `--check` reports `every deployed watchdog matches main's copy`. B162.3's no-origin main checkout installs its working copy. After B162's change the real deployed copies were re-synced from main with `./scripts/sync-watchdog.sh` and the gate's drift stage passed. |
| 6 | the gate's watchdog drift stage still exists and still fails when the deployed copy really does differ from main | PASS | `scripts/gate.sh` is unchanged: it still has `step "watchdog drift"` and runs `./scripts/sync-watchdog.sh --check`, failing the gate on a non-zero result. B162.2 proves `--check` returns non-zero with `DRIFT: mjolnir-watchdog.sh` when the deployed file is tampered with, and asserts the gate source still contains both the stage and the `--check` invocation (so the gate's stage is the same check that fails, not a divergent one). |
| 7 | the art and logic wrappers keep their Claude Code pin and the infra wrapper stays policy-driven — only how the copies are installed changes | PASS | Only `scripts/sync-watchdog.sh` changed (plus this scorecard and the new regression test); `git diff` touches no file under `ops/watchdog/`. B162.4 asserts the three lane wrappers still export their lane and exec `mjolnir-watchdog.sh`, the infra wrapper carries its HOUSE POLICY comment (policy-driven), and the sync script contains no `MJOLNIR_HARNESS`/`MJOLNIR_MODEL`/`MJOLNIR_LANE` logic. Decision recorded below: at this base main's wrappers are all policy-driven after the house-policy commit, so the brief's "art and logic keep their Claude Code pin" premise is stale; leaving every wrapper byte-identical satisfies the constraint that only installation changed. |

**PR:** #357
**Merge sha:** 8f8223659091f844ee5b938fcaad3529b25c58d7
**Verdict:** closed — all 7 criteria PASS; gate green at 1ce6c59, merged with a merge commit.

**Decisions taken**

- **The working-tree fallback is kept only for a local repo with no `origin`
  remote that is on `main`; everything else fails before writing.** A branch
  with no resolvable `origin/main` (whether `origin` exists but lacks the ref
  or has no `origin` at all) is refused loudly with the branch name. This
  preserves the fresh-local-repo case without ever deploying unmerged work.
- **The install path also creates `$DST` (`mkdir -p`) and fails loudly if an
  `install` fails.** The old loop ignored `install` failures and exited 0;
  failing closed is the same posture as the refusal path and makes the
  hermetic fixture tests honest.
- **The wrapper pin premise is stale on this base.** B143's house-policy
  commit already made the art/logic wrappers policy-driven like infra; B162
  touches no `ops/watchdog/` file at all, so "only how the copies are
  installed changes" is met literally.
