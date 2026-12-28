# Standing rules — never deviate

*Every bead in `queue/` refers to this file. Read it before you start.*

## Git and the PR

- **NEVER push to `main`.** Branch (`feat/<bead-id>-<slug>`), commit, PR, stop. **Never merge.** Kyle merges, after he approves in Discord.
- **Git identity first.** `set -a; . ~/.hermes/git-identity.env; set +a` before committing. Without it the PR is authored by Kyle and cannot be approved by the only approver.
- **Commit message:** `feat: <bead id> - <title>`. One bead per commit.
- **Open the PR with the app token over REST**, so the author is `evo-bot-app[bot]`:

  ```bash
  GH_TOKEN=$(GH_APP_NAME=evo-bot-app REPO=klampatech/mjolnir node ~/.local/bin/mint-app-token.mjs) \
    gh api -X POST repos/klampatech/mjolnir/pulls \
    -f title='feat: <bead id> - <title>' \
    -f head=feat/<bead-id>-<slug> -f base=main -F body=@<file>
  ```

- **The repo is private** and `mjolnir` is **not yet in the merge-gate allowlist** (`MERGE_AFTER_CI_REPOS` in `~/.local/bin/gh`). If the lane needs the wrapper, add it there properly — do not work around it.

## The gate

- **`./scripts/gate.sh` is the authority.** It runs the table invariants, the `node --test tests/` suite, lint and the spec-layout check. **A green gate is the only proof of done.**
- **Hosted CI never goes green on this account.** A red hosted run is **not** a regression and is never a reason to skip the local gate.
- **The gate must stay under 30 seconds.** A slow gate turns the loop into a token pump.
- **Never commit failing checks.** If the checks fail, fix them or stop.

## The scorecard is the contract

- Every bead has a scorecard at `queue/scorecards/<bead-id>-<slug>-scorecard.md`.
- **Every row is a claim.** Tick a row only when it is true *and verified*.
- **A merged PR is not a closed bead.** A bead is closed when every acceptance criterion is ticked.
- If you cannot meet a row, mark it **FAIL with the reason**. Do not quietly skip it, and do not tick it hoping.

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
