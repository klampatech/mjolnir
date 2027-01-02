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
| 6 | the hosted check is green on the PR's head commit | | |
| 7 | the runner image is pinned, so the browser can be installed and the pixel thresholds mean the same thing on every run | PASS | The FIRST hosted run failed in 15 seconds: `ubuntu-latest` had drifted to **ubuntu26.04**, and playwright 1.60.0 answered *"Cannot install dependencies for ubuntu26.04-x64 with Playwright 1.60.0"* — the run died before the gate was ever invoked. The workflow now names `runs-on: ubuntu-24.04` explicitly, and B166.1 asserts the workflow contains **no** `ubuntu-latest` at all: a floating runner image is a moving target for every pixel threshold the probes assert. |

**PR:**
**Merge sha:**
**Verdict:**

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
- **The runner image is pinned too.** The first hosted run died in 15 seconds because `ubuntu-latest` had drifted to an OS playwright 1.60.0 does not support. Pinning the image fixes that and makes the rendered pixels comparable from run to run.
- **The versions are pinned to this box's**, not to "latest". The point of
  the hosted run is a verdict about the change; that only works if the
  renderer is the same one the thresholds were measured against.
- **The gate is still seven minutes.** Moving the merge verdict to a runner
  does not make the loop cheap. The rules ask for thirty seconds, and the
  browser suite is the cost. That is the next bead, and it is not this one.
