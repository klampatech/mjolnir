# B138 scorecard — the matrices carry a row for each of Kyle's new bars

**Bead:** `queue/b138-the-matrices-carry-a-row-for-each-new-bar.md`
bead: B138

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the **browser playtest matrix** carries a measured row for each new player-visible bar: the walk animation, the menu covering the game screen, the in-game screen filling the window, the angle readout's band colour, the character-select tint, the parallax, and the level animation/particles/lighting | PASS | `tests/browser/playtest_matrix.py` gained `phase_interface` (phase 8b) with **P47–P55**, each delegating to the bar's own real-browser probe: **P47** walk animation (`b132_probe.py`: mobile walked x 249→269; two rendered leg/tread/wheel crops while moving differ in 7128 bytes / 2413 of 7500 pixels; still crops identical, 0 px); **P48** in-game menu covers the game screen (`b130_probe.py`: pause/settings root alpha 1, `battle-overlay` display none, `visibleHud []`, five settings panels inside the menu, 0 overlaps); **P49** in-game screen fills the window (`b131_probe.py`, five sizes 1024×768…1920×1080: stage/canvas fill viewport, backdrop hidden, HUD frame contains moon/timer/power with 51 text rects and 0 overlaps, backing store = frame×dpr); **P50** angle readout band colour (`b133_probe.py`: accent.danger rgb(255,46,99) at 10°/50°, accent.heal rgb(124,227,139) at 30°, true band printed 25-40, contrast 11.4 / 5.02); **P51** character-select tint (`b134_probe.py`: 16 tints of 16 mobiles, 16 distinct at strength 0.75, re-tint live, rendered backdrop pixel hue shift 1.7° / distance 0.095); **P52** parallax / animated backgrounds (`b135_probe.py`: every one of the six scenes' live layers and rendered pixels differ between two moments — pixelDiff 32–40); **P53** level particles and lighting (`b135_probe.py`: every scene's particles moved, haze carries the theme's sun at the mockup's alpha 0.28 / Glacier 0.13 over y 340→620, rim 2 px / 0.4, Reduce motion freezes it, 8 distinct colours legible); plus **P54** icon HUD and power gauge (`b136_probe.py`: 7 icon controls with accessible name + tooltip, 0 keycaps, toolbar 196 px, gauge shadow/fill motion/scale 0·25·50·75·100) and **P55** two-browser turn ownership (`b129_probe.py`: distinct server ids c1/c2, visible "you" tag, off-turn input inert with 0 intents, active client charges 33 % and fires, roles swap). Committed `docs/playtest/playtest-matrix.md` / `playtest.json`: **55 propositions — 53 TRUE, 0 FALSE, 2 NOT ESTABLISHED** (P29/P32 are pre-existing unexercised rows). |
| 2 | the **conformance matrix** carries a cell for each new rule-like bar, with a Prov and a Verdict like every other row | PASS | `scripts/conformance-report.mjs` gained three **Interface** families computed from the deployed client modules: **Interface — the angle readout's band colour (B133)** — 96 cells, 96 PASS: for all 16 mobiles × 3 shots the real `createAimWidget` in a fake document renders the readout `accent.heal` inside the true band and `accent.danger` at every out-of-band clamp angle, and prints the true band min–max; **Interface — the character-select tint (B134)** — 19 cells, 19 PASS: `TINT_STRENGTH === "0.75"`, all 16 mobiles tint with their own `accent.mobile.<id>` (16 distinct), no pick is the neutral gradient; **Interface — the battle frame's geometry (B131)** — 20 cells, 20 PASS: for 1024×768, 1280×720, 1440×900, 1550×1150 and 1920×1080 the contain `fitStage`, uniform `coverTransform` and backing store (dpr 1 and 2) match their formulas. Each cell cites a new 4-column `docs/thors-hammer-1to1/spec.md` §12.1 row carrying `Prov: ours` and `Verdict: ours` (the checker accepts 144 rule rows across 15 tables). Regenerated `docs/playtest/conformance-matrix.md` / `conformance.json`: **2126 cells — 2088 PASS, 0 VIOLATION, 38 NOT ESTABLISHED**. |
| 3 | every new row is measured **against the deployed tree**, and the report's `sha` is the commit that carries it | PASS | The playtest matrix was run live with `python3 tests/browser/playtest_matrix.py` on the branch's measured commit (218.4 s, real headless Chromium at 1280×720, each probe on a fresh private game server) and the conformance matrix with `node scripts/conformance-report.mjs` on the same tree; both reports carry the sha of the commit that carries the new harness/probe/spec code (see below), and the committed `docs/playtest` files are the only change after it. |
| 4 | the rows are **not** satisfied by a flag or a class name — a row that names something a player sees is measured with the thing a player uses (a real browser, real pixels, the server's own frames) | PASS | Every new playtest row is measured in real headless Chromium by the bead's own fail-closed probe, on the rendered game: P47 by `getImageData` crops of the leg/tread/wheel band while moving vs still; P48/P49 by computed styles, rendered boxes, text `Range` rects and canvas corner samples; P50/P51 by computed colours and a rendered backdrop pixel; P52/P53 by sampled canvas pixels and the live command stream across two moments; P54 by DOM glyphs/accessible names/boxes and the gauge's computed shadow/motion/scale; P55 by two independent browser contexts in one room with real pointer/keyboard input and the server's own frames. A probe failure becomes a FALSE row, never a skip; conformance cells compute from the real client modules, not from flags. The old P10 element-box measurement was also corrected to the repo's rendered text-rect rule (Range.getClientRects): 54 text rects, 0 overlaps in the live battle. |
| 5 | the bar's notification **names the new rows**, so Kyle can see them in action — the derivation is pinned by a test | PASS | `ops/watchdog/mjolnir-bar-watch.sh` DESIGN derivation now requires **P46–P55** (with the terms each proposition must name) and the three conformance families (`Interface — the angle readout's band colour (B133)`, `Interface — the character-select tint (B134)`, `Interface — the battle frame's geometry (B131)`) plus `accent.heal`, `accent.danger`, `0.75`, `contain fit`, `backing store`; its notification prints bullets naming every new row — "The new interface" (P47–P51, P54, P55), "The level scenes' motion and light" (P52–P53) and "The two-browser match" (P46) — with the band-colour, tint and frame-geometry families. Pinned by `tests/b78-bar-watch.test.mjs` B78.6 (asserts the rendered notification names the rows/families) and B78.10 (fails closed: dropping any of P46–P55 or any of the three families silences the bar). |
| 6 | the matrices are regenerated and committed, and the bar's currency rule still accepts them (the reports are an ancestor of the deployed build and nothing outside `docs/playtest` changed) | PASS | Both matrices regenerated and committed in their own `chore(playtest)` commit directly after the measured code commit; the measured commit is an ancestor of the branch merge, and `git diff <measured> <merge> -- . ':(exclude)docs/playtest' ':(exclude)queue' ':(exclude)docs/PLAN.md' ':(exclude)progress.txt' ':(exclude)ops'` is empty — the reports' shas satisfy `report_current` (zero FALSE propositions, zero VIOLATION cells, consistent counts 55/53/0/2 and 2126/2088/0/38, all 11 verbs TRUE). |

**PR:** #325 (merged with a merge commit)
**Merge sha:** `5882c9e5767b96b5d1f5cab4b11218291e69d82c`
**Verdict:** ☑ closed — all 6 criteria PASS. The browser playtest matrix carries measured **P47–P55** (plus **P46** required/named) — 55 propositions, 53 TRUE, 0 FALSE, 2 NOT ESTABLISHED — and the conformance matrix carries three Interface families (135 cells: band colour 96, character-select tint 19, battle-frame geometry 20) citing six new §12.1 spec rows with Prov/Verdict, 2126 cells / 0 violations; the bar's notification names every new row and its derivation fails closed on any missing row or family.

## Decisions taken

- **Each playtest row delegates to the bead's own real-browser probe rather than
  duplicating it.** b130/b131/b132 expose `run_scenario(browser, url)` and
  b135 exposes `run_scene`/`run_reduce_motion`, run in-process on fresh private
  game servers; b133/b134/b136's `main(url)` are run as subprocesses (they
  launch their own Chromium) and b129 starts its own world; a probe failure
  records a FALSE proposition with the reason, never a skip. This keeps one
  source of evidence per bar and satisfies criterion 4's "with the thing a
  player uses".
