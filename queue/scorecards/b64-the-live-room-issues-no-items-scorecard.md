# B64 scorecard — the-live-room-issues-no-items

**Bead:** `queue/b64-the-live-room-issues-no-items.md`
bead: B64
**Lane:** logic · **Filed by:** B50 (the playtest sweep)

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | a live player has an item in the server state and the HUD renders it | PASS | `server/server.js` issues each live player a single-use starter item at `startMatch` (and on mid-match rejoin) and `stateMessage()` transmits each player's authoritative `item` + `items` (public `id`/`ourName`/`delay`/`iconId`/`recordIndex`/`effectKind` summaries — no `originalName`) in every `turn:state`. `tests/b64-live-items.test.mjs` B64.1 proves the server state carries `Empower` (delay 150) for each player, the client shell receives it verbatim, and the rendered HUD shows a non-empty item bar, one filled slot (`Empower`, `Delay: 150`) and a selectable item button. B64.3 proves it in real headless Chromium on BOTH clients: each mounted HUD shows `itemBar[data-empty=false]`, `itemBar[data-item-id=empower]`, one filled item slot and the `Empower` item button, matching the server's active-player inventory. |
| 2 | the player can select/use the item on a shot and its effect (delay/power) is applied by the server | PASS | `client/ui/hud.js` item buttons call `onItemSelect`, `client/boot.js` carries the selection as `turn:shot.itemId` through `client/ui/aim.js` (`createShotIntent`), and `server/server.js` `shotIsLegal` validates ownership (a forged/unowned or consumed itemId is refused with no mutation) while `resolveShot` applies `shared/items.js`'s `applyItem`: Empower's `powerBonusFraction` (0.33) scales the native P (`nativePower(60,45) = 210` → 279, confirmed by the server shot landing) and its table delay term (150) joins `shotDelayCost` in the saturating `applyShotDelay` deduction (480 → 80 for Sweep S1), then the item is consumed from the inventory. Proven by `tests/b64-live-items.test.mjs` B64.2 (node: forged refusal, boosted trajectory vs unboosted, delay 480→80, inventory emptied, reuse refused) and B64.3 (real Chromium: pointer aim + mounted item-button click + Fire sends `itemId: "empower"`, server lands on the boosted trajectory, delay 80, item consumed; both clients render the post-shot state). |
| 3 | the gate is green | PASS | `./scripts/gate.sh` green at the branch head — 442/442 unit tests (including the three new B64 tests), table invariants 36/36, spec layout, watchdog drift, law, syntax. |

**The gap being closed:** `turn:state` carried no `items`, no player owned an item, the HUD item bar was empty and there was no live path to use an item on a shot (B50 matrix row 16).

## Decisions taken

- **Every live player is issued one `Empower` starter item.** Empower is the single-use item whose declared `shared/items.js` effect touches both delay (table `delay` 150) and power (`powerBonusFraction` 0.33), so the live path exercises both effect categories without inventing an item rule. Issuance is server-owned and deterministic per match; a forged item id or a consumed item is refused by `shotIsLegal` exactly like a forged shot.
- **The item delay term follows B44's cell-deduction arithmetic.** `room.applyShotDelay(playerId, typeId, shot, itemTerm = 0)` deducts `shotDelayCost + itemTerm` with saturating subtraction, keeping the cell a valid non-negative integer below 2^32. Unowned-item validation lives in `shotIsLegal`; all purchases/shop/economy (B22) stay out of scope.
- **The client never invents inventory or effect.** `client/boot.js` reads `active.item` / `active.items` and the item selection as one-shot `itemId` input; `client/ui/aim.js` now passes `itemId` into `createShotIntent`, and `client/ui/hud.js` renders the server's summaries verbatim (our names only) with clickable/keyboard item buttons. The selection is cleared on Fire and dropped if the server no longer reports the active player owning it, so it cannot leak to the next turn.
- **B43/B45 live HUD count assertions were updated** from "no live items → 0 slots / 3 empty" to compare the mounted HUD's item slots to the active player's server-owned `items` (no assertion weakened; they now check the live value).
- **B50's matrix row 16 is infra-owned evidence and was not edited here.** The probe's pre-B64 marker `[data-role="item"]` now exists on the item bar; the infra sweep rerun can exercise the live item path and refresh the matrix.

**PR:** ☑ merged — https://github.com/klampatech/mjolnir/pull/159
**Merge sha:** `44f6d94ee7a443d5a9edcf09bc5c1dd54b091a86`
**Verdict:** ☑ all criteria PASS; B64 closed.
