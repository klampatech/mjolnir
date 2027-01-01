# B134 — the character select's background tint is the mobile's own accent colour

**Lane:** art · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b134-the-character-select-tint-is-the-mobiles-own-accent-scorecard.md`
**Filed by:** Evo, 2026-12-31, from Kyle's playtest of the deployed build.

## What Kyle said

*"When selecting character, change background gradient to match their unique color accent — Make it closer to their actual accent color"*

## The gap

B96 already tints the menu background with the picked mobile's **own**
signature accent, read from the art data (`localMobile?.accentToken` →
`resolve(tintToken)` in `client/ui/readyRoom.js:180-181`). ⇒ **But the tint is a
fixed 32 % wash**: `client/ui/readyRoom.js:51` — `export const TINT_STRENGTH = "0.32";`

⇒ A 32 %-opacity tint of the accent over the menu gradient reads as a *slight*
hue shift, not as "their accent colour". Kyle's ask is that the gradient be
**closer to the actual accent** — and per the design note the mockup's own value
(0.72) is mock-only, so the number is ours to choose from the measurement.

## The criteria

1. the character-select background gradient is built from the picked mobile's **own accent colour** (`accent.mobile.<id>`) and reads as that colour — the tint's strength is chosen from the measurement, not left at a flat 0.32
2. the tint is **measurable**: a probe reads the rendered background pixels (or the computed gradient stops) and asserts they carry the mobile's accent hue, not merely a shift
3. every one of the **16 mobiles** is checked, and each one's tint is **distinct** — no two mobiles wash to the same colour
4. the tint still respects the design's panel language: the panels, their titles and their text stay legible over the tint, and the tint never washes the *text* itself
5. picking a different mobile **re-tints** the background, and clearing the pick returns it to the neutral gradient
