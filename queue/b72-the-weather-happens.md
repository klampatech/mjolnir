# B72 — the weather happens

**Lane:** logic · **Tier:** 2 · **Depends on:** B16, B43
**Scorecard:** `queue/scorecards/b72-the-weather-happens-scorecard.md`
**Filed by:** Evo, after playing the live game on 2026-12-29 and measuring it.

## The gap

The weather system is **complete and completely unused**.

`shared/weather.js` is a finished module: seven named effects in protocol bit
order, `WEATHER_RULES`, `ROUND_LENGTH_TURNS`, `FORECAST_LENGTH`,
`beginWeatherRound`, `advanceWeatherTurn`, `activateWeatherEffect`,
`nightsongHeal`, `MAP_WEATHER_WEIGHTS` and `weatherWeightsForMap`.

**The server never calls any of it.** `grep -n "weather" server/server.js`
finds one import (`createSeededRng`) and one field:
`server/server.js:692  weatherMask: 0`. `server/room.js` carries
`this.activeWeather = null; // set by the server's weather owner, never by
item lock` — and there is no weather owner. The mask is hard-zero, so the
client is told the weather is off forever.

The original's weather is a per-round event with a forecast: it changes how
the battlefield behaves (wind, visibility, the ground, the night song), and
it is announced before it lands, which is a real part of the tension.

## What must be true

1. a match runs weather rounds: the server advances the weather every round, using `ROUND_LENGTH_TURNS` and `FORECAST_LENGTH`
2. the weather mask the client receives is the server's real mask, not a constant zero
3. each effect's own rule in `shared/weather.js` actually takes effect when it is active
4. the map's weather weights (`weatherWeightsForMap`) decide which effects a map can roll
5. the client SHOWS the active weather and the forecast, and the forecast names the effect before it arrives
6. the weather is deterministic for a given seed, so a match can be replayed
7. a test drives a full weather round on a seeded room and asserts the mask changed, the forecast was announced, and the active effect's rule took effect
8. the gate is green

## Out of scope

the weather's ART (how it looks) — the panel is the art lane's.
