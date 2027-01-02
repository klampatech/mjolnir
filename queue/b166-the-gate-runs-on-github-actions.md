# B166 — the gate runs on GitHub Actions

**Lane:** infra · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b166-the-gate-runs-on-github-actions-scorecard.md`
**Filed by:** Evo, 2027-01-02, on Kyle's call: *"Would it help if we move the
gates to GitHub CI? The repo is public now. That way we can just wait for the
green check from GitHub to be our PR merge green light."*

## The gap

The gate is the authority on "done" — but it runs **only on this box**, and
that is a single point of failure with sharp edges:

- **A green gate is a claim about a machine, not about the change.** The
  browser tests are timing-sensitive; when another lane's probes run at the
  same time, twenty-five of them fail for reasons that have nothing to do
  with the diff.
- **The merge light is a file on this disk.** `~/.hermes/state/mjolnir/
  local-ci/green/<sha>.green` — produced by a run that takes seven minutes,
  that has to be kicked off by hand, and that no one else can check.
- **The hosted gate could never be used.** The repo was private, and the
  account's Actions minutes were blocked, so *"hosted CI never goes green
  on this account"* was written into the standing rules as a fact. **The
  repo is public now.** Public repositories get free Actions minutes, and
  the repo's Actions permission is already `allowed_actions: all`.

## What the bead must fix

1. **The gate runs on a runner.** `.github/workflows/gate.yml` checks out
   the PR, installs the probe dependencies, installs the browser, and runs
   `./scripts/gate.sh` — **the same script**, so there is one definition of
   green and no way for CI and the host to disagree about it.
2. **The hosted check is the MERGE gate.** The merge wrapper already reads
   a check-run's conclusion on the PR's head commit (`ci_is_green()` in
   `~/.local/bin/gh`) and fails closed when there are no check runs at all.
   The check's conclusion must be `success` on the head sha.
3. **The local suite stays** as the lane's inner loop. An agent iterating
   on a bead needs the verdict now; it cannot wait on a runner. Local run =
   iterate. Hosted run = merge.
4. **One stage is host-only, and it is off only where it must be.** The
   *watchdog drift* stage compares the **deployed** watchdog on the box that
   runs the lanes with main's copy. A runner has no deployment, so the
   workflow sets `MJOLNIR_HOST_CHECKS=0` and the stage is skipped **there
   and only there** — on this host it stays on unless it is explicitly
   turned off.
5. **The rendering is pinned.** The probes call `p.chromium.launch()` with
   no `executable_path`, so the browser IS playwright's bundled build and
   pinning playwright pins the renderer. `requirements-ci.txt` pins the
   versions this box runs, so a pixel assertion means the same thing on a
   runner as it does here.
6. **The runner image is pinned.** `ubuntu-latest` drifted to ubuntu26.04 and
   playwright 1.60.0 cannot install chromium there — the first hosted run died
   in fifteen seconds, before the gate was ever invoked. The workflow names
   `ubuntu-24.04`, so the browser installs and the pixel thresholds mean the
   same thing on every run.
7. **A check that verifies THIS box skips off the host — and the flag
   defaults to ON.** `tests/host-only.mjs` is the convention. The host still
   runs every host check; the runner does not pretend to.
8. **The browser probe reports a coherent measurement.** A paused-and-seeked
   animation can be screenshotted before the compositor has painted the
   seek, and a fixed wait cannot win that race under load. The capture is
   repeated until the measurements agree with each other.
9. **The standing rules say the truth.** Two of their lines were about the
   repo being private and hosted CI being permanently red. Both are now
   false, and a rule that is false is worse than no rule.

## Constraints

- **One definition of green.** The workflow must not carry its own copy of
  the rules; it calls `scripts/gate.sh`. A second copy of the bar is a
  second bar.
- **Fail closed.** The host check defaults to ON. A gate that quietly drops
  a check because the environment was wrong is worse than one that fails.
- **The pinned versions must be the ones this box runs** (playwright 1.60.0,
  pillow 12.2.0) — otherwise the pixel thresholds mean different numbers on
  the runner and the hosted verdict stops being about the change.
- **The hosted run is not free of the local one.** The lanes still need the
  local suite to iterate, and it is still seven minutes against a rule that
  says thirty seconds. That is the next problem, not this one.
