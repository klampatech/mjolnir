# B50 — the playtest sweep: every scenario, before Kyle sees it

**Lane:** infra · **Tier:** 2 · **Depends on:** B45, B46, B47, B49, B52, B53, B59, B60, B61, B62, B63, B64, B65, B66, B67
**Scorecard:** `queue/scorecards/b50-the-playtest-sweep-scorecard.md`

## Goal

Kyle: *"Before you hand it to me, you better have tested every scenario
of it and ensured it's 100%."*

That is the bar for the HAND-OVER, not for the code. Nothing goes to Kyle
until this bead's matrix is green, with the evidence attached.

"Every scenario" means a **written matrix**, not a vibe. The matrix
lives at `docs/playtest/matrix.md` and every row must be green before the
hand-over.

## The matrix

### The flows (each from a cold load, in a real browser)

1. title → Play → lobby → join a room → ready → battle → results → lobby
2. title → Store → back
3. title → Settings → change a setting → reload → the setting persisted
4. title → Help → the key bindings are listed → back
5. title → Credits → back
6. title → Exit → the tab closes cleanly
7. a reload at every point in the flow (six reloads, one per screen)
8. a back button from every screen that has one

### The gameplay

9. a single player fires and the shot resolves (the server's)
10. two players take turns in one room (B49)
11. a shot that hits, and a shot that misses
12. the true-angle band: an in-band shot and an out-of-band shot differ
13. the delay economy: the turn order follows the cells
14. the wind changes between turns
15. the terrain keeps its craters across a whole match
16. the items: a player has an item and uses it
17. the match ENDS: a winner is declared and the results screen is right
18. the results screen shows the score, the winner and the gold, and a
    way back to the lobby

### The edges

19. a player joins a full room (8 players) and is refused
20. a player joins mid-match and is put on the next turn
21. a player disconnects mid-turn; the match survives
22. a player reloads mid-turn; the match survives
23. the server restarts mid-session; the client recovers or fails
    honestly
24. a malformed frame from a client does not take the server down
25. two clients with the same display name are still two players
26. the browser tab is closed while a shot is in flight

### The browsers

27. **Chromium** — the whole matrix
28. **WebKit** — the whole matrix (Kyle plays on a Mac; Safari is a
    first-class target, not an afterthought)
29. **Firefox** — the whole matrix

### The look

30. every screen renders with no console errors and no missing assets
31. the frame's pixels are inspected, not the DOM: the title, the room,
    the battle and the results each get a screenshot that a human has
    LOOKED at and said yes

## Acceptance criteria — every one must PASS

1. **the matrix exists** at `docs/playtest/matrix.md`, one row per
   scenario, with a column for the result and the evidence
2. **every row is green**: the matrix's rows are all PASS, and each row
   names the tool that proved it
3. **the sweep is a script**: `scripts/playtest.sh` runs the whole matrix
   headlessly (all three engines) and exits non-zero if any row is red —
   so the sweep can be re-run on every merge, not only before the
   hand-over
4. **the three engines pass**: the matrix is run in Chromium, WebKit and
   Firefox, and a row that fails in one engine is a failure
5. **the pixels were looked at**: the four screenshots are committed as
   evidence under `docs/playtest/` and a human (the agent) has examined
   each one and recorded the verdict
6. **the multiplayer rows are green**: B49's matrix is a subset of this
   one and is not waived
7. **the gate is green**

## Files (the ownership boundary)

- `docs/playtest/matrix.md`, `docs/playtest/*.png` — the evidence
- `scripts/playtest.sh` — the sweep
- `tests/` — the assertions

## Out of scope

- Fixing the art. If the sweep finds a visual defect, it files a bead and
  the row stays RED until the bead lands.
- Matchmaking.

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app[bot]@users.noreply.github.com>
