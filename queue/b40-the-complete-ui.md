# B40 — the complete UI: every screen from title to results

**Lane:** art · **Tier:** 3 · **Depends on:** B26, B27, B28
**Scorecard:** `queue/scorecards/b40-the-complete-ui-scorecard.md`

## Goal

Kyle: *"Can we also file a bead to build in the complete UI (in case we
didn't have that already)."*

**What already exists — do not rebuild it:**

| Bead | What it owns | Where |
|---|---|---|
| B05 | the UI kit — button, panel, value bar, tooltip, item slot, roster, accent budget | `art/src/ui/` |
| B26 | the HUD and the aim widget | `client/ui/hud.js`, `client/ui/aim.js` |
| B27 | the room and account screens — sign-in, cosmetics, stats, gold | `client/ui/room.js`, `client/ui/account.js` |
| B28 | the public host and the tailnet dev host | `server/` |

**What is missing — the rest of a game:** the title screen, the loading
screen, the results screen, the store, the chat panel, the settings, the
help overlay, and the overlays (server notices, pause/disconnect,
spectator). A player who cannot read the result of a match, or find the
controls, or leave a room cleanly, does not have a UI — they have a
half-build.

## Files (the ownership boundary)

- `client/ui/` (the screens)
- `client/app.js` (the screen registry and the flow)
- `art/src/ui/` (any new kit components)
- `docs/style-bible.md` (only if a screen forces a change to the rules)

## The screens

`title` · `loading` · `roomList` · `readyRoom` · `battle` · `results` ·
`store` · `settings` · `help` · plus the overlays `chat`, `notice`,
`pause`, `spectator`.

## Acceptance criteria — every one must PASS

1. **every screen exists and is reachable**: a test asserts the screen
   registry lists all of them and that each owns exactly one DOM id
   namespace — no two screens claim the same id
2. **the flow is a state machine with no dead ends**: a test walks the
   flow graph from boot to results and asserts every screen is reachable
   from boot, and every screen can be left
3. **boot lands on the title screen**, and the title screen offers the
   whole menu — play, settings, help, credits, exit — with the art
   direction's thesis in one frame (MANUAL: near-black silhouettes lit
   against a deep sky, the accent used once, nothing else saturated)
4. **the results screen is real**: the score, the winner, the gold and
   cash earned, and a way back — and it reads the **server's** payload,
   never a locally computed guess
5. **the chat panel** carries the three channels — room, whisper, guild —
   with an input and a history, and it is keyboard reachable end to end
6. **the settings** cover sound, video, controls and language; the
   language switch actually swaps the strings, and the settings persist
   across a reload
7. **the help overlay** lists the key bindings and is reachable from the
   title screen **and** from inside a battle without leaving the match
8. **the notices are a queue, not a slot**: a server notice that arrives
   while another is showing is not dropped, and the queue drains in order
9. **every screen obeys the kit's rules, and a test enforces it across
   all of them** — not just the kit's own components: the accent budget
   holds per screen, the colours resolve from `art/palette.json` and
   never from literals, and no screen invents its own id namespace
10. **the layout holds at 1280×720 and 1920×1080**: a test asserts every
    screen declares a minimum width and that the layout carries a
    breakpoint, and no screen scrolls horizontally at the smaller size
11. the gate is green

**Gate:** `./scripts/gate.sh` — and any new test file must be part of the
suite the gate runs.
