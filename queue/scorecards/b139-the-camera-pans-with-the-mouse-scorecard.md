# B139 scorecard — the camera pans with the mouse, as the mockup does

**Bead:** `queue/b139-the-camera-pans-with-the-mouse.md`
bead: B139

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the camera **pans with the pointer** — it eases toward the pointer's x with the mockup's own 0.05 lerp, and the pan is **±90 px times each layer's parallax factor**, measured against the mockup's `p = f => -cam * 90 * f` | FAIL | not yet implemented |
| 2 | the pan **is** the camera's, and the layers keep their own factors — the middle stack at 0.40, the front frame at 1.45, the terrain and the mobiles at 1.00 — so the layers separate by depth exactly as the mockup does | FAIL | not yet implemented |
| 3 | **the parallax geometry is not derived from the simulation** — the camera offset shifts where a layer is *drawn*, never what it contains (style-bible §4, B24 criterion 3), and the shot's landing is unaffected by the pan | FAIL | not yet implemented |
| 4 | with the pointer **still**, the mockup's slow idle drift plays — the camera does not freeze dead | FAIL | not yet implemented |
| 5 | *Reduce motion* stops the ambient loops **and the camera drift**, and the shot and strike animations still play | FAIL | not yet implemented |
| 6 | a browser probe proves it by **pixels**: with the pointer at the left and at the right of the canvas, the background layers are drawn at different offsets, and the offset difference matches ±90 px × the layer's factor | FAIL | not yet implemented |

**PR:** —
**Merge sha:** —
**Verdict:** —
