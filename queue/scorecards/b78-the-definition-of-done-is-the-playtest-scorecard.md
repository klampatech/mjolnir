# B78 scorecard — the definition of done is the playtest

**Bead:** `queue/b78-the-definition-of-done-is-the-playtest.md`
bead: B78
**Lane:** infra · **Depends on:** B50, B68, B70, B71, B72, B73, B74, B75, B76, B77

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the bar is met only when the SIMULATION conformance matrix (`docs/playtest/conformance-matrix.md`) reports **zero VIOLATION cells** |  |  |
| 2 | the bar is met only when the BROWSER playtest matrix (`docs/playtest/playtest-matrix.md`) reports **zero FALSE propositions** |  |  |
| 3 | the bar is met only when every gameplay verb exists and works end to end: aim, power, fire, all three shot types, movement, item use, the turn timeout, the team choice and the weather |  |  |
| 4 | the notification carries the **deployed build's SHA** and the URL, and the SHA is PROVEN current by the drift alarm's own check — a stale host must not be able to trigger the notification |  |  |
| 5 | the notification is delivered exactly once, on the transition (the bar watcher already fires on the transition; it must keep doing so) |  |  |
| 6 | the notification says plainly what was played and by what, so the claim can be checked |  |  |
| 7 | the bar watcher refuses to fire if the playtest reports are missing, stale or not regenerated against the deployed sha |  |  |
| 8 | the gate is green |  |  |

**PR:** —
**Merge sha:** —
**Verdict:** —
