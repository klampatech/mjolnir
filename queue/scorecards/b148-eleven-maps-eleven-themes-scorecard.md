# B148 scorecard — eleven maps, eleven themes

**Bead:** `queue/b148-eleven-maps-eleven-themes.md`
bead: B148

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `shared/terrain.js` carries the mock-up's map-to-theme assignment exactly, including the Hollow and Harbour Town swap | | |
| 2 | every map resolves to a theme that exists, and the fallback path still works for a theme that does not | | |
| 3 | nothing counts six themes any more — every table, test, switch and generated module that assumed six now handles eleven | | |
| 4 | the scene registry has a slot for the five new themes and does not silently fall back to the sunset dock for them | | |
| 5 | the theme the client resolves from the server's map matches the map's assignment end to end | | |
| 6 | no map id, name, seed or terrain profile changed, and no bar membership changed | | |

**PR:**
**Merge sha:**
**Verdict:**

**Decisions taken**

- The mock-up's assignment wins over the repo's, including the Hollow and
  Harbour Town swap: the mock-up's Harbour Town is the sunset dock and
  Hollow is the moonlit jungle.
