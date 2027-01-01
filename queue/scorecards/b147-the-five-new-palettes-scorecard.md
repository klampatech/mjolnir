# B147 scorecard — the five new palettes

**Bead:** `queue/b147-the-five-new-palettes.md`
bead: B147

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the five palettes are in `art/pack/roster-2026-12-29/level-themes.json` with `level`, `shadow`, `sky`, `sun`, `hills`, `shadowOffset` and `wardenBeam` | | |
| 2 | `art/src/themes/build.mjs` was run and the five generated themes are in `art/src/themes/` | | |
| 3 | `shadowOffset` is `[2.5, -2.5]` for all five, the offset the mock-up draws every mobile's drop shadow with | | |
| 4 | each `hills` is a colour the mock-up uses for that level's ground band: `#a8607e`, `#b9604c`, `#79b9a4`, `#222b5c`, `#606c74` | | |
| 5 | each `wardenBeam` is the mock-up's `BEAM` colour for that level: `#ff7f9a`, `#ffb45a`, `#fff27a`, `#a9b8ff`, `#ff4a3d` | | |
| 6 | the pack is still the source and every theme is still generated from it | | |
| 7 | the six existing themes are unchanged — a byte-for-byte comparison of their generated output before and after | | |
| 8 | the tests that expected six themes now expect eleven | | |

**PR:**
**Merge sha:**
**Verdict:**

**Decisions taken**

- The mock-up's `BEAM` array wins over its own `wardenBeam: shadow` push:
  `BEAM` is what the mock-up renders, and the handoff names it as the
  source.
