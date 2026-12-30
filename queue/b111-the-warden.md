# B111 — the Warden

**Lane:** art · **Tier:** 2 · **Depends on:** B104
**Scorecard:** `queue/scorecards/b111-the-warden-scorecard.md`
**Filed by:** Evo, 2026-12-30, from the designer's level-scene handoff
(`docs/design/2026-12-30-level-scenes.md` §3).

## The gap

The designer's level scenes have a **Warden** in the sky: a winged hex core
with a downward spike, dressed per level, that hovers, turns, charges and
fires a beam at the ground. The mockup's shot of it (`warden-strike.png`)
is the target.

**The repo has a different thing.** `art/src/stage-art.js` carries
`SATELLITE` and `SATELLITE_BEAM` — a small decorative shape with a signal
coloured shaft, drawn in the **far** layer as scenery, with no sequence, no
turn, no charge and no beam that stops at the ground. It is a placeholder
where the Warden belongs.

**The name is ours and it already exists.** `legal-stance.md` §4 renames the
original's sky satellite to **Warden** (a persistent satellite), and
`shared/weather.js` already carries the weather event `{ id: "warden",
ourName: "Warden", protocolBit: 17 }`. **No hammer, no lightning, no Norse
motifs** (`GOAL.md` §2) — the shape is a winged hex core, not a hammer.

## What must be true

1. **One chassis, dressed per theme.** The body is a winged hex core with
   a downward spike; the per-theme dressing hangs off it — dock: sails and
   lamps; jungle: horns and vines; glacier: crystals; lava: furnace pods and
   chains; swamp: dripping tanks; neon: antennae and a spinning halo. The
   chassis is drawn at **1.25**.

2. **The Warden's colours are theme data, not renderer literals.** The
   designer's beam colour per theme — dock `#ffd978`, jungle `#6ff0e0`,
   glacier `#2f7fe0`, lava `#ff7a18`, swamp `#d4ff3d`, neon `#ff4fd8` — is
   added to the pack's `level-themes.json` as a `wardenBeam` field and
   emitted by `art/src/themes/build.mjs` with the rest of the theme. The
   renderer carries **no hex literal** for the Warden (B90's rule). The
   pack's other fields are untouched, and B90's generator test still
   proves the modules are regenerated, never hand-edited.

3. **The idle is the design's idle.** It hovers at y ≈ 135, drifts x 410 →
   870, and carries a small scanning tilt. The drift and the scan are
   driven by the named motion timings (`art/src/ui/motion.js`) — no new
   duration is invented in the renderer.

4. **The strike is the design's strike.** **0.9 s** of turning to the
   target with a dotted sight line and a charge, then a **0.45 s** beam.
   The body rotates so the spike follows the beam, and the hanging
   dressing — chains, vines, lamps — stays **gravity-down** while the body
   turns. The beam stops at the first ground it meets.

5. **The client plays the event back; it does not invent the strike.** The
   server's Warden event carries the target, the hit point and the
   duration; the client draws exactly that. The event's shape is the
   protocol's business — the server's side of it is **B112**, and until
   B112 lands the strike is driven by the test, not by a rule.

6. **It is drawn at parallax 1** in the game. The mockup's 0.8 is a
   mock-only value: in the game the Warden is **gameplay**, not scenery,
   and it must not slide behind the terrain.

7. **The old decorative satellite is GONE.** `SATELLITE` and
   `SATELLITE_BEAM` in `art/src/stage-art.js` are removed, not left
   underneath the Warden. A test asserts the far layer no longer carries
   them and that the Warden is the only sky object of its kind.

8. **The front frame fades to 25 % while the Warden is firing** (B104's
   mechanism takes the Warden's state as an input).

9. **Reduce motion stops the idle drift and the ambient loops.** The
   strike still plays — a shot and a strike are events, not ambience.

10. **The evidence is a committed screenshot of the strike in a real
    browser** (headless Chromium), plus a contact sheet of the six
    dressing variants, with the verdict recorded in
    `docs/playtest/screenshot-verdicts.md`.

11. **The gate is green.**

## Out of scope

- **the Warden's rules** (B112 — the server decides the target, the first
  ground hit, the damage and the crater). This bead is the picture and the
  playback;
- the six level scenes (B105–B110), whose frames the Warden sits in;
- the layer system (B104);
- the Warden's **damage** rules — the four open decisions are the
  designer's, and this bead invents no number.

## Decisions taken

- The Warden is **theme data**: its beam colour joins the generated theme
  (the pack's `level-themes.json` + the generator), so the six beam
  colours are as regenerable as the six skies.
- The strike's **timings** (0.9 s + 0.45 s) and the idle's drift are
  named motion timings, so the design has one home for durations.
- The Warden's chassis lives with the scenes (`art/src/scenes/`), because
  it is a scene object dressed per theme — the repo's name for it is in
  `legal-stance.md`, and no new name is invented here.
