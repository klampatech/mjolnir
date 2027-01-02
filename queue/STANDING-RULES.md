# Standing rules — never deviate

*Every bead in `queue/` refers to this file. Read it before you start.*

## Git and the PR

- **NEVER push to `main`.** Branch (`feat/<bead-id>-<slug>`), commit, PR.
- **You merge your OWN PR.** Kyle delegated merge authority for this repo on 2026-12-28: *"add mjolnir to the merge gate approval so the agents can merge their own PRs going forward."* The bar is this repo's own gate: when `./scripts/gate.sh` is green **at your PR's head sha** — locally for the lane's loop, and on the hosted `gate` check for the merge — merge your PR with a **merge commit** (`--merge`, not squash), record the merge sha in the scorecard, and start the next bead yourself.
  - **Only your own PR.** Never merge someone else's, never merge with admin, never force-push, never close another lane's PR.
  - **Never approve your own PR** to clear a review gate. The delegation replaced the *human review* with the *local suite*; no review is forged.
  - **Never stop and wait for a prompt.** Do the bead, merge it, record the sha, start the next one. A lane that ends its turn asking something is a lane that waits for a human who may not be there.
- **Git identity first.** `set -a; . ~/.hermes/git-identity.env; set +a` before committing. Without it the PR is authored by Kyle and cannot be approved by the only approver. **SOURCE it — never `cat` it.** The file holds the app token; a `cat` puts the token in the transcript. To see what it sets, use `sed 's/=.*/=<redacted>/'`.
- **Commit message:** `feat: <bead id> - <title>`. One bead per commit.
- **Open the PR with the app token over REST**, so the author is `evo-bot-app[bot]`:

  ```bash
  GH_TOKEN=$(GH_APP_NAME=evo-bot-app REPO=klampatech/mjolnir node ~/.local/bin/mint-app-token.mjs) \
    gh api -X POST repos/klampatech/mjolnir/pulls \
    -f title='feat: <bead id> - <title>' \
    -f head=feat/<bead-id>-<slug> -f base=main -F body=@<file>
  ```

  **Merge it the same way** — the app token, over REST, so the merge is recorded on klampatech's account and needs a merge commit:

  ```bash
  GH_TOKEN=$(GH_APP_NAME=evo-bot-app REPO=klampatech/mjolnir node ~/.local/bin/mint-app-token.mjs) \
    gh api -X PUT repos/klampatech/mjolnir/pulls/<N>/merge \
    -F merge_method=merge -F commit_title="<title> (#<N>)" \
    --jq '"merged=\(.merged) sha=\(.sha)"'
  ```

- **The repo is PUBLIC** (it went public on 2026-01-02), so hosted Actions are free and enabled on it — the old "hosted CI never goes green" billing block was a private-repo problem and no longer applies. `mjolnir` **IS** in the merge-gate allowlist (`MERGE_AFTER_CI_REPOS` and `MERGE_AFTER_LOCAL_CI_REPOS` in `~/.local/bin/gh`). The green marker comes from `ops/local-ci/mjolnir-local-ci.sh`, which runs `./scripts/gate.sh` at the PR's head sha and writes `~/.hermes/state/mjolnir/local-ci/green/<sha>.green` — keyed by the **sha**, so a moved head invalidates it. Fail closed: no marker, no merge.

## The gate

- **`./scripts/gate.sh` is the authority.** It runs the table invariants, the `node --test tests/` suite, lint and the spec-layout check. **A green gate is the only proof of done.**
- **The hosted `gate` check is the MERGE gate.** `.github/workflows/gate.yml` runs `./scripts/gate.sh` on a runner, and the merge wrapper reads that check's conclusion on the PR's head commit: green, or no merge. A red hosted run **is** a regression — fix it.
- **The local suite is the LANE'S INNER LOOP and stays.** An agent iterating on a bead needs the verdict now; it cannot wait on a runner. Local run = iterate. Hosted run = merge. Both run the same `scripts/gate.sh`, so there is one definition of green.
- **One stage is host-only.** The *watchdog drift* stage compares the DEPLOYED watchdog on the box that runs the lanes with main's copy. A runner has no deployment, so the workflow sets `MJOLNIR_HOST_CHECKS=0` and that stage is skipped **there and only there** — on this host it stays on unless it is explicitly turned off.
- **The gate must stay under 30 seconds.** A slow gate turns the loop into a token pump.
- **Never commit failing checks.** If the checks fail, fix them or stop.

## A criterion that names a tool is checked WITH that tool

**If a criterion says "a headless browser", the check runs in a headless
browser.** Not in node, not in a stub, not in a stand-in that happens to
have the right shape. A row that names a tool and was checked with
something else is a **FAIL**, not a PASS — it is not a near-miss, it is a
different claim.

