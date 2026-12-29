# B78 — the definition of done is the playtest

**Lane:** infra · **Tier:** 2 · **Depends on:** B50, B68, B70, B71, B72, B73, B74, B75, B76, B77
**Scorecard:** `queue/scorecards/b78-the-definition-of-done-is-the-playtest-scorecard.md`
**Filed by:** Evo, after playing the live game on 2026-12-29 and measuring it.

## The gap

**The bar fired on a false claim.**

On 2026-12-29 the bar watcher reported *"Mjölnir meets the bar"* and pointed
Kyle at the live URL. The URL was serving a **21:30 snapshot from the night
before** — 117 commits behind, without the new UI design. Kyle went to look
and the game was visibly the old one. That part is fixed (the host now
publishes from `main` on a timer, and a drift alarm watches it).

The other part is worse. The bar was *"B45, B46, B47, B49 and B50 are all
closed"* — five scorecards. Those scorecards were ticked, and the ticks were
not the claim they were taken for. The game could not be played: the
battlefield was a flat line, the turn hung on timeout, there was no
movement, no weather, no teams, and the player list showed the wrong
numbers. **A scorecard can be ticked. The game cannot be called done by
ticking one.**

The new bar is the playtest, not the scorecard.

## What must be true

1. the bar is met only when the SIMULATION conformance matrix (`docs/playtest/conformance-matrix.md`) reports **zero VIOLATION cells**
2. the bar is met only when the BROWSER playtest matrix (`docs/playtest/playtest-matrix.md`) reports **zero FALSE propositions**
3. the bar is met only when every gameplay verb exists and works end to end: aim, power, fire, all three shot types, movement, item use, the turn timeout, the team choice and the weather
4. the notification carries the **deployed build's SHA** and the URL, and the SHA is PROVEN current by the drift alarm's own check — a stale host must not be able to trigger the notification
5. the notification is delivered exactly once, on the transition (the bar watcher already fires on the transition; it must keep doing so)
6. the notification says plainly what was played and by what, so the claim can be checked
7. the bar watcher refuses to fire if the playtest reports are missing, stale or not regenerated against the deployed sha
8. the gate is green

## Out of scope

fixing the gameplay — that is the other beads.
