# B130 — the in-game menu covers the game screen — no HUD behind the settings

**Lane:** art · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b130-the-in-game-menu-covers-the-game-screen-scorecard.md`
**Filed by:** Evo, 2026-12-31, from Kyle's playtest of the deployed build.

## What Kyle said

*"Settings from in game menu > settings shows the in game HUD behind the settings menu"*

## The gap

Reproduced live on the deployed build (2026-12-31): the settings screen is
`position: relative; z-index: 2` with **`background-color: rgba(0, 0, 0, 0)` and no
`background-image`** — there is no backdrop at all, and the battle HUD is still
`visibility: visible; opacity: 1` underneath it.

⇒ **Every HUD element bleeds through the menu**: the moon-disk panel and the key
hints behind the *Settings* title, the wind panel and its dial behind *Display*,
the turn timer and the Help/Pause/Chat/Spectate toolbar behind *Controls*, the
turn order and the `32° (10-55)` aim instrument behind *Sound*, and the HP bar,
the power gauge and the shot-type buttons behind the *Save changes* button.

⇒ **This is also the "various hud elements overlap" Kyle saw** — measured with the
repo's own rule (pairwise text-rect overlap) the **standalone battle HUD has NO
overlap at 1024×768, 1280×720, 1440×900, 1550×1150 or 1920×1080**; the only
"overlaps" are the aim gauge's own layered SVG parts (`arc-track`/`arc-clamp`/
`arc-band`/`arc-tick`/`arc-marker`), which are intentional. The collision is the
**menu over the HUD**.

## The criteria

1. the in-game settings and pause overlays are **opaque over the game screen** — the HUD is not visible through them (a backdrop or an opaque screen background, not `rgba(0,0,0,0)`)
2. the HUD is **hidden** (not merely covered) while an in-game menu is open, so it cannot bleed through a translucent backdrop either
3. the three settings panels (Sound / Display / Controls) and the *Back* and *Save changes* buttons sit **within the menu's own bounds** and overlap neither the HUD nor each other
4. a browser probe asserts it: with the settings open over a live match, **no HUD element is visible** — every HUD panel is hidden or fully covered — and the menu's own panels have no pairwise overlap