**And the test must FAIL when the tool is unavailable.** A test that skips
when the browser cannot launch reports nothing and looks green. A test that
fails tells the truth, and the truth is the thing that costs an hour
instead of a day.

This is not a detail: B33 was closed against a test that used no browser
at all — the evidence even claimed "a machine check in headless Chromium" —
and a real browser then could not load the game, because `shared/data.js`
imports `node:fs`.

## The scorecard is the contract

- Every bead has a scorecard at `queue/scorecards/<bead-id>-<slug>-scorecard.md`.
- **Every row is a claim.** Tick a row only when it is true *and* verified.
- **A merged PR is not a closed bead.** A bead is closed when every acceptance criterion is ticked **and** the merge sha is recorded in the scorecard. Tick the rows and record the sha in the SAME commit as the merge, or the next lane will point at a bead that is already landed.
- If you cannot meet a row, mark it **FAIL with the reason**. Do not quietly skip it, and do not tick it hoping.
- **A MANUAL row counts as closed** — it marks a criterion THIS HOST CANNOT CHECK (no GPU, no eye, no human), and the bead is as closed as this box allows. But it is not an escape hatch: **never use MANUAL for a criterion you could have checked.** The machine-checkable part of that criterion must still be an automated gate, and the report must say plainly that the render was not verified here.
- **Never end a turn with a question.** Every question is a decision you should have made: decide it, write the reason into the scorecard under *Decisions taken*, and carry on.

## Weak gates

- **A criterion that only proves the code exists is a weak gate.** Assert the **runtime surface**: the value the user sees, compared against the authoritative source. A panel showing "9-Ball" beside a 16-ball rack is a silent wrong answer that a green suite never catches.
- **A criterion the host cannot check is labelled MANUAL**, not claimed. This box has no GPU. Never claim a render you never saw. Keep the machine-checkable part as the automated gate and say plainly in the report that the render was not verified.

## The law (this is a legal constraint, not a preference)

Read `docs/thors-hammer-1to1/legal-stance.md` before you touch anything that could carry the original's identity.

- **No original assets in the repo. Ever.** Not as a placeholder, not "temporarily". The reference material lives **outside** the repository, at `~/Development/mjolnir-refs/`, and is never committed.
- **No original code.** Constants and measured behaviour are re-expressed in our own implementation. Nothing is decompiled into our source tree.
- **No original names in the game.** The complete rename map is `legal-stance.md` §4. Our tables keep `originalName` **beside** `ourName` for traceability; the game only ever shows `ourName`.
- **No trademark** in the title, the logo, or any player-facing text.
- **Every table stays regenerable** by `tools/emit-tables.py`. If a table could not be regenerated, it is an asset copy and it is wrong.
- **Every rule you implement cites its provenance.** `spec.md` carries a `Prov` and a `Verdict` per row. An implementation with no provenance is an invention.

## The style (this is a design constraint, not a preference)

Read `docs/style-bible.md`.

- **Silhouette foregrounds.** Near-black shapes against a warm layered sky. The craft goes into the parallax, the lighting and the particles.
- **At most three fully-saturated things in frame at once.**
- **Player 1 is `#FF4D4D`, player 2 is `#4DA6FF`.** Fixed, never reassigned.
- **The fight happens on parallax layer 3.** Layers 0–2 and 4 are decoration.
- **Every projectile carries its own light.**
- **No Thor, no hammers, no lightning-bolt logos, no runes, no Norse anything.**
- **The art never feeds back into the simulation.** The sim is deterministic and renderer-agnostic.

## Code conventions

- **No framework, no build step.** `node --test tests/` and a static file server. A game that needs `npm install` to start is a game that does not start.
- **One owner per module and per DOM id.** Other modules register additively via `machine.on`.
- **New cross-module dependencies use the cache-poison contract:** namespace import plus feature detection, or a guarded dynamic import.
- **Canvas 2D is the default and the fallback.** If a `?renderer=three` path exists, the 2D path's behaviour must be unchanged by its presence.
- **The simulation is deterministic.** Same inputs, same outputs. No `Date.now()`, no `Math.random()` in `shared/` — the server seeds a PRNG and passes it in.

## Process

- **One bead per iteration.** If a bead needs more than one sitting, stop and split it in the PR body rather than half-implementing it.
- **Never ask the user a question in chat.** Every question is a decision you should have made — write the assumption into the PR body instead.
- **Append what you learned to `progress.txt`** under the `## Codebase Patterns` heading, if you found a reusable pattern.
- **Every PR updates `docs/PLAN.md`** in the same PR, if the plan's status changed (a bead closed, a decision taken, a scope cut).

## When you are done

1. `./scripts/gate.sh` is green.
2. Commit with `feat: <bead id> - <title>` on a branch named `feat/<bead-id>-<slug>`.
3. Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason.
4. Open the PR (app token, REST — the command is above) and report the URL.
5. Append what you learned to `progress.txt`.
