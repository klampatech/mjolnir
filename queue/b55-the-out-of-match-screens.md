# B55 — the out-of-match screens: log in, servers, lobby, ready room

**Lane:** art · **Tier:** 2 · **Depends on:** B54, B27, B40, B47
**Scorecard:** `queue/scorecards/b55-the-out-of-match-screens-scorecard.md`

## Goal

The first half of Kyle's new design, applied to the screens a player sees
before and around a match: **log in, server select, the lobby, and the ready
room.**

The design of record is `docs/design/2026-12-29-ui-mockups.md`; the exact
markup — every colour, `clip-path`, gradient, font, size and pixel position —
is in `docs/design/mockups/`. **That markup is the design. Translate it; do
not re-imagine it.**

## What already exists — do not rebuild it

| Bead | What it owns | Where |
|---|---|---|
| B05 | the UI kit — the components B54 restyles | `art/src/ui/` |
| B26 | the HUD and the aim widget | `client/ui/hud.js`, `client/ui/aim.js` |
| B27 | the room and account screens — sign-in, cosmetics, stats, gold, and the room screen's **seven features** | `client/ui/room.js`, `client/ui/account.js` |
| B40 | the screen registry, the flow state machine, the 13 screens | `client/app.js` |
| B47 | the flow's wiring: title → lobby → room → battle → results → lobby | `client/app.js`, `client/ui/*`, `client/boot.js` |

## The four screens

### 1. Log in — the title screen, restyled

The design's first screen: the **Mjölnir wordmark** (Rowdies 700 at 110 px)
over a panel holding `Player ID` and `Password` (sand-filled inputs), a
**commit** `Log in` and a **primary** `Create account`, with two mobile
silhouettes flanking the panel.

It is the **title screen** (`title`) — the wordmark belongs on the first
screen a player sees — **and it keeps the title screen's menu**: `Play`,
`Store`, `Settings`, `Help`, `Credits`, `Exit`. The mockup does not draw the
menu, so **where it sits is this bead's one design decision** — it goes in
the design's language (the cut-paper panel, the three button kinds), and the
scorecard records where you put it and why.

*Spec notes:* Enter also submits. Show errors under the field.

### 2. Server select — a NEW screen

Six server cards in two columns of three, each 440 × 150: the server name
(Rowdies 20), a subtitle (`Beginners`, `Open to all`, `Avatar off`,
`Guild battles`), a **population bar** with its percentage, and a **primary**
`Join` button. The title bar reads `Choose a server`, with
`Signed in as <name>` on the right.

It is a **new registry entry** (`serverSelect`) with its own id namespace,
reachable from the title screen and leading to the lobby. **A screen may be
added — and then the test that pins the screen list is updated in the same
commit — but no existing id may be renamed, moved or removed.**

*Spec notes:* The population bar is **live data**. A full server **disables**
Join. Hover lifts the button. Join opens that lobby.

### 3. The lobby

The room list in two columns, the friends panel on the right, the lobby chat
at the bottom-left, and the action block under the friends panel: `Create
room` (commit), `Quick join` (primary), `Avatar shop` (primary),
`Settings` (primary), `Exit` (secondary), then `Prev` / `Next`.

*Spec notes:* Click to join; **playing rooms are dimmed and locked**. Friends
is live presence; click a name to invite. `Create room` opens a dialog (not
mocked). New chat lines slide in (proposed).

### 4. The ready room

Eight player slots in a 4 × 2 grid, each with the mobile silhouette, the
**team-coloured name plate**, the player's name and the state (`Ready`, or
`Open` / `Waiting`); the **stage panel** on the right; the **mobile and items
panel** under it with the four mobile choices; the **chat panel** and the
**turn-time panel** at the bottom; the **items strip** (6 slots) under the
chat; and the **commit** `Ready` with the secondary `Leave room`.

**B27's seven features all survive** — the map, the mode, the players and
their teams, the tank choice, the item lock, the ready state. The mockup
shows six of them; the seventh (the item lock) must still be there, in the
design's language. **Move them; do not rewrite them.**

