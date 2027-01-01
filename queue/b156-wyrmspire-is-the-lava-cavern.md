# B156 — Wyrmspire is the lava cavern

**Lane:** art · **Tier:** 2 · **Depends on:** B144, B146, B147, B148, B149, B161
**Scorecard:** `queue/scorecards/b156-wyrmspire-is-the-lava-cavern-scorecard.md`
**Filed by:** Evo, 2027-01-01, from the newest level mock-ups
(`docs/design/mockups/2027-01-01-level-mockups.html`).

## The design of record

The mock-up is **one HTML file** with all eleven levels in it, and it is
the design of record for the levels. Open it, pick this level, and read
its four design notes:

| the mock says | |
|---|---|
| **Setting** | Ruined forge hall inside a volcano, lit from below. |
| **Animation** | Two lava sheets pour from rock spouts into a lake, a hanging cage swings and embers rise. |
| **Front frame** | Heavy stalactites and boulders make this the tightest, most enclosed frame. |
| **Lighting and risk** | Orange under-light and drop shadow. The cavern ceiling is scenery only, so high-angle shots must pass through it freely. |

This level is mock level **#7** — the mock's own `#level-7` hash —
and its sun is at **`[640, 610, 90]`** (x, y,
radius). Its theme is **`lava-cavern`** and its map is **Wyrmspire**.

## The gap

The game's `Wyrmspire` level is the **first** version of the mock-up, ported
into the scene system. The mock-up has since been revised — this is the
**fourth** version, and it changed this level:

> Lava: a coiled spire, flowing falls into a lake, cage hung from rock.

Concretely, the mock draws, for this level:

- **far:** the cavern ridge and **the coiled spire** behind it
- **middle:** the **rock maw** the lava pours from, the stalactites, and the boulders
- **live:** **two sheets of lava pouring from the spouts into a lake**, **a hanging cage swinging from the rock**, and **embers rising**
- **front frame:** heavy stalactites and boulders — the tightest, most enclosed frame of the set
- **air (particles):** embers rising out of the lake

and a sun of its own, where the game draws one fixed 120 px disc on the
horizon for every level.

## What the bead must fix

1. **Every layer is the mock's.** The far, middle, live and front-frame
   layers of this level are the mock-up's own drawing, ported into
   `art/src/scenes/lava-cavern.js`. Every element listed above is present and
   placed where the mock puts it.
2. **The air matches.** This level's particles are the mock-up's `air` for
   this level — the same count, colour, drift and depth — and they **stop
   under reduce motion**.
3. **The sun is the mock-up's sun**, at `[640, 610, 90]`
   — the position *and* the radius. (B144 supplies the mechanism; this
   bead supplies the value for this level.)
4. **The props are the mock-up's**, and each one belongs to its own column
   and vanishes when that column is carved. Scenery is never solid.
5. **The comparison.** A headless-Chromium probe renders the game at this
   level's map (motion stopped) at 1280x720 and compares it with this
   level's committed reference frame,
   `docs/design/mockups/2027-01-01-level-mockups/level-7.png`. This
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
