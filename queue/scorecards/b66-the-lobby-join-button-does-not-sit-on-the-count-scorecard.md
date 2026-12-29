# B66 scorecard — the lobby's Join button does not sit on the count

**Bead:** `queue/b66-the-lobby-join-button-does-not-sit-on-the-count.md`
bead: B66
**Lane:** art · **Depends on:** B55
**Filed by:** Evo, after looking at the live frame the B55 probe captures.

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the room card shows its name, its mode line and its count (`3/4 Waiting`, `8/8 Playing`), all fully readable with no text under a control |  |  |
| 2 | if the card keeps a Join control, the count and the control occupy different places and neither is clipped or overlapped |  |  |
| 3 | a playing room's card is dimmed and locked (B55's criterion 5) and its state is still readable through the dim |  |  |
| 4 | a screenshot of the live lobby shows every card's count clear of every control |  |  |
| 5 | the gate is green |  |  |

**Gate:** `./scripts/gate.sh` — not run yet
**PR:** —
**Merge sha:** —
**Verdict:** —
