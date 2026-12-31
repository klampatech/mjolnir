# B115 scorecard — the power charges while you hold, and the release fires

**Bead:** `queue/b115-the-power-charges-while-you-hold.md`
bead: B115
**Lane:** art · **Depends on:** B77, B82

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the power charges while the shot key is held, at the rate in spec.md §4.1, and the bar shows the original's marks at 25 %, 50 % and 75 % |  |  |
| 2 | the release fires at the power the bar displayed at that moment — the intent's power is the screen's power |  |  |
| 3 | the charge is smooth at 60fps, the turn clock keeps running, and the bar never exceeds the mobile's maximum |  |  |
| 4 | the bar carries a slit at the last shot's power |  |  |
| 5 | the charge rate lives in one named constant (CHARGE_RATE) and spec.md §4.1 says it is ours |  |  |
| 6 | the server clamps the charged power to the mobile's legal range and a client sending an over-maximum power gets the clamped value |  |  |
| 7 | no click-a-spot-on-the-power-track gesture is left; the browser probes charge to a power instead |  |  |
| 8 | every existing pointer path still works and the existing mouse playtest stays green |  |  |
| 9 | the gate is green |  |  |

**Findings (2026-12-30):** our shooting model is a number you pick by clicking — `client/ui/aim.js`'s `pointerToPower` — and a Fire button sends it. The original's shot was CHARGED: hold the key, the bar fills, the release fires, and the charge cost real time against the turn clock. Kyle: "still a bit wonky and unintuitive". The original's charge rate is unrecovered (the era's guides say the charge "takes time" and give no number), so the rate is OURS: 50 %/s, a full charge in two seconds.

**Decisions taken:** the charge rate is ours and labelled; the bar's 25/50/75 marks and the last-power slit are the original's (period-documented); there is no click-to-set gesture, because the original had none.
