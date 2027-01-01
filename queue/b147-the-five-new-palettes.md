# B147 — the five new palettes

**Lane:** art · **Tier:** 2 · **Depends on:** B145
**Scorecard:** `queue/scorecards/b147-the-five-new-palettes-scorecard.md`
**Filed by:** Evo, 2027-01-01, from the newest level mock-ups.

## The gap

The mock-up has **eleven** levels and **eleven** palettes. The repo has
**six**. Five palettes are new, and they are not variations — each is a
different kind of light:

| theme | shadow | sky | sun |
|---|---|---|---|
| `rosewreck-shore` | `#ffc2c8` | `#3c4a78,#c9708f 55%,#ffc9b0 79%,#2f7d86 80%,#123f4c` | `#fff0e0` |
| `terracotta-noon` | `#ffe9c2` | `#1f7f8c,#6fc3b8 55%,#f6dfa8 79%,#c77b4a 80%,#7a3f28` | `#fff6d6` |
| `windmill-meadow` | `#fff27a` | `#3f86e0,#8cc8f4 55%,#f3fbd0 79%,#6fae3e 80%,#356b2a` | `#fffbe0` |
| `starfall-crater` | `#a9b8ff` | `#03040f,#0d1440 55%,#2d3a7a 79%,#1a1f48 80%,#0a0c22` | `#dfe6ff` |
| `iron-headframe` | `#ff8a7a` | `#232a31,#4d5a64 55%,#a7b2b4 79%,#3d474e 80%,#1d2328` | `#f2f0e6` |

Two of these are the only **night** levels in the set (`starfall-crater`
is near-black navy) and one is the only **dry daylight** scene
(`terracotta-noon`). Without them, five maps cannot carry their own
level.

## What the bead must fix

1. **The five palettes are in**
   `art/pack/roster-2026-12-29/level-themes.json`, each with `level`,
   `shadow`, `sky`, `sun`, `hills`, `shadowOffset` and `wardenBeam`.
2. **`art/src/themes/build.mjs` is run**, and the five generated themes
   land in `art/src/themes/`.
3. **`shadowOffset` is `[2.5, -2.5]`** for all five — the mock-up draws
   every mobile's drop shadow with that offset, hard-coded for all eleven
   levels.
4. **`hills` is a colour the mock-up itself uses for that level's ground
   band** — `rosewreck-shore` `#a8607e` (the far ridge),
   `terracotta-noon` `#b9604c` (the mesa base), `windmill-meadow`
   `#79b9a4` (the mid hill band), `starfall-crater` `#222b5c` (the far
   ridge), `iron-headframe` `#606c74` (the far ridge). The mock-up's own
   far layers are the authority for these colours.
5. **`wardenBeam` is the mock-up's `BEAM` colour for that level** —
   `#ff7f9a`, `#ffb45a`, `#fff27a`, `#a9b8ff`, `#ff4a3d`. **The mock-up
   disagrees with itself here**: it pushes the five new themes with
   `wardenBeam: shadow`, but its `BEAM` array is what its renderer
   actually draws, and its own handoff note says *"beam colors in
   `BEAM`"*. Where the two disagree — `rosewreck-shore`,
   `terracotta-noon` and `iron-headframe` — **`BEAM` wins**, because that
   is the colour in the frame the mock-up draws.
6. **The theme generator still regenerates every table.** The pack stays
   the source and the themes stay generated from it.
7. **The six existing themes are unchanged.** A byte-for-byte comparison
   of their generated output before and after.

## Constraints

- **No original assets.** These are our own palettes, read off our own
  mock-up.
- **The five new themes carry no level art.** The scenes come with the
  level beads; this bead is the data and the generated themes.
- **The tests that expect six themes are updated** to expect eleven —
  the mock-up's handoff says so. If a test asserts a theme count, this is
  the bead that changes it.

## Decisions taken

- The mock-up's `BEAM` array wins over its own `wardenBeam: shadow`
  push, because `BEAM` is what the mock-up draws and its handoff names
  `BEAM` as the source of the beam colours.
