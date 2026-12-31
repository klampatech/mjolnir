# B126 — the battle HUD's controls do not print on top of the turn timer

**Lane:** art · **Tier:** 2 · **Depends on:** B116
**Scorecard:** `queue/scorecards/b126-the-battle-huds-controls-do-not-print-on-top-of-the-turn-timer-scorecard.md`
**Filed by:** Evo, 2026-12-31, from Kyle in Discord `#mjolnir`: *"Probably attack
those 8 first then we can continue on the warden."*

## The gap

**This is the one REAL defect among the eight false playtest rows.**

The browser playtest matrix's row **P10** measures the battle HUD's text
boxes and reports an overlap:

> `77 pieces of HUD text were measured and 1 of them overlap another
> piece of text ([{'a': '0:20', 'b': 'Spectate', 'aPanel': 'timer',
> 'bPanel': '', 'overlapX': 18, 'overlapY': 18, 'area': 324}])`

It was measured directly in a real browser at 1280×720 on 2026-12-31:

| element | x | y | w | h |
|---|---|---|---|---|
| the turn timer `0:20` | **1112** | 27 | 132 | 36 |
| the `Spectate` button | **1050** | 20 | 80 | 25 |
| the whole controls toolbar | 760 | 20 | **370** | 25 |

`Spectate` (x 1050→1130) overlaps the timer text (x 1112→1244) by
**18 × 18 px** — exactly the `overlapX: 18, overlapY: 18` the harness
reported. The player reads a number printed on top of a button label.

### Why it appeared

**B116** ("the in-match keys are the original's") added a `<kbd>` key-hint
badge inside each toolbar button, showing the key that opens it — `H` for
help, **`Escape`** for pause, `T` for chat. The `Escape` badge is far
wider than a single character, so the toolbar grew from ~176 px to
**370 px**. The toolbar starts at `left: 760px`, so it now runs to
**1130px** — and the **turn timer panel starts at `left: 1100px`**
(`client/ui/hud.js`, the timer panel at 1100 × 16, 156 × 90).

B116's own scorecard passed, because nothing then measured the toolbar
against the timer. The playtest matrix did, and the report is right.

### The committed report on `main` does NOT show this yet — it is stale

`docs/playtest/playtest-matrix.json` on `main` reports **P10 TRUE** and
**57** pieces of HUD text. That report was measured at **`a80e891`**, which
is *before* B115/B116/B117. At that commit `client/ui/battle.js` had
**zero** `key-hint` references, so the toolbar was narrow and nothing
overlapped. At `main` today the same file has **seven**, and a fresh
measurement gives **77** pieces and the overlap above.

So the report on `main` is **not evidence that this is fixed** — it is a
report from before the defect existed. `ops/watchdog/mjolnir-bar-watch.sh`
already refuses it: `report_current()` requires the report's commit to be
an ancestor of the deployed build **with the code outside `docs/playtest`
unchanged**, and B116 changed that code, so the report is rejected and the
bar reports "not met".

**The fix must prove the fix, not cite the report.** A scorecard that
cites `main`'s stale P10 row as proof of a fix is citing a measurement of
a different build — and the committed matrix still reads **P10 FALSE**,
because it was measured before this fix.

**But this lane does not regenerate the matrix.** `tests/browser/
playtest_matrix.py` and `docs/playtest/*` are the INFRA lane's files
(B125, B113), and a lane may not touch another lane's files — so the
regeneration belongs to **B113**, which already depends on this bead.
The division is clean:

- **this bead (art)** proves the layout fix with **its own probe** —
  `tests/browser/b126_probe.py` measures the toolbar's box against the
  timer readout's box in a real browser at 1280×720, and the overlap
  list is empty;
- **B113 (infra)** regenerates the committed matrix on a build that
  includes this fix, and the report's P10 row turns TRUE then.

⇒ **So this bead closes on its own probe, and the committed matrix
follows.** Waiting here for a report this lane cannot write would be a
deadlock: B113 is blocked on this bead, and this bead would be blocked on
B113.

### The rule

The battle HUD is a **fixed 1280 × 720 design stage** whose panels are
placed by absolute coordinates (`client/ui/hud.js` lays out the moon
panel, the timer panel at 1100/16, the mobile label, the chat line, the
power panel, the wind panel and the turn-order panel that way). **No HUD
element may overlap another.** That is P10's proposition and it is the
design's own rule — the HUD is a layout of fixed regions, and a control
that grows past its region lands on a readout.

**The fix must not move the timer.** The timer panel is at 1100 because
the original's turn timer sits in the top-right corner, and B82 put it
there deliberately. **The toolbar is what grew, so the toolbar is what
moves** — the key hints are the new thing and they are what made it
370 px wide.

## What must be true

1. **No HUD text overlaps any other HUD text.** The playtest matrix's
   P10 row is **TRUE** after the fix, measured in a real browser at
   1280×720, with the overlap list empty. The matrix's own report is
   the evidence: no `overlapX`/`overlapY` pair survives.
2. **The turn timer stays where the original put it.** The timer panel
   is still at `left: 1100px, top: 16px, 156 × 90` in
   `client/ui/hud.js`, and its readout (`0:20`) still reads at
   **x ≥ 1100** — verified by measurement, not by reading the constant.
3. **The four toolbar controls stay reachable and legible.** `Help`,
   `Pause`, `Chat` and `Spectate` are all visible, none is clipped, and
   none is covered by the timer panel. The key hints (`H`, `Escape`,
   `T`) are **still shown** — B116's key hints are the feature and they
   are not to be removed to make the bar fit.
4. **The fix is a layout fix, not a deletion.** The toolbar is
   repositioned or re-flowed so it fits the space between the HUD's
   panels. **No control is removed, no key hint is removed, and no HUD
   panel is moved out of its region.**
5. **The other three toolbar buttons are unaffected.** `Help` and `Chat`
   sit at `x < 1050` and do not overlap anything; a test asserts the
   whole toolbar's bounding box lies clear of the timer panel's box, so
   a fix that only nudges the last button and leaves the toolbar's box
   overlapping does not pass.
6. **A test proves it in a real browser.** The overlap is a **rendered
   geometry** fact — it cannot be asserted from source constants, because
   the width depends on the font and the hint badges. A browser test
   measures the boxes of the timer readout and of each toolbar button
   and asserts they do not intersect.

## The lane's own notes

`client/ui/battle.js` owns the toolbar; `client/ui/hud.js` owns the
timer panel. **The timer panel is not to be moved** (criterion 2). The
art lane owns both files, so this is one lane's work.

Do **not** "fix" P10 by changing the harness. Seven of the eight false
rows are harness bugs and belong to **B125** (infra lane); P10 is real
and it is this bead.
