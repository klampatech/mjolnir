# B76 — the battle HUD has no empties and no doubled labels

**Lane:** art · **Tier:** 2 · **Depends on:** B57, B67
**Scorecard:** `queue/scorecards/b76-the-battle-hud-has-no-empties-and-no-doubled-labels-scorecard.md`
**Filed by:** Evo, after playing the live game on 2026-12-29 and measuring it.

## The gap

The battle HUD prints the same label twice, and three places that should
carry a value carry a dash instead.

Measured on 2026-12-29 in the live frame, the power panel's text was:

    HP 1100 — Delay 520  Empower  Delay: 150  Items ◆ Empower  Delay: 150
    Power  **Power 70**  0 · 100 · 200 · 300 · 400  1  2  SS  Empower  Skip  Fire

`Power` appears **twice**, and the wind panel printed `Wind 5` as its
heading and `Wind +5` as its bar label. The moon panel read
**`Shifts in — turns`** — an em-dash where the number belongs. The chat line
read `No chat yet` and rendered as a **black box floating in the middle of
the battlefield**, over the scene.

B67 closed on the claim that the HUD's text no longer collides. It fixed the
scale's overlapping labels; the doubled heading and the three dashes are
still there, and B67's own criterion was checked against the wrong text.

## What must be true

1. no panel in the battle HUD prints the same label twice — the power panel says `Power` once
2. the wind panel's heading and its bar label do not both carry the force
3. the moon panel shows the NUMBER of turns until the moon shifts, or states plainly that there is none — never an em-dash
4. the chat line is either the server's last line or a legible placeholder, and it never renders as an opaque box over the battlefield
5. a test asserts, for a live match, that no two HUD elements have the same text and that no HUD element's text contains an em-dash
6. the battle frame's scene is never covered by an opaque HUD element (the chat line included)
7. the gate is green

## Out of scope

the battle HUD's ARRANGEMENT — B57 owns that and it is done.
