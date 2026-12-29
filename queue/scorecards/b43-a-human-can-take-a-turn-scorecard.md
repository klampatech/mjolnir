# B43 scorecard — a human can take a turn

**Bead:** `queue/b43-a-human-can-take-a-turn.md`
bead: B43
**Lane:** art · **Tier:** 2 · **Depends on:** B26, B27, B40
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | **the title screen reads as the thesis**: a screenshot of the mounted title screen shows near-black silhouettes with a lit rim standing against a deep sky — shaped, not rectangles — with the accent used once and nothing else saturated (MANUAL, judged on a real screenshot, not on the DOM) | ☐ | |
| 2 | **the sky has depth**: the layers are separated by value AND by atmospheric perspective, and the horizon carries the key light's colour (B36's rule: lighting separates, the splash identifies) | ☐ | |
| 3 | **the in-battle HUD is on the frame**: a screenshot of a live battle shows the turn, the delay, the wind with its direction, the HP, the item slots and the roster — all from the SERVER's state, none computed in the client | ☐ | |
| 4 | **a person can aim and fire**: the aim widget is mounted, the pointer drives the angle and the power, and the shot is sent to the server through the client's own path — the server still decides the outcome | ☐ | |
| 5 | **the shot is the server's**: a test fires through the client's own aim widget and asserts the server's crater and HP reach the client, and that the client did not compute them durably | ☐ | |
| 6 | **the whole path is asserted in a real browser**: the test opens the page in headless Chromium, mounts the HUD, aims, fires, and asserts the canvas changed — and it FAILS if the browser cannot launch | ☐ | |
| 7 | the gate is green | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
