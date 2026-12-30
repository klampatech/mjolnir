# B95 scorecard — the gradient's colours transition in a loop

**Bead:** `queue/b95-the-gradient-colours-transition-in-a-loop.md`
bead: B95
**Lane:** art · **Depends on:** —

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the background gradient's colour stops morph into the next set and loop forever with no visible seam, and the stops keep their positions (20% / 52% / 80%) | PASS | `art/src/ui/menuBackground.js` renders the base gradient (`[data-layer="gradient"]`, dusk/plum/clay at 160deg 20%/52%/80%) and a second static layer (`[data-layer="gradient-shift"]`, class `mjolnir-menu-gradient-shift`) carrying the next palette set (plum/clay/dusk) at the SAME 160deg and 20%/52%/80% positions; `@keyframes mjolnir-gradient-colours` is opacity 0 → 1 (50%) → 0 with ease-in-out, so the overlay fades to the next set and back. Unit B95.1 asserts both computed gradient strings, the stop positions and the 0/50/100 keyframe values (0 == 100). Browser probe (chromium/webkit/firefox): computed gradient layers match the expected rgb gradients with 20%/52%/80%; at one millisecond before the wrap the pixels match the loop start (seam diff mean 0.07 / max 0.67, asserted ≤ 1 / ≤ 2). |
| 2 | the cycle is slow (tens of seconds) and no stop jumps — the eye reads a slow dawn, not a flicker | PASS | Named timing `MOTION_TIMINGS.gradientColours = 32` s, CSS `--mjolnir-motion-gradient-colours: 32s`; the animation is `ease-in-out infinite` and the probe reports the running animation's duration 32000 ms (and 48 s spin still in step). Unit B95.2 pins the 32 s timing and the eased function; every animation in the stylesheet still uses a named var with no raw duration. |
| 3 | one system: the title, server select, lobby, ready room, shop, settings, results, help and credits all share the same transitioning background | PASS | Unit B95.3 renders all nine (title, title-with-credits, serverSelect, roomList, readyRoom, store, results, settings, help) and asserts every one carries the one `[data-family="menuBackground"]` with the same base + shift gradients, same colour-drift animation string (one unique animation) and the pattern; credits is the title with `creditsOpen: true`; `client/ui/help.js` now renders the shared background too (hammer). Source scan: all eight screen modules import `createMenuBackground`, none re-implements the gradient or `mjolnir-gradient-colours`; `createMenuBackground` is defined once. In the booted app B94 hoists the single background to the viewport-level `#menu-backdrop` (full screens only; overlays in `hud-mount` keep theirs inside the overlay). |
| 4 | `prefers-reduced-motion: reduce` and the settings' "Reduce motion" hold the gradient still at its base colours, and the `is-still` path still works | PASS | Unit B95.4: `createMenuBackground({reduceMotion:true})` and a `prefers-reduced-motion: reduce` media match both give `gradient.style.animation === "none"`, `shift.style.animation === "none"`, `shift.style.opacity === "0"` (base set), pattern none, `data-motion="off"`, `data-reduce-motion="true"`, and `is-still` on gradient/shift/pattern; the CSS `@media (prefers-reduced-motion: reduce)` and `[data-reduce-motion="true"]` kill switches still set `animation: none !important`; `.is-still` rule still present. Browser probe: a `prefers-reduced-motion: reduce` context and the in-game `data-reduce-motion="true"` attribute both report gradient/shift/pattern animationName `none`, shift opacity `0`, base gradient, and no animations attached — in chromium, webkit and firefox. |
| 5 | the transition is CSS-driven — registered custom properties or two stacked gradients cross-fading — not a per-frame JS loop, and the game's render budget is unchanged | PASS | Two stacked static gradients cross-faded by CSS opacity keyframes (`@keyframes mjolnir-gradient-colours`) — no registered custom properties, no JS. Unit B95.5 scans `menuBackground.js`/`motion.js` for `requestAnimationFrame|setInterval|setTimeout|Date.now|performance.now` (none) and asserts the CSS keyframes/rule. The browser probe asserts the two attached animations are `CSSAnimation` objects and their clock advances while running. B94's battle backdrop freeze rule includes `.mjolnir-menu-gradient-shift`; the game's render-budget test B46.4 (median frame time < 33 ms) stays green in the gate. |
| 6 | a committed probe samples the background's colour at two moments and proves it changed, plus a committed screenshot pair of the same screen at two moments | PASS | `tests/browser/b95_probe.py` (fail-closed: a launch failure exits non-zero with no JSON; B95.6b proves it) opens the live booted title screen, verifies the colour animation is running (currentTime advances ~350 ms), then pauses the spin and pins it to 0 on both layers (so the pixel proof is colour, not rotation) and seeks the colour animation to 0 ms (opacity 0), 25 % (opacity 0.5), 50 % (opacity 1) and duration−1 ms (opacity ~0). Background pixels sampled at ten points change between the two moments (mean Δ 16.9, max Δ 34.0, asserted ≥ 5 / ≥ 10) and the seam matches the start (Δ ≤ 0.67). Committed screenshots `docs/playtest/b95-colours-a.png` and `b95-colours-b.png` (1280×720) examined with the Read tool and given YES verdicts in `docs/playtest/screenshot-verdicts.md` ("The gradient's colours — added by B95"). The same probe runs in chromium, webkit and firefox. |
| 7 | the gate is green | PASS | `./scripts/gate.sh` GATE GREEN at the PR head: unit suite 601/601 pass, 0 fail (local-ci marker `eb2764a1aa775107d54f6ec3d43d658aaa534212.green`; incl. `tests/b95-gradient-colours.test.mjs` 8 tests; B54's expected timing map updated in-commit with `gradientColours: 32`); table invariants 36/36; spec layout; every bead has a scorecard; watchdog drift; the law; tracked-script syntax. |

**Decisions taken**

- **Two stacked gradients cross-fading by CSS opacity**, not `@property`
  colour custom properties: the base gradient stays the design's exact
  `linear-gradient(160deg, dusk 20%, plum 52%, clay 80%)` (B54/B55/B56
  computed-style assertions unchanged), a second static gradient carries the
  next set, and `@keyframes mjolnir-gradient-colours` fades it 0 → 1 → 0.
  This works identically in chromium, webkit and firefox (proved by the
  probe) and is compositor-driven — no JS loop.
- **The "next set" is the design's own palette rotated stop by stop**:
  first stop dusk → plum, middle plum → clay, last clay → dusk, at the same
  160deg and 20/52/80 positions. No new colour literals; every colour is a
  palette token.
- **32 s cycle, ease-in-out**, added as a named timing
  (`MOTION_TIMINGS.gradientColours = 32`, `--mjolnir-motion-gradient-colours:
  32s`); B54.9's expected timing map and the design doc §5.6/§6 were updated
  in the same commit so the design of record still matches the code. The
  spin remains 48 s and both layers rotate in step.
- **The probe freezes rotation before comparing moments.** A rotating
  gradient changes sampled pixels even with fixed colours, so the probe
  first proves the CSS animation is running, then pauses the spin at
  currentTime 0 on both layers and seeks the colour animation; the measured
  pixel delta is therefore the colour transition alone.
- **Help now renders the shared menu background** (hammer — the title/
  credits scene), so every menu including help uses the one system. B94's
  hoisting in `boot.js` is restricted to full-screen `room-mount` mounts so
  the help overlay opened over a battle keeps its own background inside the
  overlay instead of turning transparent over the canvas.
- **The seam frame is a measurement, not evidence**: `b95_probe.py` writes it
  to a temp directory and removes it; only the two-moment screenshot pair is
  committed (`git add -f` past the playtest ignore rule).

**PR:** [#235](https://github.com/klampatech/mjolnir/pull/235)
**Merge sha:** ec3ded369f7f5576ed7ae9b4392c47adf8078a11
**Verdict:** closed — merged; gate green at the PR head.
