# B17 — the weather events

**Lane:** logic · **Tier:** 3 · **Depends on:** B16
**Scorecard:** `queue/scorecards/b17-the-weather-events-scorecard.md`

## Goal

The original's protocol names **seven** effects — Force, Tornado, Lightning, Wind, Thor, Moon, Eclipse — sent to the client as a **4-byte bitmask on login**, plus **four unnamed event slots** (bits 20–23). Our names are in `legal-stance.md` §4.4: **Beacon, Cyclone, Arc, Gale, Warden, Nightsong, Umbra**. "Warden" is deliberately not "Thor" — no Norse anything (PLAN.md §2, style bible §7).

One of these is a **fact**: the Moon heals **8 % of max HP**. The rest of the round machinery — a weather round is 2 total turns, the forecast shows 4 entries (the active one plus 3), weights are per map, a new type wipes the others — is `adaptation` from a third-party remake and must be labelled as such.

The bitmask is *the original's protocol*, but our wire protocol is ours (B19). What carries over is the **vocabulary and the bit positions**; the encoding is ours.

## Files (the ownership boundary)

- `shared/weather.js`
- `tests/weather.test.mjs`

**Plan amendment:** PLAN.md §2 lists `shared/weather.js` as "wind + weather events". B16 takes the wind into its own module (`shared/wind.js`, `tests/wind.test.mjs`); this bead keeps `shared/weather.js` for the events only, because one module has one owner. Update PLAN.md §2 in the same PR.

## Acceptance criteria — every one must PASS

1. all seven effects are present under our names, and the four extra slots stay unnamed: a test asserts the exported effect set contains exactly Beacon, Cyclone, Arc, Gale, Warden, Nightsong and Umbra, that each maps to the original's protocol bit position (13, 14, 15, 16, 17, 18, 19), that the four unnamed slots are present at bits 20–23 with no name attached, and that no original effect name appears anywhere in the export
2. the effect set is enabled by a bitmask: a test asserts a mask with a single bit set enables exactly that effect, that a mask with several bits set enables exactly those, and that a mask with no effect bits set enables none
3. Nightsong heals 8 % of max HP and that is a fact: a test asserts the heal applied is exactly 0.08 × the mobile's maximum HP (rounded down, as integers), that it never exceeds max HP, and that spec.md §8.3 carries the Moon row with the Verdict `fact`
4. a weather round is 2 total turns and the forecast shows 4 entries: a test asserts the exported round length is 2 turns, that after a new round begins the forecast holds exactly 4 entries with the active one first, and that the three after it are the forecast
5. weights are per map and a new type wipes the others: a test asserts that asking for the weights of map A returns that map's weights and that map B's differ, and that activating a new effect deactivates the previous one — exactly one effect is active at a time
6. the round machinery is labelled: a test asserts spec.md §8.4's rows for the round length, the forecast length, the per-map weights and the "a new type wipes the others" rule each carry the Verdict `adaptation`
7. the randomisation is seeded, not global: a test asserts the same seed produces the same effect choice on two runs, that `shared/weather.js` contains no `Math.random()` and no `Date.now()`, and that the PRNG is passed in

## Verify

```bash
./scripts/gate.sh
node --test tests/weather.test.mjs
```

## Notes

**spec.md §8.1** is the bead's vocabulary: the 4-byte bitmask on login, bits 1<<13 Force, 1<<14 Tornado, 1<<15 Lightning, 1<<16 Wind, 1<<17 Thor, 1<<18 Moon, 1<<19 Eclipse, and 1<<20–23 the four unnamed event slots. Those are `proto` — the server emulator's own `FunctionRestrict` class — and therefore `fact`.

**spec.md §8.4** is the round machinery, and every row of it is `adaptation`: a weather round is 2 total turns, the forecast shows 4 entries (active + 3), weather weights are per map, a new type wipes the others. Criterion 6 asserts those labels, because "the weather round is 2 turns" is a remake's rule wearing no label otherwise, and the original's server owns the turn-weather event set.

**unknowns.md U2** (sudden-death, gold, item-lock event rules) is OPEN and this bead is the reason it stays open. U2's missing piece is *what the four unnamed event slots do* — and the honest answer, per U2's own resolution clause, may be that the original's protocol leaves them unnamed, in which case they become `ours`. The bitmask positions are facts; the behaviours are not. This bead therefore enables four *unnamed* slots and nothing else: a slot that exists in the mask, has no name and no behaviour, is faithful; a slot we invented a behaviour for would be an invention.

**Item Lock is not weather.** spec.md §1 and §8.1 both correct the study on this: Item Lock is a room feature (a match-setup toggle), owned by B20. The weather bitmask must therefore have no item-lock bit, and a test that checks the seven named effects should notice if one appears.

**The Moon is the one fact in this area and it is a good one.** 8 % of max HP, `asm`, `fact`. Nightsong is a `fact` row in a section that is otherwise entirely `adaptation`, and it should stay labelled that way.

**The two corrections fall out of the protocol, not out of taste.** The original names Moon and Eclipse, which the remake's ten do not contain; and the remake replaced them with weakness, protection, ignorance and mirror. Where the artefacts disagree, the protocol wins — that is the source hierarchy in `tables/weather.json`, and the bead implements the protocol's set.

**Assumption, written down.** Our weather module keeps the original's *bit positions* (13–19, 20–23) so the vocabulary is traceable, but our wire encoding (B19) carries the mask as data, not as a raw 4-byte field. The set of seven and the four unnamed slots are facts; the encoding is ours.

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
