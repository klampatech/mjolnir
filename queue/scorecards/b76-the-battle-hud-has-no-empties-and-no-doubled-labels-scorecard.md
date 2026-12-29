# B76 scorecard — the battle HUD has no empties and no doubled labels

**Bead:** `queue/b76-the-battle-hud-has-no-empties-and-no-doubled-labels.md`
bead: B76
**Lane:** art · **Depends on:** B57, B67

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | no panel in the battle HUD prints the same label twice — the power panel says `Power` once |  |  |
| 2 | the wind panel's heading and its bar label do not both carry the force |  |  |
| 3 | the moon panel shows the NUMBER of turns until the moon shifts, or states plainly that there is none — never an em-dash |  |  |
| 4 | the chat line is either the server's last line or a legible placeholder, and it never renders as an opaque box over the battlefield |  |  |
| 5 | a test asserts, for a live match, that no two HUD elements have the same text and that no HUD element's text contains an em-dash |  |  |
| 6 | the battle frame's scene is never covered by an opaque HUD element (the chat line included) |  |  |
| 7 | the gate is green |  |  |

**PR:** —
**Merge sha:** —
**Verdict:** —
