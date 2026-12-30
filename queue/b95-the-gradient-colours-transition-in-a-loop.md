# B95 — the gradient's colours transition in a loop

**Lane:** art · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b95-the-gradient-colours-transition-in-a-loop-scorecard.md`
**Filed by:** Evo, 2026-12-29, from Kyle in Discord `#mjolnir`.

## The gap

The menu background's gradient **rotates** — `client/styles.css` puts a
1520 × 1520 `linear-gradient(160deg, dusk 20%, plum 52%, clay 80%)` behind
the menus and spins it with `mjolnir-gradient-spin` on a 48-second loop.

But a rotating gradient is a gradient whose **colours never change**. The
stops are always dusk → plum → clay; only the gradient's angle moves.

Kyle: *"i had an idea for the gradient colors to slowly transitition in a
loop."* The idea is the good one: the **colours** drift, stop by stop, from
one set to the next and back, forever. The frame is never still, and it is
still one slow motion in the design's language.

## What must be true

1. **The colours transition.** The background gradient's colour stops morph
   into the next set and loop forever, with **no visible seam** at the
   wrap-around. The gradient's stop **positions** stay where the design
   puts them (20 % / 52 % / 80 %).

2. **It is slow and it never strobes.** A cycle is tens of seconds (the
   design's motion language — the gradient's spin is 48 s), and no stop
   jumps: the eye reads a slow dawn, not a flicker.

3. **One system for every menu.** The title, the server select, the lobby,
   the ready room, the shop, the settings, the results, the help and the
   credits all share the same transitioning background — not a per-screen
   variant.

4. **Reduced motion stops it.** `prefers-reduced-motion: reduce` and the
   settings' "Reduce motion" hold the gradient still (at its base colours),
   and the existing `is-still` path keeps working.

5. **It costs no frame budget.** The transition is CSS-driven (animated
   registered custom properties, or two stacked gradients cross-fading) —
   **not** a per-frame JS loop. The game's own render budget is unchanged.

6. **The evidence is the pixels.** A committed probe samples the
   background's colour at two moments and proves it changed, plus a
   committed screenshot pair of the same screen at two moments. The gate is
   green.

## Out of scope

- the character-select tint (B96 owns that);
- the frame's size (B94 owns that);
- the battle scene's sky — that is the level themes (B90).

## Note

CSS cannot animate a gradient's colour stops without **registered custom
properties** (`@property --x { syntax: "<color>" }`), which is the clean
way to do it; the alternative is two stacked gradients whose opacity
cross-fades. Either is fine — but it must work in **all three engines**
(chromium, webkit, firefox), and it must not be a JS animation loop.
