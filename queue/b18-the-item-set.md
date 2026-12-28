# B18 — the item set

**Lane:** logic · **Tier:** 2 · **Depends on:** B11, B15
**Scorecard:** `queue/scorecards/b18-the-item-set-scorecard.md`

## Goal

Twelve items. Our names, from `legal-stance.md` §4.2: **Volley, Displace, Salvo, Toll, Windfall, Surge, Relay, Veer, Empower, Sparkfall, Undertow, Cipher**.

**The single most important property of the original's item system: items affect DELAY, not shot power.** That is what makes an item a decision about *when* you shoot rather than *what* you shoot, and it is the opposite of a shooter where items are power-ups. spec.md §2 states it as a `fact` from the decompilation: items affect delay, not shot power.

Two numbers the original's own item text gives, which are commonly misremembered: **25 %** for Energy Up 2 (our Surge) and **33 %** for Power Up (our Empower).

One item has no recovered behaviour: **Cipher** (item 11, the original's literal name `1`) — no effect text was found in this asset set. It ships as a no-op with a TODO pointing at unknowns.md.

## Files (the ownership boundary)

- `shared/items.js`
- `tests/items.test.mjs`

## Acceptance criteria — every one must PASS

1. the twelve items exist under our names and are loaded from the data module: a test asserts the exported set contains exactly Volley, Displace, Salvo, Toll, Windfall, Surge, Relay, Veer, Empower, Sparkfall, Undertow and Cipher, that each maps to the original's item it replaces, and that no exported name is an original name
2. **items affect delay, not shot power**: a test asserts that a mobile carrying any of the twelve items gets the item's delay value added to its accumulated delay (via `shared/delay.js`), and that the *power* the mobile can fire with — the `P` value from `shared/ballistics.js` — is bit-identical with and without every item
3. the item delay values are the table's: a test asserts each item's delay equals `tables/items.json` exactly, including the 600 for Volley, the 0 for Toll, the 280 for Cipher and the 300 for Surge
4. the original's own text is respected where it disagrees with the usual retelling: a test asserts Surge grants +25 % of max energy and +5 % healing, Empower grants +33 % cannonball power for the turn, Toll spends 8 % energy for +33 % damage, and Undertow grants +25 % damage to buried enemies
5. Cipher is a no-op and says so: a test asserts using Cipher changes nothing in the state it is given, that the module exports a flag marking it as having no known effect, and that the module's source carries a TODO that names `unknowns.md`
6. the effects are structured, not hard-coded into the turn loop: a test asserts every item except Cipher exposes a declared effect kind, and that applying an item produces a state change described by that kind

## Verify

```bash
./scripts/gate.sh
node --test tests/items.test.mjs
```

## Notes

**spec.md §2** carries the two rows that matter most here: `itemTerm` comes from the carried item's delay value, and **items affect delay, not shot power** — both `fact`, from the decompilation. **spec.md §7** carries the item facts: 100 fixed item slots of which 12 are populated, each item has a delay value, an icon id and an effect, the item list is per character type, and the original's own text reads **25 %** for Energy Up 2 and **33 %** for Power Up. The per-item rows are in `tables/items.json`.

**unknowns.md U3** (the exact `itemTerm` arithmetic) and **U5** (whether an item's quantity modulates its own delay) are OPEN. So `itemTerm` is a *delay value from the table*, exactly as spec.md §2 says, and the `quantity − 3 × attribute` folding the decompilation flags as not fully understood is **not** implemented — it would be an invention dressed as a fact. The seam is left open: the item term enters the delay as a number the caller supplies, so U3's expression drops in without touching this module.

**The item list is per character type** (spec.md §7) — a `fact` from the data file. That means the item set the module exports is a *catalogue*, and which items a given mobile may carry is a separate lookup. Criterion 1 asserts the catalogue; the per-mobile restriction is the data's, not this module's invention.

**Cipher.** Item 11's original name is the literal string `1` and no effect text was recovered from this asset set. The honest implementation is a no-op with a TODO citing unknowns.md, not a guess at what it might do. Criterion 5 asserts both the behaviour and the citation — a TODO that names nothing is not a TODO.

**Assumption, written down.** Item effects are expressed as declared *effect kinds* (`delayTerm`, `powerForTurn`, `heal`, `damageBonus`, `windReverse`, `teleport`, `shotTwice`, `lightningOnLand`, `buriedBonus`) with their numbers in the item's data, so B15's damage module and B20's turn loop consume them by kind rather than by item name. Effect kinds are ours — the original's item vocabulary was not recovered — and are labelled as such in the module header.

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
