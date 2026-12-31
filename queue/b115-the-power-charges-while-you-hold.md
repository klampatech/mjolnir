# B115 — the power charges while you hold, and the release fires

**Lane:** art · **Tier:** 2 · **Depends on:** B77, B82
**Scorecard:** `queue/scorecards/b115-the-power-charges-while-you-hold-scorecard.md`
**Filed by:** Evo, 2026-12-30, from Kyle in Discord `#mjolnir`: *"the actual
in-game in-match controls and UI should function just like in gunbound …
When i just tested them now it was still a bit wonky and unintuitive."*

## The gap

The original's shot was **charged**. You held the shot key and the power
bar filled; you **released** and it fired. The charge took real time
against the turn clock — which is the whole reason the original had a
second shooting mode (dragshot: "it allows the expert player to bypass
time spent in charging up a shot"). See
`docs/thors-hammer-1to1/reference/the-in-match-controls.md`.

**Ours is a number you pick by clicking.** `client/ui/aim.js` computes the
power from the pointer's x on the power track (`pointerToPower`), and the
Fire button (or Enter) sends it. There is no charge, no release, no
weight — so the shot feels like picking a number, not taking a shot. That
is what Kyle hit.

## What must be true

1. **The power charges while the shot key is held.** Hold the shot key and
   the power bar fills from 0 to the mobile's maximum at the rate in
   `spec.md` §4.1 (`CHARGE_RATE`, **50 %/s** — a full charge in two
   seconds), the readout counts up with it, and the bar is the original's:
   the section marks at **25 %, 50 % and 75 %**.

2. **The release fires, at the power the bar showed.** The shot intent's
   power equals the power the bar displayed at the moment of release —
   the frame's value, not a value re-read a frame later. A browser probe
   that holds the key to a known power and releases must observe a
   `turn:shot` intent with that power, and the server must accept it.

3. **The charge is visible and smooth.** The bar fills at 60fps (no
   one-frame jumps, no layout thrash), the turn clock keeps running while
   it charges (B82's timer is unaffected), and the bar never exceeds the
   mobile's legal maximum.

4. **The last power is remembered.** The bar carries **a slit at the
   previous shot's power** (the original's yellow slit), so the same shot
   can be repeated — the original's reason for it.

5. **The charge rate is ours, in one named place.** The original's rate is
   unrecovered (the era's guides say the charge "takes time" and give no
   number), so the rate is `ours` in `spec.md` §4.1 and lives in **one
   named constant** the client reads — not a magic number in a timer
   callback.

6. **The server still owns the shot.** The intent carries the charged
   power; the **server** clamps it to the mobile's legal range, and a
   client that sends an over-maximum or a negative power gets the clamped
   value (the existing validation is untouched).

7. **There is no "click a spot on the power track" gesture left.** The
   original had none: the power is charged (Slice/Sniper) or drawn
   (Dragshot — B117). Every browser probe that used to set a power by
   clicking the track **charges to it instead** (holding the key for
   `power / CHARGE_RATE` seconds) — the probes change, not the rule.

8. **The mouse still works.** The pointer path (the angle arc, the HUD's
   buttons, the items, the menus) keeps working, and the existing mouse
   playtest stays green.

9. **The gate is green.**

## Out of scope

- the shooting **modes** and the option menu — B117;
- the **keys** — B116;
- the true-angle band and the clamp — B12, and the ground tilt — B102.

## Note

A charge is not a number with a bar drawn next to it: the shot's power is
the value the player watched arrive. So the release must fire at **the
value on the screen**, and the screen must be the value the server gets.
