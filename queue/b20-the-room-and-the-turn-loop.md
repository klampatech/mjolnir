# B20 — the room and the turn loop

**Lane:** logic · **Tier:** 2 · **Depends on:** B11, B12, B19
**Scorecard:** `queue/scorecards/b20-the-room-and-the-turn-loop-scorecard.md`

## Goal

The room owns the setup; the turn loop owns the clock.

**The room:** up to 8 players, teams, tank select, team change, item lock (a **match setup toggle, not weather**), ready state.

**The turn loop:**
- the turn window is **400 ticks = 20 s** at 20 Hz;
- a time warning fires **at 400 ticks**;
- the turn counter comes from **the server, not the client**;
- the client raises a notice **10 turns before the limit**;
- the turn order is re-sorted by delay **every tick**, and equal delays keep the existing order.

## Files (the ownership boundary)

- `server/room.js`
- `server/server.js`
- `shared/turn.js`
- `tests/turn.test.mjs`

**Plan amendment:** `shared/turn.js` is not in PLAN.md §2's file map. The turn loop's pure parts (tick budget, warning tick, notice threshold, the per-tick re-sort) belong in `shared/`, not inside `server/`, because the simulation is renderer-agnostic and testable without a server. Add the path to PLAN.md §2 in the same PR.

## Acceptance criteria — every one must PASS

1. the room holds up to 8 players and refuses a ninth: a test asserts that eight joins succeed, that the ninth is rejected with a named error, and that the rejection leaves the room unchanged
2. teams, tank select, team change, ready and item lock are room features: a test asserts each of the five is a room operation with an observable effect, and that a team change moves the player and that ready is per-player and settable independently
3. the item lock is a match-setup toggle and not a weather event: a test asserts that toggling item lock changes a room flag and that the room's active weather effect is unchanged by it, and that no weather module is consulted
4. the turn window is 400 ticks = 20 s at 20 Hz: a test asserts the exported tick budget is exactly 400, that the window's duration is exactly 20 seconds at the 20 Hz tick rate, and that a time warning fires exactly on tick 400 and not on tick 399
5. the turn counter comes from the server, not the client: a test asserts that a client-supplied turn counter in an inbound message is ignored — the room's counter advances only from the server's own state, and the client's value does not change it
6. the client raises a notice 10 turns before the limit: a test asserts the room exposes a "turns remaining" notice exactly when the remaining turns reach the limit minus 10, and not at limit minus 9
7. the turn order is re-sorted by delay every tick, and equal delays keep the existing order: a test asserts that after one player's delay changes mid-turn the order array is permuted at the next tick, that the delay values themselves are untouched by the sort, and that two players with equal delays keep their existing relative order

## Verify

```bash
./scripts/gate.sh
node --test tests/turn.test.mjs
```

## Notes

**spec.md §1** is the bead: up to 8 players; teams chosen in the room; tank select, team change, item lock and ready are room features; **item lock is a match setup toggle, not a weather event**; the turn order re-sorted by accumulated delay ascending every tick; the sort swaps order entries and never delays; equal delays do not swap; the sort adds the local player's pending-shot delay before sorting and removes it after as a preview, applying only when the room object exists and two guarded flags are set; the turn window is 400 ticks = 20 s at 20 Hz; a time warning fires at 400; the turn counter comes from the packet, not the client; the client raises a notice 10 turns before the limit.

**unknowns.md U8** is CLOSED and this bead implements its client-visible half: the sort's tie behaviour and the pending-shot preview. The preview is the part that is easy to miss — the sort temporarily adds the local player's pending-shot delay so the player can see where the shot would place them, then removes it. It applies only when the room object exists and two guarded flags are set; a test asserting the preview appears only under those conditions is the difference between a faithful reconstruction and a convenient one.

**unknowns.md U6** (the turn countdown and the timeout-pass cost) is **partially closed**: the window (400 ticks = 20 s) and the warning (at 400) are closed and implemented here. **What happens when it expires is still open** — does the turn pass, at what cost, is the delayed player penalised. So this bead implements the window and the warning, and must **not** invent a timeout penalty. The expiry path should be explicit and labelled, and the scorecard/PR body should say the timeout cost is still U6.

**unknowns.md U3** and **U5** (the `itemTerm` arithmetic and the quantity modulation) remain open, so the delay term the turn loop carries is the table's item delay value, and the quantity folding stays out.

**The turn counter is a server fact because the client is untrusted.** spec.md §1 says the counter comes from the packet, not the client. Criterion 5 asserts it as a *negative*: a client value is ignored. A room that accepted the client's counter would let a player skip their own turn by sending a big number.

**Assumption, written down.** `shared/turn.js` holds the pure loop — the tick budget, the warning tick, the notice threshold and the per-tick re-sort — so it is testable without a server. `server/room.js` owns the room's mutable state and calls into it; `server/server.js` owns the transport and the message handling, and is the only place a client's turn counter is answered. The preview flags live in the room object, per spec.md §1's "only when the room object exists and two guarded flags are set".

## Standing rules — never deviate

- NEVER push to main. Branch (`feat/<bead-id>-<slug>`), commit, PR, stop. Never merge.
- Git identity: `set -a; . ~/.hermes/git-identity.env; set +a` before committing.
- The authoritative gate is `./scripts/gate.sh`. Hosted CI never goes green on this account — a red hosted run is NOT a regression.
- Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason. A ticked scorecard is a claim.
- A visual acceptance criterion is written as MANUAL — this box has no GPU. Never claim a render you never saw.
- One bead per iteration. If a bead needs more than one sitting, stop and split it in the PR body rather than half-implementing it.
- Never ask the user a question in chat. Write the assumption into the PR body instead.
- The law: no original assets, no original code, no original names in the game. See `docs/thors-hammer-1to1/legal-stance.md`.
- The full rules: `queue/STANDING-RULES.md`.

## When you are done

1. `./scripts/gate.sh` is green.
2. Commit with `feat: <bead id> - <title>` on a branch named `feat/<bead id>-<slug>`.
3. Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason.
4. Open the PR (app token, REST — the commands are in the standing rules) and report the URL.
5. Append what you learned to `progress.txt` under the `## Codebase Patterns` heading if you found a reusable pattern.
