# B94 — the game is a full screen

**Lane:** art · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b94-the-game-is-a-full-screen-scorecard.md`
**Filed by:** Evo, 2026-12-29, from Kyle's screenshot in Discord `#mjolnir`.

## The gap

The game is a **card floating in a web page**, and the card's shape depends
on the window.

`client/index.html` gives the canvas a fixed `width="1280" height="720"`,
and `client/styles.css` gives it `max-width: 100%; height: auto` with a
border, a radius and a drop shadow, inside `#app` — a centred flex column
with `padding: 1.25rem` and `min-height: 100vh`. So:

- on a window wider than 1280 the game is a 1280×720 card with a border and
  a rounded corner, centred in a column of dead space;
- on a taller window the dead space is **below** the card — Kyle's
  screenshot is a 1700 × 1245 window with roughly a third of the screen
  empty under the game;
- on a narrower window the card shrinks and the HUD's design coordinates
  (a 1280-wide stage) stop matching it.

Kyle: *"fix this to be a normal full screen with the background and game
window. right now it's an awkward window shape depending on the screen."*

Two more facts about the frame:

- **The canvas has no `devicePixelRatio` handling at all** — the backing
  store is the HTML's 1280×720 forever, so the picture is soft on a HiDPI
  screen and never re-rasterises when the window changes.
- **The `Fullscreen` setting is a dead checkbox.** `settings.video.fullscreen`
  is written by the settings screen and read by **nothing** — no
  `requestFullscreen` anywhere in the client.

## What must be true

1. **The app IS the viewport.** `html`, `body` and `#app` fill the window;
   there is no page scrollbar, no letterbox bar of flat colour and no dead
   area above, below or beside the game — **measured in a real browser** at
   1280 × 720, 1440 × 900, 1920 × 1080 and a tall 1280 × 1600.

2. **The frame scales to fit and stays centred.** The design's 1280 × 720
   stage (the coordinate space every screen is laid out in) is scaled to
   **fit** the viewport — contain, never cover, so nothing is cropped — and
   centred. The game is always the same 16:9 frame, whatever the window.

3. **The background fills everything outside the frame.** The menu
   background (design §5.6 — the gradient and the pattern) covers the whole
   viewport, not only the frame, so the area around the game is the same
   scene rather than a black gutter.

4. **The canvas is crisp.** The backing store is sized by
   `devicePixelRatio` and re-rasterised when the window resizes or the zoom
   changes; the picture is sharp at dpr 2 (a test asserts the backing store
   is `cssWidth × dpr` wide, and that a resize changes it).

5. **The DOM screens stay locked to the frame.** The ready room, the HUD
   and the menus scale WITH the frame, and their design coordinates still
   land exactly where the design puts them — **B65's and B67's rect
   assertions still pass** at every size.

6. **The `Fullscreen` setting is honest.** Either it is wired to the
   browser's Fullscreen API, or it is removed as redundant now that the
   game fills the window by default. **Decision: wire it** — the game
   fills the browser window by default, and the toggle means OS-level
   fullscreen (no browser chrome). Record it in the scorecard.

7. **The evidence is four screenshots** — 1280 × 720, 1440 × 900,
   1920 × 1080 and 1280 × 1600 — committed, showing no dead space at any
   of them. The gate is green.

## Out of scope

- the battle's own layout (B57/B67 own the HUD's arrangement);
- the menu background's colours (B95 owns the transition; B96 owns the
  character-select tint).

## Note

The screens that live in the DOM (the ready room, the HUD) and the canvas
must scale **together** — if the canvas scales and the HUD does not, the
HUD's panels drift off the game. One scaled stage holding both is the
simplest way to keep them in register.
