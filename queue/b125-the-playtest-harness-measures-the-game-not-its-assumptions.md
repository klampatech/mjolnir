# B125 — the playtest harness measures the game, not its assumptions

**Lane:** infra · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b125-the-playtest-harness-measures-the-game-not-its-assumptions-scorecard.md`
**Filed by:** Evo, 2026-12-31, from Kyle in Discord `#mjolnir`: *"Probably attack
those 8 first then we can continue on the warden."*

## The gap

The browser playtest matrix (`tests/browser/playtest_matrix.py`) reports
**eight FALSE propositions and three false gameplay verbs**. Every one of
them was re-measured against the code on 2026-12-31 — and **seven of the
eight are the HARNESS measuring the wrong thing, not the game being
wrong.** The game is right; the instrument is wrong. (A **ninth** harness
fault was found while investigating the flake: an unguarded dereference
that crashes the run rather than waiting — see "The eighth harness bug"
below.)

That distinction matters more than it sounds. A false row that names a
real defect sends a lane to "fix" correct behaviour and break the game.
A false row that names a harness bug sends a lane to re-file a bug that
does not exist. **Both cost a day.** And the bar cannot fire with a FALSE
row, so the whole chain (B113 → B114) is stuck behind rows that are
false only because the probe reads the wrong field.

### The seven wrong-verdict harness bugs, each proven against a closed scorecard

| Row | What the harness does | What the game does | The authority |
|---|---|---|---|
| **P03** | expects `delay_after = delay_before − cost − term` | **adds** the shot cost | spec row 134: `Delay = base + seconds × perSecond + shotCost + itemTerm`; B79's scorecard row 1 (*"firing ADDS the shot's cost"*) |
| **P18** | expects `delay_after = delay_before − cost` | **adds** the shot cost | same — and P18's own rows S2/SS **pass** on the accepted flag and fail only on the inverted arithmetic |
| **P06** | reads `[data-role="roster-player"]`'s `data-delay` (the absolute cell) | renders the **signed relative** (`-190`) in `data-delay-state` / `delayText` | B74's scorecard row 1: *"your own delay is shown as an ABSOLUTE number and every other player's as a SIGNED RELATIVE value"*; row 7 asserts own `520` unsigned, other `-40` signed |
| **P11** | gathers panel text with `querySelectorAll('*')` and a `norm()` that **strips digits**, so `Delay` and `Delay: 150` collapse to one key — and it counts `display:none` elements | the wind bar's second `Wind` span is `display:none` (B76 hid it) | B76's own probe (`tests/browser/b76_probe.py`) walks **text nodes** and skips hidden elements; B76's scorecard row 5 is the passing duplicate test |
| **P24** | demands the moon panel print a number of turns | prints *"No moon shift"* | B76's scorecard row 3: *"shows the NUMBER of turns until the moon shifts, **or states plainly that there is none**"* |
| **P25** | demands the chat line show nothing | shows the placeholder *"No chat yet"* | B76's scorecard row 4: *"the chat line is either the server's last line **or a legible placeholder**"* |
| **P29** | reports **FALSE** when no shot landed in a blast radius | the path was never exercised | the harness's own idiom: P32 reports **NOT ESTABLISHED** for the same situation (*"no shot damaged a combatant"*). FAIL is for a broken thing, not an unexercised path |

### The three false verbs

- **`S2`** and **`SS`** are derived from `SHOTS` — the **long match's**
  shots — but the shot-type sweep fires S2 and SS in a **separate phase**
  that never appends to `SHOTS`. The server accepts both (the phase's own
  S2 row proves it). The verbs read the wrong list.
- **`turn timeout passes on its own`** is **hard-coded `False`** at
  `playtest_matrix.py:1301` — while `phase_timeout` measures exactly that
  and the row it writes (**P09**) is **TRUE**: *"after 25 s without firing
  the server sent 2 new messages, the turn stayed at 10"*. The verb
  contradicts the proposition it is derived from.

### The eighth harness bug — an unguarded dereference that CRASHES the run

This one is not a wrong verdict; it is a crash, and it is why the matrix
is **flaky** rather than merely wrong.

Playwright's `page.wait_for_function` **retries** a predicate that
returns `false`, but a predicate that **throws** fails the whole call
immediately. Every one of these predicates dereferences
`window.__mjolnir.shell` (or `.flow`, or `.messages`) **with no null
check**:

