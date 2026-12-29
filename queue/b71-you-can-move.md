# B71 — you can move

**Lane:** logic · **Tier:** 2 · **Depends on:** B43, B16
**Scorecard:** `queue/scorecards/b71-you-can-move-scorecard.md`
**Filed by:** Evo, after playing the live game on 2026-12-29 and measuring it.

## The gap

**There is no movement.** Not in the protocol, not on the server, not in
the client.

`grep -rn "stamina|walk" server/ shared/ client/ --include=*.js` returns
nothing but unrelated hits on the word "move" in prose. The protocol's client
intents are exactly: `room:join`, `room:tankSelect`, `room:team`,
`room:ready`, `room:itemLock`, `turn:shot`, `chat:message`. **There is no
`turn:move`.**

In the original, moving is half the game: a mobile walks left or right,
spending **stamina**, and — this is the point — **movement costs no delay**,
so walking is a free action you can take on your turn that changes your
position without changing your place in the turn order. It is how you reach
a better firing position, and it is why a player who is about to lose the
turn-order race still has something to do.

Our players can only aim and fire.

## What must be true

1. a player can move their mobile left and right during their own turn
2. movement costs **stamina**, not delay: the shooter's accumulated delay is unchanged by walking
3. the stamina cost and the per-mobile stamina budget come from the spec's tables; if the spec does not establish them, they are recorded as explicit adaptations
4. movement is a server-owned intent (`turn:move`): the client asks, the server decides, the client renders the server's answer
5. the client shows the stamina budget and the remaining stamina
6. the mobile cannot walk off the edge of the map or into solid ground
7. a test drives a real move through the server and asserts the position changed, the delay did not, and the stamina was charged
8. the gate is green

## Out of scope

the aim and the shot — those work.
