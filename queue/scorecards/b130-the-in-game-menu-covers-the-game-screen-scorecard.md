# B130 scorecard — the in-game menu covers the game screen — no HUD behind the settings

**Bead:** `queue/b130-the-in-game-menu-covers-the-game-screen.md`
bead: B130

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the in-game settings and pause overlays are **opaque over the game screen** — the HUD is not visible through them (a backdrop or an opaque screen background, not `rgba(0,0,0,0)`) | PASS | `client/boot.js` skips `adoptMenuBackground()` for the settings screen opened from the battle's pause menu, so the in-game settings root keeps its opaque `fill.near` (`#140806`) background instead of becoming transparent with its background hoisted behind the stage; the pause overlay root is already `fill.near` and opaque. Measured in real Chromium 1280×720 (`tests/browser/b130_probe.py`): both `pause` and `settings` roots have computed background alpha `1` and their boxes cover the full 1280×720 stage (`coversStage`). |
| 2 | the HUD is **hidden** (not merely covered) while an in-game menu is open, so it cannot bleed through a translucent backdrop either | PASS | `client/boot.js` hides `#battle-overlay` (`display: none`, `data-hud-hidden="true"`, `aria-hidden="true"`) whenever an in-game menu is open — the pause/option overlay or the settings screen opened from it — and restores it when the battle resumes. Probe: while pause is open and while settings is open, `battleOverlayDisplay: "none"`, `battleOverlayDataHudHidden: "true"`, `hudRootVisible: false`, `visibleHud: []` (0 of the 30+ HUD `[data-panel]`/`[data-element]`/`[data-role]` elements has a rendered box). |
| 3 | the three settings panels (Sound / Display / Controls) and the *Back* and *Save changes* buttons sit **within the menu's own bounds** and overlap neither the HUD nor each other | PASS | Measured in the same probe against the settings root box (0, 0, 1280×720): Sound (24, 96, 400×510), Display (440, 96, 400×510), Controls (856, 96, 400×510), Back (24, 630, 260×60), Save changes (856, 630, 400×60) — all `withinRoot: true`, `panelOverlaps: []`; the HUD is hidden so nothing overlaps it. |
| 4 | a browser probe asserts it: with the settings open over a live match, **no HUD element is visible** — every HUD panel is hidden or fully covered — and the menu's own panels have no pairwise overlap | PASS | `tests/browser/b130_probe.py` (real headless Chromium 1280×720, fail-closed — launch failure exits non-zero with no JSON) opens a live battle, opens the top-left Options pause menu, then Settings, and measures computed background opacity, `#battle-overlay` display/hidden state, every HUD element's rendered box + `elementFromPoint` coverage, the five settings panel/button boxes, root containment and pairwise intersections. `tests/b130-in-game-menu.test.mjs` B130.1 asserts the report and passes on this build; on pre-fix `main` (`efd0ddc`) the same probe fails (`expected: 'none', actual: 'block'`). |

**PR:** —
**Merge sha:** —
**Verdict:** —
