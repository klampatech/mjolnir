# B61 — the Credits panel never opens

**Lane:** client · **Tier:** 2 · **Depends on:** B40 (complete UI), B55 (title screen)
**Scorecard:** `queue/scorecards/b61-credits-never-opens-scorecard.md`
**Filed by:** B50 (the playtest sweep) — a genuine flow gap found by the sweep.

## The gap

`client/ui/title.js` `activate("credits")` (and the menu button's handler) sets
an internal `creditsOpen = true` and emits `onCredits`, but `client/boot.js`
wires `onCredits` to a no-op and nothing re-renders, so the credits panel
(`[data-credits="true"]`) never appears and its close control never exists.
B50 row 5 (and row 8) fail on this once the title menu item is reachable (B59).

## What must be true

1. title → Credits opens the credits panel with its content, and its close
   control returns to the title.
2. The title re-renders on the credits toggle (the screen receives the state).

## Out of scope

- The title menu overflow (B59); the Help close (B60).