*Spec notes:* Select to equip; 6 item slots. The Ready button breathes on a
3 s loop. The stage preview is a placeholder for the level thumbnail.

## The acceptance bar

A player who opens the game sees the mockup — the wordmark, the cut-paper
panels, the warm dusk background — and the game's behaviour is exactly as it
was.

## Acceptance criteria — every one must PASS

1. **the log-in screen is the design's**: a screenshot of the title screen
   shows the Mjölnir wordmark in Rowdies 700 at 110 px, the panel with
   `Player ID` and `Password`, the commit `Log in` and the primary
   `Create account`, and the two flanking silhouettes; a test asserts
   Enter submits and that an error renders **under** the field
2. **the server select screen exists and is reachable**: the registry lists
   it with its own id namespace, the flow reaches it from the title screen
   and it leads to the lobby, and the test that pins the screen list is
   updated **in the same commit** — no existing id renamed, moved or removed
3. **the population bar is the server's**: the bar and its percentage come
   from the server's payload, a full server's `Join` is **disabled** in the
   DOM, and a test asserts the bar changes when the server's number changes
   and that the client computes no percentage of its own
4. **the lobby is the design's**: six room cards in two columns, the friends
   panel on the right, the chat at the bottom-left, and the action block —
   a screenshot and a test assert each panel's **position** (the room cards
   at x = 24 / 444, the friends panel at x = 876, the chat at y = 470) and
   its contents
5. **a playing room is dimmed and locked**: a room whose server state is
   "playing" renders dimmed and cannot be joined, and a test asserts it
6. **the ready room is the design's**: the 4 × 2 slot grid, the stage panel,
   the mobile-and-items panel, the chat, the turn time, the items strip and
   the commit `Ready` — a screenshot and a test assert the grid is 4 × 2 and
   that each slot carries a **team-coloured name plate** (red `#8f1d1a` or
   violet `#453e70`)
7. **B27's seven features all survive**: the map, the mode, the players and
   their teams, the tank choice, the item lock, the ready state — the
   existing B27 test still passes unchanged, and the item lock is still
   there
8. **every value is the server's**: the room list, the player counts, the
   friends' presence, the chat, the turn time and the item slots all read the
   server's payload; a test wraps `sendIntent` and asserts the client
   computes nothing durable
9. **the background is the design's**: every one of the four screens sits on
   the rotating dusk→plum→clay gradient with the drifting icon pattern, and
   each picks the icon the design gives it — log in (hammer), servers
   (globe), lobby (chat bubble), ready room (flag)
10. **no sample copy ships**: no screen shows `Thor`, `Shellback`,
    `Driftlog`, `Coconaut`, `Coconut Cove`, `Tide Pool`, `Ember Reef`,
    `Wreck Bay`, `Vine Canopy`, `Moonrise`, `Driftwood Isle`, `Skull Rocks`,
    `Low Tide`, `Vine Gap` or `Twin Peaks` — the design document §11 has
    ours
11. **the layout holds at 1280 × 720 and 1920 × 1080** and no screen scrolls
    horizontally (B40's invariant still passes)
12. **the gate is green**

## Files (the ownership boundary)

- `client/ui/title.js`, `client/ui/serverSelect.js` (new),
  `client/ui/roomList.js`, `client/ui/readyRoom.js`, `client/ui/account.js`
- `client/app.js` — the registry entry and the flow transitions only
- `client/boot.js` — the wiring only
- `tests/` — this bead's own tests, plus the update to the test that pins the
  screen list

**Not this bead's:** `client/ui/battle.js`, `client/ui/hud.js`,
`client/ui/aim.js`, `client/ui/results.js`, `client/ui/store.js`,
`client/ui/settings.js` (B56 and B57); `client/render/`; `server/`;
`shared/`; any measured rule.

## Out of scope

- The shop, the results and the settings screens — B56.
- The battle frame — B57.
- The audio suggestions in the design — they are suggestions.
- The `Create room` dialog (the design does not mock it) — it keeps
  whatever it has.
- Any change to the rules, the physics or the server.

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app@users.noreply.github.com>
