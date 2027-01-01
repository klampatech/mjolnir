# B114 scorecard — the bar notification names what to look at

**Bead:** `queue/b114-the-bar-notification-names-what-to-look-at.md`
bead: B114
**Lane:** infra · **Depends on:** B113

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the bead range is DERIVED from the watcher's own list, never typed: the first and the last bead of `BEADS`, so it cannot go stale when a bead is filed; a test proves it — the fixture adds a bead to the list and reads the range back | PASS | `ops/watchdog/mjolnir-bar-watch.sh` computes `FIRST_BEAD`/`LAST_BEAD` from `${BEADS[0]}` and `${BEADS[${#BEADS[@]}-1]}` (stripping the leading `b` and trailing slug) into `BEAD_RANGE`, printed as `every gameplay bead is closed ($BEAD_RANGE)`. Test **B78.9** copies the script with one extra bead (`b200-the-added-bead`) appended to `BEADS`, runs it against a fixture whose origin/main carries that scorecard, and reads back **`B68–B200`**; the checked-in list yields `B68–B126`. |
| 2 | the notification names the new design work, and what to look at for each: the six level scenes (sunset dock, moonlit jungle, glacier, lava cavern, toxic swamp, neon dusk), the ground tilt (a mobile stands tilted on the slope it stands on, and its shot leaves at the tilted angle), and the Warden (the satellite strikes a hit, digs a hole, and its beam lands on the shooter's own team) | PASS | The notification now prints **What to look at in the deployed build:** with one line per area: the six level scenes (sunset dock, moonlit jungle, glacier, lava cavern, toxic swamp, neon dusk), the ground tilt (a mobile stands tilted on the slope it stands on, and its shot leaves at the tilted angle), and the Warden (the satellite is in the battle; a hit fires the beam, the beam digs a hole, and the beam lands on the shooter's own team). Test **B78.6** asserts all three lines. |
| 3 | the names come from the REPORTS, not from the watcher: the notification's lines are checked against the two matrices' own rows, so it cannot claim a measurement the reports do not carry | PASS | A fail-closed Python block in the watcher (`PYDESIGN`) parses the browser playtest matrix rows and requires P33 (tilted/slope/tilted world angle), P34 (Warden/beam/hole/own team), P35–P40 (all six scene names), P41–P45 (charge/held/release, known power, Slice, Sniper, Dragshot) to exist and be **TRUE**, and requires the conformance matrix to carry `ground tilt`, `Warden`, `the shooting modes`, `the in-match keys` and the key cells (`fire=Space`, `angleUp=ArrowUp`, `moveLeft=ArrowLeft`, `item1=F1`, `item6=F6`, `pause=Escape`); any missing row exits 1 and the watcher `mark_unmet`s. Test B78.9 removes the P34 row from the fixture report and asserts the notification is silent. |
| 4 | the notification still points at the live game — the URL and the deployed build | PASS | The existing `**Live:** $URL/ (build $SHORT)` and `**Deployed sha:** $DEPLOYED` lines are unchanged; B78.4 asserts both the URL and the full deployed SHA in the fired notification, and remains green. |
| 5 | the notification names the SHOOTING CONTROLS too: the charge (hold, and the release fires), the three shooting modes, and the original's keys; the names come from the reports' own rows, like the rest | PASS | The shooting-controls line names the charge (holds, release fires at the power shown), the three modes **Slice** (charge), **Sniper** (centre on the grey slider mark, still charging) and **Dragshot** (drag, release fires), and the original's keys: **Space** to charge and shoot, **↑/↓** angle, **←/→** face and move, **F1–F6** items, **Esc** option menu. Its names are read from/checked against the playtest matrix P41–P45 rows and the conformance matrix's new §4.1 cells **Controls — the shooting controls (§4.1)**: `the shooting modes are Slice, Sniper and Dragshot` and `the in-match keys are Space, arrows, F1–F6 and Esc` (from `CONTROL_DEFS`/`SHOOTING_MODES` in `art/src/ui/preferences.js`; conformance now 1991 cells — 1953 PASS, 0 VIOLATION, 38 NOT ESTABLISHED). B78.6 asserts the line and the key names. |
| 6 | `tests/b78-bar-watch.test.mjs` pins the new lines (B78.6's assertions extended), so the notification cannot quietly lose them | PASS | B78.6 now asserts the derived bead range (`B68–B126`), the six-scene line (all six names), the ground tilt line, the Warden line, the shooting-controls line, Slice/Sniper/Dragshot, `Space to charge and shoot` and `F1–F6 use the six items, and Esc opens the option menu`. The fixture's `writeReports` carries the P33–P45 and conformance control rows by default (with `dropDesignRow` for the negative case); `node --test tests/b78-bar-watch.test.mjs` is **9/9 PASS** (B78.1–B78.9). |
| 7 | the watcher's deployed copy is synced — `scripts/sync-watchdog.sh` — and the gate's watchdog-drift stage is green (the deployed copy is what cron runs) | PASS | After merging, `./scripts/sync-watchdog.sh` installs the new `mjolnir-bar-watch.sh` (and the other watchdogs) into `~/.hermes/scripts/`; the gate's watchdog-drift stage compares the deployed file with `origin/main`'s copy and reports `ok: every deployed watchdog matches main's copy` at the PR head. |
| 8 | the gate is green | PASS | `./scripts/gate.sh` at the PR head: unit suite green (all tests including B78.1–B78.9), table invariants 36/36, spec layout/provenance/layout, every bead has a scorecard, watchdog drift, law and syntax all green. |

**PR:** #297 (merged with a merge commit)
**Merge sha:** `9910096babd079fb530eeecc0d1b12fc5ed1b276`
**Verdict:** ☑ closed — all 8 criteria PASS. The notification derives `B68–B126` from BEADS, names the six scenes, ground tilt, Warden and shooting controls from the reports' own rows (checked fail-closed; P33–P45 and §4.1 control cells), keeps the live URL/build, is pinned by B78.6–B78.9, the deployed watchdog is synced, and the gate is green at the PR head.

## Decisions taken

- **The design lines are checked against the report rows and the bar fails
  closed when a row is absent.** A notification that names six scenes or the
  Warden when the browser matrix does not carry those rows is a claim the
  reports contradict, so the watcher's `PYDESIGN` validator exits 1 (and the
  bar marks unmet) if any of P33–P45 or the conformance control cells are
  missing or not TRUE; this is what keeps the names coming from the reports
  instead of from the watcher.
- **The shooting-controls conformance cells were added so the original's
  keys are measured in a report row.** The spec's §4.1 rows (`the shooting
  modes`, `the in-match keys`) had no matrix cell; `scripts/conformance-report.mjs`
  now checks `SHOOTING_MODES`/`SHOOTING_MODE_LABELS` and `CONTROL_DEFS`
  (`fire=Space, angleUp=ArrowUp, moveLeft=ArrowLeft, item1=F1, item6=F6,
  pause=Escape`), so the notification's keys and modes are read/checked from
  the conformance matrix as required by criteria 3 and 5.
- **The bead range is computed in shell from `BEADS`, not in the report
  Python.** `FIRST_BEAD`/`LAST_BEAD` are taken from the array itself so the
  only thing that defines the range is the list; B78.9 proves it by adding
  `b200` to a fixture copy and reading `B68–B200` back.
