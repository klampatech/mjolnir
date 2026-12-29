# B48 scorecard — the playtest harness and the live host

**Bead:** `queue/b48-the-playtest-harness-and-the-live-host.md`
**Lane:** infra

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | scripts/playtest.sh runs the whole path in a real browser, prints a verdict, and exits non-zero when a step fails | | |
| 2 | the harness asserts the shot was the server's: the turn advances and the client computed nothing durable | | |
| 3 | the host is supervised: kill it and it is back inside a minute | | |
| 4 | the host serves the current main: the health watch compares the running build's SHA with origin/main | | |
| 5 | the static routes answer 200 and the private paths answer 404 | | |
| 6 | the health watch is silent when everything is fine (empty stdout) | | |
| 7 | the render budget is measured: median and p95 frame time over 120 frames of a live battle | | |
| 8 | the gate is green | | |

**The gap being closed:** playing the build costs a human the URL, a
hard-refresh, and a guess about whether the running host is the merged
one. The host is not supervised, and nothing watches it.
