# B49 — online multiplayer: two clients, one authoritative server, one room

**Lane:** logic · **Tier:** 2 · **Depends on:** B19, B44
**Scorecard:** `queue/scorecards/b49-online-multiplayer-scorecard.md`

## Goal

Kyle, adding to the bar: *"It also includes online multiplayer with the
authoritative server and rooms (match making can come later)."*

So the definition of done now includes **two real players in one room on
one server, taking turns, against a server that decides everything.**
Matchmaking (the lobby's "quick match" button, the ranking, the pairing)
is explicitly OUT of scope — a player picks a room and joins it.

The plumbing exists (the room holds up to eight players, the turn queue
is server-owned). What is unproven is the part that matters: that two
independent browsers see each other, take turns, and that the SHOT is the
server's.

## What must be true

1. **Two clients, one room.** Two independent browser contexts join the
   same room and see each other in the roster.
2. **The turn alternates.** With two players, each takes a turn in turn
   — the turn order is the server's, not the client's.
3. **Each player sees the other's shot.** A shot by player A is
   resolved by the server and appears in BOTH browsers: the projectile,
   the terrain crater, the damage, the turn advancing.
4. **The server decides.** A client that sends a forged shot — a wrong
   angle, a wrong power, a shot on someone else's turn — is rejected or
   ignored by the server. The server's state is what both clients render.
5. **A player can leave and the other keeps playing.** One browser
   closes; the other is still in a valid match, the turn queue is
   repaired, and the departed player's slot is released (the leave path
   exists; the queue repair does not).
6. **A reload is survivable.** A client reloads mid-match and comes back
   into the same room, in the same match, with its turn state intact.

## Acceptance criteria — every one must PASS

1. **two clients share a room**: a Playwright test opens two independent
   browser contexts, joins one room, and asserts each roster shows both
   players
2. **the turn alternates**: the test plays both sides and asserts the
   turn order alternates and each turn belongs to the right player
3. **the shot is shared**: after player A fires, player B's browser shows
   the crater, the damage and the advanced turn — asserted in BOTH
   browsers, from the SERVER's message
4. **a forged shot is refused**: a test sends a shot with an out-of-range
   angle and an out-of-turn one, and asserts the server refuses both and
   the state does not change
5. **the client's authority is proven**: the test wraps the client's
   `sendIntent` and asserts that before the server's event commits, the
   craters, the damage, the turn and the HP are unchanged — the client
   predicts nothing
6. **a departure is survivable**: one browser closes mid-match; the other
   keeps a valid match and the queue is repaired
7. **a reload is survivable**: a client reloads mid-match and comes back
   into the same match with its turn state intact
8. **the whole thing is asserted in a real browser**, with zero console
   errors, and the gate is green

## Files (the ownership boundary)

- `server/server.js`, `server/room.js` — the room, the turn queue, the
  authority
- `shared/protocol.js`, `shared/turn.js` — the messages and the rules
- `tests/` — the assertions
- `client/net.js` — only if the client is mishandling a server message

## Out of scope

- **Matchmaking**: the quick-match button, the ranking, the pairing, the
  skill match. A player picks a room and joins it. (Kyle: "match making
  can come later.")
- The art and the HUD (B45, B46).
- The rules themselves — this bead wires the EXISTING rules to two
  players.

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app[bot]@users.noreply.github.com>
