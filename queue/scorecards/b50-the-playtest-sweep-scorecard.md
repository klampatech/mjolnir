# B50 scorecard — the-playtest-sweep

**Bead:** `queue/b50-the-playtest-sweep.md`
**Lane:** infra

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the matrix exists at docs/playtest/matrix.md, one row per scenario, with the result and the evidence | | |
| 2 | every row is green and each names the tool that proved it | | |
| 3 | the sweep is a script that runs the whole matrix headlessly and exits non-zero on any red row | | |
| 4 | the three engines pass: Chromium, WebKit and Firefox | | |
| 5 | the pixels were looked at: the four screenshots are committed as evidence and each was examined | | |
| 6 | the multiplayer rows are green and not waived | | |
| 7 | the gate is green | | |

**The gap being closed:** nothing goes to Kyle until a written matrix of every scenario is green in three real browsers, with the screenshots examined.
