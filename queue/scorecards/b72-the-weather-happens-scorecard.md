# B72 scorecard — the weather happens

**Bead:** `queue/b72-the-weather-happens.md`
bead: B72
**Lane:** logic · **Depends on:** B16, B43

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | a match runs weather rounds: the server advances the weather every round, using `ROUND_LENGTH_TURNS` and `FORECAST_LENGTH` |  |  |
| 2 | the weather mask the client receives is the server's real mask, not a constant zero |  |  |
| 3 | each effect's own rule in `shared/weather.js` actually takes effect when it is active |  |  |
| 4 | the map's weather weights (`weatherWeightsForMap`) decide which effects a map can roll |  |  |
| 5 | the client SHOWS the active weather and the forecast, and the forecast names the effect before it arrives |  |  |
| 6 | the weather is deterministic for a given seed, so a match can be replayed |  |  |
| 7 | a test drives a full weather round on a seeded room and asserts the mask changed, the forecast was announced, and the active effect's rule took effect |  |  |
| 8 | the gate is green |  |  |

**PR:** —
**Merge sha:** —
**Verdict:** —
