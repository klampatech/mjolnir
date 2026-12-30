# B111 scorecard — the Warden

**Bead:** `queue/b111-the-warden.md`
bead: B111
**Lane:** art · **Depends on:** B104

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | one chassis (a winged hex core with a downward spike) drawn at 1.25, with all six per-theme dressings: sails and lamps, horns and vines, crystals, furnace pods and chains, dripping tanks, antennae and a spinning halo |  |  |
| 2 | the beam colour per theme is THEME DATA — the pack's `level-themes.json` gains `wardenBeam`, `art/src/themes/build.mjs` emits it, and the renderer carries no hex literal for the Warden |  |  |
| 3 | the idle: hovers at y ≈ 135, drifts x 410 → 870, with a small scanning tilt, on the named motion timings |  |  |
| 4 | the strike: 0.9 s of turning with a dotted sight line and a charge, then a 0.45 s beam; the body rotates so the spike follows the beam; the hanging dressing stays gravity-down |  |  |
| 5 | the client plays the server's Warden event back and computes nothing about the strike — the event carries the target, the hit point and the duration |  |  |
| 6 | the Warden is drawn at parallax 1 in the game (not the mockup's 0.8) |  |  |
| 7 | the old decorative satellite and its beam are GONE from `art/src/stage-art.js` and from the far layer — a test asserts the far layer no longer carries them |  |  |
| 8 | the front frame fades to 25 % while the Warden is firing |  |  |
| 9 | reduce motion stops the idle drift and the ambient loops; the strike still plays |  |  |
| 10 | a committed screenshot of the strike in a real browser (headless Chromium), plus a contact sheet of the six dressing variants, with the verdict in `docs/playtest/screenshot-verdicts.md` |  |  |
| 11 | the gate is green |  |  |

**Findings (measured, 2026-12-30):** the repo has `SATELLITE` and
`SATELLITE_BEAM` in `art/src/stage-art.js` — a decorative shape with a
signal-coloured shaft drawn in the far layer, with no turn, no charge and
no beam. The repo's name for the sky satellite is **Warden**
(`legal-stance.md` §4) and `shared/weather.js` already carries the
`warden` weather event.

**Decisions taken:** the beam colour joins the generated theme data (the
pack + the generator) so it is as regenerable as the six skies; the strike
and idle timings are named motion timings; the Warden lives with the
scenes (`art/src/scenes/`); the Warden's damage rules are B112's, and this
bead invents no number.

**PR:** —
**Merge sha:** —
**Verdict:** —
