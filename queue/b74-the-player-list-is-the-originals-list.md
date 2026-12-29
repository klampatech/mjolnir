# B74 — the player list is the original's list

**Lane:** art · **Tier:** 2 · **Depends on:** B45, B57
**Scorecard:** `queue/scorecards/b74-the-player-list-is-the-originals-list-scorecard.md`
**Filed by:** Evo, after playing the live game on 2026-12-29 and measuring it.

## The gap

The roster is a run-on line of text, and it shows the wrong numbers.

Measured on 2026-12-29 in the live battle frame, the roster rendered:

    Player · cinder · Sable · HP 730 · Delay 500 · now
    Player · cinder · Antipode · HP 1100 · Delay 520

Two problems.

**The numbers are wrong.** The spec's row is *"Player list: absolute delay
for you, relative for everyone else"* — the original renders **your own**
delay as an absolute number and **everyone else's** as a signed relative
value (the renderer's `"%5d"` vs `"%+5d"` split), so a player can see at a
glance whether they are ahead or behind in the turn order. Ours shows
`500` and `520` — two absolute numbers — so the second row tells you
nothing about how you are doing. The delay is also shown as a raw number
where the original shows delay CELLS.

**The layout is not a list.** It is one text string per player with
interpuncts. The original's player list is a row: portrait, name, team
plate, HP bar, and the delay cells — and it is the thing a player reads
every single turn to know where they stand.

## What must be true

1. your own delay is shown as an ABSOLUTE number and every other player's as a SIGNED RELATIVE value, exactly as the spec's row states
2. the relative value is signed and coloured so that 'you are ahead' and 'you are behind' read at a glance
3. each player is a ROW, not a run-on string: portrait, name, team plate, HP bar and the delay cells
4. the row for the player whose turn it is is marked as acting
5. the delay is shown in the original's delay-cell form, with the number alongside it
6. the roster is legible at 1280x720 with two players and with eight
7. a test asserts the rendered text of the roster for a two-player match — your own delay absolute, the other player's relative
8. the gate is green

## Out of scope

the delay ARITHMETIC — that is right; only how it is displayed is wrong.