- **The new player-visible bars include B129 and B136 as well as the seven
  named ones.** P55 covers B129 (identity from the join state, visible "you"
  tag, off-turn controls inert, roles swap) and P54 covers B136 (icon controls,
  no key-hint block, power gauge), so every new bar in the bar's BEADS list
  from B129–B137 now has a matrix row; P46 (B137) is also required and named by
  the notification.
- **"The parallax" is measured as the six scenes' animated backgrounds
  (B135).** B135 is the bar that made the scenes alive; P52 measures the live
  layers and rendered pixels changing between two moments in every scene, and
  P53 measures the particles, the mockup's lighting numbers and the Reduce
  motion freeze. P35–P40's naming rows remain as they were.
- **The rule-like bars get three new conformance families and six new §12.1
  spec rows (Prov/Verdict `ours`).** The spec's §12 art-direction table is a
  2-column table the conformance parser does not read, so the interface rules
  live in a new 4-column §12.1 table ("The angle readout is coloured by the
  true-angle band", "…shows the true-angle band, not the aim clamp", "The
  character-select background is tinted by the picked mobile's own accent",
  "The sixteen character-select tints are distinct", "The battle HUD frame
  scales on the contain fit and the canvas on the cover fit", "The canvas
  backing store follows the frame and the device pixel ratio").
- **P10's overlap measurement now uses rendered text rects, not element
  boxes.** Re-running the whole matrix after B129/B133/B136 exposed the old
  P10 leaf-element-box check flagging the angle readout's full-width block box
  against the absolutely-positioned turn-owner label ("50° (35-65)" vs "Not
  your turn") though the glyphs do not overlap; B131's probe already measures
  the repo's pairwise text-rect rule (Range.getClientRects on each text node)
  and reports 0 overlaps at all five sizes. P10 now uses the same rule:
  54 rendered text rects, 0 overlaps. This is stricter about what a player
  sees, not weaker.
- **Probe quirks recorded:** b134's report `accent_rgb` is an `rgb(r, g, b)`
  string while `pixel_rgb` is normalised floats; b135 has no `run_scenario`;
  b133/b134/b136 require a URL argument and launch their own browser.
- **A row the probe did not record is FALSE, never skipped** — every new row's
  try/except records FALSE with the probe error; the matrix keeps its
  fail-closed contract.
