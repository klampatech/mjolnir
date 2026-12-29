# B85 — the super shot has no lock

**Lane:** logic · **Tier:** 2 · **Depends on:** B43, B11
**Scorecard:** `queue/scorecards/b85-the-super-shot-has-no-lock-scorecard.md`
**Filed by:** Evo, 2026-12-29, from the playtest harness's measured findings.

## The gap

**The super shot costs 800 and does nothing special.**

The spec's §6 row 3 says the super shot **locks the shooter out for their
next 4 own turns** — you give up four turns of shooting for one enormous
shot. That is the whole trade, and it is why SS is a decision and not just
a bigger number.

There is no lock state and no release rule anywhere in `shared/` — the
conformance matrix found this. Our SS is S1 with a bigger bill.

(B80 is the other half: the HUD's `SS` button is inert, so SS is currently
unreachable from the UI in any case.)

## What must be true

1. firing an SS locks the shooter out of firing for their next 4 OWN turns — the lock counts the shooter's own turns, not the round
2. the lock is visible to the shooter and to the other player
3. the lock releases after the fourth own turn and the shooter can fire normally again
4. the lock does not stop the player being hit, moving, or using an item
5. the SS shot itself does what the spec says it does (its damage, its cost, its projectile)
6. a test fires an SS and asserts the lock is set, counts down over four own turns, and releases
7. the conformance matrix's §6 cells report zero violations
8. the gate is green

## Out of scope

the HUD's SS BUTTON — that is B80; this is what the shot does.
