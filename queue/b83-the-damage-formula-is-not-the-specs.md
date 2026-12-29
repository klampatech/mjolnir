# B83 — the damage formula is not the spec's

**Lane:** logic · **Tier:** 2 · **Depends on:** B51, B46
**Scorecard:** `queue/scorecards/b83-the-damage-formula-is-not-the-specs-scorecard.md`
**Filed by:** Evo, 2026-12-29, from the playtest harness's measured findings.

## The gap

**Our damage formula is not the one we wrote down.**

The spec's §10 row 3 is a MEASURED row (from the original's own data), and
it does not say what we implemented:

| | ours | the spec's measured row |
|---|---|---|
| blast radius | 120 | **25** |
| blast components | 85 | **20** |
| the damage expression | a flat `35` | **`20 / max(1, projectile + 0xfe5)`** |

The conformance matrix found this and the browser harness found its
consequence: the damage a shell does does not follow the rule we have
written down as fact. Every number the game shows about a hit — the HP
that falls, the shield that absorbs, the armour that reduces — comes out of
a formula the spec does not support.

The spec's row is `measured`, so this is not a case of two reasonable
readings: ours contradicts our own traced fact.

## What must be true

1. the damage formula is the spec's measured expression, with its blast radius and component counts
2. the direct-hit damage for every mobile against every shot type is computed by that formula and is covered by a table-driven test
3. the armour, the shield absorption and the shield regeneration follow the spec's rows
4. the spec's row is updated if — and only if — a measurement of the original contradicts it, and the update cites the measurement
5. the conformance matrix's §10 damage cells report zero violations
6. the gate is green

## Out of scope

what the player SEES — that is B81.
