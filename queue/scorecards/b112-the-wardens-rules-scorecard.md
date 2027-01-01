# B112 scorecard — the Warden's rules

**Bead:** `queue/b112-the-wardens-rules.md`
bead: B112
**Lane:** logic · **Depends on:** B101, B124

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the four answers are implemented as the original's rule, and `spec.md` §8.5 carries each with its `Prov` and `Verdict` — `period`/`adaptation` for the period-documented rows, `ours` for the hole's size and the beam's visible duration | PASS | `tests/b112-wardens-rules.test.mjs` B112.1 parses spec.md §8.5 and asserts the trigger, friendly-fire, level-rise, per-hit-damage, laser-only-record, hole-behaviour and level-display rows are `period`/`adaptation`, and the hole's size (42 px) and beam duration (0.45 s) are `ours`/`ours`; implementation constants `WARDEN_HOLE_RADIUS_PX = 42`, `WARDEN_BEAM_DURATION_SECONDS = 0.45`, `wardenEffectDurationTurns` match. B112.3–B112.9 exercise the four answers at runtime. |
| 2 | the per-hit damage uses the *Authoritative Study*'s ladder (100+/160+/220+/300+/400+/550+) and **the disagreement with the second period source stays recorded** in `reference/warden-the-satellite.md` and in the spec row — not silently resolved | PASS | B112.2 pins `WARDEN_DAMAGE_LADDER = [100,160,220,300,400,550]` and `WARDEN_ALTERNATE_DAMAGE_LADDER = [150,175,200,250,275,300]`, the six thresholds (0–200 … 6801+), and reads the reference and the §8.5 scale row: both ladders and the disagreement ("not resolved") remain recorded; conformance level cells print the recorded alternate beside each implemented value. |
| 3 | the Warden is the `warden` weather effect — present while the effect is active, drawn from the match's weather round and the per-map weights; the rule runs in the server's `_applyWeatherEffect` hook | PASS | `server/server.js` `_applyWeatherEffect('warden')` sets the match's Warden active and gives the active weather round the Warden's duration (player count at start, spec §8.5); other effects deactivate it. B112.3: `weatherSeed 2` on Hollow starts `weather.active === 'warden'`, mask `1<<17`, state active/turnsRemaining; after the round ends `weather.active === 'cyclone'` and `game.warden.active === false`; a 6-player start holds the Warden for 6 turns (not the 2-turn default). The client hides the satellite when `wardenActive === false` (buildFrame with the shell's server state draws zero Warden commands). |
| 4 | the server decides the target, the first thing the beam meets, the damage and the hole; the client receives an event and plays it back | PASS | `shared/warden.js` `planWardenStrike` computes target (= shot landing), hitPoint (first mobile in the beam radius or first solid terrain cell along the beam from the Warden's design origin 640,135), damage (level ladder) and crater (`carveCrater`, 42 px); `server/server.js` resolveShot applies it, emits the `warden` event plus its crater and returns it in `battle:damage`. B112.4 asserts the event target equals the shot landing, hitPoint equals `findWardenHitPoint`, the crater event matches the hit point and radius 4.2 cells, and the client shell's playback draws the beam to the server's hitPoint and the sight line to the server's target. |
| 5 | the trigger is a hit: a projectile that lands on the terrain or on a player inside the map fires the beam at that point; a shot that leaves the map without hitting anything does not | PASS | `wardenTrigger` returns null for `outOfBounds` and non-finite landings. B112.5: an in-bounds terrain shot emits a `warden` event with `target` = landing; a shot landing on a player at the landing point emits the event and hits that player; the B75-style left-edge miss (`shot.landing.outOfBounds === true`) emits only `['shot']`, no Warden event, no damage recorded and unchanged heights. |
| 6 | the beam hits whatever is in the way, **including the shooter's own team and the shooter** — a test shows the damage landing on a team-mate and on the shooter | PASS | `findWardenHitPoint` stops at the first living mobile and `wardenBeamHitIds` returns every living mobile within 25 px of the beam corridor (no team filter). B112.6(a): both players on the same team, the team-mate placed at the impact point is in `warden.hits` for 100 and its HP/shield drop; B112.6(b): a shot whose beam passes over the shooter puts the shooter in `warden.hits` for 100 and its HP drops. |
| 7 | the hole is carved through the game's own carve (`carveCrater`), digging down through the land above the impact point, and the terrain stays a heightmap | PASS | `server/server.js` calls `carveCrater` with the plan's crater `{col,row,radius:42/10=4.2,seed}` and emits a `crater` event with `source:'warden'`; the client applies the same shared carve. B112.7 recomputes the expected heightmap by applying the shell crater then the Warden crater with shared `carveCrater` and asserts the server heights are byte-equal, the hit-point column was lowered, the array is the 128-column heightmap, and the client shell's terrain ends identical to the server's. |
| 8 | the match carries the Warden's level; it rises as the laser itself deals damage (the shell's damage does not count); the level sets the damage per hit; the level is shown next to the satellite in the sky | PASS | `createWardenState`/`recordWardenDamage` hold level and laser-only `damageDelivered` on the match; `resolveShot` records only the Warden's applied damage. B112.8: 100→100, 200→ level 1, 300→ level 2, 6801→ level 6; in a live shot the shell hit and Warden hit both land, `warden.damageDelivered` rises by exactly the Warden's 100 (not the shell damage), `nextLevel` 2, next hit at level 2 deals 160; turn:state carries `warden.level`, and the renderer's frame carries a text command `warden-level` "2" beside the satellite (the Warden scene draws the server's level; buildWarden level 4 draws "4"). |
| 9 | the damage is applied through the game's own damage path (`shared/damage.js`) — a mobile killed by the Warden dies by the same rules as one killed by a shell | PASS | The server applies the Warden hit with `applyDamage(combatant, plan.damage)` from shared/damage.js and treats `!isAlive` as dead. B112.9 sets a target to survive the shell's blast by 50 and be killed by the Warden's 100: the shell hit is `dead:false`, the Warden hit is `dead:true`, HP 0, `alive:false`, identical terminal state to applying the same two damage amounts to a fresh combatant with shared `applyDamage`, and the last-standing result event is emitted (`winnerId c1`). |
| 10 | the strike is deterministic — the same shot in the same match state gives the same target, hit point, damage and hole (no clock, no global random source) | PASS | B112.10 runs two identical matches (same seed/wind/state) with the same shot and deep-equals the Warden event, crater events, terrain heights, Warden state and combatants; `shared/warden.js` carries no `Date.now`, `new Date` or `Math.random` (and `shared/weather.js` no `Math.random`); the carve seed is the server's turn seed, passed in. |
| 11 | the client's playback is the event: the event carries the target, the hit point and the duration, and the client computes nothing | PASS | The `warden` event carries `{type:'warden', target, hitPoint, duration:0.45, ...}`; `normaliseWardenEvent` exposes exactly target/hitPoint/duration (B112.11). `client/app.js` passes the event to `buildRenderState`'s `warden` override, `client/boot.js` starts the playback from the server's battle:damage event after the shell's flight, and the art module draws the beam to the event's hitPoint. B112.11 asserts two different terrain heightmaps give identical Warden commands, a shorter event duration moves the beam's end time, the art module's code computes no damage/carve/terrain, and boot wires `event?.type === 'warden'` into `wardenPlayback`. |
| 12 | the conformance matrix still reports zero violations with the new rule in it, and the gate is green | PASS | `scripts/conformance-report.mjs` gained the "Warden — the satellite's rule" family (20 cells: six level thresholds and per-hit damage values with the recorded alternate, laser-only record, in-map trigger, friendly-fire corridor, hole carve, 42 px hole size, player-count effect duration, 0.45 s beam, level shown next to the satellite); `node scripts/conformance-report.mjs` reports zero violations (`docs/playtest/conformance.json` violations 0, matrix Warden section 20/20 PASS); B112.12 asserts both; `./scripts/gate.sh` is green at the PR head. |

