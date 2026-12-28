# B11 — the delay economy

**Lane:** logic · **Tier:** 1 · **Depends on:** B10
**Scorecard:** `queue/scorecards/b11-the-delay-economy-scorecard.md`

## Goal

The core of the game. `shared/delay.js` owns one function — `delay = base + seconds × perSecond + shotCost + itemTerm` — and one sort — the turn order, re-sorted by accumulated delay, ascending, **every tick**.

Two properties are the difference between a faithful reconstruction and a plausible-looking invention, and both are asserted here:

- The sort swaps **order entries**, never delays. The delay values are untouched by a re-sort.
- The comparison is **strictly less than**, so equal delays never swap and a tie keeps the order the players already had.

Everything else follows from the tables: `base` 480–550 per mobile, `perSecond` 10 for every mobile except Carapace at 12, S1 a flat 250, S2 300/340/400/440, SS 800 or 840.

## Files (the ownership boundary)

- `shared/delay.js`
- `tests/delay.test.mjs`

## Acceptance criteria — every one must PASS

1. `delay = base + seconds × perSecond + shotCost + itemTerm` is computed by one exported function and matches the authoritative table: a test asserts, for all 16 mobiles × 3 shot types (48 rows), that `delay(typeId, shot, seconds = 0, itemTerm = 0)` equals the table's `presets[shot]` value, and that the same figure is reproducible by hand from `baseDelay` and `shotCost`
2. `perSecond` is 10 for every mobile except Carapace (typeId 11) at 12: a test asserts that one second of wait adds exactly 10 for all fifteen mobiles and exactly 12 for typeId 11
3. the shot costs are the table's: a test asserts S1 is a flat 250 on all sixteen mobiles, that every S2 cost is one of 300, 340, 400, 440 and every SS cost is 800 or 840, and that the 840 super shots belong to exactly typeIds 13 and 14
4. the sort swaps order entries and never delays: a test asserts that after a re-sort the delay array is deep-equal to its input (same values, same order) while the order array is permuted, and that no delay cell was written by the sort
5. equal delays never swap: a test asserts the comparison is strictly less-than by fixture — two equal delays keep their existing relative order, and a sort that would move a later equal entry ahead of an earlier one does not
6. the order is re-sorted every tick, not once per turn: a test drives the loop across several ticks, changes one player's accumulated delay mid-turn, and asserts the order changes at the next tick rather than at a turn boundary
7. a consumed turn writes `0xffffffff` into that player's delay cell and the sort treats it as last: a test asserts the sentinel value is written on consumption and that the player sorts behind everyone with a finite delay

## Verify

```bash
./scripts/gate.sh
node --test tests/delay.test.mjs
```

## Notes

**spec.md §2** is the whole bead: the delay formula, `base` 480–550, `perSecond` 10/12, the flat 250, the S2 and SS cost sets, `itemTerm` from the carried item's delay value, and the two facts that items affect **delay, not shot power** and that a consumed turn writes `0xffffffff` into the delay cell. **spec.md §1** carries the sort rows: re-sorted every tick, order entries only, strictly less-than, and the local player's pending-shot preview.

**unknowns.md U8 is CLOSED** and this bead implements it: the decompilation's `SortTurnOrderByDelay` is a selection sort that swaps order entries with a strictly-less-than comparison, so equal delays keep the existing order. Criterion 5 is that fact as an executable claim, not a paraphrase.

**unknowns.md U3 and U5 remain OPEN** — the exact `itemTerm` arithmetic and whether an item's quantity modulates its delay. So `itemTerm` is an explicit parameter of the delay function, not a hidden constant, and the client's `quantity − 3 × attribute` folding (spec.md §2) is **not** implemented here: implementing it before U3 closes would be an invention wearing a fact's clothes. It is left as a documented, tested seam: the function takes `itemTerm` as an argument so the original's expression can be dropped in when U3 closes.

**The preview, carefully.** spec.md §1 also records that the sort adds the local player's pending-shot delay before sorting and removes it after — a preview of where the shot would place them — and that it applies only when the room object exists and two guarded flags are set. That is a *client* convenience and belongs to B20's room, not here; what this bead owns is the pure sort. The PR body should say where the preview lands.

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
