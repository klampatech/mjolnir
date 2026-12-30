# B93 scorecard — the playtest matrix covers the roster's projectiles

**Bead:** `queue/b93-the-playtest-matrix-covers-the-rosters-projectiles.md`
bead: B93
**Lane:** infra · **Depends on:** B92

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the sweep runs the sixteen-mobiles projectile scenario: the probe records it and `scripts/playtest.sh`'s scenario list has the matching row; a row the probe did not record is a FAIL, never a skip | PASS | `tests/browser/b50_sweep_probe.py` `phase_projectiles` records row 32 (B92's probe reused: one live two-player match, all sixteen mobiles fire, each shell pixel-proven in the 80×80 crop: own accent colour ≥ 20 px, animated crop, on the server's flight path, near the muzzle, pairwise distinct); `scripts/playtest.sh` has `SCENARIOS[32]` and includes 32 in `range(1,27)+[30,32]`, and a row absent from an engine report is recorded `FAIL — the probe did not record this row` (never skipped). Proved by the three-engine sweep below (row 32 PASS in chromium, webkit and firefox). |
| 2 | `docs/playtest/matrix.md` carries the projectile row with the tool that proved it, and the header's count is recounted in the matrix and in `scripts/playtest.sh`'s two hard-coded counts | PASS | `./scripts/playtest.sh` regenerated `docs/playtest/matrix.md`: 32 rows (1..32), row 32 "every mobile fires its own animated projectile (the sixteen-mobile scenario, B92's probe reused)" PASS with evidence naming `tests/browser/b50_sweep_probe.py` in chromium 148.0.7778.96, webkit 26.4 and firefox 150.0.2; header `**Result:** 32/32 rows PASS, 0 FAIL.`; `scripts/playtest.sh` header says 32 rows and its two hard-coded counts are `{passed}/32 rows PASS` and `playtest OK: 32/32 rows PASS`. |
| 3 | `tests/b50-playtest.test.mjs`'s pinned scenario count is updated in the same commit with an assertion for the new row, and the test still fails if the matrix loses that row | PASS | `tests/b50-playtest.test.mjs` pins 32 scenario rows numbered 1..32, asserts `byNumber.get(32).scenario` matches the projectile scenario, asserts row 32 is PASS and its evidence names the probe, asserts the matrix header says 32/32 rows PASS, and B50.4 asserts both hard-coded sweep counts say 32; losing row 32 fails the row count/deepEqual/row-32 assertions. Gate green 576/576. |
| 4 | `docs/playtest/screenshot-verdicts.md` carries the projectile verdict in that file's own format (a human — or the agent — saying YES about the pixels, not about the DOM) | PASS | `docs/playtest/screenshot-verdicts.md` section "The projectiles (sweep) — added by B93, 2026-12-30" carries `- projectiles.png: YES — …` in the file's own `- <name>.png: YES — <why>` format; `docs/playtest/projectiles.png` was captured by the sweep (headless Chromium, 1280×720, shot 7 of the sixteen-mobile scenario) and examined with the Read tool: teal shell/light halo and muzzle flash at the left Bastion, the server's dotted flight path, calm wind, both HP bars 1000 (no damage), clean HUD. |
| 5 | `./scripts/playtest.sh` exits zero with every row PASS in chromium, webkit and firefox — the three engines, not one | PASS | `./scripts/playtest.sh` exited 0: `engine chromium (148.0.7778.96): 29/29 recorded rows PASS`, `engine webkit (26.4): 29/29 recorded rows PASS`, `engine firefox (150.0.2): 29/29 recorded rows PASS`, `playtest OK: 32/32 rows PASS in chromium, webkit, firefox`; matrix 32/32 PASS, 0 FAIL. |
| 6 | the gate is green | PASS | `./scripts/gate.sh` exited 0 at this HEAD: `══ GATE GREEN ══`, unit suite 576/576 pass / 0 fail, table invariants 36/36, spec layout, watchdog drift, the law and tracked-script syntax all ok. |

**PR:** [#228](https://github.com/klampatech/mjolnir/pull/228)
**Merge sha:** d4a21b3a73a23cce252100a54ffb1d17b1407b51
**Verdict:** closed

## Decisions taken

- **Row 17 (the match ENDS) under the current measured rules ends through
  B84's fall rule, not through blast damage.** Both sides seat Sweep on a
  calm stage (Wind off through the real `room:stage` intent; B86). Slot 0
  fires out-of-map passes (45°, 100%), which carve nothing. Slot 1 digs the
  ground out from under its own column: three (89°, 79%) craters roll the
  shaft down (heights[89] 46 → 54 → 62 → 70), then (33°, 18%) lands with the
  last crater bottom at the world bound (heights[89] = 72 = rows) and the
  server's B84 instant-fall rule kills slot 1 outright — no damage number,
  no score — so `winnerOf` declares slot 0 last-standing and the result
  event reaches both clients. This corrects the earlier assumption that
  shield regen blocked a damage ending (the live server never calls
  `regenerateShield`; even so 20-damage blasts cannot take 1000 HP inside the
  22-shot probe cap). The fall rule is the game's own measured rule, not a
  rule change.
- **The stale matrix rows were retuned to the rules that landed after B50,
  in the infra-lane probe only.** Row 9: the mounted default Sweep shot at
  (50°, 60%) leaves the map, and B75 makes it a crater-less miss. Rows 11/12:
  under B91's muzzle launch, B83's flat 20/12 blast inside radius 25 and
  B84's pre-fall position, the hit is Bastion (33°, 45%) (measured 10.0 px
  from the opponent at fire time), the out-of-band self-splash Sweep (89°,
  59%) and the in-band self-splash Sweep (50°, 13%) (20 vs 12 damage), with
  distances measured from the opponent's position when the shot fired.
  Rows 13/16: B79 charges the shooter's delay cell (adds shotCost +
  wholeSeconds × perSecond; displayed 250 + 10 s), so the assertions check
  the additive cell and the timer term instead of B44's old subtraction.
  Row 32: on the calm stage every mobile fires at its S1 clamp-min angle and
  power 0 (mobile 13 at 11%) so every crater stays clear of player columns
  24 and 89 and every shell lands outside the 25 px blast radius: no damage,
  no fall, and all sixteen shots fire regardless of turn interleaving (this
  also removes the intermittent 15th-shot match-ending race from the power-0
  craters piling onto column 89).
- **Mid-match join/reload state refresh in rows 20/22.** A slot that joins or
  reloads mid-match is seated with the 0 delay cell; the server's 20 Hz
  `room.tick` re-sorts it to the active head without emitting a state frame.
  The probe sends a harmless same-type `room:tankSelect` intent (from the
  surviving slot 0) until the refreshed `turn:state` shows the new active
  slot, then continues: row 20 sees the joiner at the head of the order and
  active; row 22 sees the reloaded slot take its shot (which also brings its
  flow into battle via `turn:order`) and then slot 0 fire through the mounted
  Fire control. `server/server.js` is not edited — that is another lane's
  file; the probe records the behaviour it actually observes.
- **Screenshot side effects.** Only `docs/playtest/projectiles.png` is kept
  as B93 evidence (force-added past the `docs/playtest/*` ignore rule); the
  sweep's regenerated title/room/battle/results screenshots and the gate's
  `conformance.json` rewrite were reverted, as their examined versions and
  verdicts are unchanged by B93.
