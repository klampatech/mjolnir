# B54 scorecard — the UI design system

**Bead:** `queue/b54-the-ui-design-system.md`
bead: B54
**Lane:** art · **Tier:** 2 · **Depends on:** B02, B05, B45

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the palette is data, and it is the design's palette: every token the design names is in `art/palette.json` with the design's exact hex, and a test asserts the palette and the design document cannot drift |  |  |
| 2 | a colour has one home: the client CSS and every `client/ui/*` module resolve their colours from the palette's custom properties, and the existing literal scan still finds zero hexes or colour functions in the UI modules |  |  |
| 3 | the typefaces are wired and served: the `@font-face` rules for Rowdies and Figtree resolve to `/fonts/*.woff2`, and a test fetches each declared src over the real server and gets a 200 and a `font/woff2` body |  |  |
| 4 | the type scale is the design's: Rowdies for display, Figtree for body, the design's sizes named once in one place and used from there |  |  |
| 5 | the panel is a cut-paper shape: the kit's panel carries the design's torn `clip-path` and its 3 px ember top rule, and ONE polygon constant is used for every panel |  |  |
| 6 | the three button kinds exist in the kit — primary (sun on night), commit (coral on sand), secondary — each rendering with the design's fill and ink |  |  |
| 7 | the menu background is ONE system: the rotating dusk-to-clay gradient and the drifting icon pattern are one component that takes the screen's icon, and all seven menu icons the design names are available |  |  |
| 8 | the inverted drop shadow is a primitive: a mobile drawn with it puts a rim-coloured (#ffd56a) copy behind the black shape, offset about 3% toward the light, hard edge and no blur, mirrored when the character faces the other way |  |  |
| 9 | the motion is named and it stops: every timing the design names is a named constant, and with Reduce motion on — and under `prefers-reduced-motion: reduce` — no ambient loop runs |  |  |
| 10 | the style bible is amended, not contradicted: the new palette, the cut-paper panel language and the type are recorded, and the surviving rules stay |  |  |
| 11 | the layout still holds: B40's layout invariants pass, and the new panel and background change no screen's box model |  |  |
| 12 | the gate is green |  |  |

**Gate:** `./scripts/gate.sh` — not run yet
**PR:** —
**Merge sha:** —
**Verdict:** —
