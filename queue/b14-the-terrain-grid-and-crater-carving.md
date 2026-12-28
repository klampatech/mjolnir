# B14 — the terrain grid and crater carving

**Lane:** logic · **Tier:** 2 · **Depends on:** B10, B13
**Scorecard:** `queue/scorecards/b14-the-terrain-grid-and-crater-carving-scorecard.md`

## Goal

The terrain is a grid, and shots carve craters on impact. Two halves:

- **The grid and the carve** — server-authoritative, deterministic, and labelled. The original's exact carving algorithm is an **open item** (unknowns.md U1): the decompilation shows the client *has* an `ApplyCraterExcavation` routine, but its constants are not recovered. So this bead implements a clean, deterministic carve of our own and **labels it an adaptation in spec.md** until U1 closes. An unlabelled invention is a lie; a labelled one is a decision.
- **The map structure** — 8 spawn slots a side, each with `x_min`, `x_max`, `y`; four position modes (even/spread, mix, random) plus a small-mode variant below a player threshold.

The layout art is B04's. This is the data under it.

## Files (the ownership boundary)

- `shared/terrain.js`
- `tests/terrain.test.mjs`

## Acceptance criteria — every one must PASS

1. the terrain is a grid with a defined cell size and bounds, and a carve removes the cells it covers: a test asserts the grid dimensions are fixed and exported, and that a crater centred on a cell removes that cell and its neighbours within the radius while cells beyond the radius are untouched
2. the carve is deterministic and server-authoritative: a test asserts the same impact point and radius produce byte-identical terrain twice, that the carve takes the seed it is given and never calls `Math.random()`, and that no `Date.now()` appears in `shared/terrain.js`
3. the carve is labelled as an adaptation and points at the open item: a test asserts `docs/thors-hammer-1to1/spec.md` §9 now carries a row for the carving algorithm whose Verdict is `adaptation` and whose text names unknowns.md U1 as the thing that will replace it
4. each side has 8 spawn slots and every slot carries `x_min`, `x_max` and `y`: a test asserts 8 slots per side, that `x_min ≤ x_max` on every slot, that `y` is a finite number on every slot, and that the slots are exported by the module
5. there are four position modes and a small-mode variant below a player threshold: a test asserts the exported mode list has exactly four entries (even/spread, mix, random and the fourth as named in the module), that the random mode is deterministic given a seed, and that below the player threshold the small-mode variant is selected while at or above it the normal mode is
6. position assignment is deterministic given a seed: a test asserts the same seed and the same player count produce the same placement on two runs, and that a different seed produces a different placement in the random mode

## Verify

```bash
./scripts/gate.sh
node --test tests/terrain.test.mjs
```

## Notes

**spec.md §9** is the bead: shots carve terrain, craters are carved on impact, maps are per-match configurations with named spawn slots, the server carries 11 maps, each side has 8 spawn slots with `x_min`/`x_max`/`y`, and there are four spawn-position modes, one of which is random, plus a small-mode variant below a player threshold. The map count and names come from `legal-stance.md` §4.3 — our eleven maps are new designs; only the spawn-slot *structure* carries over, because that is a mechanic, not an asset.

**unknowns.md U1 is OPEN** and this bead does not close it. The decompilation names `ApplyCraterExcavation` and `ApplyBlastDamage` — the client computes crater excavation locally — but the constants are unrecovered, and route R4 (running the original) does not exist yet on this box. So the carve here is **ours**, expressed as an `adaptation` row in spec.md §9 with U1 named as the thing that will replace it, and the module header says the same. Criterion 3 asserts that label exists: an unlabelled carve would be the exact failure mode `docs/thors-hammer-1to1/spec.md` warns about ("an unlabelled adaptation is a lie").

**Determinism is the whole point.** The simulation is deterministic and renderer-agnostic (PLAN.md §2). Terrain that differs between the server and a client is a desync; terrain that differs between two runs of the same match is a replay bug. Hence criterion 2: the carve takes its randomness from an injected seed and the module contains no clock and no global RNG.

**The four position modes are a fact, not a design.** spec.md §9 records them from the protocol (`proto`). The names in the module are ours — the original's names for them were not recovered — but the *number* of modes and the existence of the small-mode variant below a player threshold are facts and are asserted as such. The threshold value itself is ours and must be labelled.

**Assumption, written down.** The grid is a heightmap of cells (a column of terrain height per x cell), not a bitmap, because the destruction model in this genre is "the ground is lower now" rather than "the pixel is gone". If B04's art lane wants a different cell model, the change is one function — but the criterion that matters (deterministic, carve the cells within the radius) is independent of the representation, so keep it that way.

## Standing rules — never deviate

- NEVER push to main. Branch (`feat/<bead-id>-<slug>`), commit, PR, stop. Never merge.
- Git identity: `set -a; . ~/.hermes/git-identity.env; set +a` before committing.
- The authoritative gate is `./scripts/gate.sh`. Hosted CI never goes green on this account — a red hosted run is NOT a regression.
- Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason. A ticked scorecard is a claim.
- A visual acceptance criterion is written as MANUAL — this box has no GPU. Never claim a render you never saw.
- One bead per iteration. If a bead needs more than one sitting, stop and split it in the PR body rather than half-implementing it.
- Never ask the user a question in chat. Write the assumption into the PR body instead.
- The law: no original assets, no original code, no original names in the game. See `docs/thors-hammer-1to1/legal-stance.md`.
- The full rules: `queue/STANDING-RULES.md`.

## When you are done

1. `./scripts/gate.sh` is green.
2. Commit with `feat: <bead id> - <title>` on a branch named `feat/<bead id>-<slug>`.
3. Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason.
4. Open the PR (app token, REST — the commands are in the standing rules) and report the URL.
5. Append what you learned to `progress.txt` under the `## Codebase Patterns` heading if you found a reusable pattern.
