# B137 scorecard — a real two-browser match proves the whole flow

**Bead:** `queue/b137-a-real-two-browser-match-proves-the-whole-flow.md`
bead: B137
**Lane:** infra · **Depends on:** B129

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | a probe drives **two real browser clients** (two pages, two sessions) into **one room**, each picks a **different** mobile, both ready, and the match starts | PASS | `tests/browser/b137_probe.py` (headless Chromium, 1280×720, two independent `browser.new_context` sessions, own game + static servers on free ports, fail closed — launch/world failure exits non-zero with no JSON) + `tests/b137-two-browser-match.test.mjs` B137.1/B137.3. Measured on the committed evidence run (`docs/playtest/b137-two-browser-match.json`, `--runs 3`, three consecutive matches): Alpha (page1, slot 0, typeId 0 Bastion) and Beta (page2, slot 1, typeId 5 Sweep) join one room (`room-1`, two players), each picks its mobile with a real click on `[data-feature="tankSelect"] [data-type-id] button` (`[[0,0],[1,5]]`, different mobiles), both click Ready, and the match starts on `screen="battle"` with turn order `[1,0]` and slot 1 active first. |
| 2 | the probe then plays the **whole flow**: both players take turns, a shot is aimed and fired by each, the power charges and releases, a turn **times out** on its own, an item is used, the weather and the moon panel are read, and the match reaches a result | PASS | Each of the three evidence runs played the whole match in 12 shots / ~31 s: both slots fired (slot 1 shot 1, slot 0 shot 2, then alternating), every shot aimed by dragging the real pointer on the clamp track and fired by holding/releasing Space with a known charge — recorded bar samples 0 → mid → target (e.g. 0 → 30 → 60 %) and the server resolved the shown angle/power (shot 1: aimed 86°, charged/released 60°, server 86°/60°); an item was used on shot 1 (real click on the Empower item button, intent + server shot `itemId="empower"`, item consumed from both clients' inventories, shot dealt 12 damage); a turn timed out on its own — turn 2→3 after **19.88 / 19.84 / 19.87 s** (20 s server window), active slot 0→1, zero intents sent, zero shots resolved, timer text ran `0:20 → … → 0:01`; the moon panel read `"No moon shift"` and the forecast strip `["umbra","beacon","arc","nightsong"]` (Umbra, mask 524288) agreed with the server's forecast on both clients; the match reached a result on shot 12 — a fall out of the world (`dead: true`) — with `{winner: "Alpha", scores: [Alpha 64, Beta 56], goldEarned: 25, rule: "last-standing"}`, and both clients' results screen (`data-screen="results"`, `data-winner="Alpha"`, heading `"Alpha wins"`, gold 25, score rows Alpha 64 / Beta 56) carries it. |
| 3 | each client asserts it is driving **its own** mobile only — the other client's controls are inert — which is B129's behaviour proved by behaviour | PASS | B137.1/B137.3 assert the measured inert evidence on both sides of the swap. On turn 0 the off-turn client (slot 0, page1) is `data-is-my-turn="false"`, Fire `disabled`, turn-owner `"Not your turn"`; a REAL pointer drag on the clamp track, arrow keys ↑↓←→, a Space hold with the controlled clock advanced 660 ms, and a real mouse click on the disabled Fire button moved neither aim nor power, started no hold, sent **zero** intents, and left the server turn and shot count unchanged. After the turn passed, the roles swapped: the old active client (slot 1) became inert (`widgetMyTurn="false"`, Fire disabled, `"Not your turn"`, real drag + Space moved nothing, zero intents, turn unchanged) and the other client was live and fired. Each page's `selfPlayerId`/`lastStateYou` are its own distinct room id and resolve to its own slot (0 and 1, never a slot-index guess), and each marks exactly its own roster row `data-self="true"` with the visible "you" tag. |
| 4 | the probe reads the **server's** frames (the landing, the damage, the terrain) rather than only the pixels, and the two clients agree | PASS | Every shot reads the server's `battle:damage` frame from BOTH clients and compares them. For all 12 shots in every run the two clients' shot frame is identical: landing `{x,y,col,row,outOfBounds}`, the flight path (length ≥ 2, last point == landing), worldAngle, power, nativePower, itemId, ticks/time; damage hits (`hpBefore`/`hpAfter`/shield arithmetic verified: absorbed = min(shieldBefore, damage), hpAfter = hpBefore − min(hpBefore, damage − absorbed), dead == hpAfter ≤ 0); crater frame(s) and the carved terrain — the after-heights equal the before-heights carved with the repo's own `shared/terrain.js` `carveCrater` on the server's crater frames (e.g. 8–9 columns lowered per shot) and the two clients hold identical heights; the fall frame (`toY`, `dead` matches `alive:false` in the next turn:state); and the result frame. The two clients' `turn:state` (turn, activeSlot, order, weatherMask, wind, players HP/shield/alive/position/delay/items/forecast) agree after every shot and on the final state; `saw` = `{damage, crater, fall, item, timeout, result}` all true. Zero console messages, console errors, page errors, 4xx/5xx responses, failed requests or unhandled rejections across every run. |
| 5 | the probe is **deterministic and repeatable**: it runs at least **three consecutive times** on the current build with no flake, and a failure names the step | PASS | `python3 tests/browser/b137_probe.py --runs 3` on the current build: **3 consecutive whole matches, all ok** (runs 1/2/3: 12 shots, 31.4 / 30.8 / 32.1 s, all 14 steps ok, winner Alpha, scores 64/56, timeout 19.88 / 19.84 / 19.87 s, weather Umbra mask 524288, zero errors) with the **identical shot sequence** in all three runs (same slot, angle, power, landing col, item and result event per shot) — committed as `docs/playtest/b137-two-browser-match.json` and pinned by B137.1's evidence test. Every step is wrapped by `run_step`, which prints `B137 step '<name>' FAILED: <type>: <reason>` and exits non-zero with no JSON; B137.4 proves the failure path with a missing Chromium (`PLAYWRIGHT_BROWSERS_PATH=/nonexistent-browser-path`): exit 1, empty stdout, stderr names `step 'launch_browser'` and the reason. |
| 6 | the probe's output is committed as evidence — a report row the bar can read, not a log line | PASS | The probe's full JSON output is committed at `docs/playtest/b137-two-browser-match.json` (three consecutive runs with per-step timings, per-shot server frames, clients-agree evidence, weather/moon panels, timeout and result). The bar's browser playtest report carries a measured **P46** row (`tests/browser/playtest_matrix.py` proposition P46 + `phase_two_browser`, regenerated at the measured commit): `docs/playtest/playtest-matrix.md` P46 **TRUE** with the measured evidence naming `tests/browser/b137_probe.py`, and `docs/playtest/playtest.json` now reports **46 propositions — 44 TRUE, 0 FALSE, 2 NOT ESTABLISHED**, all 11 gameplay verbs TRUE (consistent counts, zero FALSE; `tests/b137-two-browser-match.test.mjs` B137.2 asserts the row and the contract). Decision recorded: the existing playtest-matrix data was carried forward and P46 inserted at the code commit via `playtest_matrix.py --report-only`, so the bar keeps reading the same report pair with the new row. |

**PR:** #306 (merged with a merge commit)
**Merge sha:** `efd0ddc98e89f3632092ab59a02a7171d0391491`
**Verdict:** ☑ closed — all 6 criteria PASS. `tests/browser/b137_probe.py` drives two independent Chromium contexts into one room, plays the whole flow with real input (both players' pointer-aimed charged shots, Empower, the real 20 s timeout, weather/moon panels, a last-standing result), proves the off-turn client inert and the roles swapped, reads and compares the server's landing/damage/carved-terrain/fall/result frames on both clients, repeated three consecutive identical runs (`docs/playtest/b137-two-browser-match.json`) with step-named failures; the bar-readable playtest row P46 is TRUE (46 propositions — 44 TRUE, 0 FALSE, 2 NOT ESTABLISHED); gate green at 82b0f3d (786/786 tests) with the bar-watcher scorecard snapshot made private per invocation so concurrent gates no longer race.

## Decisions taken

- **The whole match is played with real input, not the client's intents.** The
  two mobile picks and both Ready presses are real clicks; every shot is a real
  pointer drag on the clamp track plus a real Space hold/release with the
  controlled clock (the B115/B129 idiom), and the item is a real click on the
  HUD's own item button. The probe never sends `turn:shot` directly; the only
  `room:tankSelect` fallback path exists but recorded `byClick: true` on both
  picks.
- **The 20 s turn timeout is waited out for real.** No server clock is
  manipulated: the probe leaves the active turn alone and waits (measured
  19.84–19.88 s) for the server's own tick window to pass the turn — active
  slot changes, turn advances by one, zero intents and zero shots, and the
  client's timer readout counts `0:20` down to `0:01`.
- **The match reaches a result by drilling the ground under the opponent.**
  The probe plans each shot with the repo's own shared ballistics, muzzle,
  ground-tilt and `carveCrater` rules against the current terrain heights, so
  repeated shots on the opponent's column lower it until the mobile falls out
  of the world (the spec's instant dead state) — a deterministic 12-shot match
  ending in `last-standing`, instead of 50 low-damage hits. Both players fire
  each turn, so the flow exercises both clients' aim, charge and release
  throughout.
- **The weather/moon panels are read in the live battle before the timeout.**
  At turn 2 the moon panel says `"No moon shift"` and the forecast strip has
  4 entries matching the server's `forecast` array (Umbra, Beacon, Arc,
  Nightsong) and the server's `weatherMask` 524288; both clients are asserted
  to render identical panels.
- **The bar-readable row is P46 in the browser playtest matrix.** The bar
  watcher already reads `docs/playtest/playtest-matrix.md` + `playtest.json`
  and fails on any FALSE/VIOLATION or inconsistent counts, so adding P46 as a
  measured TRUE row (with counts 46 / 44 / 0 / 2 and all verbs TRUE) makes the
  row bar-readable without changing the bar's own rules (B114's notification
  work is a separate bead, B138).
- **The probe is in the gate via `tests/b137-two-browser-match.test.mjs`.**
  The gate runs the probe live once (`--runs 1`, ~31 s) plus the committed
  3-run evidence check and the fail-closed step-naming check. The 3-run
  evidence run is the repeatability proof (`docs/playtest/b137-two-browser-match.json`).
- **The bar watcher's scorecard snapshot is private per invocation.**
  The first gate run at this PR's head failed B78.5/B78.7/B78.9 because
  `ops/watchdog/mjolnir-bar-watch.sh` wrote the per-bead scorecard to the
  fixed path `/tmp/mjolnir-bar-card`, so two gates running at once (the lanes
  run the suite concurrently) could overwrite each other between `git show`
  and the `scorecard-done.sh` check. The script now uses a per-invocation
  `mktemp` file with an `EXIT` trap (verified by two concurrent B78 runs:
  11/11 pass each); the deployed watchdog was synced from main after the
  merge. The PR head `82b0f3d` then passed the full gate (786/786 tests).
