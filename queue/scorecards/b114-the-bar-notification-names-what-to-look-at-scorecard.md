# B114 scorecard — the bar notification names what to look at

**Bead:** `queue/b114-the-bar-notification-names-what-to-look-at.md`
bead: B114
**Lane:** infra · **Depends on:** B113

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the bead range in the notification is derived from the watcher's own `BEADS` list, and a test proves it by adding a bead to the fixture's list and reading the range back |  |  |
| 2 | the notification names the new design work and what to look at for each: the six level scenes, the ground tilt, the Warden |  |  |
| 3 | the names come from the two reports' own rows, so the notification cannot claim a measurement the reports do not carry |  |  |
| 4 | the notification still points at the live game: the URL and the deployed build |  |  |
| 5 | the notification names the shooting controls: the charge (hold, and the release fires), the three shooting modes, and the original's keys — taken from the reports' own rows |  |  |
| 6 | `tests/b78-bar-watch.test.mjs` pins the new lines (B78.6 extended) |  |  |
| 7 | the watcher's deployed copy is synced and the gate's watchdog-drift stage is green |  |  |
| 8 | the gate is green |  |  |

**Findings (2026-12-30):** the notification's bead range is **hard-coded**
as `(B68–B88)` while the watcher's list now runs to B112 — it has been
wrong since the new beads were filed, and it is the line that says which
beads were closed. The notification also names the two matrices and the
verbs but nothing about the new design work, so the one message that says
*"it is ready"* does not say what Kyle is about to look at.

**Decisions taken:** the range is **derived** from the list rather than
typed, and the fixture proves it, so it cannot be re-hard-coded silently.
The design names are checked against the two reports' own rows, so the
notification cannot claim a measurement the reports do not carry. The
deployed copy is what cron runs, so `scripts/sync-watchdog.sh` is part of
the bead — editing the repo copy alone leaves the old text live.
