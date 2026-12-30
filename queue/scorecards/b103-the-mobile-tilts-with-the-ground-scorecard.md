# B103 scorecard — the mobile tilts with the ground

**Bead:** `queue/b103-the-mobile-tilts-with-the-ground.md`
bead: B103
**Lane:** art · **Depends on:** B99, B102

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the mobile is drawn rotated by the ground's tilt, about the pack's ground anchor (105,128), using the SHARED tilt from the same heightmap the server used |  |  |
| 2 | the drop shadow's offset stays up and right on screen (applied before the rotation), in the theme's shadow colour |  |  |
| 3 | the drawn barrel's world angle EQUALS the server's reported launch angle — the same number, for both facings, on a slope |  |  |
| 4 | all sixteen mobiles tilt (not a sample of four) |  |  |
| 5 | the tilt is recomputed as the ground changes: the drawn rotation changes after a walk and after a crater is carved beside the mobile |  |  |
| 6 | with B99 landed, the pack's ground line still lands on the surface row on a slope — the feet do not lift off the ground |  |  |
| 7 | B36's drop-shadow test, B45.5, B46.4, B58.4, B69.4 and B89's placement test stay green and untweaked |  |  |
| 8 | the gate is green |  |  |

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

**PR:** —
**Merge sha:** —
**Verdict:** —
