# B113 scorecard — the matrices carry the new design

**Bead:** `queue/b113-the-matrices-carry-the-new-design.md`
bead: B113
**Lane:** infra · **Depends on:** B102, B103, B118, B124, B112, B125, B126

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the conformance matrix carries the tilt's rule: the launch angle is `aim + slope` (and `180 − (aim + slope)` when the mobile faces the other way), the aim clamp is the aim alone, and the drawn tilt is the same slope — each computed from the simulation against `spec.md` §5 |  |  |
| 2 | the conformance matrix carries the Warden's rule: the trigger, the level ladder, the hole, and the friendly fire — against `spec.md` §8.5 |  |  |
| 3 | the browser playtest matrix carries the tilt in action: a mobile on a slope is drawn tilted, its shot leaves at the tilted angle, and the same shot reaches further uphill than on flat ground — measured from the server's landing |  |  |
| 4 | the browser playtest matrix carries the Warden in action: the satellite is in the battle, a hit fires the beam, the beam digs a hole, and the beam lands on the shooter's own team |  |  |
| 5 | the six scenes are measured in the browser, one row each, and the six rows are distinct from one another |  |  |
| 6 | the browser playtest matrix carries the shooting controls: the power charges while the shot key is held and the release fires at the power shown; a charge reaches a known power; and Slice, Sniper and Dragshot each do what `spec.md` §4.1 says |  |  |
| 7 | the pinned counts move with the claim: `tests/b50-playtest.test.mjs` and `scripts/playtest.sh`'s two hard-coded counts are updated, with an assertion for every new row |  |  |
| 8 | a row the probe did not record is a FAIL, never a skip |  |  |
| 9 | the gate is green |  |  |

**Findings (2026-12-30):** the bar waits for B101–B112 (they are in
`ops/watchdog/mjolnir-bar-watch.sh`'s bead list) but **neither report
carries any of them**: the conformance matrix has no cell for the tilt or
the Warden, and the playtest matrix's 32 propositions cover the original's
rules and the core mechanics only. Filed from Kyle's question — *"do we
have all these new design updates in the definition of done notification as
well? I want to see it all in action when it's ready."*

**Decisions taken:** this bead **measures** the new work and does not
implement it — the tilt, the scenes and the Warden stay with B102, B103,
B104–B123, B124 and B112. A matrix row that says *"the mobile stands
tilted on the slope"* and was measured by a unit test is the kind of row
this project has learned to distrust: the claim names a thing a player
sees, so it is measured with a real browser, real pixels and a real shot
fired from a real slope. The six scene rows are one per scene and must be
**distinct** — a row that cannot tell the sunset dock from the neon dusk
measured nothing.