# B35 — the accent becomes a detail of the model

**Lane:** art · **Tier:** 1 · **Depends on:** B03
**Scorecard:** `queue/scorecards/b35-the-accent-becomes-a-detail-of-the-model-scorecard.md`

## Goal

Kyle, on the art as it stands: *"more shape variety, but I don't think just
slapping a geometry shape on the mobile is the move. We should use the
shape as an accent or detail of the mobile model. So it flows with it, but
gives an overall unique character look."*

The rule in the style bible already said this — §3.1: the splash's shape is
"a scarf, a bandana, a visor, a fin, a tail-tip, a shoulder-guard", "part
of the mobile's design". **The art did not follow the rule.** Every one of
the sixteen accents is a small triangle or a small diamond parked on the
hull, near enough the same that the hue is doing all the work and the
shape is doing none.

So this bead is not "add more shapes". It is **redraw the sixteen accents
as parts of the models** — the fin that grows out of the hull, the plume
that trails from the exhaust, the bandana around the neck with its tail
flying, the visor band that follows the curve of the canopy. Each accent
belongs to its mobile and could not be moved to another.

The style bible now carries the three rules (style-bible §3.1, as of this
bead):

1. **It flows with the body** — the same curve language, weight and corner.
2. **It changes the silhouette** — the accent is part of the outline where
   it meets the sky; you can name the mobile from its outline alone.
3. **It is one form** — one connected shape, not three triangles in a row.

**This is the reference technique, never the reference art.** No Nintendo
pixels, no traced shapes, nothing lifted from the reference stage. The
silhouette stages are the *technique* — a character read as one dark shape
against a bright field, with a small piece of its own design carrying
colour — and the sixteen mobiles are ours.

## Files (the ownership boundary)

- `art/mobiles/*.json` (the sixteen sources)
- `art/src/mobiles/*.js` (generated — regenerate, never hand-edit)
- `tools/art-contact-sheet.mjs` (new: the review tool, see below)
- `tests/art-pipeline.test.mjs` (or a sibling)

## The review tool — land it, so the art can be weighed in on

The art is vector data, so the only honest way to look at it is to render
it. A throwaway Python script was used to produce a contact sheet of the
sixteen mobiles and the twelve icons and a real frame from the game's own
renderer, and it worked. **Land it as `tools/art-contact-sheet.mjs`** —
the repo's own tooling, no dependencies, driven by the repo's own modules
through a headless browser — so the art can be reviewed as a picture
again, by the lane and by Kyle, after every change.

It must produce, at least: the sixteen mobiles on a muted backdrop (a
silhouette sheet judged against the game's own saturated sky ramp would
judge the wrong thing), the twelve item icons, and one frame from
`client/render/canvas2d.js`. House rule: the house has **Python
Playwright** (`~/.local/bin/playwright` is a `#!/usr/bin/python3` shim;
`from playwright.sync_api import sync_playwright` launches Chromium) and
**no** node playwright module. The repo has **no dependencies** — keep it
that way, and drive the browser from a small Python script under
`tools/` if that is the cleanest route.

## Acceptance criteria — every one must PASS

1. the accent is ONE connected form: for every mobile, the accent's shapes
   are a single path, or several paths whose bounds **overlap** — a test
   asserts connectivity, so "three triangles in a row" cannot pass
2. the accent is ATTACHED to the model: the accent's bounds intersect the
   body's bounds — a test asserts it, so a floating badge cannot pass
3. the accent is NOT a primitive: no accent path is, within tolerance, a
   triangle, a rectangle, a circle or a diamond fitted to its own bounding
   box — a test asserts it. This is the criterion the current art fails
4. no two mobiles share an accent: the sixteen accent paths are all
   distinct — a test asserts it
5. the accent CHANGES the silhouette: the union of the body and its accent
   has a larger bounding box than the body alone — a test asserts it, so
   an accent that hides inside the outline cannot pass
6. the accents vary in FORM, not only in hue: a test asserts the sixteen
   accents have distinct bounding-box proportions — the "same triangle,
   sixteen times" shape cannot pass
7. **MANUAL** — a contact sheet of the sixteen accents is rendered, and a
   human judges: each accent reads as a part of its own mobile, and no two
   accents read as the same shape at 40 px
8. the generator is fresh: `art/src/mobiles/*.js` is regenerated from
   `art/mobiles/*.json` and the freshness check passes
9. the contact sheet tool is landed and runs: `tools/art-contact-sheet.mjs`
   produces the sheet, the icons and a frame, and the gate is green

**Gate:** `./scripts/gate.sh` — and any new test file must be part of the
suite the gate runs.
