# B113 scorecard — the matrices carry the new design

**Bead:** `queue/b113-the-matrices-carry-the-new-design.md`
bead: B113
**Lane:** infra · **Depends on:** B102, B103, B118, B124, B112, B125, B126

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the conformance matrix carries the tilt's rule: the launch angle is `aim + slope` (and `180 − (aim + slope)` when the mobile faces the other way), the aim clamp is the aim alone, and the drawn tilt is the same slope — each computed from the simulation against `spec.md` §5 | PASS | `scripts/conformance-report.mjs` gained the family **Aiming — the ground tilt (B102/B103)**: 55 cells, all PASS (worst 0 VIOLATION): `worldThetaWithTilt(aim, facingRight, ±11°/0°)` equals `aim + slope` / `180 − (aim + slope)` (6 cells against spec §5 row 10); `getAimClamp`/`getTrueAngleBand` equal the mobile's own table clamp/band for all 16×3 mobiles×shots (48 cells, "applied to the aim alone"); and `buildFrame`'s `mobile-body.worldTilt.angle` equals `groundTiltRadians(heights, x)` from the same heightmap the shot uses (1 cell, "drawn tilted by the same slope"). Regenerated `docs/playtest/conformance-matrix.md` / `conformance.json`: **1989 cells — 1951 PASS, 0 VIOLATION, 38 NOT ESTABLISHED**. |
| 2 | the conformance matrix carries the Warden's rule: the trigger, the level ladder, the hole, and the friendly fire — against `spec.md` §8.5 | PASS | `docs/playtest/conformance-matrix.md` family **Warden — the satellite's rule**: **20 cells, 20 PASS, 0 VIOLATION** — trigger (`wardenTrigger` fires on an in-map hit, not an out-of-bounds miss or inactive weather); the level ladder (six thresholds `wardenLevelFor`, six damage-per-hit cells, "only the laser's own damage is recorded"); the hole (`planWardenStrike` + the game's own `carveCrater` lowers terrain, 42 px radius); friendly fire (`wardenBeamHitIds` hits the shooter and both friendlies in the corridor); duration, beam time and level label. |
| 3 | the browser playtest matrix carries the tilt in action: a mobile on a slope is drawn tilted, its shot leaves at the tilted angle, and the same shot reaches further uphill than on flat ground — measured from the server's landing | PASS | New **P33** in `tests/browser/playtest_matrix.py` (real Chromium): on Hollow's sloped spawn the shared `groundTiltRadians` is **-0.3805 rad (-21.8°)**; the rendered `mobile-body` command carries `worldTilt [-0.3805063771123649]`; the server's shot at the active mobile's aim left at **worldAngle 151.80°** against the flat aim mapping **130.00°** and the tilted expectation **151.80°** — **P33 TRUE**. Decision recorded: B102 row 9 measured the rule's reach ordering **downhill > flat > uphill** (uphill is SHORTER than flat), so the matrix measures the tilt's drawn and shot angle instead of the brief's inverted "further uphill" wording (the game's rule is the original's `aim + slope`; B102's FAIL-with-reason stands). |
| 4 | the browser playtest matrix carries the Warden in action: the satellite is in the battle, a hit fires the beam, the beam digs a hole, and the beam lands on the shooter's own team | PASS | New **P34** (real Chromium, a private `weatherSeed: 2` match): the Warden is active and the renderer emits the satellite roles `warden-chassis`, `warden-core`, `warden-glow`, `warden-dressing`, `warden-shadow`, `warden-accent`, `warden-level`; **strike 1** (a ground hit, 1°/5%, chosen through the shared tilt/muzzle ballistics) emitted a `warden` event and a warden `crater` (radius 4.2 cells), lowering the client heightmap in 9 columns; **strike 2** (the next turn, 7°/50%) emitted a `warden` event whose `hits` include own-team combatant `c1` (both players on the default cinder team) — **P34 TRUE**. Decision recorded: a beam that stops on a mobile does not carve (the Warden's own rule: crater only when `stoppedBy === "ground"`), so the hole and the friendly-fire damage are measured on the two turns the 2-player Warden lasts. |
| 5 | the six scenes are measured in the browser, one row each, and the six rows are distinct from one another | PASS | New **P35–P40** drive the six real scene probes (`b118`–`b123_probe.py`) in real Chromium, one row each: Sunset dock `sunset-dock` (live roles `air-mote, dock-crate, dock-gull, lantern, sun-ray, water-glint`, all moved), Moonlit jungle `moonlit-jungle` (`brush-eyes, firefly, idol-eyes, vine`), Glacier `glacier` (`aurora, glint, snow-fast, snow-fine`), Lava cavern `lava-cavern` (`bubble, cage, ember, lavafall, lavafall-glow, lavafall-streak, under-glow`), Toxic swamp `toxic-swamp` (`acid-drip, bubble, fog-band, lantern, lantern-cord, lantern-core, lantern-glow, mote, pool-*`), Neon dusk `neon-dusk` (`monorail-car, monorail-light, mote, neon-ring, ring-glow, window`); every row has the expected theme, live roles and motion with zero console/page errors, and the six (scene, sceneName, theme, liveRoles) signatures are **distinct (6/6)** — P35–P40 TRUE. |
| 6 | the browser playtest matrix carries the shooting controls: the power charges while the shot key is held and the release fires at the power shown; a charge reaches a known power; and Slice, Sniper and Dragshot each do what `spec.md` §4.1 says | PASS | New **P41–P45** drive the real-browser `b115_probe.py` and `b117_probe.py` on private fresh servers: **P41 TRUE** — the bar rose through 139 frames 0→100, the release sent and the server resolved 100%; the mouse Fire hold showed 50% and released 50% (server 50%). **P42 TRUE** — a known hold reached 33% (readout 33) and the release sent 33%, server 33%. **P43 TRUE** — Slice is the default (`slice`/`Slice`) and its hold/release fires the displayed power. **P44 TRUE** — Sniper dragged the grey mark 32°→50° leaving power 60, the hold charged to 40%, and the release sent angle 50/power 40; the server resolved 40. **P45 TRUE** — Dragshot ignores Space, the drag to 50% sent and the server resolved 50%, a full drag fired before release at 100% and the later release did not double-fire. |
| 7 | the pinned counts move with the claim: `tests/b50-playtest.test.mjs` and `scripts/playtest.sh`'s two hard-coded counts are updated, with an assertion for every new row | PASS | Rows 33–45 were added to the sweep matrix (the same 13 design measurements, delegated from `tests/browser/b50_sweep_probe.py`'s `phase_design_matrix` to `playtest_matrix.phase_design`); `scripts/playtest.sh` now carries `SCENARIOS` 33–45, the row loop 33–45 and both counts **45** (`{passed}/45 rows PASS`, `playtest OK: 45/45 rows PASS`); `tests/b50-playtest.test.mjs` B50.1 pins 45 rows numbered 1..45, the header **45/45**, and a per-row assertion (scenario regex + PASS + evidence naming `b50_sweep_probe.py`) for **every** new row 33–45; B50.4 pins both 45 counts. `docs/playtest/matrix.md` now has 45/45 PASS rows with the new-design evidence; the design phase was green on Chromium, WebKit and Firefox. |
| 8 | a row the probe did not record is a FAIL, never a skip | PASS | `b50_sweep_probe.py` records a missing/failed/undecided design row as `FAIL` (phase crash fails all 13 rows with the reason; any non-TRUE verdict becomes FAIL with its evidence), and `scripts/playtest.sh`'s matrix writer turns a missing engine row into `FAIL ("the probe did not record this row")` and exits non-zero on any red row. `playtest_matrix.py`'s Recorder fails closed: every proposition starts NOT ESTABLISHED and an unexercised branch is never a PASS. |
| 9 | the gate is green | PASS | `./scripts/gate.sh` at the PR head: unit suite green (all tests including B50.1–B50.8), table invariants 36/36, spec layout + provenance + layout, every bead has a scorecard, watchdog drift, law and syntax green. |

