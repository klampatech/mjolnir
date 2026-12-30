# B101 scorecard — the shot leaves the way the barrel points

**Bead:** `queue/b101-the-shot-leaves-the-way-the-barrel-points.md`
bead: B101
**Lane:** logic · **Depends on:** —

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the world angle is derived from the aim and the facing in ONE shared exported function, used by the server and the renderer — the aim clamp, the true-angle band and the 3° quantiser still apply to the aim, never to the world angle | PASS | `shared/aim.js` exports `worldAngleFor(aim, facingRight) = facingRight ? aim : 180 - aim`; `server/server.js` `resolveShot()` and `client/render/canvas2d.js` both import it (`tests/b101-shot-direction.test.mjs` B101.1 pins both import sites). B101.1 also pins that the clamp/band/quantiser still read the AIM: `validateAim` accepts the aim and rejects the mirrored world angle; `quantiseAngle` unchanged; the true-angle band reads the aim. |
| 2 | the server launches the projectile with the world angle, and the event still carries the aim | PASS | B101.2: for all 16 mobiles × both sides, `shot.angle` === the aim, the event carries no `worldAngle` field, and the recorded flight path equals `createProjectile` stepped with `theta: worldAngleFor(aim, facingRight)` (ticks and every path point match). |
| 3 | for all sixteen mobiles × three aims (clamp min/mid/max) × both sides, the launch velocity's x sign matches the mobile's facing | PASS | B101.3: 96 cases (16 × 3 aims × 2 sides) — the first path segment's dx sign matches the barrel (rear band → opposite), the landing is on the barrel's side; at 90° the launch is vertical (dx ≈ 0, rises). |
| 4 | an aim inside the rear-facing band (130..170) launches with the x sign opposite to the facing, for both facings and for the rear-facing mobiles | PASS | B101.4: every aim 130..170 launches with the x sign opposite the facing for both facings (`launchVelocity` on the shared mapping); Antipode and Backdraft — the two `isRearFacing` mobiles — launch opposite the facing at all three aims × both sides, landing behind. |
| 5 | the drawn barrel and the server's flight path agree — the first segment of the server's path points the same way as the drawn barrel, for both facings | PASS | B101.5: the drawn barrel direction (renderer's own command chain, mirrored by facing) vs the server's first path segment — dot > 0.99 for both facings, all 16 mobiles. The renderer reads the SAME shared mapping (B101.1 pins the `canvas2d.js` import; B24's import rule now allows only `shared/aim.js`). |
| 6 | the test FAILS without the fix (a property of the flight, not a snapshot of the current numbers) | PASS | The probe commit (pre-fix, `1dd0cfa`) fails all five tests — verified 0 pass / 5 fail at `1dd0cfa` — on the flight's own properties (x sign of the launch, side of the landing, barrel-vs-flight dot), never on pinned numbers; with the fix all pass. |
| 7 | the gate is green | PASS | `./scripts/gate.sh` → GATE GREEN: unit suite 645/645, table invariants 36/36, spec layout, law, syntax all ok. |

**Findings (measured, 2026-12-30, on `main` at `61a73f9`):** the aim is
the player's own frame (0 = ahead along the facing); the ballistics read
the same number in the world frame (`launchVelocity`: θ = 0 flies +x, θ =
180 flies −x); `server/server.js` `resolveShot()` mirrors the muzzle for a
left-facing mobile and passes `message.angle` to `createProjectile()`
unchanged. Reproduced: the left-side player at aim 33° lands at x 1162
(travelled right, correct); the right-side player at the same aim lands at
x 1294 out of bounds (travelled right, **wrong way** — it faces left).

**Decisions taken:** the mapping lives in one shared exported function
(`worldAngleFor(aim, facingRight)`) rather than as a branch in the
server, so the renderer and the server cannot disagree; the wire format
does not change — the aim on the wire stays the aim. The renderer's
muzzle-flash travel direction now reads the same shared mapping
(behaviour-identical: `cos/sin` of the mirrored angle ≡ the old local-frame
`cos(aim)·sgn / −sin(aim)`); the drawn barrel is unchanged (it was
already right). Pinned fixtures whose geometry assumed the old direction
were retuned in-commit with their claims unchanged: b51/b62/b63/b64
(predicted landings go through `worldAngleFor`), b75 (the guaranteed
off-map exit is the LEFT edge for the left-facing shooter), b84 (the
digging blast is slot 0's; slot 1 stands at column 76 — inside the
crater columns, outside the 25 px blast radius, so the death is the
instant fall with no damage number; the WS test finds the DEAD fall
across fall events), b85 (the hit fixture stands the locked player at
the predicted landing).

**PR:** #256 (merged 2026-12-30)
**Merge sha:** `5bb66657eefcbeebaa993daee466f31e6793fab0`
**Verdict:** CLOSED — all seven rows PASS; gate green at the PR head (`cc7c214`, 645/645); the probe fails without the fix on flight properties; the fix is the one shared `worldAngleFor` mapping, the wire keeps the aim.
