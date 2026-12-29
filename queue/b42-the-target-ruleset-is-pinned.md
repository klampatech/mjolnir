# B42 — the target ruleset is pinned, and it is declared once

**Lane:** logic · **Tier:** 1 · **Depends on:** B03
**Scorecard:** `queue/scorecards/b42-the-target-ruleset-is-pinned-scorecard.md`

## Goal

Kyle: *"Go with whichever ruleset is most true to the one everyone
loved. You recommend."*

**Decision, recorded in `spec.md`:** the Softnyx Korean *Thor's Hammer*
era of roughly 2003–2004 — the classic *겜분노* ruleset, the one the
community's own guides of that era describe and the one everybody
remembers. Not the later World Champion balance, and not the Western
reskins. "Later" is not "more authentic"; the later balance is a
different game.

It is not a preference, though. **It is the client we already have.**
Every number comes from one artefact set — the decompiled `GunBound.gme`
(`4af6283d…`) and the data files beside it — and our decoded roster of
sixteen is character-for-character the roster the community's 2004 guide
lists. So the target is *determined*, and this bead makes it **enforceable**
rather than a paragraph in a document.

## Files (the ownership boundary)

- `docs/thors-hammer-1to1/target-ruleset.json` (the declaration)
- `docs/thors-hammer-1to1/spec.md` (the decision and the rows)
- `tests/` (the assertions)

## Acceptance criteria — every one must PASS

1. **the roster matches the era exactly**: a test asserts our decoded
   sixteen equals the sixteen the 2004 community guide lists, name for
   name — the guide is cited as the **era witness**, never as a source of
   numbers
2. **the item set is checked the same way** against the era's items
3. **the target is declared ONCE and read from there**: a machine-readable
   `target-ruleset.json` carries the target's name, the era's window, the
   roster and the client's SHA-256; the spec, the tables and the tests all
   read it, so there is no second place for them to disagree
4. **the decision is on the record** in `spec.md` with its provenance and
   its date, and the spec checker passes — every row keeps a valid `Prov`
   and `Verdict`
5. **a later version's number is labelled as the later version's**: a test
   asserts that no row carries a number whose `Prov` names a later client
   without saying which version it is — the later balance is recorded as
   the later balance, never silently adopted
6. the gate is green

**Gate:** `./scripts/gate.sh` — and any new test file must be part of the
suite the gate runs.
