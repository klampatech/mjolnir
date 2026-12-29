# B73 — the room lets you pick a team

**Lane:** art · **Tier:** 2 · **Depends on:** B40, B55
**Scorecard:** `queue/scorecards/b73-the-room-lets-you-pick-a-team-scorecard.md`
**Filed by:** Evo, after playing the live game on 2026-12-29 and measuring it.

## The gap

**Both players end up on the same team, and there is no way to change it.**

Measured in a live two-player match on 2026-12-29: the ready room and then
the battle both reported `team: 'cinder'` for **both** players, and the
client exposed **no team control at all** — `[data-team]` and
`[data-feature*="team"]` both matched nothing in the ready room.

The server already handles `room:team` (`server/server.js` — `case
"room:team"`), and the spec's row says *"Teams are chosen in the room before
the match"*. So the wire is there and the button is not.

The ready room's own panel says "Team red vs team violet" as static text —
it names a choice it does not offer. And with both players on one team, the
turn order, the name plates and the results screen all read wrong.

## What must be true

1. the ready room offers a team control for each team the room supports, and the player's own team is shown as selected
2. choosing a team sends `room:team` and the SERVER decides — two players cannot end up on the same team by accident
3. the two players in a room are on DIFFERENT teams, and the ready room's 'Team X vs team Y' line reflects the real teams
4. the team is shown on the battle frame's name plate and on the results screen
5. a test drives two clients into a room, picks a team on one of them, and asserts the server put them on different teams
6. the gate is green

## Out of scope

the SERVER's team handling — it already exists and works.
