# B86 scorecard — the stage hazards are in the table and not in the game

**Bead:** `queue/b86-the-stage-hazards-are-in-the-table-and-not-in-the-game.md`
bead: B86
**Lane:** logic · **Depends on:** B48

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the three stage hazard types and the eight stage toggles are exposed by a simulation module and can be read by the server and the client | PASS | PASS — `shared/stage.js` reads `weather.stageHazards` through `shared/data.js` and exports `STAGE_HAZARD_TYPES` (3: tornado, amplification, electricity, each `spawnSlots: 8` from the table), `STAGE_FEATURE_TOGGLES` (8: force, gust, electric, wind, return, heal, fog, version), `STAGE_TOGGLE_IDS`, `DEFAULT_STAGE_TOGGLES`, `hazardSpawnsForMap` (3 hazard types × 8 deterministic slots on the map surface), `returnPadsForMap`, `planReturnSwap`, `normaliseStageToggles`, `isStageWindEnabled` and `stageForMap`. The server reads it (`GameServer.stageModel()`, `stageMessage()`, hint validation in `stageIsLegal`/`setStage`); the client reads it (`client/app.js` `applyServerMessage("room:stage")` + `stageIntent`, `client/boot.js` `stageForMap`/`STAGE_FEATURE_TOGGLES` decorating the stage panel). Proved by `tests/b86-stage-hazards.test.mjs` B86.1 (ids/spawnSlots equal the disk table; 8 slots on every map's surface; deterministic; `room:stage` wire round-trip; server model equals `stageForMap`; shell receives the server's stage) and the conformance §8.2 row 1/row 3 cells. |
| 2 | the toggles that change play (the ones the spec ties to a rule) actually change play, and a test asserts the change | PASS | PASS — the two toggles the spec ties to a rule are wired: **Return** (spec §8.2 row 4, `fact`) swaps two players' positions; **Wind** (spec §8.3 wind rule) enables/calms the stage wind. `server/server.js` `resolveMove` runs `planReturnSwap` after a move: with `return: true` and the mover on one return pad while another player stands on the matching pad, both combatants swap x/y and a `battle:damage` `return` event reports both endpoints; with `return: false` (or nobody on the matching pad) the mover just walks. `_seedWind`/`_advanceWind` keep the stage calm (`{force:0, angle:90}` across turns) when `wind: false`, and roll/advance the seeded wind when on. Proved by B86.2: positions/stamina/state swap with Return on, no swap/event with Return off or empty matching pad; same shot (typeId 0, S1, 45°, 60) lands differently with Wind on vs off and Wind-off stays calm over 3 turns. The conformance matrix's Return and Wind-toggle §8.2 cells also PASS. |
| 3 | the stage is shown before the match starts and the chosen stage reaches the server | PASS | PASS — the client's stage screen is mounted inside the pre-match ready room's stage panel (`client/boot.js` `decorateStageScreen`), and its map picker/toggles emit the new `room:stage` intent (the 12th protocol message, direction `both`, fields `mapId` + `toggles`). `GameServer.handleIntent("room:stage")` validates through `stageIsLegal`, calls `setStage` (updates `mapId`, rebuilds `terrain = createTerrainForMap(mapId)`, stores normalised toggles) and broadcasts authoritative `room:stage` + `turn:state` + fresh `battle:damage` terrain to every client; `room:join` also carries the current stage; once the match starts `room:stage` is refused unchanged (`[]`, no mutation). Proved by B86.3 (chosen Serenity + toggles reach the server, terrain heights equal `createTerrainForMap("serenity")`, broadcast + terrain event; rejected map/toggle leave everything unchanged; match-start refusal) and the live headless-Chromium probe `tests/browser/b86_probe.py` (test B86.4b): page 1 clicks Serenity in the mounted stage panel, the server's `game.mapId` and terrain become Serenity, and both pages' shell + stage heading read Serenity. |
| 4 | the client's stage screen shows the hazards and the toggles it can change | PASS | PASS — `client/boot.js` `decorateStageScreen` renders the shared stage model into the mounted ready-room stage panel: `data-role="stage-hazards"` with three `data-role="stage-hazard"` rows (`data-hazard-id`, `data-spawn-slots="8"`, our names Cyclone/Amplifier/Arc), and `data-role="stage-toggles"` with eight `data-role="stage-toggle"` controls (`data-toggle-id`, `data-enabled`, `data-changeable`); the seven `changeable` toggles are buttons that send `room:stage` intents and the `version` field is read-only. The live headless-Chromium probe `tests/browser/b86_probe.py` (test B86.4b, fail-closed) reads the real mounted DOM on both clients: 3 hazards × 8 spawn slots, 8 toggles (7 changeable, version read-only), 11 map buttons, current stage hollow; after page 1 picks Serenity and page 2 clicks the Return toggle, both pages show `Stage: Serenity` and Return `data-enabled="false"` from the server's broadcast. B65's real-browser ready-room overlap/clipping suite stays green with the stage screen mounted. |
| 5 | the conformance matrix's §8.2 cells report zero violations | PASS | PASS — `node scripts/conformance-report.mjs` regenerated `docs/playtest/conformance-matrix.md` and `conformance.json`: 1882 cells, 1724 PASS, 120 VIOLATION, 38 NOT ESTABLISHED; the four §8.2 cells PASS with zero violations — row 1 "shared/stage.js exposes 3 hazard type(s): tornado×8, amplification×8, electricity×8", row 3 "shared/stage.js exposes 8 toggle(s): force, gust, electric, wind, return, heal, fog, version", row 4 "on: two endpoints swap positions; off: no swap", row 8 "wind on: true; wind off: false". `violationRows` now lists only §2 row 1, §2 row 8, §4 row 6 and §9 row 7 (other beads). B86.5 asserts every §8.2 cell is PASS. |
| 6 | the gate is green | PASS | PASS — `./scripts/gate.sh` GATE GREEN at this branch head: unit suite 558/558 pass, table invariants 36/36, spec layout (100 rule rows across 12 tables), watchdog drift, law, syntax — including the live browser probe `tests/b86-stage-hazards.test.mjs` B86.4b and B65's ready-room layout test. |

