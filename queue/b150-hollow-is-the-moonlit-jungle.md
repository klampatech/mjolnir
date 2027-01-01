# B150 — Hollow is the moonlit jungle

**Lane:** art · **Tier:** 2 · **Depends on:** B144, B146, B147, B148, B149, B161
**Scorecard:** `queue/scorecards/b150-hollow-is-the-moonlit-jungle-scorecard.md`
**Filed by:** Evo, 2027-01-01, from the newest level mock-ups
(`docs/design/mockups/2027-01-01-level-mockups.html`).

## The design of record

The mock-up is **one HTML file** with all eleven levels in it, and it is
the design of record for the levels. Open it, pick this level, and read
its four design notes:

| the mock says | |
|---|---|
| **Setting** | Moonlit canopy with a half-buried stone idol. |
| **Animation** | The idol’s eyes wake and dim, vines sway, fireflies pulse and a pair of eyes blinks in the brush. |
| **Front frame** | Oversized fern fronds in all four corners give the deepest sense of looking through the jungle. |
| **Lighting and risk** | Cyan drop shadow against deep teal. Fireflies stay above the ground line and well below shot brightness. |

This level is mock level **#1** — the mock's own `#level-1` hash —
and its sun is at **`[330, 190, 70]`** (x, y,
radius). Its theme is **`moonlit-jungle`** and its map is **Hollow**.

## The gap

The game's `Hollow` level is the **first** version of the mock-up, ported
into the scene system. The mock-up has since been revised — this is the
**fourth** version, and it changed this level:

> Jungle: rooted trees and a carved head seated on temple steps.

Concretely, the mock draws, for this level:

- **far:** the deep teal ridge and the low bushes
- **middle:** **rooted trees** — trunks that stand on visible roots — and **a carved head seated on temple steps**, with vines down its cheeks
- **live:** **the idol's eyes waking and dimming**, **vines swaying**, **fireflies pulsing**, and **a pair of eyes blinking in the brush**
- **front frame:** **oversized fern fronds in all four corners**, so the frame reads as looking *through* the jungle
- **air (particles):** fireflies that pulse on their own phase, staying above the ground line and well below shot brightness

and a sun of its own, where the game draws one fixed 120 px disc on the
horizon for every level.

## What the bead must fix

1. **Every layer is the mock's.** The far, middle, live and front-frame
   layers of this level are the mock-up's own drawing, ported into
   `art/src/scenes/moonlit-jungle.js`. Every element listed above is present and
   placed where the mock puts it.
2. **The air matches.** This level's particles are the mock-up's `air` for
   this level — the same count, colour, drift and depth — and they **stop
   under reduce motion**.
3. **The sun is the mock-up's sun**, at `[330, 190, 70]`
   — the position *and* the radius. (B144 supplies the mechanism; this
   bead supplies the value for this level.)
4. **The props are the mock-up's**, and each one belongs to its own column
   and vanishes when that column is carved. Scenery is never solid.
5. **The comparison.** A headless-Chromium probe renders the game at this
   level's map (motion stopped) at 1280x720 and compares it with this
   level's committed reference frame,
   `docs/design/mockups/2027-01-01-level-mockups/level-1.png`. This
   level must be the **nearest of all eleven** to its own reference frame —
   the identity matrix — and the frame distance must be inside the
   threshold B146 calibrated. The side-by-side PNG goes to
   `docs/playtest/`.
6. **The design notes are recorded** in this bead's scorecard and in the
   scene's own comment, so the next reader knows what the level is.

## Constraints

- **Light is painted, not glowed** (B58). The mock-up's `glow()` is a
  radial gradient; the repo's rule is that light is PAINTED — concentric
  discs and layered washes, no radial gradient, no shadow blur, no
  breathing glow. The v1 mock-ups were ported the same way; this is that
  precedent, not a new rule.
- **The front frame** stays at the top and the corners, has no collision,
  and fades to 25% when a shot passes behind it.
- **Only the heightmap is solid.** Surface props belong to their column;
  background scenery is never solid.
- **The terrain is the map's real profile** from the repo — the mock-up
  uses it too.
- **At most three fully-saturated things in frame.** Scenery glows stay
  smaller and dimmer than player accents and shots.
- **This bead touches one level.** No other theme, map, scorecard or bar
  membership changes.
