# B129 — the client knows which player it is, and the controls are live only on your turn

**Lane:** logic · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b129-the-client-knows-which-player-it-is-scorecard.md`
**Filed by:** Evo, 2026-12-31, from Kyle's playtest of the deployed build.

## What Kyle said

*"It felt like i was trying to control both players? it was confusing. I did see both players in 2 tabs and was able to pick different characters etc.."*

## The gap

The **server** knows who is who — `server/room.js` carries `pendingShot = { playerId, delay }`
and `room.player(playerId)`. The **client does not**. There is no `me`, no `self`,
no `isMyTurn` anywhere in `client/net.js`, `client/app.js` or `client/ui/room.js`.

⇒ **The aim widget and the Fire button have no turn-ownership gate.**
`client/ui/aim.js` always emits a `turn:shot` intent (`createMessage("turn:shot", …)`)
and there is no `disabled` state on the widget or on the Fire button. So in a
two-tab match, tab A's live controls aim **whichever mobile the server says is on
turn** — quite possibly the *other* player's. That is the "trying to control both
players" feeling: the controls are always live, and they are never labelled with
whose mobile they are about.

⇒ **The turn order roster shows both players with no "you" marker**, so nothing in
the HUD ever says which of the two you are driving.

## The criteria

1. the server tells each client its own player id, and the client knows it without guessing (the id comes from the room/join state, never from a slot index)
2. the aim widget and the Fire button are **disabled or plainly marked as not yours** whenever the current turn is another player's, and they are live on your turn
3. the turn-order roster marks the local player — a visible "you" affordance — so the HUD never leaves it ambiguous
4. a real two-browser session proves it: with two clients in one match, a client whose turn it is NOT cannot move its aim or fire, and the other client's controls are live
5. the whole flow is proved end to end by B137's two-browser match, not by a single-client simulation
