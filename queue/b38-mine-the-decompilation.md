# B38 — mine the decompilation; the client rules are already in it

**Lane:** logic · **Tier:** 1 · **Depends on:** B03
**Scorecard:** `queue/scorecards/b38-mine-the-decompilation-scorecard.md`

## Goal

Kyle: *"Is that not something we can get from decomping an original
binary?"*

**Yes. That is exactly what the decompilation is, and it is 2 357
functions — one original function per file, MSVC 7.1's C mode, vtables by
offset.** It is not "our reading of the original": it is the original
binary's own machine code, read back. Under GOAL.md's own ladder, a rule
traced to the original's artefacts is a **fact**.

Five unknowns (U1, U2, U3, U5, U6) are open, and they are open for a
reason that has nothing to do with the original's availability:

> **Why not closed:** the evidence rule requires a value, the artefact and
> an agreeing second source or observation, and only one static artefact
> is in hand.

That second-source requirement was our own add-on, stricter than GOAL.md.
It is now corrected (`unknowns.md`, the evidence rule section): **a second
source is a cross-check, not a precondition.** So these unknowns are not
open — they are **mined**.

## The functions that carry the answers

| Unknown | Question | Where it lives |
|---|---|---|
| **U1** | the damage constants, the fall/drown rule, the death condition | `ApplyBlastDamage.c`, `ApplyImpactToMobile.c`, `ApplyImpactToBattleEntities.c`, `ApplyCraterExcavation.c` |
| **U3** | the exact `itemTerm` arithmetic | `BuildItemLoadout.c`, `GetItemQuantityByIcon.c`, `FindItemRecordByIcon.c` |
| **U5** | does an item's quantity modulate its own delay | `ComputeTurnDelay.c`, `CommitTurnDelay.c`, `GetItemQuantityByIcon.c` |
| **U6** | the turn countdown length and the timeout-pass cost | `AdvanceTurnQueue.c`, `BeginNewTurn.c`, `ComputeTurnDelay.c` |
| **U2** | sudden death, gold, item-lock events | **the server's**, not the client's — see below |

**U5 is the clearest case.** The question is whether an item's quantity
modulates the delay it contributes, and the answer is in
`ComputeTurnDelay.c` and `GetItemQuantityByIcon.c`, in the original's own
arithmetic. It was never mined; it was waiting for a second opinion that
the evidence rule demanded.

**U2 is the one that is honestly different.** Sudden death, gold and
item-lock events are the **server's** decisions. The client decompilation
shows only what the client does with them. Our only source there is the
third-party **server emulator**, which is a **reimplementation** — so by
our own ladder its values are **adaptations**, not facts, and must be
labelled that way. The bead must either (a) locate an original server
binary to decompile, which would make them facts, or (b) state plainly
that the emulator is the source and label the rows accordingly. **It must
not quietly call an emulator's behaviour a fact.**

## Files (the ownership boundary)

- `docs/thors-hammer-1to1/spec.md` (the rows, their `Prov` and `Verdict`)
- `docs/thors-hammer-1to1/unknowns.md` (the U-rows and their evidence)
- `tools/oracle/captures/` (the captures)

## Acceptance criteria — every one must PASS

1. U5 is answered: the test asserts the delay arithmetic, quoted from the
   decompilation, and states plainly **whether** an item's quantity
   modulates its own delay
2. U3 is answered: the `itemTerm` arithmetic is quoted from the
   decompilation with the exact expression and its file
3. U6 is answered: the turn window's exact semantics are stated — the
   `400` constant read against the client's tick rate, and the
   timeout-pass cost quoted
4. U1's client half is answered: the damage constants, the fall/drown
   rule and the death condition are quoted from the decompilation
5. U2 is answered **honestly**: either an original server binary is
   located and decompiled — in which case the values are facts, with the
   binary's hash recorded — or the rows are labelled **adaptation** with
   the emulator named as the source, and the spec says so in those words
6. every value is **single-source labelled**: the evidence column names
   the artefact it came from (the decompiled file, the data file, the
   capture), and says whether a second source agrees. A second source is
   welcome and recorded; it is not required, and its absence is not a
   reason to call the row open
7. the rows are marked `measured` in `spec.md` with the route named, and
   the spec checker passes — every row keeps a valid `Prov` and `Verdict`
8. every number written into a table or doc is traceable to a capture file
   in the same commit, and every referenced capture file exists on disk
9. the gate is green

**Gate:** `./scripts/gate.sh` — and any new test file must be part of the
suite the gate runs.
