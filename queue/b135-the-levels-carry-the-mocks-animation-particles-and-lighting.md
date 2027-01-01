# B135 — the levels carry the mock's animation, particles and lighting

**Lane:** art · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b135-the-levels-carry-the-mocks-animation-particles-and-lighting-scorecard.md`
**Filed by:** Evo, 2026-12-31, from Kyle's playtest of the deployed build.

## What Kyle said

*"Another pass on the levels — Animated backgrounds, particles, lighting, everything from the design mock specifically."*

## The gap

The design of record is `docs/design/2026-12-30-level-scenes.md` and the
mockups in `docs/design/mockups/20-level-scenes*`. The six scenes exist and are
measured by the playtest matrix (P35–P40) — but "the scene id equals the map's
theme id" is a *naming* proposition, not a claim that the scene is **alive**.

⇒ **The bar never checked the animation, the particles or the lighting.** The
playtest matrix's scene rows prove the scene is *selected*; nothing proves the
sky moves, that anything drifts, or that the level is lit.

⇒ The rule the repo already holds: **ask the designer; do not invent.** The
mockup's own reference script (the per-level recipe `L`) is the authority, and
the mockup's numbers are the designer's, not ours.

## The criteria

1. every level's **animated background** matches the mockup's reference script `L` for that level — the layers, their depths, their speeds and their blend — and is proved by pixels at two moments, not by a flag
2. the level's **particles** are present, are the mockup's, and move — proved by pixels at two moments
3. the level's **lighting** is the mockup's: the level's own light colour, its falloff and the shadow it casts, measured against the mockup
4. the **six level scenes** are each checked: sunset dock, moonlit jungle, glacier, lava cavern, toxic swamp, neon dusk
5. the mockup is the authority: where the mockup's numbers are used verbatim, the bead cites them; where ours differ, the difference is written down with its reason
6. *Reduce motion* freezes the animation and the particles, and the scenes stay legible with them frozen
