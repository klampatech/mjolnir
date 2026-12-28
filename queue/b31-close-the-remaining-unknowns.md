# B31 — close the remaining unknowns

**Lane:** logic · **Tier:** 3 · **Depends on:** B30
**Scorecard:** `queue/scorecards/b31-close-the-remaining-unknowns-scorecard.md`

## Goal

The oracle exists (B30). Now drive the measurement routes and close what can be closed.

Each of **U1** (death, fall, damage, sudden death), **U2** (sudden-death, gold, item-lock event rules), **U3** (the exact `itemTerm` arithmetic), **U5** (whether an item's quantity modulates its own delay), **U6** (the turn countdown length and the timeout-pass cost) and **U7** (the SS lock duration) ends in exactly one of three states:

- **CLOSED** — a stated value, **plus** the artefact that shows it, **plus** a second source or observation that agrees.
- **ADAPTATION** — labelled in `spec.md`, with the `Prov` and `Verdict` columns updated.
- **STILL-OPEN** — with the reason it could not be closed and the next step.

Two rules that make this bead honest rather than tidy:

1. **A value from a community wiki alone does NOT close an item.** `period` is context, never authority (spec.md, "How to read a line").
2. **Where the original's artefact disagrees with the sibling rewrite, RECORD THE DISAGREEMENT and say which won and why.** Never silently pick one. The disagreement is often the finding.

## Files (the ownership boundary)

- `docs/thors-hammer-1to1/unknowns.md`
- `docs/thors-hammer-1to1/spec.md`
- `docs/thors-hammer-1to1/tables/`

## Acceptance criteria — every one must PASS

1. every one of U1, U2, U3, U5, U6 and U7 carries an explicit final state: a test asserts that each of the six items in `unknowns.md` states one of CLOSED, ADAPTATION or STILL-OPEN, and that no item is left ambiguous
2. a CLOSED item carries a value, the artefact that shows it, and a second agreeing source or observation: a test asserts that each CLOSED item names a concrete value, names an artefact (a decoded data file, a decompiled function, a protocol packet or a recorded observation), and names a second, independent source or observation that agrees — and that a CLOSED item whose only source is a community wiki is a FAIL
3. an ADAPTATION item is labelled in `spec.md`: a test asserts that every item marked ADAPTATION has a corresponding `spec.md` row whose Verdict is `adaptation` and whose Prov names the source the value came from
4. a STILL-OPEN item carries a reason and a next step: a test asserts each STILL-OPEN item states why it could not be closed and what the next measurement would be
5. disagreements are recorded, not resolved silently: a test asserts that where the original's artefact and the sibling rewrite differ, `unknowns.md` names both positions, says which one won, and gives the reason — and that at least the known Moon/Eclipse-versus-remake discrepancy is recorded, since the protocol wins there
6. the spec's provenance columns stay consistent: a test asserts every row of `spec.md` still carries all four columns (Rule, Value, Prov, Verdict), that every Verdict is one of the four legal values, and that no row's Verdict contradicts the item's final state in `unknowns.md`
7. the tables stay regenerable and their invariants still hold: a test asserts `node tests/thors-hammer-tables.mjs` reports **36/36 checks passed**, and that any table changed in this bead still regenerates from `tools/emit-tables.py`

## Verify

```bash
./scripts/gate.sh
node --test tests/
node tests/thors-hammer-tables.mjs
```

## Notes

**unknowns.md is the bead's map.** U1 (R2 → R4), U2 (R3 → R4), U3 (R2), U5 (R2, shares U3's code path), U6 (R2, half closed) and U7 (R2 → R4). The routes are already listed: **R1** data file, **R2** static decompilation, **R3** protocol, **R4** dynamic client (the gap — no Wine on this box, `GunBound.gme` needs DirectX 7), **R5** emulation (needs a tool).

**spec.md is the other half of the boundary.** Every row in it carries a `Prov` and a `Verdict`, and this bead is where those two columns get their final values: a row whose unknown closes becomes `fact` or `measured` with the artefact named; a row that stays open becomes `adaptation` or `ours` with the source named; a row that was always ours (spec.md §11, §12) is untouched. The affected sections are **§10** (damage, fall, death, sudden death, victory), **§2** (the `itemTerm` arithmetic), **§6** (the super-shot lock), **§8** (the event rules) and **§1** (the turn timeout).

**The bar for closing is set in the file itself**: "a stated value, the artefact that shows it, and a second source or an observation that agrees. A value that comes only from a community wiki does not close an item — it becomes an `adaptation`, labelled in `spec.md`." Criterion 2 is that sentence, executable. An item that has a value but only one source is **STILL-OPEN with a next step**, not CLOSED — and the honest next step for most of these is R4, once Wine exists.

**U4 and U8 are already closed and must stay closed.** U4 (the true-angle band boundaries) came out of `characterdata.dat` via R1 — the data file *is* the artefact, and the tables plus `tests/thors-hammer-tables.mjs` are the second source. U8 (the delay tie-breaks) came out of `SortTurnOrderByDelay` in the decompilation, with B11's unit test as the agreeing observation. Both are implemented in B12 and B11; this bead confirms rather than re-opens them.

**The tables suite is the second source, and it is the honest kind.** `tests/thors-hammer-tables.mjs` currently reports **36/36 checks passed** — it asserts the tables' *internal* invariants against the original's own stated ranges (baseDelay 480–550, forceMax 35–50, gravity 90–98, HP 700–1200, S1 < S2 < SS, the true band inside the clamp on all 48) and that no section is silently unlabelled. That is a second source agreeing with the data file, which is exactly the bar U4 already met. It is also the reason criterion 7 exists: a table that changes in this bead must not break an invariant and must stay regenerable.

**The likely outcome, stated in advance.** Most of these will end ADAPTATION or STILL-OPEN, because R4 does not exist yet. That is a legitimate outcome and this bead must not dress it up: an ADAPTATION that says where the value came from and what will replace it is worth more than a CLOSED that rests on one reading.

**The disagreement rule cuts both ways.** The known one is in the weather area: the original's protocol names Moon and Eclipse, which the remake's ten types do not contain — the remake replaced them with weakness, protection, ignorance and mirror. There, the protocol wins, because protocol is the original's own vocabulary. Elsewhere the sibling rewrite may be right. The rule is the same either way: both positions recorded, one chosen, the reason given.

**Assumption, written down.** Where the artefacts are silent and no measurement is possible without R4, the item ends STILL-OPEN with the reason ("R4 unavailable: no Wine, DirectX 7 required") and the next step ("stand up Wine + wine32, boot GunBound.gme against the jglim server emulator"). Where the sibling rewrite supplies a coherent rule and we adopt it, the item ends ADAPTATION with the rewrite named as the source. Where two artefacts disagree, both are written down with the winner and the reason.

**Tables.** `docs/thors-hammer-1to1/tables/` is in the boundary because a closed item may add a recovered value to a table — and a table that could not be regenerated would be an asset copy, which is against the law. So any table change in this bead must come out of `tools/emit-tables.py`, with the provenance field naming the source artefact and the method.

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
