# B52 — the exit closes the tab

**Lane:** client · **Tier:** 2 · **Depends on:** B40 (complete UI)
**Scorecard:** `queue/scorecards/b52-the-exit-closes-the-tab-scorecard.md`
**Filed by:** B50 (the playtest sweep) — a genuine gap found by the sweep.

## The gap

The title screen's `exit` menu item emits `onExit` (`client/ui/title.js`
`activate`), but no handler is registered for it (`client/boot.js`
registers `onStore/onSettings/onHelp/onCredits/...`, not `onExit`). So
clicking Exit does nothing — the tab does not close cleanly (B50 matrix
#6).

## What must be true

1. Clicking Exit closes the tab cleanly (a `window.close()` path, or the
   documented exit behaviour for a hosted build), with zero console
   errors.
2. The exit control stays keyboard-reachable (B40's menu invariant).

## Out of scope

- The other menu items (proven in B50 #2/#4/#5). Matchmaking.

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app[bot]@users.noreply.github.com>