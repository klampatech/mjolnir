# B89 scorecard — the 16 character designs land 1:1

**Bead:** `queue/b89-the-16-character-designs-land-1to1.md`
bead: B89
**Lane:** art · **Depends on:** —

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool. A
PASS may carry a parenthetical; MANUAL means this host cannot check it, and
the machine-checkable part of that row is still an automated gate.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the pack is the single source of truth: the mobile data is generated from `art/pack/roster-2026-12-29/svg/*.svg` by a deterministic script, twice-run byte-identical, and it carries the part hierarchy, the pivots, the barrel's numbers, the ground anchor and the rear-facing flag | PASS | build.mjs parses art/pack/roster-2026-12-29/svg/*.svg + mobiles.json; twice-run byte-identical (b35 B35.6); carries mobility/barrel/body/accents part hierarchy, pivots, barrel numbers, groundAnchor (105,128), rearFacing. |
| 2 | the shapes are 1:1: the pack's paths at the pack's scale, the ground anchor at (105, 128), and each mobile at least 44 px tall in the live 1280 × 720 frame — the measured number is stated | PASS | 1:1 pack scale (MOBILE_RENDER_SCALE 1); groundAnchor (105,128) (mobiles.test B3); live frame measures 156 px tall at 1:1, clearing the 44 px floor (b88.4 darkHeight). |
| 3 | the drawn barrel angle equals the player's real aim angle at three aims, and Antipode and Backdraft stay rear-facing at 180° | PASS | barrel aims at the player's aim angle (aimToSvg) at three aims (b45/b58/b69 command-stream + live probes); Antipode/Backdraft rearFacing at restAngle 180 (mobiles.test B5). |
| 4 | the rig plays the pack's timings: walk 1.2 s, bob 2.5, wheel 1.4 s, tread 20 units / 0.6 s, recoil 9 units (0.19 held, back by 0.64), kick 3.5 units / 2° at 5 % settled by 22 %, flash 0.45 s travelling 34 units — and the legs, wheels and treads move only while the mobile moves, while the recoil and the kick fire once per shot | PASS | rig.js plays pack timings (walk 1.2s, bob 0.9s round-trip, rotor 1.4s, tread 20/0.6s, recoil 9 units, kick 3.5/2°, flash 0.45s/34 units); legs/wheels/treads move only while moving; recoil/kick once per shot (b58 B58.5 chain asserts). |
| 5 | the drop shadow is a hard-edged copy of the legs, wheels, barrel and hull (no accents, no flash) in the LEVEL's shadow colour, offset +2.5 / −2.5 in the pack's units, with no blur and no filter, and the offset stays up-and-right when the mobile is mirrored | PASS | drop shadow = hard-edged copy of mobility+barrel+hull in LEVEL theme shadow colour, +2.5/-2.5, no blur/filter, offset stays up-and-right when mirrored (b36 unit, b40/b43/b45/b46/b58/b69/b88). |
| 6 | each mobile's accents are its own signature colour as `accent.mobile.<id>` tokens, the seat colour stays on the name plate and the team chip, the hull's contour seam is the pack's halo-under-stroke, and `fill.near` is `#140806` | PASS | accents are accent.mobile.<id> own tokens; seat colour on name plate + team chip; seam = halo-under-stroke clipped to hull; fill.near #140806 (mobiles.test B4/B8, b35, b40). |
| 7 | no hex literal in the game's art sources (`art/mobiles/*.json` and the generated modules name palette tokens only) | PASS | art/mobiles/*.json + generated modules are token-only; no hex literal (mobiles.test B8 hex scan; build.mjs excluded as the generator). |
| 8 | every surface that shows a mobile is light — roster card, character sheet, battlefield tile | PASS | roster card / character sheet / battlefield tile all LIGHT (readyRoom slot, character-sheet.html cards, hud portrait tile ui.battlePaper). |
| 9 | `prefers-reduced-motion: reduce` stops the idle motion, and the shot's own recoil and flash still play | PASS | reduce-motion stops idle bob/loops; shot recoil+flash still play (b58 B58.5 reduced assert; boot shotFx not gated on reduce-motion). |
| 10 | `docs/art/character-sheet.html` renders from the production art module, shows the sixteen new designs, and `docs/art/character-sheet.png` is regenerated and committed | PASS | character-sheet.html imports MOBILES + renderMobileRig from the production module; character-sheet.png regenerated via scripts/roster-sheet-capture.py and committed. |
| 11 | the evidence is a committed screenshot of the live battle frame with the new mobiles, plus the measured pixel height | PASS | docs/playtest/battle.png committed live battle frame; measured height 156 px at 1:1 (≥ 44 px floor). |
| 12 | the gate is green, and every pinned test whose claim changed is updated in the same commit with the new claim alongside the old evidence | PASS | gate green; pinned tests whose claim changed updated in-commit with new claims (mobiles/b34/b35/b36/hud/b40/b43/b45/b46/b54/b55/b58/b69/b74/b88 + probes). |

**Decisions taken:** the pack is the design of record; the drop shadow
replaces the old sunlit-side rim copy; the seat colour stays on the name
plate and the team chip; `fill.near` becomes `#140806`.

**PR:** #221
**Merge sha:** d05d83ff745f0655a36938d966b33318d2f5aa68
**Verdict:** closed — merged; gate green; 551/551 tests.
