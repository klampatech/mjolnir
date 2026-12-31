# B103 scorecard — the mobile tilts with the ground

**Bead:** `queue/b103-the-mobile-tilts-with-the-ground.md`
bead: B103
**Lane:** art · **Depends on:** B99, B102

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the mobile is drawn rotated by the ground's tilt, about the pack's ground anchor (105,128), using the SHARED tilt from the same heightmap the server used | PASS | `tests/b103-mobile-tilts-with-the-ground.test.mjs` B103.1: every rig command (mobility, barrel, body, shadow, seam, accents) carries `worldTilt.angle === groundTiltRadians(heights, mobile.x)` (the shared B102 function, imported from `shared/tilt.js`, read from the same `terrain.heights` the server launches with) and origin `[105,128]`; replaying the command transform moves the local anchor to `(mobile.x, mobile.y)` and rotates a point above the anchor by `rotateOffset(0,-28,tilt)`. B103.1r renders through `init()` with a recording context and finds the actual `translate(105,128) → rotate(tilt) → translate(-105,-128)` ops in `drawCommand`, before the facing mirror. |
| 2 | the drop shadow's offset stays up and right on screen (applied before the rotation), in the theme's shadow colour | PASS | B103.2: for both facings on a 45° slope every `mobile-shadow` command has `at === [mobile.x-105+2.5, mobile.y-128-2.5]`, fill/stroke `=== defaultTheme.shadow`, and the same shared tilt; the transformed hull-shadow anchor is exactly `(mobile.x+2.5, mobile.y-2.5)` — the offset stays up-right in screen space, never mirrored or tilted, while the shadow silhouette rotates with the rig. |
| 3 | the drawn barrel's world angle EQUALS the server's reported launch angle — the same number, for both facings, on a slope | PASS | B103.3: on a 0.1-row/col slope from a real `GameServer` shot (typeId 5, aim 33°, power 60, both facings, `shot.worldAngle` from the server's reported bounded event), the rendered barrel's world direction is computed from its actual `transformPoint` (pivot → pivot+10 local x) and equals `shot.worldAngle` within 1e-9°; `worldThetaWithTilt(aim, facingRight, barrel.worldTilt.angle) === shot.worldAngle` exactly, and the tilt is real (|tilt| > 0.05, slope moved the launch by > 1°). |
| 4 | all sixteen mobiles tilt (not a sample of four) | PASS | B103.4: all 16 `MOBILES` (32 checks including both facings) carry pack anchor `[105,128]`, every rig command carries the shared tilt, and the transformed body moves off upright (a point 28 px above the anchor rotates by the tilt). |
| 5 | the tilt is recomputed as the ground changes: the drawn rotation changes after a walk and after a crater is carved beside the mobile | PASS | B103.5: on a curved heightmap a walk from x=260 to x=360 changes `worldTilt.angle` from `groundTiltRadians(curved,260)` to `groundTiltRadians(curved,360)` and moves the transformed rig point; `carveCrater` on Hollow beside x=420 changes the shared tilt and the drawn body's `worldTilt.angle`; changing only `mobile.y` (a fall) leaves the tilt at the same shared answer. |
| 6 | with B99 landed, the pack's ground line still lands on the surface row on a slope — the feet do not lift off the ground | PASS | B103.6: on the linear 45° slope for all 16 mobiles the transformed ground anchor (local `[105,128]`, the pack's ground line) stays at `(mobile.x, mobile.y)` and equals `surfaceYAtColumn(heights, floor(x/10))*10`; ground-line points at local x ±10/±20 transform onto the sloped surface line `y = 200 + x` within 1e-6 — the feet follow the ground and do not lift. |
| 7 | B36's drop-shadow test, B45.5, B46.4, B58.4, B69.4 and B89's placement test stay green and untweaked | PASS | The bead changes only `client/render/canvas2d.js` (plus new B103 test/docs); B36's drop-shadow test, B45.5, B46.4, B58.4, B69.4 and B89's placement test are untweaked and pass in the gate and in the targeted run (`b101`, `b102`, `b98`, `b88`, `b99`, `b36`, `b69`: 42/42). |
| 8 | the gate is green | PASS | `./scripts/gate.sh` GATE GREEN at the PR head: unit suite 0 fail (including `tests/b103-mobile-tilts-with-the-ground.test.mjs` 7/7), table invariants 36/36, spec layout, every bead has a scorecard, watchdog drift, the law, tracked-script syntax. |

**Findings (measured, 2026-12-30):** the renderer draws every mobile
upright — no tilt anywhere in `client/render/`. The mockup rotates the
whole rig about the pack's ground anchor and applies the drop shadow's
offset BEFORE the rotation, so the offset stays in screen space. **The original did it too**: `GunBound-Decomp/src/battle/AlignMobileToTerrain.c`
(0x0045ba50) aligns a mobile to the terrain once per physics tick, probes
the ground at the mobile's column and ± half its width, and mirrors the
result by the facing flag (+0x1c54) — negated and +180° when the flag is
clear. That is the `θ = aim + slope` / `180 − (aim + slope)` rule our
reference doc records as [BINARY].

**And the original DREW it the same way**: the sprite is rotated by the
negated tilt cell (+0x62f8) — `RenderMobile.c:171-194` for the anchor,
`State11_InBattle_Render.c:1655-1665` for the quad — and the aim indicator
is drawn at the **world** angle (+0x4fb4)
(`State11_InBattle_Render.c:1937-1948`).

**Decisions taken:** one tilt number, from the shared function, used by
both ends; the whole rig rotates about the anchor and the barrel's aim
composes with it; B99 lands first because a 12 px gap would swing
visibly off the ground once the mobile rotates.

- **`worldTilt` is a separate command field, applied after `at` and before
  the facing mirror**, not an op inside `chain`. The mirror is applied
  inner to the world tilt, so the ground rotation is never negated by
  facing; the anchor `(105,128)` is the mirror-invariant centre of every
  pack viewBox (210 wide), so the rotation is about the same physical
  point on both facings. Keeping it out of `chain` also keeps B101.5's
  chain-derived barrel helper valid (it composes the tilt itself).
- **The shadow offset stays in `at`.** `at = base + (2.5,−2.5)` is an outer
  screen-space translation, so the shadow silhouette rotates with the rig
  while its anchor is always `(mobile.x+2.5, mobile.y−2.5)` — never
  mirrored, never tilted.
- **The barrel keeps the player's aim in the player's frame and the shared
  tilt composes in world space**, so the drawn barrel's world direction is
  `worldThetaWithTilt(aim, facingRight, tilt)` — the exact number the
  server launched with (tested by replaying the command's transform).

**PR:** [#267](https://github.com/klampatech/mjolnir/pull/267)
**Merge sha:** cfba93e9ec4392c4c72b9a3bb6d964c18c240353
**Verdict:** closed — criteria 1–8 PASS; gate green at the PR head (671/671 tests); PR #267 merged.
