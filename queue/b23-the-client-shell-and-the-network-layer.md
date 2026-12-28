# B23 — the client shell and the network layer

**Lane:** logic · **Tier:** 2 · **Depends on:** B19, B20
**Scorecard:** `queue/scorecards/b23-the-client-shell-and-the-network-layer-scorecard.md`

## Goal

The client boots, connects, renders a room, and joins a match. It **sends intent and renders server state** — it never decides anything. The physics, the damage, the delay, the turn order: all server-side (B10–B20).

**Canvas 2D is the default and the fallback** (PLAN.md §2). A `?renderer=three` path may exist behind a flag and must never change the 2D path's behaviour.

**The ownership boundary is explicit, because the art lane runs in parallel:**

- **This bead owns** the shell and the networking: `client/index.html`, `client/app.js`, `client/net.js`, `client/boot.js`.
- **The art lane owns** `client/render/` and `client/ui/`.

So the shell exposes the *mount points* the art lane fills, and touches nothing inside `client/render/` or `client/ui/`.

## Files (the ownership boundary)

- `client/index.html`
- `client/app.js`
- `client/net.js`
- `client/boot.js`

**Plan amendment:** PLAN.md §2 lists `client/app.js` as "bootstrap" and has no `client/boot.js`. This bead splits the two: `client/boot.js` is the entry point that wires the modules together, `client/app.js` is the shell's state and view logic. Update PLAN.md §2 in the same PR.

**Not this bead's to touch:** `client/render/**` and `client/ui/**` — the art lane owns those directories.

## Acceptance criteria — every one must PASS

1. the shell boots with no build step: a test asserts `client/index.html` loads only local relative scripts and stylesheets — no CDN URL, no bundler output, no import of a node_modules path — and that the page carries the canvas element the renderer mounts into
2. the client connects and joins a room: a test asserts `client/net.js` opens a WebSocket to the server's endpoint, sends the room-join message from `shared/protocol.js` on open, and rejects with a named error when the connection fails or the server rejects the join
3. the client sends intent and renders server state, and never decides: a test asserts that a client-side fire intent produces **no** change to the rendered state until a server state message arrives, and that the state shown after a server message is exactly that message's contents
4. it renders the room it is given: a test asserts that a room state message populates the player list, the team assignment, the ready flags and the turn order in the shell's state, and that a player not present in the message is not rendered
5. Canvas 2D is the default and the fallback: a test asserts that with no renderer parameter the shell selects the 2D renderer, that a `?renderer=three` request that cannot initialise falls back to 2D, and that the 2D path behaves identically with and without the parameter present
6. the ownership boundary holds: a test asserts the shell's source references the art lane's directories only through a guarded dynamic import or a namespaced feature check, and that no file under `client/render/` or `client/ui/` is created or modified by this bead
7. the shell is deterministic and side-effect free at load: a test asserts that loading the shell modules performs no network call and no `Date.now()`-dependent branch, and that the shell's state module is importable and testable without a DOM

## Verify

```bash
./scripts/gate.sh
node --test tests/
```

**MANUAL** (this box has no GPU): the room screen *looks* right — the player list, the teams, the ready flags and the turn order are legible and the layout matches the UI kit. The shell's own gate is the state assertions above; the pixels are never claimed from here.

## Notes

**PLAN.md §2** fixes the file map this bead sits in: `client/index.html`, `client/app.js` (bootstrap), `client/net.js` (the WebSocket client), plus `client/render/` (the Canvas 2D default renderer, terrain, parallax, particles, lighting) and `client/ui/` (HUD, aim widget, room screen, account). **PLAN.md §3** puts `client/net.js` and `client/app.js` in the **logic** lane and `client/render/`, `client/ui/` in the **art** lane. That split is the whole reason criterion 6 exists: two lanes, one repo, one directory boundary.

**spec.md §1** is what the shell must *show*, and one row of it in particular: **the turn counter comes from the packet, not the client**. The shell renders the counter the server sent and never computes one of its own. The same section's turn-window row (400 ticks = 20 s) is the clock the shell counts down, and the notice 10 turns before the limit is the client's job to raise — a *display* of a server truth, not a decision.

**"Canvas 2D is the default and the fallback"** is a PLAN.md §2 rule that never bends, and it has specific teeth: `?renderer=three` may exist, and its presence must not change the 2D path's behaviour. Criterion 5 tests both halves — the default *and* the identity of behaviour with the flag present — because "the flag exists but changes timing" is exactly the regression that would be invisible in review.

**Server-authoritative, in the client's own terms.** The client's job is: connect, send intent, render state. Criterion 3 is the negative test that matters: an intent must not move the client's own world. A client that renders its own optimistic guess is a client that can be lied to.

**The original's protocol is not an option.** B19's protocol is ours (legal-stance.md §2), and the client speaks only that. The original's wire vocabulary is studied for the *content* (what a room needs to carry), not for the encoding.

**unknowns.md U6** (the turn countdown and the timeout-pass cost) touches this bead only through the clock the client shows; the window (400 ticks = 20 s) and the warning are closed and implemented in B20. What the client *displays* when a turn expires is a U6 question, and the client should show what the server tells it, not guess.

**Assumption, written down.** The shell owns a plain `state` object plus a `render(state)` call, and the art lane's renderer is mounted into the canvas element the shell provides. The shell does not create the renderer: it selects it. That keeps one owner per DOM id (PLAN.md §2) and means the art lane can ship a renderer without touching the shell.

## Standing rules — never deviate

- NEVER push to main. Branch (`feat/<bead-id>-<slug>`), commit, PR, stop. Never merge.
- Git identity: `set -a; . ~/.hermes/git-identity.env; set +a` before committing.
- The authoritative gate is `./scripts/gate.sh`. Hosted CI never goes green on this account — a red hosted run is NOT a regression.
- Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason. A ticked scorecard is a claim.
- A visual acceptance criterion is written as MANUAL — this box has no GPU. Never claim a render you never saw.
- One bead per iteration. If a bead needs more than one sitting, stop and split it in the PR body rather than half-implementing it.
- Never ask the user a question in chat. Write the assumption into the PR body instead.
- The law: no original assets, no original code, no original names in the game. See `docs/thors-hammer-1to1/legal-stance.md`.
- The full rules: `queue/STANDING-RULES.md`.

## When you are done

1. `./scripts/gate.sh` is green.
2. Commit with `feat: <bead id> - <title>` on a branch named `feat/<bead id>-<slug>`.
3. Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason.
4. Open the PR (app token, REST — the commands are in the standing rules) and report the URL.
5. Append what you learned to `progress.txt` under the `## Codebase Patterns` heading if you found a reusable pattern.
