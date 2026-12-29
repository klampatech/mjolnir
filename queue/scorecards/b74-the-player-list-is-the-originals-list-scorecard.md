# B74 scorecard — the player list is the original's list

**Bead:** `queue/b74-the-player-list-is-the-originals-list.md`
bead: B74
**Lane:** art · **Depends on:** B45, B57

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | your own delay is shown as an ABSOLUTE number and every other player's as a SIGNED RELATIVE value, exactly as the spec's row states | PASS | `tests/b74-player-list.test.mjs` B74.1 renders the two-player roster: the local row's `[data-role="delay-number"]` reads `520` unsigned (`data-delay-state="self"`) and the other row reads the signed relative `-40` (other 480 − own 520); flipping the delays reads `+40` (`"behind"`) and equal delays read `0` (`"even"`); the row text carries the number beside the cells with no `Delay` label (`HP 1000 · 520`). B74.6 measures the live frame: exactly one row is `self` with an unsigned absolute number, the other is the signed relative. |
| 2 | the relative value is signed and coloured so that 'you are ahead' and 'you are behind' read at a glance | PASS | B74.2 asserts the number's colour: a NEGATIVE relative (the other acts earlier — ahead) is the cool signal `#7ee7ff`, a POSITIVE one (later — behind) is the warm ember `#ee7a2a`, zero is the neutral paper; the own row is always neutral. B74.6 asserts the same mapping on the live mount (`ahead` cool / `behind` warm / `even` neutral, via `getComputedStyle`). |
| 3 | each player is a ROW, not a run-on string: portrait, name, team plate, HP bar and the delay cells | PASS | B74.3 asserts each `[data-role="roster-player"]` carries the portrait (`roster-portrait` svg with body-shape paths only — the accent shapes stay out), the `name-plate` with its `team-plate` (`Cinder`/`Tide`), the `roster-bar` + `roster-fill`, five `row-delay-cell`s and the `delay-number`; the roster is a flex column with a 2px gap. B74.6 asserts the same structure on the live frame and the eight-player mount. |
| 4 | the row for the player whose turn it is is marked as acting | PASS | B74.4: the active row carries `data-active="true"` + `data-now="true"` and a `[data-role="now-tag"]` reading `now`; the idle row has neither. B74.6 asserts the live acting row shows the `now` tag. |
| 5 | the delay is shown in the original's delay-cell form, with the number alongside it | PASS | B74.3: five `row-delay-cell`s (filled per the server delay) sit beside the `delay-number` on every row; B74.6 asserts five cells + the number on the live frame and the mount. |
| 6 | the roster is legible at 1280x720 with two players and with eight | PASS | B74.6 runs the real booted client with two live players in headless Chromium (`tests/browser/b74_probe.py`, fail-closed): both rows sit inside the 250×166 turn-order panel, fonts ≥ 10px, no two rows overlap, no horizontal overflow, and `docs/playtest/battle.png` was regenerated and examined with the Read tool — the turn order reads as the `Turn order` label plus two compact rows (portrait, name, team plate, HP bar, cells, number; the active self row `520 now`, the other `0`). The eight-player case is measured on the real HUD module mounted with an eight-player state: all eight rows render with the full structure, none overlaps, and the 120px stack (10px label + 8×12px rows + 7×2px gaps) fits the panel's 147px padded content box. |
| 7 | a test asserts the rendered text of the roster for a two-player match — your own delay absolute, the other player's relative | PASS | B74.1 asserts the rendered row text for a two-player match: own `520` unsigned absolute, other `-40` signed relative (and `+40` / `0` in the flipped/equal cases); B74.6 asserts the live two-player text (self unsigned, other signed). |
| 8 | the gate is green | PASS | `./scripts/gate.sh` — GATE GREEN at PR head `9534b1b` (the local-ci marker names that sha): 483/483 unit tests (incl. B74.1–B74.6 and the real-browser B74 probe), tables 36/36, 96 spec rows with Prov/Verdict, 56 layout paths, watchdog drift, law, syntax. |

**PR:** #181
**Merge sha:** `caed80b259628fa20b9ce199fc3d7bc5c6659526`
**Verdict:** PASS — all 8 criteria met.

## Decisions taken

- **The ahead/behind direction is negative = ahead.** The reference's §4.3 row reads the relative value as "how much earlier or later than me is this person" (`%5d` own vs `%+5d` others), and the turn order sorts by delay ascending — so a NEGATIVE relative (the other acts earlier) is AHEAD (cool signal `#7ee7ff`) and a POSITIVE one (later) is BEHIND (warm ember `#ee7a2a`); zero is EVEN. The draft mapping had the sign inverted; it is corrected here.
- **The roster is compacted so eight rows fit the panel's padded content box.** The turn-order panel is a 250×166 border-box with 11px/8px vertical padding (147px content); the draft's label (16px/23px line) + eight 16px rows + 7×2px gaps = 165px overflowed by 12px. The label is now 10px/line-1, the portrait 10×10 and the row vertical padding 0 — the stack is 120px inside 147px, measured on the real browser mount (B74.6).
- **`docs/playtest/conformance.json` is not part of this bead.** Its sha stamp is a playtest-lane artefact (regenerated by `scripts/conformance-report.mjs`); the working-tree stamp change is not committed here — the file stays at its committed state.
- **The eight-player legibility is proven by geometry, not by a screenshot.** The live harness runs two clients; the eight-row case is measured on the real HUD module mounted with an eight-player state (rows inside the panel, no overlaps, stack fits). The screenshot (`battle.png`) shows the two-player live frame.