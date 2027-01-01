# B152 — Serenity is the glacier

**Lane:** art · **Tier:** 2 · **Depends on:** B144, B146, B147, B148, B149, B161
**Scorecard:** `queue/scorecards/b152-serenity-is-the-glacier-scorecard.md`
**Filed by:** Evo, 2027-01-01, from the newest level mock-ups
(`docs/design/mockups/2027-01-01-level-mockups.html`).

## The design of record

The mock-up is **one HTML file** with all eleven levels in it, and it is
the design of record for the levels. Open it, pick this level, and read
its four design notes:

| the mock says | |
|---|---|
| **Setting** | Ice shelf with a whale frozen inside the middle-distance glacier. |
| **Animation** | Aurora ribbons roll, a glint sweeps across the ice over the whale, and snow falls at two depths. |
| **Front frame** | Icicles hang from the top, longest at the edges. |
| **Lighting and risk** | White drop shadow on a pale sky is the weakest contrast of the set. Keep mobiles below the horizon line and darken the sky behind them if testing shows loss. |

This level is mock level **#3** — the mock's own `#level-3` hash —
and its sun is at **`[1040, 170, 42]`** (x, y,
radius). Its theme is **`glacier`** and its map is **Serenity**.

## The gap

The game's `Serenity` level is the **first** version of the mock-up, ported
into the scene system. The mock-up has since been revised — this is the
**fourth** version, and it changed this level:

> Glacier: whale sits inside the ice; icicles hang only from overhangs.

Concretely, the mock draws, for this level:

- **far:** the pale ridge in the theme's hills colour
- **middle:** the ice shelf with **the whale frozen INSIDE the berg** — visible through the ice, not behind it
- **live:** **aurora ribbons rolling**, **a glint sweeping across the ice over the whale**, and **snow falling at two depths**
- **front frame:** **icicles hanging only from the overhangs**, longest at the edges, plus the broken corner walls
- **air (particles):** snow at two depths — a near, fast fall and a far, slow one

and a sun of its own, where the game draws one fixed 120 px disc on the
horizon for every level.

## What the bead must fix

1. **Every layer is the mock's.** The far, middle, live and front-frame
   layers of this level are the mock-up's own drawing, ported into
   `art/src/scenes/glacier.js`. Every element listed above is present and
   placed where the mock puts it.
2. **The air matches.** This level's particles are the mock-up's `air` for
   this level — the same count, colour, drift and depth — and they **stop
   under reduce motion**.
3. **The sun is the mock-up's sun**, at `[1040, 170, 42]`
   — the position *and* the radius. (B144 supplies the mechanism; this
   bead supplies the value for this level.)
4. **The props are the mock-up's**, and each one belongs to its own column
   and vanishes when that column is carved. Scenery is never solid.
5. **The comparison.** A headless-Chromium probe renders the game at this
   level's map (motion stopped) at 1280x720 and compares it with this
   level's committed reference frame,
   `docs/design/mockups/2027-01-01-level-mockups/level-3.png`. This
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
