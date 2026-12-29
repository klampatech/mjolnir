# B45 — the battle frame reads like Thor's Hammer

**Lane:** art · **Tier:** 2 · **Depends on:** B03, B24, B26, B36, B43
**Scorecard:** `queue/scorecards/b45-the-battle-frame-reads-like-thors-hammer-scorecard.md`

## Goal

Kyle, looking at the live game: *"I guess let me know when it's actually
playable and somewhat even resembles Thor's hammer."*

The game is playable now (B43: a human aims, fires, and the server
resolves the shot). What it does **not** yet do is look like the game it
is reconstructing. This bead is the visual gap, measured.

## What is wrong, in the live frame

1. **The sky is five flat horizontal bands** with a hard seam where the
   ground starts. There is no depth, no parallax, no atmospheric
   separation. The title screen's SVG composition already solves this
   (`art/src/title-art.js` — shaped ridges, lit rims, a five-band
   gradient, haze bands): **the battle scene must use the same
   composition language.** One art direction, one project.

2. **The ground is a flat mass with a straight edge.** The terrain's
   silhouette treatment (B24) exists; the battle frame is not using the
   terrain's own shape.

3. **The mobile is a small grey blob.** `art/src/mobiles/` holds the 16
   silhouettes (B03) and the accent-as-a-detail rule (B35) and the
   key-light rim (B36). The battle renderer is not drawing them.

4. **The HUD is a debug stack in the top-left**: "Turn 5 / Wind 0 / calm /
   Delay 520 / HP 1000 / Items / Roster / 32° full damage / Power 60 /
   FIRE". Every value is there and the server owns every one of them, but
   it reads as a debug print, not a game.

   The original's battle frame arranges the same information as: **the
   tank panel** (the portrait, the energy/HP bar, the delay cell counter,
   the item slots), **the wind dial** with its speed, **the turn order**
   with each player's bar, and **the aim gauges** (the angle arc with the
   true-angle band marked, the power bar, the FIRE control) along the
   bottom. The layout is referenceable (legal-stance §5 accepts HUD
   layouts); the artwork is ours (§2).

   **MEASURE THE ORIGINAL BEFORE YOU BUILD OURS.** The reference screen is
   at `~/Development/mjolnir-refs/GunBound-Decomp/` (outside the repo, per
   legal-stance §3 — read it, never commit it). Put the battle frame's
   layout down as a written map first: which panel sits in which corner,
   what each shows, and what the player's eye is drawn to first. Then
   build ours to that map.

   **THE IN-GAME UI IS THE PRIORITY. THE OUT-OF-GAME MENUS ARE NOT.**
   Kyle: *"As for the UI menus out of the game, just get something
   functional and i'll do a pass on it after we have the game working."*
   So: the title, store, settings, help, credits and account screens only
   have to WORK. Do not spend this lane's hours making them pretty — the
   in-game frame is what the definition of done is about.

5. **The aim widget is two thin bars.** The original's gauges read as
   instruments: the angle is an arc with the damage band marked on it,
   the power is a segmented bar, and the true-angle band is the thing the
   player is aiming *at*. Our widget has the numbers and the marks
   (`shared/aim.js` measures the bands) — it needs the instrument.

## The acceptance bar

A player who knows the 2002 original should recognise the **frame**, not
the pixels: the information is where they expect it, the values are
where they expect them, and the scene has depth. The art is ours.

## Acceptance criteria — every one must PASS

1. **the scene has depth**: a screenshot of a live battle shows the sky
   separated by value AND by atmosphere, the terrain's own silhouette
   against it, and at least one parallax layer that moves with the camera
2. **the mobiles are the mobiles**: a screenshot shows the two mobiles in
   the frame as the art lane's silhouettes — near-black bodies, the
   signature accent as a *detail of the model* (B35), a key-light rim
   (B36) — not grey blobs
3. **the HUD is an instrument**: a screenshot of a live battle shows the
   tank panel (the portrait, the HP bar, the delay cells, the item
   slots), the wind dial, the turn order and the aim gauges, arranged the
   way the original arranges them
4. **the aim gauges are instruments**: a screenshot shows the angle arc
   with the true-angle band marked and the power bar, and a test asserts
   that clicking inside the band is visibly different from clicking
   outside it
5. **the HUD reads the server**: a test asserts that every value in the
   HUD is the server's value verbatim, and that the client computes
   nothing durable (wrap `sendIntent` and assert the craters, the turn,
   the HP and the results are unchanged before the server's event
   commits)
6. **the title screen and the battle frame share one art direction**: a
   test asserts the battle frame uses `art/src/title-art.js`'s
   composition (the same gradient, the same haze treatment) — one
   decision, made once
7. **the whole path is asserted in a real browser**: the Playwright
   probe plays a shot and captures the frame; zero console errors
8. **the gate is green**

## Files (the ownership boundary)

- `client/render/canvas2d.js`, `client/render/terrain.js`,
  `client/render/lighting.js` — the scene
- `client/ui/hud.js`, `client/ui/aim.js` — the instruments
- `art/src/title-art.js` — reuse it; do not fork it
- `art/src/mobiles/` — the silhouettes and their accents

## Out of scope

- The lobby/world-list screen (B40's `roomList`) — a separate bead.
- The delay arithmetic (B44 — logic lane).
- The rules: nothing here may change a measured rule.

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app[bot]@users.noreply.github.com>