```python
"() => window.__mjolnir.shell.getState().players.length === 2"          # start_match
"() => window.__mjolnir.shell.getState().players.every((p) => p.ready)" # start_match
"() => window.__mjolnir.flow.getState().screen === 'battle' && ..."     # start_match
"(n) => window.__mjolnir.shell.getState().shotResults.length > n"       # the shot waits
```

`window.__mjolnir` does not exist until `boot()` has finished. **B112
made boot slower**: it added a *second* `await import(...)` to
`client/boot.js` (`../art/src/ui/motion.js`), so there is now a wider
window in which the page is loaded but the client is not booted. If a wait
lands in that window, the predicate throws `TypeError: Cannot read
properties of undefined (reading 'shell')` and the **whole matrix run
dies** — at whatever phase it happened to be in.

Proven directly (2026-12-31): against a page with no `window.__mjolnir`,
the unguarded predicate raises `Error: Page.wait_for_function: TypeError:
Cannot read properties of undefined (reading 'shell')` **at once**, while
the guarded form (`!!(window.__mjolnir && window.__mjolnir.shell) && ...`)
**times out and retries**, which is the correct behaviour.

**6 of the 11** `wait_for_function` predicates in
`tests/browser/playtest_matrix.py` are unguarded. The same pattern is in
`tests/browser/b117_probe.py` (**12** occurrences), which is why that
probe flakes too — and why it fails on **pristine `origin/main`** as well
as on the branch, at *different* phases on different runs (the failure
point moves: a `power track has no box` assertion, a 8 s
`wait_for_function` timeout, and the turn-advance wait each appear in
turn). A crash that lands in a different phase each time looks like a
flaky test, and it is.

**Every predicate that reads `window.__mjolnir` must null-check it
first**, exactly as `wait_connected()` already does at
`playtest_matrix.py:309`:
`"() => window.__mjolnir && window.__mjolnir.shell && ..."`.

### The two rows B125's own merge left FALSE

B125 landed with the report at **27 TRUE / 3 FALSE / 2 NOT ESTABLISHED**
(`3095cc4`). One of the three is B126's (P10). The other two are the
harness's, and they are criteria 10 and 11 above:

-_star_ **P11** still reports *"4 panels print the same label twice"*, and
  what it names is `('turn-order', 'Player' ×2)`, `('power', 'Empower' ×3)`
  and `('power', 'Delay: 150')` — two players' nameplates, an item's name
  shown in two panels, and a label beside its own value. None of those is
  a label printed twice. The row is measuring the wrong thing, and the
  norm-collapse it was meant to fix is already gone.

-_star_ **P18** still reports `S1: accepted=True … delay 480->740,
  expected 730` while S2 and SS both match exactly. The +10 is the
  turn's own elapsed second, which the spec's row 134 includes and the
  harness's expectation does not.

⇒ **Both are the instrument, not the game.** And until they are fixed the
bar cannot fire, because the bar needs **zero FALSE propositions** — so
they are not cosmetic. They are the last two of the eight, and they are
the ones that survive B125's merge because each looked like a *row* rather
than a *verdict*.

### P10 is NOT a harness bug — it is real

**P10 is a genuine HUD defect and belongs to the art lane as its own
bead (B126).** The harness measured it correctly: the `Spectate` button
overlaps the turn timer. Do not "fix" P10 in the harness.

## What must be true

