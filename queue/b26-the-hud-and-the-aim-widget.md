# B26 — the HUD and the aim widget

**Lane:** art · **Tier:** 2 · **Depends on:** B05, B23
**Scorecard:** `queue/scorecards/b26-the-hud-and-the-aim-widget-scorecard.md`

## Goal

The in-match HUD: the wind gauge, the delay readout, the HP and shield bars,
the turn timer, the item bar, the forecast strip (**4 entries: the active one
plus 3** — spec.md §8.4), and the **AIM WIDGET**.

The aim widget must show the **aim clamp AND the true-angle band**, because
a shot inside the band does full damage and one outside it does not
(spec.md §3). The band is a gameplay-critical readout, so it must be
**exact** — a widget that shows an approximate band is worse than no widget,
because it tells the player a false thing.

## Files (the ownership boundary)

- `client/ui/hud.js`
- `client/ui/aim.js`

## Acceptance criteria — every one must PASS

1. the HUD renders every named element: **wind gauge, delay readout, HP bar,
   shield bar, turn timer, item bar, forecast strip**, and the aim widget.
   A unit test asserts the HUD's element registry contains exactly those
   elements and that each is present in the rendered output — asserted on
   the rendered surface (the DOM/text the player sees), not on the existence
   of a function.
2. the **wind gauge** shows the current wind's **signed force and
   direction** (spec.md §8.3 — force 0–26, and the wire range 0–34): a test
   asserts the gauge's readout for a given wind equals the wind value from
   the authoritative state, and that a leftward and a rightward wind produce
   visibly different readouts. The gauge is the audio-off path for the wind
   (B07), so it may never be merely decorative.
3. the **delay readout** shows the player's accumulated delay as the game
   computes it — `base + seconds × perSecond + shotCost + itemTerm`
   (spec.md §2). A test asserts the displayed number equals the value
   computed by the authoritative delay function for the same inputs, and
   that a carried item's `itemTerm` is included.
4. the **HP and shield bars** show the current values against their maxima
   (HP 700–1200 per mobile, spec.md §10; every mobile has a shield and a
   shield regeneration rate): a test asserts the rendered fill fraction
   equals value/max for a set of cases, and that the shield's maximum comes
   from the mobile's own row — not a global constant.
5. the **turn timer** counts the turn window down and **warns at 400 ticks**
   (spec.md §1: the window is 400 ticks = 20 s at 20 Hz; "A time warning
   fires at 400 ticks"): a test asserts the timer's remaining time is
   derived from the tick count (not wall-clock), that it reaches the
   warning state at exactly 400 ticks and not at 399, and that the timer
   never advances on its own between ticks.
6. the **item bar** shows the carried item's icon and its **delay cost**,
   and shows *nothing* when no item is carried (items affect delay, not shot
   power — spec.md §2). A test asserts the bar is empty with no item, and
   that with an item it shows our item name and the delay value from
   `docs/thors-hammer-1to1/tables/items.json` — never the original's name.
7. the **forecast strip shows exactly 4 entries — the active one plus 3**
   (spec.md §8.4): a test asserts the strip's length is 4, that entry 0 is
   the active weather event, that entries 1–3 are the following three, and
   that the strip names them with **our** names (Beacon, Cyclone, Arc, Gale,
   Warden, Nightsong, Umbra — legal-stance §4.4). A strip of 3 or 5 is a
   wrong strip.
8. the **aim widget shows BOTH the aim clamp and the true-angle band**, for
   the mobile's current shot type (spec.md §3: each mobile has its own clamp
   **and** its own true-angle band, per shot type — 16 × 3 bands). A test
   asserts the widget's two displayed ranges equal the mobile's clamp and
   band values from `docs/thors-hammer-1to1/tables/mobiles.json` for that
   `typeId` and shot type, exactly — no rounding, no widening.
9. the widget marks **inside the band vs outside it**, because a shot inside
   the band does full damage and one outside it does not (spec.md §3): a
   test asserts that an angle strictly inside the band is reported as
   full-damage and an angle outside it is not, at the band's exact
   boundaries (the band edges themselves are inside).
10. the band is **exact**: a test asserts the widget's band edges are the
    table's values and that the widget's clamp edges are the table's values,
    for all 16 mobiles × 3 shot types (48 bands + 48 clamps). A single
    mobile with a rounded band is a failing gate — the band is
    gameplay-critical.
