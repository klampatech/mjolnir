# B141 scorecard — the haze does not wash the sky

**Bead:** `queue/b141-the-haze-does-not-wash-the-sky.md`
bead: B141

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the **sky** of each level carries the **theme's own gradient** — the top of the rendered frame is the theme's first sky stop, within a stated tolerance, and not washed toward `#FFC24B` | FAIL | not yet implemented |
| 2 | the haze does **not** stack over the sky: the cumulative alpha of every wash that lands on the sky band is at or below the stated ceiling, measured on the rendered frame | FAIL | not yet implemented |
| 3 | a test fails when a scene's **rendered** sky drifts from its theme's gradient — the check is on pixels, not on the data | FAIL | not yet implemented |
| 4 | the six levels read as six different levels: the rendered sky of each is closer to its own mockup than to any other level's mockup | FAIL | not yet implemented |
| 5 | the backlight haze is still the theme's **sun** colour from y 340 to y 620, and the mockup's own single wash is not doubled | FAIL | not yet implemented |
| 6 | the gate is green and the six scene beads' tests stay green and untweaked | FAIL | not yet implemented |
| 7 | the **mockup half** of the side-by-side is **read** by a test, not just pasted in — the mockup PNG is opened and compared, rather than the test asserting only that the side-by-side file exists and is the right size | FAIL | `tests/b120-glacier-scene.test.mjs` asserts `side.width == 2560`, `side.height == 720`, `side.bytes > 20000`; the mockup half is never opened |
| 8 | each level's live sky is closer to **its own** mockup than to any other level's | FAIL | measured on `main` `dfe6c69`: 5 of 6 levels are closest to the **Sunset dock** mockup (Moonlit jungle, Glacier, Toxic swamp, Neon dusk) and Lava cavern to Toxic swamp |

**PR:** —
**Merge sha:** —
**Verdict:** —
