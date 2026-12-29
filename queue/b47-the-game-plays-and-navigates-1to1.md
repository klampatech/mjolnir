# B47 — the game plays and navigates 1:1 with the original

**Lane:** art · **Tier:** 2 · **Depends on:** B40, B43
**Scorecard:** `queue/scorecards/b47-the-game-plays-and-navigates-1to1-scorecard.md`

## Goal

Kyle, setting the bar: *"for definition of done i'm expecting the game
to play and navigate basically 1:1 to gunbound, but have our art style."*

**Navigation** means the path a player takes through the game, and the
things they can do while they are in it. The original's path:

    title  ->  lobby (the room list, the chat, the account panel)
           ->  a room (the setup: the map, the mode, the players)
           ->  the battle (aim, fire, the items, the chat, the pause)
           ->  the results (the score, the winner, the gold)
           ->  back to the lobby

Ours today: `title -> loading -> readyRoom -> battle`, with a results
screen that exists but is not in the path, and a `roomList` screen that
exists but is not reachable. The screens are B40's ✓; the WIRING is this
bead.

## Acceptance criteria — every one must PASS

1. **the flow is the original's flow**: a test walks the screen graph and
   asserts the reachable path is title -> lobby -> room -> battle ->
   results -> lobby, and that the lobby is reachable from the title
   screen and the results screen
2. **the lobby is a real lobby**: it lists the rooms (our 11 maps as the
   room subjects), shows the player count, and a player can join and
   leave. The layout follows the original's (a room list panel, a player
   list, the chat) — the artwork is ours
3. **the room screen is the original's room**: the map, the mode, the
   players and their teams, the tank choice, the item lock, the ready
   state — the seven features B27 already owns, arranged the way the
   original arranges them
4. **the battle screen is the original's battle**: the HUD's layout is
   B45's; this criterion is that EVERY piece of information the original
   shows during a turn is reachable in ours (the wind, the delay, the HP,
   the turn order, the items, the shot type, the chat) — a test asserts
   the battle screen renders a row for each
5. **the results screen is real**: the score, the winner, the gold, and a
   way back to the lobby — and it reads the SERVER's payload
6. **the controls are the original's controls**: the aim is by pointer
   (angle arc and power bar), the chat takes focus and Enter sends, the
   overlays open and close with Escape, and the pause overlay pauses. A
   test drives each with real key and mouse events
7. **a person can finish a match**: the Playwright probe plays a whole
   match — join, ready, aim, fire, both sides fire — and reaches the
   results screen, with zero console errors
8. **the gate is green**

## Files (the ownership boundary)

- `client/app.js` — the screen registry and the flow (B40's)
- `client/ui/roomList.js`, `client/ui/readyRoom.js`, `client/ui/battle.js`,
  `client/ui/results.js`, `client/ui/chat.js`, `client/ui/pause.js`
- `client/boot.js` — only the wiring, not the screens

## Out of scope

- The rules and the physics (other beads). This bead is the PATH.
- The out-of-game menus' polish: functional only (Kyle does those later).

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app[bot]@users.noreply.github.com>
