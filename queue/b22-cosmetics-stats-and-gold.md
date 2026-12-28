# B22 — cosmetics, stats and gold

**Lane:** infra · **Tier:** 3 · **Depends on:** B21
**Scorecard:** `queue/scorecards/b22-cosmetics-stats-and-gold-scorecard.md`

## Goal

The meta layer — avatar cosmetics (banners, palettes, silhouettes frames), per-character stats, and gold as a progression currency. Gold has **NO cash value and no purchase path**.

**This bead is the most cuttable in the project** (PLAN.md §10: "Gold and cosmetics economy. P6 is a whole phase and it is the most cuttable. The game is playable without it."). Build it as a thin, honest layer that can be cut without touching the simulation — and say in the PR body that it is cuttable, so the cut is a decision rather than an accident.

## Files (the ownership boundary)

- `server/meta.js`
- `server/db.js`
- `client/ui/account.js`

## Acceptance criteria — every one must PASS

1. **cosmetics are addressable and account-bound.** The catalogue in `server/meta.js` defines banners, palettes and silhouette frames, each with a stable id and a `category` of exactly one of those three. Asserted by iterating the catalogue: every entry has a non-empty id, a unique id, and a valid category, and all three categories are represented.
2. **an avatar is exactly one cosmetic of each category.** Setting the avatar to `{banner, palette, silhouetteFrame}` stores all three and reading it back returns the same three. Asserted by write-then-read, not by a type check.
3. **an unknown cosmetic id is rejected**, and the previously set avatar survives the rejection unchanged. Asserted by setting a bogus id and reading back.
4. **per-character stats are recorded per our mobile, using our names.** A match result adds stats to the account's row for the played mobile — shots fired, damage dealt, and wins — and reading the stats back shows the increment. Asserted by applying two results and checking the totals.
5. **stats are keyed by our names, not the original's.** The stat rows are keyed by our mobile names (`Bastion`, `Sable`, `Antipode`, …) and the set of keys is exactly the 16 rows of `docs/thors-hammer-1to1/tables/mobiles.json` mapped through the rename map. Asserted by comparing the key set against the table's `ourName` values, so an original name sneaking in fails the gate.
6. **gold is earned from matches and is a whole number.** Applying a match result adds gold; the balance read back equals the sum of the awards; the balance is an integer and never negative. Asserted by applying results including a zero-gold one.
7. **gold has no cash value and no purchase path.** There is no API, route or code path that converts money into gold: a scan of `server/` finds no payment, purchase, checkout, subscription, stripe or paypal token, and the only writer of a gold balance is the match-award path. Asserted by the scan **and** by asserting the gold mutation surface: the only exported function that changes a balance is the award one.
8. **the client shows the meta layer.** `client/ui/account.js` renders the owned cosmetics, the per-character stats and the gold balance from the server's payload — with the gold balance shown as a number and no currency symbol, no price and no "buy" affordance. Asserted against the module's DOM contract; **MANUAL** for anything needing a real browser render.
9. **the meta layer is cuttable.** `server/meta.js` is importable and usable by the account record without the simulation importing it — asserted by grepping `shared/` for any import of `server/meta.js`. The cut is a deletion of one module and one screen, not an unwind of the game.

## Verify

```bash
node --test tests/
./scripts/gate.sh
```

## Notes

- **Gold is earned, never bought.** `docs/thors-hammer-1to1/legal-stance.md` §1: "Non-commercial. No monetisation, no advertising, no in-app purchase. Gold exists as a progression currency inside the game and has no cash value." `spec.md` §11 records "Gold is earned from matches" as **ours** — this bead is not reconstructing the original's economy, and **`unknowns.md` U2 explicitly leaves open "whether gold existed in the original at all"**. So do not try to model an original gold economy; there is nothing to reconstruct.
- **The names rule bites here.** Our mobiles are `Bastion`, `Sable`, `Antipode`, `Thicket`, `Cairn`, `Sweep`, `Marshal`, `Zephyr`, `Lance`, `Vesper`, `Hoarfrost`, `Carapace`, `Maw`, `Wyrm`, `Vanguard`, `Backdraft` (`legal-stance.md` §4.1). Cosmetic ids and display names follow the same rule: ours, not the original's. Criterion 5 exists because a stat table keyed by the original's names is the easiest possible way to leak them into the product.
- **Per-character stats must not touch the simulation.** The sim is deterministic and renderer-agnostic (`shared/` has no `Date.now()`, no `Math.random()`). Stats are applied **after** a match, on the server, from the match result — never written by `shared/` during a tick. Criterion 9's grep is the guard.
- **Two cosmetic categories need art that does not exist yet.** Banners and palettes are ours to design (B02 owns `art/palette.json`; B05 owns the UI kit); silhouette frames depend on the 16 silhouettes from B03. This bead owns the **data and the plumbing** — ids, categories, ownership, the account wiring — not the pixels. The cosmetics may exist as named entries with placeholder art until the art lane lands; the *names* are the deliverable here and they are ours.
- **The gold award rule is ours.** There is no original source for the amount. Pick a small, explicit, documented award (a fixed amount for a win, a smaller one for a loss, none for a draw) and write it in `server/meta.js` with a comment saying it is ours, not reconstructed. `spec.md` §11 is where that verdict lives; update the spec or PLAN.md in this PR if you set the numbers.
- **B21 owns the account row; this bead owns the columns.** The account record, its id and its provider link are B21's. The cosmetic selection, the stats map and the gold balance are added here, in `server/db.js`, without changing B21's account semantics or the client-visible account allow-list — except that the avatar cosmetic (B21's `avatarCosmetic` field) is now a real thing with real contents. Keep that one field consistent and say so in the PR body.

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