**Findings (measured, 2026-12-30):** the repo has the Warden's NAME
(`legal-stance.md` §4), the protocol bit (`shared/weather.js`: `{ id:
"warden", ourName: "Warden", protocolBit: 17 }`), the per-map weights and
the server's weather round — and no rule. The four decisions are answered
from the original's own record: the period *Authoritative Study*
(21 Apr 2004), the period *Gunbound FAQ 1.1* (12 Aug 2004) and
StrategyWiki's *GunBound Classic/Weather Effects*; the decompilation shows
the satellite is spawned once when the battle enters. Full write-up:
`docs/thors-hammer-1to1/reference/warden-the-satellite.md`.

**The four answers:**

1. **Trigger:** any projectile that hits the land or a player fires the
   laser at the point of impact; a shot that hits nothing does not.
2. **Damage:** the satellite's power level rises with the damage the laser
   itself has delivered, through six levels (thresholds 0–200, 201–700,
   701–1800, 1801–3900, 3901–6800, 6801+), and the level sets the damage
   per hit (100+/160+/220+/300+/400+/550+). The two period sources agree
   on the thresholds and **disagree on the per-hit damage** — both are
   recorded.
3. **Crater:** the laser creates a hole in the land in the way of the beam;
   the hole's **size** is undocumented, so 42 px (the mock-up) is `ours`.
