# B33 — a match plays in a browser

**Lane:** logic · **Tier:** 1 · **Depends on:** B32, B20
**Scorecard:** `queue/scorecards/b33-a-match-plays-in-a-browser-scorecard.md`

## Goal

B32 makes the page load. This bead makes it **play** — and the only
honest way to know a server-authoritative artillery game plays is to open
it in a browser and play a turn.

GOAL.md §12 item 5: *"A browser build that opens a URL and plays:
server-authoritative, no install, no account, and a `?renderer=three` path
behind a flag with canvas 2D as the default and fallback."* The
"no install" and "no account" halves are B21/B23's; **the "plays" half is
this bead.**

Today the client, the server, the room, the turn loop, the ballistics, the
terrain and the HUD are all written and all tested — 228 assertions — and
none of them has ever run a **browser** against a **server**. The parts
are proven; the whole is not.

> **Correction (2026-12-28).** This bead was first closed against a test
> that used **no browser at all**: the modules were imported in node, the
> canvas was a stub, and the criteria that named "a headless browser" were
> marked PASS anyway. A real browser then failed to load the page at all,
> because `shared/data.js` imports `node:fs`. Criteria 7 and 8 exist so
> that cannot happen twice, and the scorecard's rows 1 and 5 are marked
> FAIL until a real browser has run them.

## Files (the ownership boundary)

- `tests/browser-match.test.mjs`
- `tests/browser/` (whatever the browser driver needs)
- `client/app.js`, `client/net.js` — **only** if a test proves they cannot
  drive a turn as they are. If you change them, say why in the scorecard.

## What already exists — do not rebuild it

- **The protocol** (`shared/protocol.js`): `room:join`, `room:team`,
  `room:ready`, `room:itemLock`, `room:tankSelect`, `turn:order`,
  `turn:shot`, `turn:state`, `battle:damage`, `chat:message`. Encode and
  decode with `encodeMessage` / `decodeMessage`; `MESSAGE_TYPES` lists them.
- **The client** (`client/net.js`): `new NetClient({ url, WebSocketImpl,
  roomId, displayName, onState, onError })` with `connect()`. `onState`
  receives decoded messages. `websocketUrl(location)` builds the URL.
- **The room** (`server/room.js`): `join`, `setReady`, `setTank`,
  `consumePlayerTurn`, `setPendingShot`, `snapshot`.
- **The aim** (`client/ui/aim.js`): `createAimWidget({ mobile, shot, angle,
  power })` and `emitAim({ … })`; the shared rules are in `shared/aim.js`
  (`getAimClamp`, `getTrueAngleBand`, `isFalseAngle`, `penaltyFor`).
- **The shot** (`shared/ballistics.js`): 20 Hz fixed point, `step` 0.05,
  the launch and acceleration formulas, the LUTs.
- **The terrain** (`shared/terrain.js`): the map, the grid, and the crater
  operations.

## Notes that save the next bead time

- **Python Playwright is installed** (`~/.local/bin/playwright` is
  `#!/usr/bin/python3`; `from playwright.sync_api import sync_playwright`
  launches Chromium). There is **no** node playwright module and the repo
  has **no dependencies** — drive the browser from a small Python script
  under `tests/browser/` and have the node test shell out to it, or drive
  the client in node with a DOM-free shell and reserve the browser for the
  one thing only a browser can prove.
- The server is `server/server.js` (`--port`, `--host`) and the static
  server is `scripts/serve.mjs`. A browser test needs **both**: the page
  over HTTP, the game over WebSocket.
- A **headless** browser is not the same as a real one: `chromium.launch()`
  with no args is headless by default in the Python package. Say which
  mode the test uses.
- `page.on("console")`, `page.on("pageerror")` and
  `page.on("requestfailed")` are how you prove a page is healthy; a
  request that returned 400+ shows up on `page.on("response")`.

## Acceptance criteria — every one must PASS

1. a browser opens the game and reaches the room: a headless browser
   loads the served URL, the test asserts **no console error**, **no page
   error**, and **no failed request**, and that the client connected —
   the connection state the shell publishes reaches "connected"
2. the match starts and the turn order is real: the test drives a client
   into a room, readies up, and asserts the server's `turn:order` names
   the players **in delay order** — the order the rules specify, not the
   order they joined
3. a shot is fired and it is the server's decision: the test fires a shot
   through the client's own aim path (`emitAim` → the protocol), and
   asserts the **server** answers with `turn:shot` and `turn:state` — the
   client sends an *intent*, and the projectile's launch, flight and
   landing are the server's
4. the shot lands and the terrain changes: the test asserts a crater
   operation reaches the client, and that the terrain the client renders
   is **the terrain the server holds** — the two agree, byte for byte on
   the grid, after the shot
5. the canvas is not blank: the test asserts the rendered canvas has
   **non-background pixels** — the game drew something — and that the
   renderer in use is **Canvas 2D** by default, and that
   `?renderer=three` behind the flag does not change that default
6. it is repeatable: the test runs the whole scenario **twice** and
   asserts the two runs are identical — the simulation is deterministic,
   and a test that passes only once is not a test
7. **the client module graph has no node built-ins**: a test walks the
   import graph from `client/index.html` — through `shared/` as well as
   `client/` — and asserts that **no** specifier is a bare `node:` module
   or an npm package. A browser cannot load `node:fs`; the graph is not
   loadable in a browser until it cannot name one
8. **the test is a browser or it FAILS**: if the browser cannot be
   launched, the test **fails**. It does not skip, and it does not fall
   back to node. A test that quietly checks something else is worse than
   no test, because it reports a green that nobody earned

**Gate:** `./scripts/gate.sh` — and the new test file must be part of the
suite the gate runs.
