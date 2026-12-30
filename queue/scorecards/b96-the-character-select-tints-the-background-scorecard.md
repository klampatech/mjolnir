# B96 scorecard — the character select tints the background

**Bead:** `queue/b96-the-character-select-tints-the-background.md`
bead: B96
**Lane:** art · **Depends on:** B89

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | picking a mobile tints the background with that mobile's own signature colour, read from the art data (B89's `accent.mobile.<id>`), never from a second copy of the colours in the UI code | PASS | `client/ui/readyRoom.js` reads the server-authoritative local player's `typeId`, takes `BY_TYPE_ID[typeId].accentToken` from the art data and `resolve()`s it from the palette, setting `--mjolnir-tint-color` + `data-tint-token`/`data-tint-color`. Unit B96.1 loops all 16 mobiles: the tint token is `accent.mobile.<id>` and the colour is its resolved hex, all 16 distinct; scans `readyRoom.js` to prove it carries no accent hex and no hard-coded `accent.mobile.*` token. Browser probe: the tint layer's computed `backgroundColor` equals the picked mobile's accent rgb (`rgb(255, 59, 59)` for Bastion, `rgb(194, 100, 255)` for Sable). |
| 2 | it is a background treatment only: the panels, text and buttons keep the palette's colours, and the text on the tinted background measures WCAG AA 4.5:1 — asserted by a test | PASS | The tint is a `[data-layer="tint"]` layer inside the shared menu background (`art/src/ui/menuBackground.js`), never applied to a panel. Unit B96.2 renders two different picks and asserts the panels/text/buttons' inline styles are identical, and computes the WCAG contrast ratio of the ready-room text colours (`sand`, `sun`, `accent.neutral`) on the composited tinted panel fill (night 93 % over the tinted backdrop, across all 16 accents × all gradient stops × pattern ink 0/5/16 %) — every ratio ≥ 4.5:1 (worst measured 9.9:1); opaque team plates ≥ 7.3:1 and night-on-sand slots 15.6:1. Browser probe asserts the computed styles of the title bar, mobile panel, turn time, Ready, Leave, first mobile button and heading are deep-equal across the pick change. |
| 3 | "Random" tints with the random pick's actual colour, not a neutral | PASS | `client/ui/readyRoom.js` adds the design's Random control (appended as a full-width row in the tank-select grid; no `data-type-id`, so B27's "exactly 16 mobile options" pin holds) whose click picks one of the other mobiles (excludes the current pick; `options.random` injectable, default `Math.random`) and emits `room.selectTank(actual typeId)` — the server records it and the reply drives the tint. Unit B96.3 with a deterministic stub asserts the emitted intent carries the chosen typeId and the reply's tint is that mobile's accent. Browser probe clicks Random on page 2: the server's typeId changes (5 → a real mobile), and the computed tint `backgroundColor` equals that actual mobile's accent rgb and `accent.mobile.<id>` token — not a neutral. |
| 4 | the tint eases in over a few hundred milliseconds and eases out when the pick changes | PASS | One named timing: `MOTION_TIMINGS.tint = 0.3` and `--mjolnir-motion-tint: 0.3s` (B54.9 expected map and design doc §6 updated in-commit); the tint layer transitions `background-color var(--mjolnir-motion-tint) ease, opacity var(--mjolnir-motion-tint) ease` (unit B96.4; browser computed `transitionProperty: "background-color, opacity"`, duration `0.3s`, timing `ease`). `client/stage.js` copies the tint custom properties onto the persistent hoisted background so the transition animates across ready-room re-renders. Browser probe changing the pick 0 → 1 samples the tint every ~20 ms and records 9 distinct intermediate computed colours between the old and new accent, settling on the new one; reduced-motion CSS (`transition: none !important`) still stops it. |
| 5 | it is the local player's pick that tints the background; the other player's pick stays on their card | PASS | Unit B96.5: local slot 0 vs slot 1 tints that slot's mobile; changing the OTHER player's typeId leaves my tint unchanged; changing my own changes it; no local player → transparent/strength 0. Browser probe with two clients in the room picks Bastion (0) on page 1 and Sweep (5) on page 2, then Sable (1) on page 1 and Random on page 2: each client's computed tint equals its OWN local pick's accent, page 1 remains `rgb(194, 100, 255)` (Sable) after page 2's Random pick, and page 1's tint was never Sweep's colour. |
| 6 | the evidence is the pixels: committed screenshots of the ready room with two different mobiles picked — the backgrounds visibly differ — plus a test that picks a mobile and asserts the background's computed colour is that mobile's colour | PASS | `docs/playtest/b96-ready-room-a.png` (Bastion pick, red-tinted background) and `b96-ready-room-b.png` (Sable pick, violet-tinted background), 1280 × 720, committed (`git add -f` past the playtest ignore rule), captured by `tests/browser/b96_probe.py` with real pointer clicks, examined with the Read tool and given YES verdicts in `docs/playtest/screenshot-verdicts.md` ("The character-select tint — added by B96"). The probe asserts the tint layer's computed `backgroundColor` equals the picked mobile's accent rgb; the background pixels outside the panels differ between the two shots (mean Δ 34.2, max Δ 42.7). |
| 7 | the gate is green | PASS | `./scripts/gate.sh` GATE GREEN at the PR head: unit suite 609/609 pass, 0 fail (incl. `tests/b96-tint-background.test.mjs` 8 tests); table invariants 36/36; spec layout; every bead has a scorecard; watchdog drift; the law; tracked-script syntax. |

**Decisions taken**

- **The tint is one transparent layer in the shared menu background**, driven
  by two custom properties (`--mjolnir-tint-color`, `--mjolnir-tint-strength`,
  defaults declared in `:root`): one system for every menu, no visual change
  where the ready room does not set them, and the tint sits above the B95
  gradient/rotation layers so the character colour composes with the
  transition rather than replacing it.
- **A background treatment only**: the tint is 32 % normal alpha over the
  scene; panels (night at 93 %), text and buttons keep the design's exact
  colours (their computed styles are identical across picks). WCAG AA is
  asserted on the actual composited text background (panel fill over the
  worst tinted backdrop + pattern ink), giving ≥ 9.9:1 for the ready-room
  text colours across every accent.
- **The tint reads the server's reply, not an optimistic guess** (the local
  player's `typeId` on `turn:state`), so it is the pick actually recorded —
  which is what makes Random honest.
- **Random is added in `client/ui/readyRoom.js`** as a full-width row in the
  moved tank-select grid, leaving room.js's 16-option pin intact. It excludes
  the current pick so Random always changes the pick, emits the chosen
  `room:tankSelect` intent, and accepts an injectable `options.random` for
  deterministic tests (the default is the browser's random source — client
  only, never the deterministic simulation).
- **Tint transitions ride the persistent hoisted background**: B94's
  `adoptMenuBackground` now copies the screen's tint custom properties onto
  the reused `#menu-backdrop` background; a fresh element would snap to its
  final colour.
- **0.3 s tint timing is a named constant** (`MOTION_TIMINGS.tint`,
  `--mjolnir-motion-tint: 0.3s`); B54.9's expected timing map and the design
  doc §5.6/§6 were updated in the same commit.

**PR:** [#240](https://github.com/klampatech/mjolnir/pull/240)
**Merge sha:** 4d9796b93b5086db6841064f4f6a4692436c5ecb
**Verdict:** closed — merged; gate green at the PR head.
