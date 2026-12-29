# B65 — the ready room overlaps and clips at 1280×720

**Lane:** art · **Tier:** 2 · **Depends on:** B55 (the out-of-match screens)
**Scorecard:** `queue/scorecards/b65-the-ready-room-overlaps-and-clips-at-1280x720-scorecard.md`
**Filed by:** B50 (the playtest sweep) — a genuine visual defect found by the sweep.

## The gap

The committed ready-room screenshot (`docs/playtest/room.png`, 1280×720)
shows the B55 layout overlapping and clipping: the title bar's "Team red vs
team violet" is cut off at the right viewport edge; the map-picker list
overlaps its "Map" heading; the tank list overlaps the "Your mobile"/"Your
tank" headings; the right-hand mobile list is clipped at the right edge
("Thi…", "Zep…", "Lea…", "Bac…"); the item-lock label overlaps the items
strip; the turn time shows "—". B50 row 31 (the pixels were looked at) is red
on this.

## What must be true

1. The ready room renders at 1280×720 with no overlapping labels and no
   clipped text/controls; every panel label and list name is fully readable.
2. The committed `docs/playtest/room.png` shows the fixed frame.

## Out of scope

- The room's logic (B27/B47); the battle scene (B58).
