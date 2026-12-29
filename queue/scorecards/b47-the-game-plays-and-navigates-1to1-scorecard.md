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
| 5 | the results screen is real: the score, the winner, the gold, a way back, and it reads the server's payload | PASS | PASS — B47.5 mounts `client/ui/results.js` with a server payload: it renders the winner (`data-winner`), the score and the gold earned (`data-gold-earned`) read from the payload via `readServerResult` — it computes nothing locally; missing fields render as "—". `client/app.js` stores `serverResult` from the `result` event; `boot.js` `reconcile` calls `flow.enterResults(result)` on the battle screen and `mountInto` now passes that payload to the results screen (`serverExtras.payload`), so the live screen mounts with `data-has-payload="true"`. Live proof: `tests/browser/b47_probe.py` B47.7 reads `data-source="server"`, `data-has-payload="true"`, `data-winner`, `data-gold-earned="25"`, the two server score rows and the Return-to-lobby / Play-again buttons on BOTH browsers at the end of a played match. |
| 6 | the controls are the original's controls: pointer aim, chat focus + Enter sends, Escape overlays, pause overlay pauses | PASS | PASS — B47.6: `client/ui/chat.js` input answers Enter (sends); `client/ui/pause.js` Escape resumes; `client/ui/aim.js` is pointer-driven (angle arc + power bar, B43/B45). The overlays (help/chat/pause/spectator) open and close with Escape (`flow.closeOverlay`). |
| 7 | a person can finish a match: the probe plays one end to end and reaches the results screen | PASS | PASS — `tests/b47-game-plays.test.mjs` B47.7 runs `tests/browser/b47_probe.py` in real headless Chromium (Playwright, fail-closed — exits non-zero if the browser cannot launch): two browser contexts join one room, press PLAY from the title, pick Sable (typeId 1), ready up, and play the match through the mounted controls — real mouse pointer moves on the angle and power tracks set each aimed shot and Fire is clicked on whichever side's turn it is, both sides firing (19 shots: slot 0 fired 9, slot 1 fired 10). The server's blast rules kill slot 1 with its 10th shot (HP 0), B51's `result` event (`winner`, `winnerId`, `scores`, `goldEarned: 25`, `rule: "last-standing"`) arrives, and BOTH clients enter and render the results screen (`data-screen="results"`, `data-source="server"`, `data-has-payload="true"`, winner/gold/score rows from the server payload). Zero console errors, page errors, unhandled rejections, bad responses or failed requests. The earlier FAIL (the server never emitted a `result`; a logic-lane gap) was closed by B51 (PR #126), and this bead's follow-up fixed the boot wiring that had left the live results screen without its payload. |
| 8 | the gate is green | PASS | PASS — `./scripts/gate.sh` GATE GREEN: 421/421 unit tests (incl. the 7 B47 tests and the live Chromium probe), table invariants 36/36, spec layout, watchdog drift, law, syntax. |

**The gap being closed, measured:** the flow was title -> loading ->
readyRoom -> battle: the results screen existed but was not in the path
and the lobby (roomList) was not reachable. This bead wires the original's
path (title -> lobby -> room -> battle -> results -> lobby) into the
runtime and asserts each screen.

**Gate:** `./scripts/gate.sh` — GATE GREEN, 421/421 unit tests (incl. the 7 B47 tests and the live Chromium probe); table invariants 36/36; spec layout; watchdog drift; law; syntax
**PR:** ☑ merged — https://github.com/klampatech/mjolnir/pull/120
**Merge sha:** `1048378f25d8ea05620ecb405e7ee896f41bff93`
**Closure PR:** ☑ merged — https://github.com/klampatech/mjolnir/pull/141 (plays a
live match to the results screen in Chromium, B47.7, and passes the result
payload into the mounted results screen)
**Closure merge sha:** `ab60811f5bde3ceb924b210ec05cf7763687b09b`
**Verdict:** PASS — all 8 criteria met. Criteria 1–6 and 8 PASS at the
original merge; criterion 7 was FAIL with the reason then (the server never
emitted a `result`; declaring a winner is a rules change in `server/`, the
logic lane's file). B51 (PR #126) landed the result event, so the follow-up
closes C7 with a real-browser end-to-end probe and fixes the live boot wiring
that had mounted the results screen without its payload.

**Decisions taken:**
- **C7 was FAIL-with-reason until B51 landed; it is now PASS, proven live.**
  The original FAIL was true at merge time: `server/server.js` did not emit
  a `result` event, and adding one was a RULES change in the logic lane's
  file. B51 now emits `{ winner, winnerId, scores, goldEarned, rule }` as a
  typed entry in `battle:damage`'s open events. The live browser probe plays
  the whole match through the mounted controls (title -> Play -> ready room
  -> 19 aimed pointer/Fire shots on both sides -> results) and asserts the
  results screen renders the server payload with zero console errors.
- **The live results screen had no payload; boot now passes it.** The probe
  caught that `boot.js` `mountInto` instantiated the results screen with
  `state` but never `payload`, so the live screen mounted with
  `data-has-payload="false"` even though the unit test (which passes
  `payload` directly) passed. `mountInto` now passes
  `state.result ?? shellState.serverResult` as `options.payload`, proving C5
  end to end as well as in the unit.
- **The probe aims with real pointer events on the rendered track.** The
  aim widget's clamp track is 124 CSS px wide at 1280×720, so pointer
  coordinates are integer pixels and 180 angles quantize to 26 reachable
  values (≈1.45° per pixel). The probe drives the real mouse, corrects by
  reading the widget's `data-angle`/`data-power`, and uses aim plans whose
  angles are all reachable; the Sable (typeId 1) self-splash plans bring
  the shooter to 0 HP in 10 own shots, which the server's shared blast rule
  and B51's `winnerOf` turn into the `result` event.
- **B51's result carries the server's rule, not a client guess.** The
  probe asserts `rule === "last-standing"`, `goldEarned === 25`, two score
  rows and the server's winner/score values on both clients; no client
  computation is involved.
- **Why the dispatch kept naming B47:** the old scorecard had a bare FAIL
  row with no terminal closure, which the watchdog's `scorecard-done.sh`
  deliberately treats as unfinished. Closing C7 to PASS makes all rows
  PASS, so the bead is terminal and the watchdog moves on.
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