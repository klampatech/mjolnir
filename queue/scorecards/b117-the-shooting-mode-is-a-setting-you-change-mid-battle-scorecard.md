# B117 scorecard — the shooting mode is a setting, and you change it mid-battle

**Bead:** `queue/b117-the-shooting-mode-is-a-setting-you-change-mid-battle.md`
bead: B117
**Lane:** art · **Depends on:** B115, B116

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | Esc — or the button at the top left of the battle screen — opens the option menu mid-battle, with the shooting mode, the mouse's aim speed, the two volumes, the background toggle and a gated quit |  |  |
| 2 | the shooting mode persists across battles and a restart, and applies to the next shot immediately |  |  |
| 3 | Slice (the default): hold the shot key, the power charges, the release fires |  |  |
| 4 | Sniper: the grey slider mark is dragged and the shot centres on it, and the power still charges while the shot key is held |  |  |
| 5 | Dragshot: press and drag right, the power follows the drag, the release fires, a full drag fires by itself at full power |  |  |
| 6 | the mouse's aim speed is a setting that changes how fast the angle follows the pointer, and it takes effect at once |  |  |
| 7 | the selected mode is visible during the battle |  |  |
| 8 | the three modes are mutually exclusive and a charge in progress is ended when the mode changes |  |  |
| 9 | the server is unaffected: it still receives an angle and a power |  |  |
| 10 | the gate is green |  |  |

**Findings (2026-12-30):** the original kept the shooting mode in the client's settings — `ShootingMode`, one byte, in `HKEY_CURRENT_USER\Software\Softnyx\GunBound` — with `MouseSpeed` beside it, and the player changed it from the BATTLE's option menu (ESC). We have neither the setting nor the menu. The original's three modes are Slice, Sniper and Dragshot, in the era guides' own words.

**Decisions taken:** Sniper is implemented as DOCUMENTED, not as buggy: two era guides call the original's Sniper defective (it "rarely center[s] EXACTLY at the mark" and "often modify[ies] the power"), and we implement the intent. The original's drag wobble — the bar "shake[s] and warble[s]" if you hold too long — is a 2003 gauge defect and is NOT reproduced. Both decisions are labelled in the reference doc.
