# B15 — damage, death and victory

**Lane:** logic · **Tier:** 3 · **Depends on:** B14, B11
**Scorecard:** `queue/scorecards/b15-damage-death-and-victory-scorecard.md`

## Goal

This is the weakest half of the spec, and the bead says so before it starts.

**Facts** (from `characterdata.dat`): every mobile has HP 700–1200, a shield and a shield-regeneration rate.

**Everything else is unknown**: the damage formula, the false-angle damage multiplier, the fall-damage rule, the death condition, sudden death and the victory condition are all **unknowns.md U1** (and U2 for the sudden-death event rules). The decompilation shows the client owns the damage application — `ApplyBlastDamage` range-tests the player collection and writes **two** damage components summed per slot, and `ApplyImpactToMobile` is the other path — but the constants are unrecovered and route R4 (running the original) does not exist yet.

So this bead implements a coherent version of our own, labelled `ours` in spec.md §10, and **structured so the original's constants drop straight in** when U1 closes: one constants object, one damage function, one fall rule, one death predicate, one victory predicate. Not a pile of magic numbers scattered through a loop.

## Files (the ownership boundary)

- `shared/damage.js`
- `tests/damage.test.mjs`

## Acceptance criteria — every one must PASS

1. HP, shield and shield-regeneration come from the data module, not from constants: a test asserts that for all 16 mobiles the module's HP equals the table's HP (700–1200), the shield equals the table's shield and the regeneration rate equals the table's rate, and that a mobile with shield 0 cannot regenerate
2. damage falls off with distance from the blast: a test asserts a blast centred on a mobile does more damage than the same blast at twice the distance, that damage at the blast radius's edge is no greater than damage at the centre, and that damage beyond the blast radius is exactly zero
3. the false-angle multiplier is applied and it is ours: a test asserts a shot inside the mobile's true-angle band (from `shared/aim.js`) does full damage while the same shot outside the band does less, and that the multiplier constant lives in the module's single labelled constants block and is marked `ours` in spec.md §10
4. the fall rule kills a mobile that leaves the terrain: a test asserts a mobile that falls below the terrain floor takes fall damage scaled by its fall distance, and that a mobile whose HP reaches zero is removed from play
5. the death condition and the victory condition are implemented and labelled: a test asserts a mobile at HP ≤ 0 is dead and out of the match, that the last mobile standing is the winner, and that spec.md §10's rows for the damage formula, the fall rule, the death condition, sudden death and the victory condition all carry the Verdict `ours`
6. sudden death engages and is labelled: a test asserts that when the match reaches its turn limit with both sides alive, sudden death begins and applies a stated effect (the constant is in the same labelled block), and that the sudden-death row in spec.md §10 is `ours`
7. the constants can be swapped in one place: a test asserts the module exports a single constants object holding the damage formula's constants, the false-angle multiplier, the fall damage factors, the death threshold and the victory rule, and that no other module-level literal in the file duplicates those values

## Verify

```bash
./scripts/gate.sh
node --test tests/damage.test.mjs
```

## Notes

**spec.md §10** is the bead, and it is nearly empty on purpose: HP 700–1200, a shield and a shield-regeneration rate are `fact`; the damage formula, the false-angle multiplier, the fall rule, sudden death and the victory condition are all **unknown**. This bead fills those six rows with our own values and the Verdict `ours`, and leaves the two facts alone.

**unknowns.md U1 (death / fall / damage / sudden-death rules) stays OPEN**, and U2 (sudden-death, gold, item-lock events) stays open too. The bead's job is to make U1 *closeable*, not to pretend it is closed. The decompilation's `ApplyBlastDamage` is the road: it range-tests the player collection against the blast point, pre-scales by `flag` with `(damage × 7) / …`, and writes **two** damage components summed per slot. The two-component structure is the reason the constants block has two slots in it rather than one — the original's damage per slot is a *sum of two terms*, and a single-term formula will not drop in cleanly.

**Labelling is the acceptance criterion, not decoration.** `docs/thors-hammer-1to1/spec.md` says it outright: "an unlabelled adaptation is a lie". A reader of spec.md must be able to tell which rules are the original's and which are ours. Criterion 5 and 6 assert the Verdict column, not just that the code exists.

**The false-angle multiplier is U1, not U4.** U4 closed the *band boundaries* — they are facts, they are in `tables/mobiles.json`, and B12 serves them. What the false-angle hit is *worth* is a server-side rule the client does not carry, and it is unknown. So the multiplier constant is ours; the band it is compared against is a fact. That distinction is worth getting right, because it is exactly where a reconstruction starts lying.

**Assumption, written down.** HP ≤ 0 is death; the last mobile standing wins; sudden death begins at the match's turn limit and applies a damage-over-time effect to every living mobile. Those three are our design, chosen for coherence (a stalemate resolves), and they are labelled `ours` in spec.md §10 so a later reader knows to look for the original's rule in U1.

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
