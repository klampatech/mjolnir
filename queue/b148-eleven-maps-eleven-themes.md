# B148 — eleven maps, eleven themes

**Lane:** infra · **Tier:** 2 · **Depends on:** B145, B147
**Scorecard:** `queue/scorecards/b148-eleven-maps-eleven-themes-scorecard.md`
**Filed by:** Evo, 2027-01-01, from the newest level mock-ups.

## The gap

`shared/terrain.js` gives each of the eleven maps one of **six** themes,
and two pairs of maps share a theme:

```
hollow        → sunset-dock      heros-shore    → sunset-dock
harbour-town  → moonlit-jungle   warmtower      → lava-cavern
serenity      → glacier          practice-slope → glacier
skyline       → neon-dusk        starfall       → neon-dusk
deeproot      → toxic-swamp      ironshaft      → toxic-swamp
wyrmspire     → lava-cavern
```

The mock-up gives every map its **own** level, and it **swaps two**:

| map | theme now | theme in the mock-up |
|---|---|---|
| Hollow | `sunset-dock` | **`moonlit-jungle`** |
| Harbour Town | `moonlit-jungle` | **`sunset-dock`** |
| Serenity | `glacier` | `glacier` |
| Skyline | `neon-dusk` | `neon-dusk` |
| Hero's Shore | `sunset-dock` | **`rosewreck-shore`** |
| Deeproot | `toxic-swamp` | `toxic-swamp` |
| Wyrmspire | `lava-cavern` | `lava-cavern` |
| Warmtower | `lava-cavern` | **`terracotta-noon`** |
| Practice Slope | `glacier` | **`windmill-meadow`** |
| Starfall | `neon-dusk` | **`starfall-crater`** |
| Ironshaft | `toxic-swamp` | **`iron-headframe`** |

The swap matters: the mock-up's Harbour Town is the **sunset dock** (boats,
a lighthouse, a crane jib at golden hour) and Hollow is the **moonlit
jungle** (rooted trees, a carved head on temple steps). The repo has them
the other way round, so the game's Hollow shows a dock.

## What the bead must fix

1. **`shared/terrain.js` carries the mock-up's assignment**, map by map,
   exactly as the table above.
2. **Every map resolves to a theme that exists.** The resolver's fallback
   path is exercised and still works, but no map *needs* it.
3. **The theme resolver does not assume six.** Anything that counted six
   themes — a table, a test, a switch, a generated module — is updated to
   eleven, and the mock-up's handoff says so in as many words: *"Update
   tests that expect six themes."*
4. **The scene registry gains the five new scenes' slots.** The scene
   system keys scenes by theme id; the five new themes have no scene yet,
   and the resolver must not fall back to the sunset dock for them and
   pretend that is fine.
5. **The map picker and the client's theme resolution agree.** The client
   resolves the theme from the server's map (`client/app.js` resolves the
   server map's theme through `themeFor(map.theme) ?? DEFAULT_THEME`); the
   remap must be visible end to end, not only in the data.

## Constraints

- **This bead changes no art.** It moves which theme a map resolves to;
   what each theme *looks* like is the level beads' work.
- **The maps, their ids, their names, their seeds and their terrain
  profiles do not change.** The mock-up uses each map's real profile from
  the repo.
- **No bar membership changes.**
