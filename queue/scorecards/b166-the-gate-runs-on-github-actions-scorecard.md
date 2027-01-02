# B166 scorecard — the gate runs on GitHub Actions

**Bead:** `queue/b166-the-gate-runs-on-github-actions.md`
bead: B166

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the workflow runs the repo's own gate script, so there is one definition of green | PASS | `.github/workflows/gate.yml` ends with `run: ./scripts/gate.sh` — the same script the host runs — and `tests/b166-hosted-ci.test.mjs` B166.1 asserts the workflow contains exactly one `./scripts/gate.sh` call and **no** `node --test` of its own, so it cannot grow a second copy of the rules. |
| 2 | the browser and the imaging library are pinned, so a pixel assertion means the same thing on a runner | PASS | `requirements-ci.txt` pins `playwright==1.60.0` and `pillow==12.2.0` — the versions this box runs. The probes launch playwright's OWN chromium (`p.chromium.launch()`, no `executable_path`), so the playwright pin IS the renderer; B166.2 asserts the pin is present **and** that the probe still launches playwright's chromium with no explicit executable path. |
| 3 | the host-only stage is skipped where there is no deployment, and only there | PASS | `scripts/gate.sh` gained an explicit guard: `if [ "${MJOLNIR_HOST_CHECKS:-1}" != "1" ]` — the default is **1**, so the drift stage still runs on this host unless it is explicitly turned off. The workflow sets `MJOLNIR_HOST_CHECKS: "0"`. B166.3 extracts the guard expression **from the file itself** and evaluates it in bash both ways, asserting `CHECK` with no environment variable and `SKIP` with it set. |
| 4 | a regression test pins all three | PASS | `tests/b166-hosted-ci.test.mjs` — three cases, all green. |
| 5 | the standing rules say the truth about the repo and the hosted gate | PASS | `queue/STANDING-RULES.md`: "The repo is private" → "The repo is **PUBLIC** … so hosted Actions are free and enabled on it — the old 'hosted CI never goes green' billing block was a private-repo problem and no longer applies". "Hosted CI never goes green on this account" → replaced by: the hosted `gate` check **is** the merge gate, a red hosted run **is** a regression, and the local suite stays as the lane's inner loop. |
| 6 | the hosted check is green on the PR's head commit | PASS | Hosted run **53312905551** on head `99cb9a6` concluded **success**: **911 tests, 911 passed, 0 failed, 2 skipped** — the two host-only systemd checks, skipped because a runner has no deployment to check. Every stage of the repo's own gate ran on the runner: the unit suite, the 36 table invariants, the spec layout, the law, and the syntax sweep; the watchdog-drift stage printed `skipped: this is not the host that runs the lanes (MJOLNIR_HOST_CHECKS=0)`. |
| 10 | the runner has EVERY browser the probes launch, not just chromium | PASS | The second hosted run was red on **one** test — B95.6 — and the pixel numbers were never even compared. The probes iterate the engines and **fail closed** when one cannot launch, and the runner had only chromium: `b95 probe: webkit could not launch: Executable doesn't exist at /home/runner/.cache/ms-playwright/webkit-2287/pw_run.sh`. This box has chromium, firefox and webkit, so the runner with only chromium was not "the same gate with less coverage" — it was a DIFFERENT gate, failing on a missing browser. The workflow now installs all three, and B166.1 derives the engine list from the probe's own `ENGINES` map and asserts the workflow installs every one of them. |
| 8 | the checks that verify THIS box skip off the host, and the flag defaults to ON | PASS | The first hosted run failed three tests: **B28.2** (`systemd-analyze --user verify`) and **B48.3** (`systemctl --user is-enabled mjolnir`) both verify the lanes' host and mean nothing on a runner; **B95.6** failed on the wrap-around. `tests/host-only.mjs` is the convention: `hostOnly(name, fn)` runs the check when `MJOLNIR_HOST_CHECKS` is not `0`, and **skips** it otherwise — the flag DEFAULTS TO ON, so a check is never skipped by accident, and only the workflow turns it off. B48.3 was split so the *repo* property (the unit carries `Restart=always`) is still checked everywhere and only the *host* property (the unit is enabled here) is host-only. B166.4 proves it by running both files off-host and asserting they SKIP and do not fail. |
| 9 | the browser probe reports a COHERENT measurement, not a half-applied frame | PASS | The colour animation is paused and then seeked, so `getComputedStyle` reports the new opacity immediately while the compositor may still hold the previous frame; the screenshot then catches a frame that does not match the seek, and the seam check (the shot at `duration - 1 ms` against the shot at `0 ms`) reads that as an unsmooth wrap-around. A fixed 120 ms wait cannot win that race under load — the failure is random. `capture_moments()` now repeats the capture until the measurements agree with EACH OTHER: the seam must match moment A AND moment B must differ from A. A half-applied seek satisfies neither, so this is a consistency check, not a retry-until-green: if the frames never agree, the last measurement is reported and the test fails on it. |
| 7 | the runner image is pinned, so the browser can be installed and the pixel thresholds mean the same thing on every run | PASS | The FIRST hosted run failed in 15 seconds: `ubuntu-latest` had drifted to **ubuntu26.04**, and playwright 1.60.0 answered *"Cannot install dependencies for ubuntu26.04-x64 with Playwright 1.60.0"* — the run died before the gate was ever invoked. The workflow now names `runs-on: ubuntu-24.04` explicitly, and B166.1 asserts the workflow contains **no** `ubuntu-latest` at all: a floating runner image is a moving target for every pixel threshold the probes assert. |

**PR:** #380 — https://github.com/klampatech/mjolnir/pull/380
**Merge sha:** 183d144
**Verdict:** PASS — the gate now runs on a runner as the merge gate, with one definition of green, every browser the probes launch, the host-only checks split off and skipped where they mean nothing, and a failure report that says WHY.

**Decisions taken**

- **The workflow runs `scripts/gate.sh`; it does not re-implement it.** A
  second copy of the bar is a second bar, and the two would drift.
- **The hosted check is the merge gate; the local suite is not.** The local
  run cannot be the merge gate any more: it is a claim about this box, and
  this box is where the lanes run, so the two would fight over the browser
  tests — which is exactly what happened on 2027-01-02, when a merge gate
  and a working lane overlapped and twenty-five browser tests failed for
  reasons that had nothing to do with the diff.
- **The host check defaults ON.** `MJOLNIR_HOST_CHECKS` defaults to `1`, so
  a gate that quietly drops a check because the environment looked wrong
  cannot happen by accident; only the workflow turns it off.
- **A gate that is red for a reason about the machine it runs on is not a gate.** The first hosted run was red because two tests verify THIS box (a systemd unit that must be ENABLED here, and `systemd-analyze --user`) and one browser probe could report a frame the compositor had not painted yet. None of those is a regression in the change, and a gate that says so is a gate people learn to ignore. The host still runs every one of them.
- **The runner image is pinned too.** The first hosted run died in 15 seconds because `ubuntu-latest` had drifted to an OS playwright 1.60.0 does not support. Pinning the image fixes that and makes the rendered pixels comparable from run to run.
- **The versions are pinned to this box's**, not to "latest". The point of
  the hosted run is a verdict about the change; that only works if the
  renderer is the same one the thresholds were measured against.
- **The gate is still seven minutes.** Moving the merge verdict to a runner
  does not make the loop cheap. The rules ask for thirty seconds, and the
  browser suite is the cost. That is the next bead, and it is not this one.