11. the **rear-facing mobiles' band is honoured**: the two rear-facing
    mobiles (Antipode `typeId` 2, Backdraft `typeId` 15) carry the
    130–170° band (spec.md §3, legal-stance §4.1), which sits at the far end
    of their range; a test asserts the widget renders the 130–170° band for
    both and that no other mobile carries that band.
12. the HUD's aim and angle presentation **does not contradict the
    simulation's quantum**: the native angle LUT resolves a velocity angle
    to a multiple of 3° (spec.md §3), while "the UI still presents integer
    degrees". A test asserts the widget displays integer degrees and that
    the aim it emits is one the simulation accepts.
13. **one owner per DOM id** (PLAN.md §3): a test asserts every DOM id the
    HUD and the widget create is unique and namespaced to its module, and
    that re-rendering the HUD does not create duplicate ids.
14. the HUD is **not the source of truth** for anything the server owns: a
    test asserts the HUD reads the turn counter, the delay, the wind and the
    forecast from the state it is given and never computes its own
    authoritative value (spec.md §1: "The turn counter comes from the
    packet, not the client"; "Two per-turn shot parameters are seeded from
    the packet, not the client").
15. MANUAL — the HUD reads cleanly at 1080p, the aim widget's clamp and band
    are visually distinguishable, the forecast strip reads as "now + 3", and
    the whole HUD stays inside the style's scarce-accent budget (style-bible
    §2). **This box has no GPU; the render was not seen here and is not
    claimed.**

## Verify

```bash
./scripts/gate.sh
node --test tests/
```

## Notes

- Spec.md §3 is the aim widget's whole reason: "Each mobile has its own aim
  **clamp**, per shot type" and "its own **true-angle band**, per shot type",
  "The true-angle band lies inside the aim clamp on every mobile × shot
  (48/48)", and "Where the true band equals the clamp, that shot type has no
  false-angle penalty". So the widget must also handle the **degenerate
  case** — a mobile whose band equals its clamp has no penalty, and the
  widget must not imply a penalty that does not exist. That is a
  criterion worth adding: the widget's "outside the band" state is
  unreachable for such a mobile × shot, and a test asserts it.
- Spec.md §3: "The native angle LUT resolves a velocity angle to a multiple
  of 3° (adaptation); the UI still presents integer degrees (fact)." The
  widget therefore shows integer degrees but must not imply a precision the
  sim does not have — criterion 12.
- Spec.md §2: the delay readout must include the item's `itemTerm`. The
  exact `itemTerm` and the `quantity − 3 × attribute` folding are still
  open (spec.md §2, `unknowns.md` §U3), so the HUD reads the value the
  authoritative delay function produces rather than recomputing it.
- Spec.md §8.4: "The forecast shows 4 entries: the active one plus 3." The
  HUD renders exactly what the server's weather schedule says, and the
  names are ours (legal-stance §4.4).
- Spec.md §1: "The turn counter comes from the packet, not the client" and
  "The client raises a notice 10 turns before the limit" — a *turn* notice
  (10 turns before the limit) is distinct from the 400-tick warning, and
  the HUD owns the former's display while B07's audio owns the latter's
  sound.
- Style-bible §2: the HUD is where the scarce-accent rule is easiest to
  break — two players, a projectile and a forecast all want to be bright.
  The HUD shows at most three saturated things at once.
- B05 owns the components (bars, slots, buttons); B26 owns the *arrangement
  and the data binding*. One owner per module (PLAN.md §3).

## Standing rules — never deviate

- NEVER push to main. Branch (`feat/<bead-id>-<slug>`), commit, PR, stop. Never merge.
- Git identity: `set -a; . ~/.hermes/git-identity.env; set +a` before committing.
- The authoritative gate is `./scripts/gate.sh`. Hosted CI never goes green on this account — a red hosted run is NOT a regression.
- Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason. A ticked scorecard is a claim.
- A visual acceptance criterion is written as MANUAL — this box has no GPU. Never claim a render you never saw.
- One bead per iteration. If a bead needs more than one sitting, stop and split it in the PR body rather than half-implementing it.
- Never ask the user a question in chat. Write the assumption into the PR body instead.
- The law: no original assets, no original code, no original names in the game. See `docs/thors-hammer-1to1/legal-stance.md`.
- The full rules: `queue/STANDING-RULES.md`.

## When you are done

1. `./scripts/gate.sh` is green.
2. Commit with `feat: <bead id> - <title>` on a branch named `feat/<bead id>-<slug>`.
3. Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason.
4. Open the PR (app token, REST — the commands are in the standing rules) and report the URL.
5. Append what you learned to `progress.txt` under the `## Codebase Patterns` heading if you found a reusable pattern.
