# B133 — the angle readout is coloured by the optimal band

**Lane:** art · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b133-the-angle-readout-is-coloured-by-the-optimal-band-scorecard.md`
**Filed by:** Evo, 2026-12-31, from Kyle's playtest of the deployed build.

## What Kyle said

*"change this text color based on the optimal angle"* (screenshot 1 — the `18° (18-40)` readout)

## The gap

The band machinery **already exists**: `client/ui/aim.js` has
`bandState()` → `tokens.inBand = "accent.heal"` / `tokens.outside = "accent.danger"`,
and it sets `data-state="in-band"` / `"out-of-band"` on the widget. The label under
the readout already says **"full damage"** (green) or **"outside true band"** (red).

⇒ **The big angle number is not coloured at all.** `client/ui/aim.js:325` writes
`` `${a}° (${clampBand.min}-${clampBand.max})` `` and `client/ui/hud.js:1401` sets
its `fontFamily` — but never its colour, so it always renders in the default
sand/gold, whether or not the shot is in the band. Kyle's screenshot 1 is the
readout at `18° (18-40)` in flat gold.

## The criteria

1. the angle readout's **text colour follows the band state** — the band colour (`accent.heal`) when the shot is in the true-angle band, the out-of-band colour (`accent.danger`) when it is not
2. it uses the **existing** `bandState()` and the existing `data-state` attribute — no second source of truth for the band
3. the readout shows the **true** band, not the aim clamp: the `18-40` in the readout is the band, and the out-of-band state is provably the out-of-band state
4. a browser probe asserts the colour: with the aim inside the band the readout's computed colour is the band's, and with the aim outside it is the out-of-band colour
5. the colour is legible against the HUD panel in both states — the contrast is measured, not assumed
