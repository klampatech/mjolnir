# B80 — the shot-type buttons do nothing

**Lane:** art · **Tier:** 2 · **Depends on:** B57, B43
**Scorecard:** `queue/scorecards/b80-the-shot-type-buttons-do-nothing-scorecard.md`
**Filed by:** Evo, 2026-12-29, from the playtest harness's measured findings.

## The gap

**You cannot choose a shot type.**

The battle HUD renders three shot-type buttons — `S1`, `S2`, `SS` — and
clicking `S2` leaves the aim widget on `S1`. Measured by the browser
playtest harness on 2026-12-29: *"clicking the S2 button left the aim
widget on shot 'S1' (it was 'S1' before the click) — the buttons carry no
behaviour"*. The server accepts all three (`turn:shot` carries the shot
type, and the costs are honoured: 250 / 400 / 800), so the wire is fine and
the **button is not wired to it**.

The consequence: every shot in the game is an S1. S2 and SS are unreachable,
the three shot types have no difference in play, and the whole reason the
mobiles differ is gone. The harness's own verdict: `{'S1': True, 'S2':
False, 'SS': False}`.

## What must be true

1. clicking `S2` or `SS` on the battle HUD changes the SELECTED shot type, and the aim widget's `data-shot` follows it
2. the shot the client sends to the server is the shot the player selected
3. the selected shot type is shown as selected on the button
4. the aim CLAMP and the TRUE-ANGLE BAND follow the selected shot type, so switching to S2 changes what you may aim at
5. the false-angle penalty the client reports matches the selected shot type's band
6. the buttons are reachable by keyboard and show their cost
7. a test clicks each of the three buttons in a live match and asserts the aim widget's shot, the clamp and the shot the server resolved all follow
8. the gate is green

## Out of scope

the SHOT TYPES themselves — the server resolves all three correctly.
