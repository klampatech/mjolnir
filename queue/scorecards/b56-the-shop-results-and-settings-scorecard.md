# B56 scorecard — the shop, the results and the settings

**Bead:** `queue/b56-the-shop-results-and-settings.md`
bead: B56
**Lane:** art · **Tier:** 2 · **Depends on:** B54, B40, B47

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the shop is the design's: the preview panel on the left, the category tabs, and six item cards in a 3x2 grid at 270x220 — a screenshot and a test assert the grid, each card's name, price and stat, and the primary `Buy` |  |  |
| 2 | the preview updates when an item is tried on, and the buy flow confirms first — a test asserts both |  |  |
| 3 | the shop's data is the server's: the catalogue, the prices, the gold and the pearls are the server's payload, and the client computes no price and no balance |  |  |
| 4 | the results screen is the design's: the centred 800x580 panel, the sun headline, the Player and Damage, GP, gold table and a row per player — and it reads the server's result payload, never a local guess (B40's criterion 4 still holds) |  |  |
| 5 | `Play again` returns to the ready room and `Return to lobby` returns to the lobby — a test asserts both transitions in the flow |  |  |
| 6 | the settings screen is the design's: three panels, three sound sliders, four display checkboxes and five key bindings, with `Back` and the commit `Save changes` — a screenshot and a test assert the three panels' positions and each control's label |  |  |
| 7 | the settings still work: the language switch swaps the strings, the settings persist across a reload, and the sound mute and volume still write through the store (B40's criterion 6 still passes) |  |  |
| 8 | Reduce motion stops the loops: with the toggle on, no ambient loop runs, through the mechanism B54 built |  |  |
| 9 | no sample copy ships: no `Straw captain hat`, `Shell helmet`, `Red sash`, `Leaf cape`, `Spyglass` or `Parrot pet` appears — the shop's real catalogue comes from the server |  |  |
| 10 | the layout holds at 1280x720 and 1920x1080 and no screen scrolls horizontally |  |  |
| 11 | the gate is green |  |  |

**Gate:** `./scripts/gate.sh` — not run yet
**PR:** —
**Merge sha:** —
**Verdict:** —
