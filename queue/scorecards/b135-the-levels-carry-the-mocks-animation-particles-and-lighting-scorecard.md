# B135 scorecard — the levels carry the mock's animation, particles and lighting

**Bead:** `queue/b135-the-levels-carry-the-mocks-animation-particles-and-lighting.md`
bead: B135
**PR:** #320
**Merge sha:** a1d9c3af619aedbd8e5974e6bb08c5777115cc43
**Verdict:** closed — merged with the gate green at 5892298 (local-CI marker written 2027-01-01T02:59:08-06:00); merge commit a1d9c3a

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | every level's **animated background** matches the mockup's reference script `L` for that level — the layers, their depths, their speeds and their blend — and is proved by pixels at two moments, not by a flag | PASS | the six scene modules (art/src/scenes/<theme>.js, B118–B123) carry L's live layer per level; the probe (tests/browser/b135_probe.py) runs all six on their own maps and measures: live command streams differ between the two moments and the sampled canvas pixels differ (pixelDiff ≥ 1) — not a flag |
| 2 | the level's **particles** are present, are the mockup's, and move — proved by pixels at two moments | PASS | per L: Sunset dock 40 drifting motes (`air-mote`), Moonlit jungle 34 fireflies (`firefly`), Glacier snow at two depths (`snow-fine`/`snow-fast`), Lava cavern bubbles + embers (`bubble`/`ember`), Toxic swamp fog bands + bubbles + motes (`fog-band`/`bubble`/`mote`), Neon dusk 28 motes (`mote`); the probe asserts each role's command paths differ between the two moments |
| 3 | the level's **lighting** is the mockup's: the level's own light colour, its falloff and the shadow it casts, measured against the mockup | PASS | measured off the rendered frame: the backlight haze carries the theme's own sun colour (resolved in-page from the theme) with L's falloff — alpha 0 → 0.28 over y 340 → 620, Glacier 0.13 (design doc §1) — and the ground rim is the theme's shadow colour at 2 px, alpha 0.4 (§1); all six scenes asserted in the probe |
| 4 | the **six level scenes** are each checked: sunset dock, moonlit jungle, glacier, lava cavern, toxic swamp, neon dusk | PASS | the probe runs all six on hollow / harbour-town / serenity / wyrmspire / deeproot / skyline and asserts each frame's scene id equals its theme id, in the pack's theme order |
| 5 | the mockup is the authority: where the mockup's numbers are used verbatim, the bead cites them; where ours differ, the difference is written down with its reason | PASS | cited verbatim: haze y 340→620, alpha 0→0.28 (Glacier 0.13); rim = theme.shadow 2 px alpha 0.4; per-level particle recipes above. Differences written down: (a) the mockup composites the sun rays with `globalCompositeOperation = "lighter"` — our draw list has no composite op, so the rays are a low-alpha fill (art/src/scenes/sunset-dock.js, recorded there); (b) the front frame is the repo's 1.60× not the mockup's 1.45× (design doc §5, B24's test stands); (c) mobiles draw at the game's 1 px scale, not the mockup's 0.72 (design doc §5) |
| 6 | *Reduce motion* freezes the animation and the particles, and the scenes stay legible with them frozen | PASS | the probe toggles Reduce motion (title → settings) and starts a fresh match: the two moments are pixel-identical (pixelDiff 0) and the command streams are identical; the frozen scene still renders ≥ 8 distinct sampled colours (legible) |

**PR:** —
**Merge sha:** —
**Verdict:** —
