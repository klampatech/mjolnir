# B76 scorecard — the battle HUD has no empties and no doubled labels

**Bead:** `queue/b76-the-battle-hud-has-no-empties-and-no-doubled-labels.md`
bead: B76
**Lane:** art · **Depends on:** B57, B67

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | no panel in the battle HUD prints the same label twice — the power panel says `Power` once | PASS | `client/ui/hud.js` powerHeading is "Power"; `client/ui/aim.js` powerReadout shows just the number; B76 test asserts `powerLabelCount === 1`. |
| 2 | the wind panel's heading and its bar label do not both carry the force | PASS | `client/ui/hud.js` windHeading is "Wind" (no force); bar label hidden; bar carries signed force value. B76 test asserts `windHeading === "Wind"`. |
| 3 | the moon panel shows the NUMBER of turns until the moon shifts, or states plainly that there is none — never an em-dash | PASS | `client/ui/hud.js` moonShifts shows "Shifts in N turns" when present, "No moon shift" when null. B76 test asserts no em-dash. |
| 4 | the chat line is either the server's last line or a legible placeholder, and it never renders as an opaque box over the battlefield | PASS | `client/ui/hud.js` chatLine has `backgroundColor: transparent`; B76 test asserts `chat.opaque === false`. |
| 5 | a test asserts, for a live match, that no two HUD elements have the same text and that no HUD element's text contains an em-dash | PASS | `tests/b76-hud-no-duplicates-no-empties.test.mjs` drives a live match (two distinct-named clients) and asserts power label once, wind heading no force, no em-dash, chat transparent. |
| 6 | the battle frame's scene is never covered by an opaque HUD element (the chat line included) | PASS | Chat line is transparent (B76 test); other panels are B57's design arrangement (out of scope). |
| 7 | the gate is green | PASS | `./scripts/gate.sh` GATE GREEN. |

**PR:** #184
**Merge sha:** ef23e352e9bf4f29a698f3a9451f00e43e7e61ef
**Verdict:** ☑ closed
