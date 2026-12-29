# B88 scorecard — the mobiles are unreadable

**Bead:** `queue/b88-the-mobiles-are-unreadable.md`
bead: B88
**Lane:** art · **Depends on:** B69

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | each mobile is at least 44 pixels tall on a 1280 x 720 frame — state the number and the reasoning, and hold to it | PASS | Threshold held: every mobile is ≥ 44 px tall on a 1280×720 frame. Reasoning: the source viewBox is 64×48 and B69 draws it at `MOBILE_RENDER_SCALE = 2.5` (160×120 px); the silhouette bodies are 30–38 source units tall (75–95 px) and the full silhouettes up to 43 units (107.5 px). B88.1 checks all 16 (min ≥ 44, min ≥ 60, max ≤ 120); B88.4 measures the live frame in Chromium: Bastion 101 px tall, Sweep 107 px tall. |
| 2 | each mobile's silhouette is READABLE at that size: the hull and the barrel are distinguishable from each other, and the mobile is distinguishable from the terrain behind it | PASS | Hull and barrel are distinguishable and the silhouette separates from the scene: nine weak bore paths (`sweep`, `cairn`, `carapace`, `lance`, `wyrm`, `vesper`, `vanguard`, `maw`, `thicket`) were reshaped in `art/mobiles/*.json` and rebuilt with `node art/src/mobiles/build.mjs`, so every mobile's bore protrudes beyond the hull by ≥ 3 source units (≥ 7.5 px at 2.5×) and is ≥ 10 units (≥ 25 px) thick. B88.2 asserts this for all 16 and that body and bore are separate silhouette shapes; B88.4 measures the live frame (Bastion protrusion 20 px / thickness 30 px / 468 dark px of 651; Sweep 10 px / 35 px / 244 of 385) and the silhouette/background luma contrast (body 29 vs background 155 and 109). The B03 mobile suite stays green. |
| 3 | the mobile keeps the style bible's treatment — silhouette first, the rim light on the side facing the sun — and the rim is strong enough to separate the mobile from a dark ground | PASS | The style-bible treatment is kept: the inverted-shadow rim copy (3 % offset toward the sun, hard edge, no blur) sits behind every black body; in the live frame the weather-tinted rim is on the sunlit side (rim centroid sign +35 vs sun +351 for Bastion, −1.5 vs −298 for Sweep; 1252 and 1992 rim pixels) and its luma is ~80 against the body's 29 (contrast +60), separating the near-black mobile from the dark ground. B88.2 asserts the rim colour is `design.rim` and drawn behind all 16 bodies; B36/B69 pixel suites stay green. |
| 4 | the mobile is drawn at its real position on the terrain, with its feet on the surface | PASS | Drawn at its real position with feet on the terrain: the live frame's mobiles sit at the spawn world positions (Bastion x 249, Sweep x 898) with their surface at `heights[col]*10` (430 and 460, matching the expected surface exactly) and feet at 422/452 (within 8 px above the surface line); B69's surface-following suite stays green and B88.4 asserts surface equality/feet reach. |
| 5 | the name plate is attached to the mobile, not floating in the sky above it | PASS | The HUD's name plate is attached to the active mobile: `client/boot.js` passes the active mobile's rendered position (`mobileAnchor`, from `buildRenderState`) in battle state; `client/ui/hud.js` places the 130×48 plate centred over the mobile's 160×120 draw box, 6 px above its top, with a 28 px ember stem reaching the silhouette (`data-attached`, `data-anchor-x/y`). Proved by B88.3 (Bastion anchor → left 264/top 264; Sweep anchor → 913/294 — not the old fixed (270,180)) and B88.4 (live plate centred over the active Sweep, gap ~0 px, stem reaches the mobile). |
| 6 | a screenshot of a live match shows two mobiles that a player can point at | PASS | The live 1280×720 screenshot was regenerated (`docs/playtest/battle.png`, 1280×720, >10 KB) and examined with the Read tool: both mobiles are ~100 px tall silhouettes with visible barrels, the HUD name plate is attached above the active Bastion, and the frame reads clearly. The image verdict is recorded YES (B88) in `docs/playtest/screenshot-verdicts.md`; the machine check in B88.4 captures and size-checks the PNG alongside the pixel metrics. |
| 7 | the gate is green | PASS | `./scripts/gate.sh` — GATE GREEN, 533/533 unit tests plus table invariants, spec layout, watchdog drift, law and syntax. |

**PR:** #210
**Merge sha:** 205702fdd066098e107c2eeede1471b0abb06727
**Verdict:** ☑ closed

## Decisions taken

- **Keep B69's 2.5× mobile scale.** It already clears the 44 px bar with
  margin (minimum silhouette 75 px, live 101/107 px); the remaining
  readability gap was the barrel shape and the name plate, not the size.
- **Strengthen the weak barrels in the vector sources, then rebuild.** Nine
  mobile JSONs under `art/mobiles/` had bores protruding only 1–3 source
  units; they were reshaped (still inside the 64×48 viewBox and meeting B03's
  40 px read/outline-distinctness rules) and `art/src/mobiles/build.mjs`
  regenerated the modules. Every bore now protrudes ≥ 3 units and is ≥ 10
  units tall.
- **The name plate is anchored in boot from the render state.** `boot.js`
  passes `mobileAnchor` (the active mobile's x/y/facing from
  `buildRenderState`); `hud.js` computes the plate position over the 160×120
  draw box (top at anchor y − 154) and draws a 28 px ember stem to the
  silhouette. Unit fixtures without an anchor keep the old position so
  existing DOM tests stay valid.
- **Generated `conformance.json` was reverted (B78 note), while
  `docs/playtest/battle.png` is committed** because B88 criterion 6 names the
  live screenshot; it was re-examined and its verdict recorded YES.
