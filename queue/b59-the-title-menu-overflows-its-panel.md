# B59 — the title menu overflows its panel and clips five menu items

**Lane:** art · **Tier:** 2 · **Depends on:** B55 (the out-of-match screens)
**Scorecard:** `queue/scorecards/b59-the-title-menu-overflows-its-panel-scorecard.md`
**Filed by:** B50 (the playtest sweep) — a genuine visual/interaction gap found by the sweep.

## The gap

At 1280×720 the title screen's nav renders as a vertical stack of six 246 px
buttons inside the 780×84 cut-paper panel (`client/ui/title.js` places the
panel at 250,552 with inline flex; `client/styles.css` overrides `nav` to a
flex column and `nav button { min-width: 246px }`). The nav column is
272–274 px tall, so only `Play` is visible/hit-testable inside the panel;
`Store`, `Settings`, `Help`, `Credits` and `Exit` render below the panel and
are clipped / behind the title root. B50 rows 2–6 and 8 fail on this; the
title screenshot shows the clipped menu.

## What must be true

1. All six title menu items (Play, Store, Settings, Help, Credits, Exit) are
   visible inside the menu panel at 1280×720 and reachable by a real pointer
   click (nothing intercepts the click).
2. The title screen's screenshot (`docs/playtest/title.png`) renders the full
   menu with no clipped items, and the Store/Settings/Help/Credits screens
   can be entered from the title.

## Out of scope

- The screens behind the menu (B55/B56); the Exit handler (B52); the Help
  close wiring (B60); the Credits re-render (B61).
