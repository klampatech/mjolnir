# B101 scorecard — the shot leaves the way the barrel points

**Bead:** `queue/b101-the-shot-leaves-the-way-the-barrel-points.md`
bead: B101
**Lane:** logic · **Depends on:** —

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the world angle is derived from the aim and the facing in ONE shared exported function, used by the server and the renderer — the aim clamp, the true-angle band and the 3° quantiser still apply to the aim, never to the world angle |  |  |
| 2 | the server launches the projectile with the world angle, and the event still carries the aim |  |  |
| 3 | for all sixteen mobiles × three aims (clamp min/mid/max) × both sides, the launch velocity's x sign matches the mobile's facing |  |  |
| 4 | an aim inside the rear-facing band (130..170) launches with the x sign opposite to the facing, for both facings and for the rear-facing mobiles |  |  |
| 5 | the drawn barrel and the server's flight path agree — the first segment of the server's path points the same way as the drawn barrel, for both facings |  |  |
| 6 | the test FAILS without the fix (a property of the flight, not a snapshot of the current numbers) |  |  |
| 7 | the gate is green |  |  |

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
does not change — the aim on the wire stays the aim.

**PR:** —
**Merge sha:** —
**Verdict:** —
