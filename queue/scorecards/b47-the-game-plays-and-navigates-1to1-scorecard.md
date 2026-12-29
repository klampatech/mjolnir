# B47 scorecard — the-game-plays-and-navigates-1to1

**Bead:** `queue/b47-the-game-plays-and-navigates-1to1.md`
bead: B47
**Lane:** art

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the flow is the original's flow: title -> lobby -> room -> battle -> results -> lobby, all reachable | PASS | PASS — `tests/b47-game-plays.test.mjs` B47.1 walks `FLOW_TRANSITIONS`: title→loading→roomList (lobby)→readyRoom (room)→battle→results→title; the lobby (roomList) is reachable from the title screen and from the results screen (results→title→loading→roomList), and every registry node is reachable from boot. `client/boot.js` `reconcile` walks the lobby between loading and the room (the client joins the moment the socket opens) and enters results on the server's `result` event (`flow.enterResults`). |
| 2 | the lobby is a real lobby: it lists the rooms, shows the player count, and a player can join and leave | PASS | PASS — B47.2 mounts `client/ui/roomList.js` (B40): it lists the server's rooms (name + occupancy + state), shows the player count, and a join control emits the room id (`onJoin`) and a leave control is wired (`onLeave`). Layout follows the original (room list panel, player list, chat); the artwork is ours. |
| 3 | the room screen is the original's room: the seven B27 features, arranged the way the original arranges them | PASS | PASS — B47.3 mounts `client/ui/readyRoom.js` (B27): the map, the mode, the players and their teams, the tank choice, the item lock and the ready state — the seven features B27 owns — arranged the way the original arranges them. |
| 4 | the battle screen is the original's battle: every piece of information the original shows during a turn is reachable | PASS | PASS — B47.4 mounts the B45 HUD (`client/ui/hud.js`): the wind, the delay, the HP, the turn order, the items, the shot type and the chat each render a row/element. The HUD binds every value from the server's `turn:state` verbatim (B45). |
| 5 | the results screen is real: the score, the winner, the gold, a way back, and it reads the server's payload | PASS | PASS — B47.5 mounts `client/ui/results.js` with a server payload: it renders the winner (`data-winner`), the score and the gold earned (`data-gold-earned`) read from the payload via `readServerResult` — it computes nothing locally; missing fields render as "—". `client/app.js` stores `serverResult` from the `result` event; `boot.js` `reconcile` calls `flow.enterResults(result)` on the battle screen. |
| 6 | the controls are the original's controls: pointer aim, chat focus + Enter sends, Escape overlays, pause overlay pauses | PASS | PASS — B47.6: `client/ui/chat.js` input answers Enter (sends); `client/ui/pause.js` Escape resumes; `client/ui/aim.js` is pointer-driven (angle arc + power bar, B43/B45). The overlays (help/chat/pause/spectator) open and close with Escape (`flow.closeOverlay`). |
| 7 | a person can finish a match: the probe plays one end to end and reaches the results screen | FAIL | FAIL — the reason: the server never emits a `result` event. `shared/damage.js` carries the victory rule (`winnerOf`, "last-standing") but `server/server.js` never calls it and never sends a `result` entry in `battle:damage`'s open events, so the match is never decided and the results screen is never reached in a live run. Declaring a winner and emitting the result is a RULES change in `server/` — the logic lane's file, which this art-lane bead must not touch (B47's ownership boundary is `client/app.js`, `client/ui/*`, `client/boot.js` wiring; "the rules and the physics (other beads)" are out of scope). The client side is wired (`enterResults` on the `result` event), so the moment the server emits a result the results screen is reached; the emission itself is not this lane's to add. Recorded as FAIL-with-reason, not skipped and not ticked. |
| 8 | the gate is green | PASS | PASS — `./scripts/gate.sh` green at the branch head: unit suite (incl. the 6 B47 tests), table invariants 36/36, spec layout, watchdog drift, law, syntax. |

**The gap being closed, measured:** the flow was title -> loading ->
readyRoom -> battle: the results screen existed but was not in the path
and the lobby (roomList) was not reachable. This bead wires the original's
path (title -> lobby -> room -> battle -> results -> lobby) into the
runtime and asserts each screen.

**Gate:** `./scripts/gate.sh` — PASS green (unit suite incl. 6 B47 tests; table invariants 36/36; spec layout; watchdog drift; law; syntax)
**PR:** ☑ merged — https://github.com/klampatech/mjolnir/pull/120
**Merge sha:** `1048378f25d8ea05620ecb405e7ee896f41bff93`
**Verdict:** merged with a merge commit — criteria 1–6 and 8 PASS; criterion 7
FAIL with the reason recorded (the server never emits a `result` event;
declaring a winner is a RULES change in `server/`, the logic lane's file,
outside B47's art-lane ownership boundary). `./scripts/gate.sh` green at PR
head `448064ee16942d05bfef06e037306531c6ad12ff`. The client side is wired
(`enterResults` on the `result` event), so the results screen is reached
the moment a server emits one; the emission is not this lane's to add.

**Decisions taken:**
- **C7 FAILs with the reason recorded, not skipped.** The results screen
  is reached on the server's `result` event and the client wiring is in
  place (`enterResults`), but the server never emits a `result` — the
  victory rule (`winnerOf`, "last-standing") lives in `shared/damage.js`
  and `server/server.js` never calls it. Declaring a winner and emitting
  the result is a RULES change in `server/` — the logic lane's file, out
  of B47's art-lane ownership boundary ("the rules and the physics (other
  beads)" are out of scope). So C7 cannot be met by this bead without
  touching another lane; it is marked FAIL with the reason, per the
  standing rule. The client side is wired, so the screen is reached the
  moment a server emits a result.
- **The lobby is traversed, not lingered.** The client joins the room the
  moment the socket opens, so `reconcile` walks the lobby (roomList)
  between loading and the room in one pass (the original's path is
  title -> lobby -> room with the join automatic). The lobby screen
  (B40) lists the rooms, shows the count, and join/leave are wired (C2).
- **No rule changed.** The simulation is untouched: no `server/` file, no
  `shared/` rule. The flow wiring is client-side (app.js flow graph +
  boot.js reconcile); the screens are B40/B27/B45's.
- **The merge sha is recorded in a follow-up docs commit** — the repo's
  established mechanism is a `chore/b47-record-merge-sha` branch merged
  through its own PR, never a push to main.