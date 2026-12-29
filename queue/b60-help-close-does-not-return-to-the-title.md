# B60 — the Help close control does not return to the title

**Lane:** client · **Tier:** 2 · **Depends on:** B40 (complete UI), B47 (flow)
**Scorecard:** `queue/scorecards/b60-help-close-does-not-return-to-the-title-scorecard.md`
**Filed by:** B50 (the playtest sweep) — a genuine flow gap found by the sweep.

## The gap

`Help` opened from the title is a SCREEN (`client/app.js` flow: title → help),
but the help screen's close control is wired to `options.onClose`, which
`client/boot.js` maps to `flow.closeOverlay()`. With no overlay open that is a
no-op, so the Help screen cannot be left (its Escape handler calls the same
`onClose`). B50 row 4 (and row 8) fail on this once the title menu item is
reachable (B59).

## What must be true

1. title → Help shows the key bindings and its close control (or Escape)
   returns to the title.
2. A criterion naming a browser is checked in a real headless browser.

## Out of scope

- The title menu overflow (B59); the Credits panel (B61).
