# B23 scorecard — the client shell and the network layer

**Bead:** `queue/b23-the-client-shell-and-the-network-layer.md`
bead: B23
**Lane:** logic · **Tier:** 2 · **Depends on:** B19, B20
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the shell boots with no build step: a test asserts `client/index.html` loads only local relative scripts and stylesheets — no CDN URL, no bundler output, no import of a node_modules path — and that the page carries the canvas element the renderer mounts into | ☐ | |
| 2 | the client connects and joins a room: a test asserts `client/net.js` opens a WebSocket to the server's endpoint, sends the room-join message from `shared/protocol.js` on open, and rejects with a named error when the connection fails or the server rejects the join | ☐ | |
| 3 | the client sends intent and renders server state, and never decides: a test asserts that a client-side fire intent produces **no** change to the rendered state until a server state message arrives, and that the state shown after a server message is exactly that message's contents | ☐ | |
| 4 | it renders the room it is given: a test asserts that a room state message populates the player list, the team assignment, the ready flags and the turn order in the shell's state, and that a player not present in the message is not rendered | ☐ | |
| 5 | Canvas 2D is the default and the fallback: a test asserts that with no renderer parameter the shell selects the 2D renderer, that a `?renderer=three` request that cannot initialise falls back to 2D, and that the 2D path behaves identically with and without the parameter present | ☐ | |
| 6 | the ownership boundary holds: a test asserts the shell's source references the art lane's directories only through a guarded dynamic import or a namespaced feature check, and that no file under `client/render/` or `client/ui/` is created or modified by this bead | ☐ | |
| 7 | the shell is deterministic and side-effect free at load: a test asserts that loading the shell modules performs no network call and no `Date.now()`-dependent branch, and that the shell's state module is importable and testable without a DOM | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
