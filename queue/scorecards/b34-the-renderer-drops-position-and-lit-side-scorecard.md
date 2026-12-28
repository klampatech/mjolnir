# B34 scorecard — the renderer drops position and lit side

**Bead:** `queue/b34-the-renderer-drops-position-and-lit-side.md`
bead: B34
**Lane:** art · **Tier:** 1 · **Depends on:** B24
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the renderer honours the position: a test renders a frame with a mobile at a known position and asserts that **pixels** are drawn there — not that a command carries `at`. A pixel test, a canvas read, an assertion on where the ink is | ☐ | |
| 2 | the mobiles are where the state says: the same test asserts **two** mobiles at different positions produce ink at **two different places**, and that the ink is absent where neither mobile is | ☐ | |
| 3 | the splash and its keyline travel together: the test asserts the accent splash's pixels and the keyline's pixels are **adjacent** — the keyline is drawn around the splash, not somewhere else | ☐ | |
| 4 | the rim is on the lit side only: the test asserts the terrain's rim pixels exist on the lit side of the surface and **do not** exist on the unlit side | ☐ | |
| 5 | the whole thing is checked on **pixels**, not on the command stream: a test that only reads `buildFrame`'s output is what let this bug through; the new assertions must read the canvas | ☐ | |
| 6 | nothing else moved: the existing renderer tests still pass, and the gate is green | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
