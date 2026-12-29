# B58 — the battle scene in the new design: a place, not a gradient

**Lane:** art · **Tier:** 2 · **Depends on:** B54, B24, B34, B35, B36, B46
**Scorecard:** `queue/scorecards/b58-the-battle-scene-in-the-new-design-scorecard.md**

## Goal

Kyle's design shows the battle as a **place**: a sunset over water, a palm
at the left, a ship at the right, a sun on the horizon, fireflies, and a
satellite hovering overhead. The current scene is a five-band gradient with
parallax ridges (B24) and a title-screen composition (B45).

The design of record is `docs/design/2026-12-29-ui-mockups.md` §8.5 and §9;
the exact markup is `docs/design/mockups/09-battle-hud.html` and
`11-battle-hud-spec.html`. **Translate it; do not re-imagine it.**

## What the design says about the scene

> **Level background** — Placeholder stage; unique per level. Palm sways,
> water glints, ship bobs, fireflies.
>
> **Mobiles** — Placeholder mobile art. Final art keeps the gold rim on the
> sunset side; 2.8 s idle bob.
>
> **Satellite** — Thor hovers, 4 s loop. Beam strike effect to be designed.
>
> **Trajectory** — Dashes flow along the arc. Mock shows the full arc; decide
> how much players see.

And from the style guide: **"Light is painted — hard-edged rims from a clear
source. No soft glows or spotlight blobs."** and **"Slow and cozy — ambient
motion stays gentle and never competes with play."**

The scene's own ink is a colder set than the menus': `#14181d`, `#eef3f6`,
`#08222b`, `#7ee7ff`, with the sunset's own `#c4553f` and `#a92d1c`.

## What already exists — do not rebuild it

| Bead | What it owns |
|---|---|
| B24 | the renderer, the terrain, the parallax layers, the lighting |
| B34 | the renderer drops position and the lit side |
| B35 | the accent as a detail of the model |
| B36 | the lighting that separates the shapes |
| B45 | the sky's composition, borrowed from `art/src/title-art.js` |
| B46 | the scene comes alive — the motion, the particles, the life |

**B46's "the scene comes alive" is this bead's closest sibling.** Read its
scorecard before you start: B58 replaces *what the scene is made of*, and
B46's motion is what makes it move. Do not re-derive B46's motion work.

## The acceptance bar

A player in a match is standing somewhere: a lit horizon, a palm, a ship,
water, fireflies, and two near-black mobiles with a warm gold rim on the
sunset side. The sun is behind them; the rim is on the side the sun is on.

## Acceptance criteria — every one must PASS

1. **the sky is the design's**: a live screenshot shows the sunset — the sky
   separated by value AND by atmosphere, the sun a lit disc on the horizon,
   and the warm side of the frame reading warmer than the cool side. The
   old five-flat-bands sky is gone
2. **the stage has a place in it**: the scene shows a horizon, ground/water
   and at least **three** parallax layers that move with the camera — the
   palm, the ship and the far ridge — and B24's parallax offsets still scale
   with the camera
3. **the palm sways (7 s), the ship bobs (6 s), the water glints (5 s) and
   the fireflies drift (8 s)**: a test asserts each loop is registered with
   the design's duration, and that **Reduce motion** (B54's mechanism) stops
   all of them
4. **the mobiles carry the rim on the sunset side**: the gold `#ffd56a` copy
   of the silhouette sits behind the black shape, offset about 3 % toward the
   light, hard edge, no blur — and it **mirrors** when the character faces
   the other way. A live probe asserts the rim pixels sit on the sunlit side
   of each mobile and that the two mobiles' rims are on opposite sides when
   they face each other
5. **the mobiles bob (2.8 s)** and the satellite hovers (4 s): both are
   registered with the design's durations, and the satellite's beam is a
   4 s loop
6. **the trajectory reads**: the shot's arc is drawn with **dashes flowing
   along it**, and a test asserts the dashes animate; how much of the arc a
   player sees is the game's call — but the arc is the server's, not a local
   guess
7. **light is painted, not glowed**: a screenshot shows hard-edged rims and
   **no soft glow or spotlight blob** — the old `glow`/`shadowBlur` washes
   are gone
8. **the scene's ink is the design's**: `#14181d`, `#eef3f6`, `#08222b`,
   `#7ee7ff` appear as palette tokens, and no literal colour appears in
   `client/render/` or `client/ui/`
9. **the stage is per level**: the stage's own sky and scenery come from
   the level's data, and the stage 1 sky is `#625d8c`'s neighbour in the
   palette — a test asserts two stages render differently
10. **the frame still reads**: the scene never fights the HUD — B45's
    `overlaps` assertion still passes, and the scene's focal point (the
    mobiles) is never hidden behind an instrument
11. **the layout holds at 1280 × 720 and 1920 × 1080**
12. **the gate is green**

## Files (the ownership boundary)

- `client/render/canvas2d.js`, `client/render/terrain.js`,
  `client/render/lighting.js`, `client/render/parallax.js`,
  `client/render/particles.js`
- `art/src/` — the stage and scenery art (the palette's home)
- `art/palette.json`, `art/src/palette.js` — the scene's new tokens
- `tests/` — this bead's own tests

**Not this bead's:** `client/ui/*` (the instruments are B57); `server/`;
`shared/`; any measured rule. **The art stays vector** — the art pipeline
produces paths, not rasters (`docs/style-bible.md` §8).

## Out of scope

- The instruments — B57.
- The **final** mobile art: the design's own note says the mobiles are
  placeholders. This bead gives them the rim and the bob, not their final
  shapes.
- The satellite's beam-strike effect — the design says *"to be designed"*.
- Any change to the rules, the physics or the server.

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app@users.noreply.github.com>
