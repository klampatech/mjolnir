# B52 scorecard — the-exit-closes-the-tab

**Bead:** `queue/b52-the-exit-closes-the-tab.md`
bead: B52
**Lane:** client · **Filed by:** B50 (the playtest sweep)

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | clicking Exit closes the tab cleanly (window.close / documented hosted exit) with zero console errors | | |
| 2 | the exit control stays keyboard-reachable (B40's menu invariant) | | |
| 3 | the gate is green | | |

**The gap being closed:** the title `exit` menu item emits `onExit` with no registered handler (`client/boot.js`), so Exit does nothing (B50 #6).