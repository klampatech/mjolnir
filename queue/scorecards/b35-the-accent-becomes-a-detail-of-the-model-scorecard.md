# B35 scorecard — the accent becomes a detail of the model

**Bead:** `queue/b35-the-accent-becomes-a-detail-of-the-model.md`
bead: B35
**Lane:** art · **Tier:** 1 · **Depends on:** B03
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the accent is ONE connected form: for every mobile, the accent's shapes are a single path, or several paths whose bounds **overlap** — a test asserts connectivity, so "three triangles in a row" cannot pass | ☐ | |
| 2 | the accent is ATTACHED to the model: the accent's bounds intersect the body's bounds — a test asserts it, so a floating badge cannot pass | ☐ | |
| 3 | the accent is NOT a primitive: no accent path is, within tolerance, a triangle, a rectangle, a circle or a diamond fitted to its own bounding box — a test asserts it. This is the criterion the current art fails | ☐ | |
| 4 | no two mobiles share an accent: the sixteen accent paths are all distinct — a test asserts it | ☐ | |
| 5 | the accent CHANGES the silhouette: the union of the body and its accent has a larger bounding box than the body alone — a test asserts it, so an accent that hides inside the outline cannot pass | ☐ | |
| 6 | the accents vary in FORM, not only in hue: a test asserts the sixteen accents have distinct bounding-box proportions — the "same triangle, sixteen times" shape cannot pass | ☐ | |
| 7 | **MANUAL** — a contact sheet of the sixteen accents is rendered, and a human judges: each accent reads as a part of its own mobile, and no two accents read as the same shape at 40 px | ☐ | |
| 8 | the generator is fresh: `art/src/mobiles/*.js` is regenerated from `art/mobiles/*.json` and the freshness check passes | ☐ | |
| 9 | the contact sheet tool is landed and runs: `tools/art-contact-sheet.mjs` produces the sheet, the icons and a frame, and the gate is green | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
