# B41 scorecard — the client logs in

**Bead:** `queue/b41-the-client-logs-in.md`
bead: B41
**Lane:** infra · **Tier:** 1 · **Depends on:** B37
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | **the world server is up and listening before the client starts**, and the capture records the emulator's log lines beside the client's — the emulator's log is the evidence that the client's connection arrived, not the client's own silence | ☐ | |
| 2 | **the client reaches at least `logged_in`**, and the capture shows the evidence for that stage — a server-side log line for the session — not merely the absence of a crash | ☐ | |
| 3 | **the window is the game's own**: the capture names the window title and its geometry from `xwininfo`, and the title is the game's — **not** `Running Error`, and **not** one of the invisible helper windows (`CCommEngine Notify Window` is the client's comms plumbing, not the game; a bead must not mistake one for the other) | ☐ | |
| 4 | **the credential is confirmed accepted or rejected** — the capture says which, and if it says rejected, it says why, from the server's response | ☐ | |
| 5 | **the stage ladder advances** by at least one stage past `process_launched`, and the capture names the new deepest stage | ☐ | |
| 6 | **if the client cannot get past DirectX 7, that is the recorded failure kind**, with the exact Wine error quoted — and the bead still closes, because a measured failure is a result and a vague one is not | ☐ | |
| 7 | the original never enters the repo: `git ls-files` shows no `.gme`, `.exe` or `.dat` binary | ☐ | |
| 8 | the gate is green | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
