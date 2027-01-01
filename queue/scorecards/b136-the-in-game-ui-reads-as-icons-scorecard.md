# B136 scorecard — the in-game UI reads as icons, and the power gauge is styled to the aesthetic

**Bead:** `queue/b136-the-in-game-ui-reads-as-icons.md`
bead: B136
**PR:** #322
**Merge sha:** fe6610dcc97840004a2d2001a44f5873393aabc3
**Verdict:** closed — merged with the gate green at 1a9b52f (local-CI marker written 2027-01-01T04:23:34-06:00; the first two runs were parallel-probe load flakes on B137.3/B96.6, re-run green); merge commit fe6610d

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the in-game HUD's **controls are icons**, not words — the toolbar (help, pause, chat, spectate, options) and the action buttons (skip, fire) carry a drawn glyph plus an accessible name, and the words are gone from the frame | PASS | the seven controls each render a drawn <svg> glyph (client/ui/icon.js from the pipeline modules) with a non-empty aria-label and title; the probe asserts all seven have hasSvg + label + title and print no words |
| 2 | the **key-hint block** is replaced by the same icons — the bindings are discoverable from the glyph's tooltip or its accessible name, not printed across the play area — and the toolbar's measured width drops as a result | PASS | the printed key-hint block (client/ui/battle.js) is removed — no [data-role="battle-key-hints"] and no <kbd> in the frame (probe: keyHintCount 0); bindings ride in the tooltips/accessible names (toolbar: name (binding); the aim track: "Aim (arrow keys)"; Fire: "Fire (Space)"); the toolbar measures < 370px (probe: controls.width) |
| 3 | the **power gauge** is styled to the design's language: the cut-paper panel, the inverted drop shadow, the named motion, and the scale marks that belong to the shot type's own range | PASS | the gauge panel keeps the cut-paper treatment (panelStyle); a sun-coloured drop-shadow copy sits behind the track (client/ui/aim.js power-shadow, probe: gauge.shadow); the fill eases on the named motion (--mjolnir-motion-power declared in :root, probe: fillTransition includes width); the scale marks are the game's own 0 · 25 · 50 · 75 · 100 range (the original's 0..400 scale is not ours — recorded here) |
| 4 | every icon is drawn by the art pipeline from the palette tokens — no ad-hoc SVG, no emoji, no text glyph | PASS | the glyphs are generated modules (art/src/ui-icons/*.js) built by art/src/icons/build-ui.mjs from the drawn sources art/icons/ui/*.json — flat vector paths with palette-token fills; client/ui/icon.js resolves each fill from the palette; no emoji, no text glyphs anywhere in the controls |
| 5 | the icons keep their accessible names and their keyboard bindings — the HUD still works with no mouse, and a probe asserts the accessible name of every control | PASS | every control keeps its aria-label (probe asserts non-empty on all seven) and its keyboard binding (Enter/Space on the buttons, arrows on the track, Space on Fire — the keyboard dispatcher is unchanged); the probe asserts the accessible name of every control |
| 6 | the HUD's panels stay inside the frame and the pairwise text-rect overlap test is empty at the five viewport sizes (B131) | PASS | the probe measures the controls row inside the frame at all five sizes (1024×768 … 1920×1080); the B131 five-size panel/overlap suite (tests/b131-in-game-fullscreen.test.mjs) stays green — the icons only narrow the toolbar, so no new overlap |

**PR:** —
**Merge sha:** —
**Verdict:** —
