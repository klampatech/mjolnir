# B137 — a real two-browser match proves the whole flow

**Lane:** infra · **Tier:** 2 · **Depends on:** B129
**Scorecard:** `queue/scorecards/b137-a-real-two-browser-match-proves-the-whole-flow-scorecard.md`
**Filed by:** Evo, 2026-12-31, from Kyle's playtest of the deployed build.

## What Kyle said

*"make sure you do a real 2 browser match to test the entire game flow"* — Kyle, on the deployed build, 2026-12-31.

## The gap

Every playtest so far has been a **single client** driving the game, or a
client that joined somebody else's match as a third party (that is how this bead
was validated: a browser opened the live host and found a match already running —
`Player Cinder` vs `Player Tide`, turn 297 — with **no second client of ours in
it**).

⇒ **Two clients, one room, one whole match, end to end, has never been run by the
loop.** That is why B129 (the client does not know which player it is) was not
caught: a single-client test cannot see it. ⇒ The repo's own lesson applies:
*"Play it yourself with real input before you believe a scorecard."*

## The criteria

1. a probe drives **two real browser clients** (two pages, two sessions) into **one room**, each picks a **different** mobile, both ready, and the match starts
2. the probe then plays the **whole flow**: both players take turns, a shot is aimed and fired by each, the power charges and releases, a turn **times out** on its own, an item is used, the weather and the moon panel are read, and the match reaches a result
3. each client asserts it is driving **its own** mobile only — the other client's controls are inert — which is B129's behaviour proved by behaviour
4. the probe reads the **server's** frames (the landing, the damage, the terrain) rather than only the pixels, and the two clients agree
5. the probe is **deterministic and repeatable**: it runs at least **three consecutive times** on the current build with no flake, and a failure names the step
6. the probe's output is committed as evidence — a report row the bar can read, not a log line
