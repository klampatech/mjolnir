# B136 scorecard — the in-game UI reads as icons, and the power gauge is styled to the aesthetic

**Bead:** `queue/b136-the-in-game-ui-reads-as-icons.md`
bead: B136

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the in-game HUD's **controls are icons**, not words — the toolbar (help, pause, chat, spectate, options) and the action buttons (skip, fire) carry a drawn glyph plus an accessible name, and the words are gone from the frame | FAIL | not yet implemented |
| 2 | the **key-hint block** is replaced by the same icons — the bindings are discoverable from the glyph's tooltip or its accessible name, not printed across the play area — and the toolbar's measured width drops as a result | FAIL | not yet implemented |
| 3 | the **power gauge** is styled to the design's language: the cut-paper panel, the inverted drop shadow, the named motion, and the scale marks that belong to the shot type's own range | FAIL | not yet implemented |
| 4 | every icon is drawn by the art pipeline from the palette tokens — no ad-hoc SVG, no emoji, no text glyph | FAIL | not yet implemented |
| 5 | the icons keep their accessible names and their keyboard bindings — the HUD still works with no mouse, and a probe asserts the accessible name of every control | FAIL | not yet implemented |
| 6 | the HUD's panels stay inside the frame and the pairwise text-rect overlap test is empty at the five viewport sizes (B131) | FAIL | not yet implemented |

**PR:** —
**Merge sha:** —
**Verdict:** —