**PR:** #217 — https://github.com/klampatech/mjolnir/pull/217
**Merge sha:** `c53a0f0abd5eb9ecd122be149f3e42deee0d3cc3`
**Verdict:** ☑ closed — criteria 1–6 PASS; `./scripts/gate.sh` green at PR head `da2d0e52a13d0fec71ec27f961cb42b5dbe2739b` (558/558); merged with a merge commit.

## Decisions taken

- **The stage module reads the table; the display names are ours.** `shared/stage.js`
  imports `{ weather }` from `shared/data.js` and builds `STAGE_HAZARD_TYPES` /
  `STAGE_FEATURE_TOGGLES` from `weather.stageHazards` (table ids kept as join
  keys for traceability, as `shared/data.js` keeps `originalName`). The
  player-facing `ourName`s are ours (Cyclone/Amplifier/Arc; Beacon/Squall/
  Current/Gale/Warp/Mend/Mist/Version) and are the only names the stage screen
  shows (legal-stance §4: the game shows our names).
- **Hazard positions and return pads are labelled `ours`/`adaptation` in
  spec.md §8.2.** The stage.dat per-map coordinates and toggle block are
  undecoded, so `hazardSpawnsForMap()` places each type's eight slots
  deterministically on the map surface from the map seed, and
  `returnPadsForMap()` places two pads at 15 % / 85 % of stage width (a
  world-space x that avoids the default spawn columns). Three spec rows were
  appended to §8.2 (rows 6–8: hazard placement, Return pads, Stage Wind
  toggle) each carrying `Prov: ours` / `Verdict: adaptation` so no rule is
  implemented without provenance. No hazard gameplay rule was invented: the
  spec has layout and render facts only, so the hazards are exposed as a
  model and each type's eight slots are placed, not given damage.
- **Which toggles change play.** The spec ties exactly two stage toggles to
  rules: Return (the confirmed swap rule, §8.2 row 4) and the Wind toggle
  (the §8.3 wind rule). Both start **on** in `DEFAULT_STAGE_TOGGLES` (so
  existing wind behaviour and the seeded wind tests are unchanged); the other
  six default off and are exposed/carried but no behaviour is invented for
  them. `version` is explicitly "not a hazard - a version field" in the
  table, so the stage screen shows it as read-only.
- **The stage screen is the ready room's stage panel, decorated in
  `client/boot.js`.** Adding a new required screen to the flow would break
  every existing browser probe that expects Play → readyRoom; `client/ui/`
  and the art look belong to the art lane. Boot decorates the mounted stage
  panel with the hazards/toggles and wires the existing 11 map buttons and
  toggle controls to `room:stage` intents (no optimistic mutation — the server's
  `room:stage` broadcast re-renders the screen). The placeholder stage
  thumbnail is hidden so the rules text fits the 380 × 200 panel inside B65's
  no-overlap/no-clip gate. The committed `docs/playtest/room.png` was not
  regenerated (its look is the art lane's).
- **Protocol: a 12th message, `room:stage` (direction `both`, `mapId` +
  `toggles`).** `turn:state`'s declared schema does not carry the top-level
  `mapId` over the wire (`encodeMessage` keeps declared fields only), so the
  stage state needs a declared carrier; `room:stage` is both the c2s intent
  and the authoritative s2c broadcast. `room:join` now also broadcasts the
  current stage, and a stage change rebroadcasts fresh terrain. The protocol
  and B51 message-count assertions were updated from 11 to 12 (B71 added
  `turn:move`; B86 adds `room:stage`).
- **The empty room keeps the chosen stage.** An earlier draft reset the stage
  when the last player left; a browser probe closes its pages before the test
  asserts server state, so that reset made the server forget the chosen stage
  mid-assertion. The stage is a server setting; it persists until changed.
- **Return's sound is not added here.** The fact row says the original client
  plays a `teleport1` sound at both ends; `audio/` is the art lane's and has
  no such cue, so the server's `return` event reports both endpoints
  (`swaps: [{id, slot, fromX, fromY, toX, toY}, …]`) and the client binds both
  endpoints into shell/player state; the cue itself belongs to the audio lane.
