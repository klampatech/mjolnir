# B114 — the bar notification names what to look at

**Lane:** infra · **Tier:** 2 · **Depends on:** B113
**Scorecard:** `queue/scorecards/b114-the-bar-notification-names-what-to-look-at-scorecard.md`
**Filed by:** Evo, 2026-12-30, from Kyle in Discord `#mjolnir`: *"I want to
see it all in action when it's ready."*

## The gap

The bar watcher prints the report Kyle reads when the bar is met. Today it
says what was played and by what — the two matrices' numbers, the verbs, the
drift alarm's proof — and then:

> every gameplay bead is closed (B68–B88)

**That range is hard-coded and it stopped being true when the list grew to
B112.** A notification that names the wrong beads is a notification that
cannot be trusted about anything else in it.

And it says nothing about the new design work — the six level scenes, the
ground tilt, the Warden — so the one message that says *"it is ready"* does
not tell Kyle what he is about to look at.

## What must be true

1. **The bead range is DERIVED from the watcher's own list**, never typed:
   the first and the last bead of `BEADS`, so it cannot go stale when a
   bead is filed. A test proves it — the fixture adds a bead to the list and
   reads the range back — so the range cannot be re-hard-coded silently.

2. **The notification names the new design work**, and what to look at for
   each: the six level scenes (sunset dock, moonlit jungle, glacier, lava
   cavern, toxic swamp, neon dusk), the ground tilt (a mobile stands
   tilted on the slope it stands on, and its shot leaves at the tilted
   angle), and the Warden (the satellite strikes a hit, digs a hole, and its
   beam lands on the shooter's own team).

3. **The names come from the REPORTS, not from the watcher.** The
   notification's lines are checked against the two matrices' own rows, so
   it cannot claim a measurement the reports do not carry.

4. **The notification still points at the live game** — the URL and the
   deployed build — because *"see it in action"* means the deployed build,
   not a report.

5. **The notification names the SHOOTING CONTROLS** too, so the player
   knows what to try the moment it fires: the charge (hold, and the release
   fires), the three shooting modes, and the original's keys. The names
   come from the reports' own rows, like the rest.

6. **`tests/b78-bar-watch.test.mjs` pins the new lines** (B78.6's
   assertions extended), so the notification cannot quietly lose them.

7. **The watcher's deployed copy is synced** — `scripts/sync-watchdog.sh` —
   and the gate's watchdog-drift stage is green. The deployed copy is what
   cron runs.

8. **The gate is green.**

## Out of scope

- the measurements themselves — B113 owns those;
- the bar's inputs (the two matrices, the bead list) — those are the bar's
  definition, not its announcement.

## Note

The notification is the only thing Kyle reads at the moment the bar is met.
It is the last chance to say *"here is what to look at"* — and it is the
one place where a stale detail (B68–B88) is most expensive, because a
notification that lies about the beads it closed is a notification nobody
reads twice.