1. **The harness's delay arithmetic matches the spec.** P03 and P18
   compute the shooter's delay **after** a shot as `before + cost + term`
   (the spec's row 134), and the evidence quotes the observed and the
   expected numbers. The shot-type sweep's per-shot cost is compared
   against the **table's** cost for that shot type.
2. **The roster's relative delay is read from the SIGNED value.** P06
   reads the **rendered** delay (`data-delay-state`, or the row's
   `delayText`) — the local row absolute, every other row signed — and
   its evidence quotes the actual strings, so a regression in the HUD
   would still be caught.
3. **The duplicate-label check matches B76's.** P11 walks **text nodes**
   the way `tests/browser/b76_probe.py` does and **skips elements that
   are not rendered** (`display:none`, zero-size). A heading and a
   readout that differ by a number (`Delay` vs `Delay: 150`) are not
   duplicates.
4. **The moon panel and the chat line are measured as B76 measured
   them.** P24 accepts *"No moon shift"* as the plain statement of "none"
   (B76 row 3); P25 accepts a legible placeholder (B76 row 4). Both
   still FAIL if the panel renders an em-dash, an empty box, or nothing.
5. **An unexercised path is NOT ESTABLISHED, not FALSE.** P29 reports
   NOT ESTABLISHED when no shot landed in a blast radius — exactly as
   P32 does — and the harness's counts stay consistent
   (`propositions = true + false + notEstablished`).
6. **Every required verb is DERIVED from the phase that measured it.**
   `S2` and `SS` come from the shot-type sweep's results, not the long
   match's; `turn timeout passes on its own` comes from `phase_timeout`'s
   P09 result. **No verb is a literal `False` in the source.**
7. **The harness does not weaken itself.** Every fix above must keep
   the row FAILING when the game is actually broken — a harness that
   agrees with the game by construction proves nothing. For each of the
   seven rows, the change is proved by **temporately breaking the game**
   (or by the row's own negative case) and showing the row still reports
   FALSE.
8. **The matrix runs green.** `python3 tests/browser/playtest_matrix.py`
   reports **zero FALSE propositions** and **every required verb true**,
   and the committed `docs/playtest/playtest.json` and
   `docs/playtest/playtest-matrix.md` are that run's output, with the
   report's `sha` equal to the commit that carries it. **P10 is B126's
   row** — the harness may NOT be weakened to make P10 pass. The matrix is
   regenerated on a build that **includes B126's fix**, so the two beads
   land together and the report is code-current with the deployed build.
9. **Every predicate null-checks `window.__mjolnir` before dereferencing
   it, and every read WAITS for its condition instead of reading once.**
   All **11** `wait_for_function` predicates in
   `tests/browser/playtest_matrix.py` — and the ones in
   `tests/browser/b117_probe.py` — must read
   `!!(window.__mjolnir && window.__mjolnir.shell)` before touching
   `.shell`, `.flow` or `.messages`. A predicate that **throws** aborts
   the whole run instead of retrying, so an unguarded one is a crash, not
   a wait. And a box read that reads **once** and asserts is a race: the
   element can be absent for a frame and the assertion fires against
   nothing. The known flake's own shape is a read that read once —
   `b117_probe.py:466` reads the power track's box and asserts it is
   there — so the fix is to **wait for the element to have a box**, not
   to read and hope. The run must survive the boot window AND the paint
   window: the matrix has to complete **repeatedly** (at least five
   consecutive green runs, and no run may die with a `TypeError` about
   `shell`/`flow`/`messages`), and `tests/b117-shooting-modes.test.mjs`
   (B117.6) must be green in isolation **five times out of five**, not
   three out of five.
10. **P11 counts a LABEL against a LABEL, not against data.** The row
   asks whether *a panel prints the same label twice* — a heading and a
   readout that collide, so the player cannot tell which is the title and
   which is the value. It must NOT count: two players' nameplates both
   reading `Player` (per-player **data**), an item's name repeated in
   the item bar and the power panel (the **same** value shown in two
   places), or a label and its own value (`Delay` and `Delay: 150`) as a
   duplicate. The check compares a panel's **label** against the
   **readouts** in that panel, and two nameplates are two rows of data,
   not one label printed twice. It must still FAIL on a genuine
   collision — `Power` heading against a `Power` readout in the same
   panel — and the negative case is proven by breaking the game.
11. **P18's expected delay includes the turn's own elapsed seconds.** The
   spec's row 134 is `Delay = base + seconds × perSecond + shotCost +
   itemTerm`, and the shot is fired **some time into the turn**, so
   `seconds` is generally **not zero**. The harness computes
   `before + cost` and compares it against a delay that also carries the
   timer term — so the row fails by exactly `seconds × perSecond`
   (measured: `delay 480 -> 740, expected 730`, the +10 being one
   second at `perSecond` 10). The expectation must be computed from the
   **observed** turn's elapsed seconds (read from the turn's own
   `turn:state`), not from an assumed zero — and the comparison must
   tolerate the turn ticking **during** the shot. A row that passes only
   when the harness happens to fire in the first second of a turn is a
   row that fails at random.

## The lane's own notes

The harness is `tests/browser/playtest_matrix.py`. B112 (the Warden's
rules) lands the **game** rule this harness measures; if B112 changes the
Warden's delay behaviour, re-check rows P03 and P18 against the new
rule rather than re-tuning the expectation.