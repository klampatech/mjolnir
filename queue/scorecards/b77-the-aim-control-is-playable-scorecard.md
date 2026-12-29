# B77 scorecard — the aim control is playable

**Bead:** `queue/b77-the-aim-control-is-playable.md`
bead: B77
**Lane:** art · **Depends on:** B57

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the angle track is at least 320 pixels wide, so a mobile with a 40-degree range has at least 8 pixels per degree — state the number and the reasoning | PASS | `client/ui/hud.js` clamp-track is 320px wide (gauge 344px = 320 track + 12px padding each side). 320px / 40° = 8px per degree. B77 test asserts `angleTrack.width >= 320`. |
| 2 | the power track is at least 28 pixels tall, so it can be grabbed with a finger as well as a mouse | PASS | `client/ui/aim.js` + `hud.js` power-track is 28px tall. B77 test asserts `powerTrack.height >= 28`. |
| 3 | the angle readout shows the angle in degrees AND the mobile's current clamp range, so the player can see what is allowed | PASS | `client/ui/aim.js` readout is `${angle}° (${clamp.min}-${clamp.max})`. B77 test asserts the readout matches `/\d+° \(\d+-\d+\)/`. |
| 4 | the aim widget does not report itself as `data-degenerate` | PASS | `data-degenerate` attribute removed from the widget root; hud.test.mjs asserts it is `undefined`. B77 test asserts `degenerate === null`. |
| 5 | the angle and the power can be set by keyboard as well as by pointer | PASS | `client/ui/aim.js` clamp-track keydown (←/→ ±1°) and power-track keydown (↑/↓ ±1). |
| 6 | the aim controls do not overlap the turn-order panel, the roster or the scene | PASS | angle gauge 286..630, power panel 640..1250, turn-order 24..274 — no overlap; B67.1 (panels read, text clear) passes. |
| 7 | a test measures the rendered boxes of the angle track, the power track and the readout and asserts the minimums | PASS | `tests/b77-aim-playable.test.mjs` + `tests/browser/b77_probe.py` measure the live boxes (getBoundingClientRect) and assert width ≥320, height ≥28, readout format. |
| 8 | the gate is green | PASS | `./scripts/gate.sh` GATE GREEN (490/490 unit tests). |

**PR:** #193
**Merge sha:** ddcf9612f60ef673695abded7718ddbf94d24d35
**Verdict:** ☑ closed
