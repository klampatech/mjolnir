# B89 — the 16 character designs land 1:1

**Lane:** art · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b89-the-16-character-designs-land-1to1-scorecard.md`
**Filed by:** Evo, 2026-12-29, from Kyle's silhouette pack (Discord `#mjolnir`).

## The gap

The characters in the game are the old placeholder silhouettes: a handful of
blunt paths on a 64 × 48 canvas, one accent shape, no legs, no wheels, no
barrel you can aim, and a shadow that is a copy of the rim rather than a
drop shadow. Kyle sent a finished roster — sixteen drawn characters, each
with a signature colour, a contour seam, working legs, wheels and treads, an
aiming and recoiling barrel, a muzzle flash and a per-level drop shadow —
and said: *"we really like how they turned out in the mock and we should be
able to get pretty much 1:1."*

He is right that it is all web: the pack is SVG, the game is Canvas 2D, and
the conversion is a converter plus a rig. The art is the cheapest part of
this project to get right and the most expensive to get wrong.

## The pack — the design of record

`art/pack/roster-2026-12-29/` — read `README.md` and `DESIGN-NOTES.md`
first, and **open `animated-roster.html` in a browser and look at it**. That
mock is the motion this bead has to reproduce in the game.

- `svg/<name>.svg` — sixteen silhouettes on a **210 × 156** canvas, ground at
  **y = 128**, layers back to front `mobility` → `barrel` → `body` →
  `accents`, with nested `thigh-N` / `shin-N` / `rotor-N` parts.
- `mobiles.json` — name, signature colour, `rearFacing`, the barrel's pivot /
  rest angle / width / muzzle distance, the ground anchor `(105, 128)`.
- `level-themes.json` — the six level themes and the **shadow colour**.

## What must be true

1. **The pack is the single source of truth.** The game's mobile data is
   GENERATED from `art/pack/roster-2026-12-29/svg/*.svg` by a deterministic
   script (`art/src/mobiles/build.mjs` or a new sibling — your call, but it
   is a generator, not a hand-edited file). Running it twice produces
   byte-identical output. No generated module is ever hand-edited. The
   generated data carries the part hierarchy: the four layer groups, the
   nested `thigh-N` / `shin-N` / `rotor-N` parts and their pivots, the
   barrel's pivot / rest angle / width / muzzle distance, the ground anchor
   and the rear-facing flag. `mobiles.json` in the pack is the source for the
   colours and the numbers.

2. **The shapes are 1:1.** Every mobile's silhouette in the game is the
   pack's paths at the pack's scale, with the ground anchor at the pack's
   `(105, 128)` so the feet sit on the terrain, and each mobile is **at
   least 44 px tall** in the live 1280 × 720 frame — B88's floor holds.
   State the number you measured.

3. **The barrel aims with the real aim.** The drawn barrel's rotation is the
   player's actual aim angle (converted to SVG's clockwise, y-down angles),
   **not** the roster's idle sway. Antipode and Backdraft stay rear-facing
   at 180° and fire backwards. A test asserts the drawn angle equals the
   aim angle at three aims.

4. **The rig plays the pack's timings.** Walk cycle 1.2 s (thigh −12°…+12°,
   shin ±30° on the swing, alternate legs offset by half a cycle), body bob
   2.5 units, wheel turn 1.4 s, tread dash 20 units per 0.6 s, barrel recoil
   9 units along its own axis (held 0.19 s, back by 0.64 s), firing kick
   (body + accents + barrel 3.5 units back and 2°, mirrored for the
   rear-facing pair) peaking at 5 % of the 3.2 s loop and settled by 22 %,
   muzzle flash fading over 0.45 s while travelling 34 units. **Legs, wheels
   and treads animate only while the mobile is moving**; the recoil and the
   kick fire **once per shot**, not on a loop.

5. **The drop shadow follows the level.** A hard-edged copy of the mobile's
   legs, wheels, barrel and hull — **not** its accents and **not** the muzzle
   flash — in the **level's** shadow colour from `level-themes.json`, offset
   **+2.5, −2.5** in the pack's units. No blur, no `shadowBlur`, no filter.
   The offset stays up-and-right **even when the mobile is mirrored**.

6. **The signature colour is the character's own.** Each mobile's accents are
   drawn in its own colour from the pack (`Bastion #ff3b3b`, `Sable #c264ff`,
   …) as new palette tokens `accent.mobile.<id>` in `art/palette.json`. The
   seat colour (`accent.playerA` / `accent.playerB`) stays on the **name
   plate and the team chip**, so the player is still identifiable — the
   art carries the character, the HUD carries the seat. The hull's contour
   seam is the pack's: a colour halo (13 units) under a near-black stroke
   (9.5 units), clipped to the hull. The near-black is the pack's
   `#140806`, so the palette's `fill.near` becomes `#140806`.

7. **No hex literal in the game's art sources.** `art/mobiles/*.json` and
   the generated modules keep the palette-token discipline the art pipeline
   test enforces: a shape names a token, never a colour. The pack's SVGs
   keep their own hexes — they are the design source, not the game's.

8. **It reads on paper, not on night.** Every surface that shows a mobile —
   the roster card, the character sheet, a battlefield tile — is LIGHT
   (style-bible: a near-black body with a rim copy behind it vanishes on a
   dark surface). Do not brighten the art to fix a surface.

9. **Reduced motion is honoured.** `prefers-reduced-motion: reduce` stops
   the idle motion (bob, walk, wheel, tread); the shot's own recoil and
   flash still play, because they are the shot, not decoration.

10. **The roster sheet is rendered from the product**, not hand-drawn:
    `docs/art/character-sheet.html` imports the production art module and
    shows the sixteen new designs. Regenerate `docs/art/character-sheet.png`
    with `scripts/roster-sheet-capture.py` and commit it.

11. **The evidence is a picture and a number.** A committed screenshot of
    the live battle frame with the new mobiles, and the measured height in
    pixels. The gate is green, and every pinned test whose claim changed is
    updated **in the same commit, with the new claim alongside the old
    evidence** — not weakened.

## Decisions taken (do not re-litigate)

- **The pack wins.** Where the old art and the pack disagree, the pack is
  the design of record. That includes the drop shadow replacing the old
  sunlit-side rim copy.
- **The seat colour stays in the HUD.** The style bible's player A/B
  colours are fixed and never reassigned; they live on the name plate and
  the team chip now, not on the tank.
- **`fill.near` becomes `#140806`** so the characters and the ground share
  one near-black, as the mock shows.

## Out of scope

- the shot's physics — B91 owns the muzzle and the flight path;
- the level themes painting the sky, sun and hills — B90 owns that;
- the projectiles — B92 owns those.

If this bead is too big for one sitting, **split it** (say: the data
pipeline first, then the rig) and say so in the PR body — but do not land
half of it.
