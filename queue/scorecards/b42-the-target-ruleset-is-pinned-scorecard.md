# B42 scorecard — the target ruleset is pinned

**Bead:** `queue/b42-the-target-ruleset-is-pinned.md`
bead: B42
**Lane:** logic · **Tier:** 1 · **Depends on:** B03
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | **the roster matches the era exactly**: a test asserts our decoded sixteen equals the sixteen the 2004 community guide lists, name for name — the guide is cited as the **era witness**, never as a source of numbers | ☐ | |
| 2 | **the item set is checked the same way** against the era's items | ☐ | |
| 3 | **the target is declared ONCE and read from there**: a machine-readable `target-ruleset.json` carries the target's name, the era's window, the roster and the client's SHA-256; the spec, the tables and the tests all read it, so there is no second place for them to disagree | ☐ | |
| 4 | **the decision is on the record** in `spec.md` with its provenance and its date, and the spec checker passes — every row keeps a valid `Prov` and `Verdict` | ☐ | |
| 5 | **a later version's number is labelled as the later version's**: a test asserts that no row carries a number whose `Prov` names a later client without saying which version it is — the later balance is recorded as the later balance, never silently adopted | ☐ | |
| 6 | the gate is green | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
