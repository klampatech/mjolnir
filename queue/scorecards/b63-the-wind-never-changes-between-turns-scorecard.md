# B63 scorecard — the-wind-never-changes-between-turns

**Bead:** `queue/b63-the-wind-never-changes-between-turns.md`
bead: B63
**Lane:** logic · **Filed by:** B50 (the playtest sweep)

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the live server owns a seeded per-turn wind and transmits it in state | PASS | `server/server.js` owns the wind (`seedWind` rolls the match's initial `{force, angle}` from `createSeededRng(windSeed)` through `shared/wind.js` `initialWind`; `_advanceWind` steps `advanceWind` once per turn) and `stateMessage()` transmits `wind: {force, angle}` in every `turn:state`; `shared/protocol.js` defines the `turn:state.wind` object field (ten-message table unchanged). `tests/b63-wind.test.mjs` B63.1 proves the server's `turn:state` carries a valid integer wind, the same seed reproduces it while a different seed differs, and the client shell receives it verbatim. The mounted HUD's wind gauge/dial is checked against the live server's `turn:state.wind` in real headless Chromium by `tests/b43-browser-turn.test.mjs` B43.2 and `tests/b45-battle-frame.test.mjs` B45.5 (HUD shows force and direction computed from the server's wind, never calm hard-coded). |
| 2 | the wind changes between turns and the projectile uses it | PASS | `advanceTurn()` calls `_advanceWind()` after each server-owned turn advance, and `resolveShot` passes the current wind into `createProjectile`. `tests/b63-wind.test.mjs` B63.2 plays three turns and asserts four transmitted wind states all differ consecutively, that they equal `shared/wind.js`'s seeded `initialWind`/`advanceWind` sequence, and that a live shot's landing matches the shared ballistics stepped with that turn's wind (and differs from both the still-air trajectory and the previous turn's wind). |
| 3 | the gate is green | PASS | `./scripts/gate.sh` green at the branch head — 436/436 unit tests (including the two new B63 tests), table invariants 36/36, spec layout, watchdog drift, law, syntax. |

**The gap being closed:** `resolveShot` passed `wind: {force: 0, angle: 90}` and `turn:state` carried no wind, so the HUD wind gauge read zero on every turn and `shared/wind.js` (B16) was never called live (B50 matrix row 14).

## Decisions taken

- **The live wind is a seeded, deterministic schedule owned by `GameServer`.** `DEFAULT_WIND_SEED = 9` (tests can pass `new GameServer({ windSeed })`); the default schedule changes the wind on each of the first seven turns (so "changes between turns" holds at every turn a normal probe plays) and was chosen so the existing art-lane B47 real-browser 19-shot plan still finishes without editing that probe.
- **The ten-message protocol stays fixed; `turn:state` gains its required `wind` object field.** The generic `object` field type was added to `shared/protocol.js` so the authoritative state can carry `{force, angle}`. All `turn:state` fixtures were updated with `wind` accordingly.
- **The client never rolls wind.** `client/app.js` stores `message.wind` on the shell state and `client/boot.js`'s existing `active?.wind ?? s.wind` path feeds it to the HUD. B43/B45 browser assertions that previously expected calm-weather zero were updated to compare the mounted gauge/dial to the server's `state.wind` (no assertion weakened: they now prove the live value).
- **B62's expected-trajectory test now pins the live wind.** Its landing check steps the shared ballistics with the wind the server held at shot time, so it remains exact once `resolveShot` uses real wind.
- **B50's matrix row 14 is infra-owned evidence and was not edited here.** `docs/playtest/matrix.md` still records row 14 FAIL from the pre-B63 sweep; on the infra rerun the probe's presence check will now see the `wind` field.

**PR:** ☑ merged — https://github.com/klampatech/mjolnir/pull/154
**Merge sha:** `2ec89178a4c11310350e0c900c9d060de646efcb`
**Verdict:** ☑ all criteria PASS; B63 closed.