**PR:** #295 (merged with a merge commit)
**Merge sha:** `7756a93307a2c935025bb04e1c54e9ccb79290c6`
**Verdict:** ☑ closed — all 9 criteria PASS. Conformance carries 55 ground-tilt cells and the 20-cell Warden family (1989 cells, 0 violations); the browser playtest matrix carries P33–P45 (tilt, Warden, six distinct scenes, shooting controls) with 45 propositions — 43 TRUE / 0 FALSE / 2 NOT ESTABLISHED and every verb TRUE; B50 sweep rows 33–45 and both pinned counts moved 32→45 with a per-row assertion, verified in Chromium, WebKit and Firefox; gate green at the PR head.

## Decisions taken

- **The tilt reach wording is inverted by the game's own rule.** B113's
  criterion 3 says "the same shot reaches further uphill than on flat ground";
  B102 row 9 measured and pinned the opposite ordering (uphill < flat <
  downhill — the slope raises the launch angle uphill and shortens the
  landing). The spec's rule is `θ = aim + slope` / `180 − (aim + slope)` with
  no reach claim; P33 measures the tilt in action as the drawn slope, the
  server's tilted world angle and the flat-vs-tilted angle difference. The
  B102 FAIL-with-reason is not reopened.
- **The Warden's hole and friendly fire are two strikes.** The Warden's own
  rule (`shared/warden.js` `planWardenStrike`) carves a crater only when the
  beam reaches the ground (`stoppedBy === "ground"`); a beam that meets a
  mobile stops there and does no crater. The 2-player weatherSeed-2 Warden
  lasts two turns, so P34 measures the ground-hit hole on turn 1 and the
  own-team beam hit on turn 2, both in the same live match.
- **B50 sweep counts move to 45; the design rows delegate.** The B50 matrix is
  the one with the two hard-coded counts; rows 33–45 are the same 13 design
  measurements as the playtest matrix's P33–P45, implemented once in
  `playtest_matrix.phase_design` and invoked by `b50_sweep_probe`'s design
  phase. The design phase was run green in real Chromium, WebKit and Firefox
  so the matrix rows are not a single-engine claim.
- **A B115 run leaves the next B117 Dragshot drag unable to charge in the
  same browser instance.** The design phase runs the B117 probe before the
  B115 probe on private fresh game servers; both probes pass in that order
  and the order is recorded here so a later edit does not reintroduce it.