4. **Duration and friendly fire:** the effect lasts the number of players
   at the start of the game (6 in a 3v3); the beam hits **whatever is in
   the way**, including a team-mate and the shooter.

**Decisions taken:** the rule is the original's, with the period sources
named and the disagreement left recorded; where the original is silent the
designer's mock-up's numbers are used and labelled `ours`; the Warden's
level is match state and is displayed in the sky, as the original did.

- **The beam's ray starts at the satellite's design idle centre (640,135).**
  The client's satellite drifts in its ambient pose and the event contract
  carries no origin, so the server marches the beam from the deterministic
  design origin to the target; the client draws from its posed spike tip to
  the server's hitPoint and computes nothing.
- **The beam's hit radius is 25 px** — the game's measured blast radius
  (`DAMAGE_CONSTANTS.blast.radius`), so the beam and the shell agree on
  what "in the way" means; no source documents a beam width, and the row is
  not in the spec table.
- **The beam stops at the first living mobile or the first solid terrain
  cell.** The hole is carved only when the beam reaches the ground (a mobile
  in the way stops it first); the hole's radius is the design's 42 px
  (4.2 cells) and the carve uses the server's turn seed.
- **The Warden effect's duration is the player count at match start** and
  rides the weather round's `roundLengthTurns` for the Warden's active
  round only; every other effect keeps `ROUND_LENGTH_TURNS = 2`. A 2-player
  match is 2 turns, so B72's weather sequences are unchanged.
- **The default weather seed is 2287** (was 17) so an ordinary match does
  not roll the Warden in its first 25 rounds on any map (and Hollow's early
  rounds still keep Nightsong out, with the first two rounds differing so
  B72's browser probe sees the mask change). Warden tests pin their own
  seed (2).
- **The level display is a text command** (`kind:'text'`, `sceneRole:
  'warden-level'`) drawn beside the satellite by the renderer's new
  `fillText` branch, using the palette's `ui.whiteMark`; art fixtures that
  pass no level draw no level text (B124 unchanged). The satellite is
  hidden when the shell's server state says `wardenActive === false`;
  an explicit playback event (B124's probe/test fixture) still draws it.
- **The Warden event keeps B124's playback contract** `{target, hitPoint,
  duration}` and carries extra server fields (`level`, `nextLevel`,
  `damage`, `damageDelivered`, `stoppedBy`, `hits`) for the roster and
  tests; `normaliseWardenEvent` reads only the playback contract.
- **Shell and Warden damage order:** the blast and the beam resolve on the
  impact positions (before the terrain fall pass), then the shared fall
  pass settles both craters; the Warden crater is emitted as a `crater`
  event with `source:'warden'` so the client carves the same heightmap.
- **Conformance:** the matrix's Warden family cites the §8.5 rows
  (`spec.md` already carried the answered rules with Prov/Verdict) and
  reports zero violations.
- **Gate repair (not a logic change):** `tests/ops-watchdog.test.mjs`'s
  pre-fix archaeology read `origin/main~1:ops/watchdog/mjolnir-watchdog.sh`,
  but PR #281's merge commit made `origin/main~1` the merge itself (already
  fixed), so the pinned "old watchdog waits forever" test failed on main
  independent of B112. The test now searches the watchdog's git history for
  the newest script carrying `in_tone_window()` without the fix's eviction
  log — same pinned behaviour, no reference to a moving commit.

**PR:** #285 (merged 2026-12-31)
**Merge sha:** `c69d33d4e480c81864601cdb26ca93da281931dd`
**Verdict:** CLOSED — all twelve rows PASS; `./scripts/gate.sh` green at the PR head `3675bf7` (local-CI green marker written; unit suite 773 tests, 36/36 table invariants, spec provenance/layout, law and syntax all ok); the Warden's rule is the original's (period/adaptation, ours for the 42 px hole and 0.45 s beam), the recorded per-hit disagreement stays recorded, the server decides and the client plays the event back, and the conformance matrix reports zero violations with the new 20-cell Warden family.
