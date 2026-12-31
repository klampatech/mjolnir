# B116 — the in-match keys are the original's

**Lane:** art · **Tier:** 2 · **Depends on:** B97, B115
**Scorecard:** `queue/scorecards/b116-the-in-match-keys-are-the-originals-scorecard.md`
**Filed by:** Evo, 2026-12-30, from Kyle in Discord `#mjolnir`: *"the actual
in-game in-match controls and UI should function just like in gunbound …
the in-game in-match controls and UI should function just like in gunbound:
thor's hammer."*

## The gap

B97 made the keyboard **work** — a global dispatcher, eight bindings, the
whole match playable without a mouse, the Help list and the settings
screen reading one list. That work stands and its scorecard is real.

But the eight bindings are **ours**: aim left, aim right, power up, power
down, fire, chat, help, pause. The original's in-battle keys were:

> **Space Bar** — Shoot in Slice and Sniper.
> **Up and Down** — Adjusts angle.
> **Left and Right** — Face direction. Move when it's your turn until your
> movement bar runs out.
> **Left Mouse Button** — Drag Shot attack.
> **F1 to F6** — Uses your items in the appropriate slot.
> **F11** — Takes screenshot of the screen.

*— the GunBound FAQ/Strategy Guide (Neoseeker), 2003–2004*

⇒ **The angle was the up/down arrows, the shot was the space bar, and the
items were F1–F6.** Ours has no space bar, no arrow-key angle, and no
function keys — and it has two bindings (aim left/right, power up/down)
that the original had no gesture for at all.

## What must be true

1. **The default bindings are the original's**, for the in-battle actions:

   | Action | The original's key |
   |---|---|
   | charge and shoot | **Space** |
   | the angle, up and down | **↑ / ↓** |
   | the facing direction and the movement | **← / →** |
   | the six item slots | **F1 – F6** |
   | the option menu | **Esc** |

2. **The bindings stay rebindable.** B97's rule is untouched: the Help
   overlay, the settings screen and the dispatcher read **one** list, a
   rebind takes effect at once, and a key pressed in a text field is a
   letter. The original's keys are the **defaults**, not a hard-coding.

3. **↑ and ↓ move the angle by 1°** — the step is **ours** (the original's
   step is unrecovered; the guides say only "adjusts angle") and it is in
   `spec.md` §4.1. The angle is clamped by the mobile's own clamp, and
   the true-angle band still shows where the shot will do real damage.

4. **← and → face the mobile and move it**, exactly as the original's
   did: the direction changes the mobile's facing, and the movement is
   bounded by the movement bar. The left/right arrows are **not** an aim
   nudge — the aim is the angle scale and the mouse.

5. **F1–F6 use the six items**, and **F11 takes a screenshot** — the
   browser's own F11 is the browser's, so the game's F11 must not fight
   the browser's (a browser game cannot own F11; the bead's honest
   resolution is that the **item** keys are F1–F6 and the screenshot is
   left to the browser, labelled).

6. **Esc opens the option menu in battle** (B117 builds the menu); Esc
   still closes the overlays and goes back on the menus, as it does now.

7. **Every other binding still works.** Chat, help and pause keep their
   own keys (ours — the original's chat was a text box at the bottom of
   the screen, not a key), and the mouse path is untouched.

8. **The Help list and the settings screen are still the truth**, and they
   now show the original's defaults.

9. **A whole match is still playable with the keyboard alone** (B97's
   criterion 2 still holds with the new defaults), and the probe that
   plays it sends **no mouse events**.

10. **The gate is green.**

## Out of scope

- the charge itself — B115;
- the option menu and the three shooting modes — B117.

## Note

B97's evidence stays true: the dispatcher, the one source of truth, the
"typing is never a command" rule, the keyboard-only match. What changes
here is **which keys are the defaults** — because the DoD says the
in-match controls function like the original's, and the original's keys
were the space bar, the arrows and the function keys.
