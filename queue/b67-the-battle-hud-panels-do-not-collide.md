# B67 — the battle HUD's panels do not collide

**Lane:** art · **Tier:** 2 · **Depends on:** B57 (the battle HUD in the new design)
**Scorecard:** `queue/scorecards/b67-the-battle-hud-panels-do-not-collide-scorecard.md`
**Filed by:** Evo, after looking at the live frame the B58 probe captures.

## The gap

The battle HUD's **panels are on the design's boxes** (B57, done) — but
inside two of them the **text collides with itself**. The live frame:

**The power panel** (458, 536) 610 × 166:
- the heading `Power` and the heading `Items` are drawn **on top of each
  other**, so they read as one smeared word;
- both headings sit **over the segmented bar**, and `Power 60` is written
  across the bar's left end;
- the scale's labels `0 · 100 · 200 · 300 · 400` **overlap one another** —
  `100` and `200` are on top of each other.

**The wind panel** (540, 16) 200 × 90:
- the dial's ring is drawn **through** the `right` label underneath it, so
  the two read as one mark.

**The chat line panel** (360, 478) 330 × 48 renders as an **empty box with
a lone dash** — not the server's last line, and not a legible placeholder.

None of this is visible to the current tests: B57 asserts the panels' boxes
and the values they carry, and B58 asserts the scene. **Nothing asserts that
the HUD's own text does not collide.** B65 did exactly that for the ready
room — "all text rects are visible, fully inside their panel, and the
pairwise overlap list is empty" — and the battle HUD never got the same
check.

## What must be true

1. **No two pieces of text in the HUD overlap.** A test computes every
   text rect in every HUD panel and asserts the pairwise overlap list is
   empty — the check B65 does for the ready room, applied to the battle HUD.
2. **Every HUD text rect is inside its own panel** and fully readable
   (nothing clipped, nothing under another element).
3. **The power panel reads**: the `Power` heading, the `Items` heading, the
   segmented bar, the scale (`0 · 100 · 200 · 300 · 400`), the shot
   buttons, the item buttons, `Skip` and `Fire` are all legible and in the
   design's order, and the scale's labels do not touch.
4. **The wind panel reads**: `Wind 5`, `Blowing east`, the force bar and the
   direction (`right`) are legible, and the dial does not sit on the text.
5. **The chat line shows the server's last line**, or a legible placeholder
   — never a lone dash in an empty box.
6. **A screenshot of the live battle** shows the fixed frame, and the HUD's
   panels still sit on the design's boxes (B57's positions do not move).
7. The gate is green.

## Out of scope

- The HUD's **arrangement** (B57, done — the boxes do not move).
- The **scene** (B58, done).
- The rules and the server's values.

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app@users.noreply.github.com>
