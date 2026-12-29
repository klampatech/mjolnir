# B41 — the client logs in: the world server up, the client connected, a window on screen

**Lane:** infra · **Tier:** 1 · **Depends on:** B37
**Scorecard:** `queue/scorecards/b41-the-client-logs-in-scorecard.md`

## Goal

**B37 closed at `process_launched`.** The credential was solved, the client
launched, and it died before a window. That is progress, not a result: the
credential is no longer the blocker.

**A manual run since then says where the client actually gets to.** With
the virtual desktop cleared and the x11 driver selected, `GunBound.gme`
reaches its own initialisation — it creates its comms windows:

```
Call user32.CreateWindowExA(..., "STATIC", "CCommEngine Notify Window", ...) ret=00030050
Call user32.CreateWindowExA(..., "STATIC", "CCommP2P<> Notify Window", ...) ret=00020058
```

`CCommEngine` and `CCommP2P` are Softnyx's own classes, so the client is
initialising its networking — and then it **exits, status 0, with no
window**. A clean exit with no server to talk to is the expected
behaviour: it is looking for a world that is not there.

So the next step is not the client. It is **the world server**.

## Files (the ownership boundary)

- `tools/oracle/` (the harness and the world runner)
- `tools/oracle/captures/` (the capture)

## Acceptance criteria — every one must PASS

1. **the world server is up and listening before the client starts**, and
   the capture records the emulator's log lines beside the client's — the
   emulator's log is the evidence that the client's connection arrived,
   not the client's own silence
2. **the client reaches at least `logged_in`**, and the capture shows the
   evidence for that stage — a server-side log line for the session — not
   merely the absence of a crash
3. **the window is the game's own**: the capture names the window title
   and its geometry from `xwininfo`, and the title is the game's — **not**
   `Running Error`, and **not** one of the invisible helper windows
   (`CCommEngine Notify Window` is the client's comms plumbing, not the
   game; a bead must not mistake one for the other)
4. **the credential is confirmed accepted or rejected** — the capture says
   which, and if it says rejected, it says why, from the server's response
5. **the stage ladder advances** by at least one stage past
   `process_launched`, and the capture names the new deepest stage
6. **if the client cannot get past DirectX 7, that is the recorded
   failure kind**, with the exact Wine error quoted — and the bead still
   closes, because a measured failure is a result and a vague one is not
7. the original never enters the repo: `git ls-files` shows no `.gme`,
   `.exe` or `.dat` binary
8. the gate is green

**Gate:** `./scripts/gate.sh` — and any new test file must be part of the
suite the gate runs.
