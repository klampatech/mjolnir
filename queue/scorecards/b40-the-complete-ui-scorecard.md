# B40 scorecard — the complete UI

**Bead:** `queue/b40-the-complete-ui.md`
bead: B40
**Lane:** art · **Tier:** 3 · **Depends on:** B26, B27, B28
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | **every screen exists and is reachable**: a test asserts the screen registry lists all of them and that each owns exactly one DOM id namespace — no two screens claim the same id | ☐ | |
| 2 | **the flow is a state machine with no dead ends**: a test walks the flow graph from boot to results and asserts every screen is reachable from boot, and every screen can be left | ☐ | |
| 3 | **boot lands on the title screen**, and the title screen offers the whole menu — play, settings, help, credits, exit — with the art direction's thesis in one frame (MANUAL: near-black silhouettes lit against a deep sky, the accent used once, nothing else saturated) | ☐ | |
| 4 | **the results screen is real**: the score, the winner, the gold and cash earned, and a way back — and it reads the **server's** payload, never a locally computed guess | ☐ | |
| 5 | **the chat panel** carries the three channels — room, whisper, guild — with an input and a history, and it is keyboard reachable end to end | ☐ | |
| 6 | **the settings** cover sound, video, controls and language; the language switch actually swaps the strings, and the settings persist across a reload | ☐ | |
| 7 | **the help overlay** lists the key bindings and is reachable from the title screen **and** from inside a battle without leaving the match | ☐ | |
| 8 | **the notices are a queue, not a slot**: a server notice that arrives while another is showing is not dropped, and the queue drains in order | ☐ | |
| 9 | **every screen obeys the kit's rules, and a test enforces it across all of them** — not just the kit's own components: the accent budget holds per screen, the colours resolve from `art/palette.json` and never from literals, and no screen invents its own id namespace | ☐ | |
| 10 | **the layout holds at 1280×720 and 1920×1080**: a test asserts every screen declares a minimum width and that the layout carries a breakpoint, and no screen scrolls horizontally at the smaller size | ☐ | |
| 11 | the gate is green | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
