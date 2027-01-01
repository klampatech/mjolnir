# B146 — the mock-up and the game are compared

**Lane:** infra · **Tier:** 2 · **Depends on:** B145
**Scorecard:** `queue/scorecards/b146-the-mock-up-and-the-game-are-compared-scorecard.md`
**Filed by:** Evo, 2027-01-01, from the newest level mock-ups.

## The gap

Every level bead in this set has the same definition of done: **the game
must LOOK like the mock-up.** There is no machine that says so. The scene
probes (B118–B123) compose the mock-up beside the game and assert the
image *dimensions* — `side.width == 2560`, `side.bytes > 20000` — and
stop. Nothing compares a pixel of the game to a pixel of the mock-up.

So "it matches the mock-up" is currently a claim with no evidence behind
it, and the only way to close it is for a human to look. That is exactly
the gap B141 fell into: the sky was washed flat by four full-frame haze
bands, five of six levels were nearest to the *wrong* mock-up, and every
test was green.

## What the bead must fix

A **mock-vs-game comparison harness** that any level bead can run.

1. **The mock-up renders.** A headless-Chromium probe opens
   `docs/design/mockups/2027-01-01-level-mockups.html#level-N` with
   `prefers-reduced-motion: reduce` emulated — the mock-up's own `still`
   mode, which is a fixed frame — and captures the canvas at **1280x720**.
2. **The game renders.** The same probe opens the game at that level's
   map with reduce motion on (the renderer already has `reduceMotion`,
   which zeroes `motionTime`) and captures the canvas at **1280x720**.
   The camera must be at its neutral position (no pointer over the
   canvas) so the two frames are comparable.
3. **The two are compared.** At least:
   - **the identity matrix** — for every level, the distance from the
     game's frame to each of the eleven mock-up frames. A level must be
     **nearest to its own mock-up**. This is the strong, threshold-free
     criterion, and it is the one that catches "five levels look like the
     dock".
   - **the frame distance** — the mean per-channel distance over the
     frame, against a threshold.
   - **the sky bands** — the row medians of the sky, compared against the
     mock-up's, the way B141 measured (a median off the image, not a
     hard-coded colour).
4. **The threshold is calibrated, not guessed.** The first level to land
   calibrates the frame-distance threshold and writes the number into its
   scorecard; every later level must meet it. A threshold wide enough to
   let a wrong level through is a failed calibration.
5. **The evidence is a file.** Each comparison writes a side-by-side PNG
   (mock-up left, game right) to `docs/playtest/`, and the harness's
   numbers are printed in a form a human can read.
6. **The harness fails when the browser cannot launch.** A comparison that
   skips when Chromium is missing reports nothing and looks green.

## Verified traps

These three were found by running the mock-up in a headless browser, and
each one costs an hour if you meet it for the first time in the middle of
a level bead:

1. **The mock-up reads `prefers-reduced-motion` ONCE, at load.** It is a
   module-level `const still = matchMedia(...).matches`. The emulation
   must be in place **before** the page navigates — set it, then navigate.
   Set it afterwards and the mock-up animates and the frame is never
   reproducible.
2. **Under reduced motion the mock-up's frame IS deterministic.** Verified:
   two captures 1.5 s apart have identical pixel checksums. That is what
   makes a comparison possible at all.
3. **In headless Chromium the mock-up's `requestAnimationFrame` loop does
   not run on its own** — a frame is produced when something asks for
   one, and a screenshot is the thing that asks. So the harness must
   **capture a screenshot before it reads the canvas**. Read
   `toDataURL()` or `getImageData()` straight after a navigation and you
   get the **previous** level's frame, not this one's — eleven identical
   files, with the level's own notes showing the right name. Take the
   screenshot first, then read.

Also: the mock-up's canvas is 1280x720 internally but its CSS scales it
to the viewport. Read the canvas's own pixels (`toDataURL`), or set the
viewport to 1280 wide, so the two frames are the same size.

## Constraints

- **The comparison is a test, not a script a human runs.** A level bead
  ticks its comparison row only when the harness runs in CI.
- **The mock-up is read from the repo**, at the committed path. Nothing is
  fetched from the network.
- **The comparison is per level**, and it names the level: a red
  comparison says which level and how far off it is.

## Why this bead comes before the level beads

The eleven level beads are the work; this is the machine that says
whether the work is done. Landing the levels first would mean the
definition of done is still "a human looked at it".
