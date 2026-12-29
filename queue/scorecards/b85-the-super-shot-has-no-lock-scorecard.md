# B85 scorecard — the super shot has no lock

**Bead:** `queue/b85-the-super-shot-has-no-lock.md`
bead: B85
**Lane:** logic · **Depends on:** B43, B11

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | firing an SS locks the shooter out of firing for their next 4 OWN turns — the lock counts the shooter's own turns, not the round | PASS | PASS — `shared/damage.js` carries the spec §6 row 3 adaptation (`DAMAGE_CONSTANTS.superShotLock.ownTurns = 4`, `superShotLockAfterFiring`, `spendOwnTurnForSuperShotLock`, `isSuperShotLocked`, `canFireShotWithSuperShotLock`). `server/server.js` keeps `superShotLocks` per player: firing an SS sets the shooter's lock to 4 after the shot; `shotIsLegal()` refuses `SS` while the lock is > 0; each of the shooter's own turns counts down by one (an own `resolveShot` decrements it; a B70 own-turn timeout expiry decrements it in `tick()`), while opponent turns never do. Proved by `tests/b85-super-shot-lock.test.mjs` B85.1/3/6: the lock sets to 4 after the SS, a locked SS is refused with no broadcast, four own turns count 4→3→2→1→0 (asserting opponent turns leave the count unchanged), and an own-turn timeout also decrements it (B85.3b). Decision below records the SS-vs-all-shots reading. |
| 2 | the lock is visible to the shooter and to the other player | PASS | PASS — every player row in the broadcast `turn:state` carries `ssLock` (0 unlocked, 1..4 own turns left), so both clients' shell players hold the shooter's and the opponent's lock; `client/boot.js` `decorateSuperShotLock()` stamps the mounted HUD from that state (`data-ss-lock` on every roster row, `data-locked`/`data-lock-remaining` and an aria-label/title suffix on the SS button naming the remaining own turns) without editing the art-lane HUD modules. Proved by B85.2 (both shells folded from the same broadcast state show 4/0 and then the counted value) and B85.2b, the real headless-Chromium probe `tests/browser/b85_probe.py` (fail-closed): both pages show `shellSSLock` 4 and roster `data-ss-lock="4"`, then when slot 0 is active both pages' SS button is `data-locked="true"` with the label "locked for 4 more own turns", and after one own S1 turn both roster rows read `data-ss-lock="3"`. |
| 3 | the lock releases after the fourth own turn and the shooter can fire normally again | PASS | PASS — the count is capped at 0 and the SS becomes legal again at the start of the shooter's next active turn; B85.1 fires an SS, counts four own turns down to 0, asserts `shotIsLegal(SS) === true` when the shooter is active again and fires a second SS which re-arms the lock to 4. |
| 4 | the lock does not stop the player being hit, moving, or using an item | PASS | PASS — the lock is consulted only for the `SS` shot in `shotIsLegal`; `moveIsLegal`/`resolveMove`, `applyDamage` and the item path are untouched. B85.4 proves each while the lock is active: the locked player moves via `turn:move` (`moveIsLegal` true, x changes, lock stays 4); fires S1 with its carried Empower item (the item is consumed, the shot delay delta is `delayIncrement(0,"S1",0,150)` = 10×(250+150), and the own turn counts the lock down to 3); and takes a real self-splash hit from the Sweep (HP falls, the lock value is unchanged by being hit). |
| 5 | the SS shot itself does what the spec says it does (its damage, its cost, its projectile) | PASS | PASS — B85.5 fires a real SS: the shot event carries `shot: "SS"`, `typeId`, `angle`, `power`, `launch`, `landing` and `ticks` from the shared projectile integrator; the shooter's delay cell rises by `delayIncrement(0,"SS",0,0) = 10 × 800` (and Dragon/Knight's 840 cost is `10 × 840`); the blast damage equals `shotDamage(0,"SS",30,distance)` from the measured formula (landing 14.1 px from slot 1, hit 20). The spec's §6 records only the cost ordering, the lock and the client's super-shot variant rendering (asm fact, no numeric projectile rule), so the shared projectile and measured damage formula are used. |
| 6 | a test fires an SS and asserts the lock is set, counts down over four own turns, and releases | PASS | PASS — `tests/b85-super-shot-lock.test.mjs` B85.1/3/6 does exactly that against the real `GameServer`, including refusal of a locked SS, own-vs-opponent turn counting, release after four own turns, re-fire, and timeout-pass counting (B85.3b). |
| 7 | the conformance matrix's §6 cells report zero violations | PASS | PASS — `node scripts/conformance-report.mjs` regenerated `docs/playtest/conformance-matrix.md` and `conformance.json`: `spec.md §6 row 3` ("the super shot locks for the shooter's next 4 own turns") is now PASS (observed: "a super-shot lock is exported") with zero VIOLATION cells on that row; the Shot types family is 3 PASS / 0 VIOLATION. B85.7 asserts zero VIOLATION for every cell citing `spec.md §6 row 3`. |
| 8 | the gate is green | PASS | PASS — `./scripts/gate.sh` GATE GREEN at this branch head (551/551 unit tests; table invariants 36/36; spec layout, watchdog drift, law, syntax ok). |

**PR:** ☑ merged — https://github.com/klampatech/mjolnir/pull/215
**Merge sha:** `e5053f676fba61ae774cdc1072424e0ed56fe150`
**Verdict:** ☑ closed — every criterion PASS; the gate is green (551/551).

## Decisions taken

- **The lock is the super shot's lock (SS blocked; S1/S2 remain available).**
  Spec §6 row 3 reads "The super shot has a lock after use — the shooter's
  next 4 own turns"; the source is the faithful rewrite's
  `SSCooldownTimer + 1` / `SS_LOCK = 4` (U7), which locks the SS control, and
  the brief's criterion 4 explicitly requires the locked player to still be
  able to be hit, move and use an item — possible here because items ride on
  a shot (B64) and S1/S2 stay legal. Blocking every shot would make item use
  impossible and contradict that criterion. So `shotIsLegal` refuses only
  `"SS"` while `ssLock > 0`; the own-turn countdown still runs on every own
  turn (any own shot or own timeout pass), not every round.
- **Own turns are counted at the points a player's turn is consumed:** an
  own `resolveShot` decrements a non-SS own turn; a fresh SS sets 4 after the
  shot (the firing turn itself is not one of the next four); a B70 timeout
  pass decrements the expired slot's lock. Movement does not consume a turn
  and so does not decrement the lock.
- **Visibility is stamped from state in `client/boot.js`, not in the HUD
  module.** `client/ui/` belongs to the art lane; boot decorates the mounted
  HUD after each render with `data-ss-lock` roster attributes and the SS
  button's `data-locked`/`data-lock-remaining` plus an accessible-label
  suffix, from the server's `turn:state.players[].ssLock`. Both clients
  receive the same player rows, so shooter and opponent see the same lock.
- **The SS shot has no separate measured projectile rule to invent.** Spec §6
  records its cost ordering and the client's super-shot variants as an
  observation; the server keeps the shared projectile integrator and the
  measured damage formula, and the test pins the SS shot event, its 800/840
  table cost and its damage.
