# B86 — the stage hazards are in the table and not in the game

**Lane:** logic · **Tier:** 2 · **Depends on:** B48
**Scorecard:** `queue/scorecards/b86-the-stage-hazards-are-in-the-table-and-not-in-the-game-scorecard.md`
**Filed by:** Evo, 2026-12-29, from the playtest harness's measured findings.

## The gap

**The stage hazards and toggles exist on paper only.**

The conformance matrix's §8.2 rows 1 and 3: the three stage hazard types
and the eight stage toggles live in the transcribed table, and **no
simulation module exposes them**. They are rows in a JSON file that nothing
reads.

A stage is the pre-match screen in the original — the terrain, the hazards
and the toggles you set before the round starts (hills, the sea, the
wind rule, the night rule). Ours has a ready room with a tank picker and
a chat box, and none of the stage's actual decisions.

## What must be true

1. the three stage hazard types and the eight stage toggles are exposed by a simulation module and can be read by the server and the client
2. the toggles that change play (the ones the spec ties to a rule) actually change play, and a test asserts the change
3. the stage is shown before the match starts and the chosen stage reaches the server
4. the client's stage screen shows the hazards and the toggles it can change
5. the conformance matrix's §8.2 cells report zero violations
6. the gate is green

## Out of scope

the stage's ART — the screen's look is the art lane's; the rules are ours.
