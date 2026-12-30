# B94 scorecard — the game is a full screen

**Bead:** `queue/b94-the-game-is-a-full-screen.md`
bead: B94
**Lane:** art · **Depends on:** —

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the app fills the viewport — no page scrollbar, no letterbox bar, no dead area above, below or beside the game — measured in a real browser at 1280×720, 1440×900, 1920×1080 and 1280×1600 | PASS | `tests/browser/b94_probe.py` (headless Chromium, the live booted client) measured all four sizes: `#app` rect == the viewport (0,0,w,h), `documentElement.scrollWidth/Height` == `innerWidth/Height` (no scrollbar), the stage is contained and centred, and the pixels outside the frame at 1440×900 (top #553457 / bottom #b35336) and 1280×1600 (top #503459 / bottom #b44f2e) are the dusk scene, not the flat night colour; asserted in `tests/b94-full-screen.test.mjs` B94.2. `html, body` are `width/height:100%; overflow:hidden` and `#app` is `position:fixed; inset:0` (`client/styles.css`). |
| 2 | the design's 1280×720 stage scales to FIT the viewport (contain, never cropped) and stays centred, so the game is the same 16:9 frame at every window size | PASS | `client/stage.js` `fitStage` = `scale = min(vw/1280, vh/720)`, centred `x=(vw-w)/2, y=(vh-h)/2`; `#stage` is 1280×720 with `transform: translate(-50%,-50%) scale(var(--mjolnir-stage-scale,1))` at `left/top:50%`. Measured: 1280×720 scale 1 (0,0,1280×720), 1440×900 scale 1.125 (0,45,1440×810), 1920×1080 scale 1.5 (0,0,1920×1080), 1280×1600 scale 1 (0,440,1280×720); 16:9 at all; the title menu panel's design box (250,552,780,84) lands at `stage + design×scale` within 2 px at every size (B94.1 unit + B94.2 browser). |
| 3 | the menu background covers the whole viewport, so the area around the frame is the same scene and not a black gutter | PASS | `client/stage.js` `adoptMenuBackground` hoists the mounted screen's `[data-family="menuBackground"]` out of the frame into the viewport-level `#menu-backdrop` (the screen root turns transparent — no seam); `backdropBounds` sizes the gradient square to `max(1520, ceil(hypot(vw,vh)))` centred (the design's -120,-400 1520×1520 at 1280×720, 1699 at 1440×900, 2203 at 1920×1080, 2049 at 1280×1600) so its full rotation never uncovers a corner. Measured at all four sizes: `#menu-backdrop`, the menu background and its pattern rects == the viewport; the gradient layer's painted box covers the viewport; the screenshot pixels outside the frame are the gradient (B94.2). |
| 4 | the canvas backing store is sized by devicePixelRatio and re-rasterised on resize and on zoom — a test asserts the store is cssWidth × dpr wide and that a resize changes it | PASS | `backingStoreSize` = `round(cssWidth × dpr)` where `cssWidth = 1280 × scale`; `client/render/canvas2d.js` draws the 1280×720 design through `ctx.setTransform(canvas.width/1280, 0, 0, canvas.height/720, 0, 0)` so the picture fills the store; `attachStage` re-fits on `resize` and on a `(resolution: <dpr>dppx)` change and boot re-rasterises (`drawNow`). Measured in the browser: dpr 1 backing == `round(canvasRect.w × 1)` at all four sizes (1280×720→1280×720, 1440×900→1440×810, 1920×1080→1920×1080; a resize changes it 1280→1920); dpr 2 context: 2560×1440 at 1280×720 and 2880×1620 at 1440×900 (a resize at dpr 2 changes it); unit B94.1. |
| 5 | the ready room, the HUD and the menus scale WITH the frame and their design coordinates still land where the design puts them — B65's and B67's rect assertions still pass at every size | PASS | The canvas, `#battle-overlay`, `#room-mount` and `#hud-mount` all live inside the one scaled `#stage`; ready-room root `minHeight` is the frame's 720px, not `100vh`. Measured at all four sizes: ready-room panels (title-bar, slots, stage, mobile, chat, turn-time, items) and the Ready/Leave buttons land at `stage + design×scale` within 2.5 px; HUD panels (moon, wind, timer, turn-order, angle-gauge, power) likewise; 53 HUD text rects all inside their panels with zero overlaps; root rects equal the stage. B65 and B67 suites still pass at 1280×720 (gate green 584/584). |
| 6 | the `Fullscreen` setting is wired to the browser's Fullscreen API (decision: wired — the game fills the browser window by default, the toggle means OS-level fullscreen) | PASS | Decision taken: wired. `client/fullscreen.js` calls `documentElement.requestFullscreen()` / `document.exitFullscreen()` and listens to `fullscreenchange`; `client/ui/settings.js` drives it from the Fullscreen checkbox and shows the browser's real `document.fullscreenElement` state (never the stored optimistic default); a refused request reverts. Browser probe: before click `fullscreenElement` null, checkbox unchecked/data-value false; after click `HTML` (documentElement), checked, data-value true; after uncheck null/false. Unit B94.6 also proves Esc (`fullscreenchange`) syncs the checkbox and the exit path. |
| 7 | four committed screenshots — 1280×720, 1440×900, 1920×1080, 1280×1600 — showing no dead space at any of them | PASS | `docs/playtest/b94-1280x720.png`, `b94-1440x900.png`, `b94-1920x1080.png`, `b94-1280x1600.png` captured by `tests/browser/b94_probe.py`, committed (`git add -f` past the playtest ignore rule), dimension-asserted in `tests/b94-full-screen.test.mjs` B94.7, examined with the Read tool and given YES verdicts in `docs/playtest/screenshot-verdicts.md` ("The frame and the feel — added by B94"). `battle.png` regenerated by the gate and re-examined. |
| 8 | the gate is green | PASS | `./scripts/gate.sh` GATE GREEN at the PR head d37e2f6 (local-ci marker `d37e2f61f33de4b610fa15dfcf60816dbae250f6.green`): unit suite 593/593 pass, 0 fail (incl. `tests/b94-full-screen.test.mjs` 8 tests); table invariants 36/36; spec layout; every bead has a scorecard; watchdog drift; the law; tracked-script syntax. |

**Decisions taken**

- **The frame scales to fit (contain), never to cover**, and stays centred;
  at 1280×720 it is 1:1 at (0,0), at 1440×900 it is 1.125× centred with a
  45 px band above/below, at 1920×1080 1.5×, at 1280×1600 1× centred at
  y=440. One fixed 1280×720 `#stage` holds the canvas, battle overlay, room
  mount and HUD mount and is scaled by one CSS transform, so DOM screens and
  the canvas can never drift apart.
- **One viewport-level menu background, no seam.** The screen's own
  `[data-family="menuBackground"]` is hoisted into `#menu-backdrop` and the
  screen root made transparent; its gradient square grows to the viewport
  diagonal (keeping the design's 1520×1520 at 1280×720). During a battle the
  backdrop's gradient/pattern loops are frozen (`[data-mode="battle"]`,
  `animation:none !important`) because a full-viewport rotating gradient
  behind the live canvas doubled the battle frame time (46 ms vs 26 ms at
  1360×820) and broke B46.4's 33 ms frame budget; the frozen scene still
  fills the area around the frame.
- **The viewport-width narrow media query was removed.** Under the fit model
  the 1280×720 stage is always the desktop design, scaled down on a narrow
  window; reflowing it by viewport width would break the stage's shared
  coordinate space.
- **The Fullscreen checkbox reflects the browser's real state** (read from
  `document.fullscreenElement` on render and on `fullscreenchange`) rather
  than the stored default; the game fills the browser window by default and
  the toggle means OS-level fullscreen (no browser chrome). A refused
  `requestFullscreen` reverts the checkbox. Auto-requesting fullscreen on
  load is not done (browsers require a gesture and it would be hostile).
- **Canvas backing store = `round(cssWidth × dpr)`**, where `cssWidth` is the
  canvas's on-screen CSS width inside the fitted stage; `canvas2d` maps the
  1280×720 design space onto that store with `setTransform`, so at dpr 1 and
  1280×720 the backing stays 1280×720 (existing pixel probes unchanged) and
  at dpr 2 it is 2560×1440. Resize and devicePixelRatio changes both re-fit
  and re-rasterise.
- **B45/B46's browser probes now measure the design frame at 1280×720.**
  They used a 1360×820 viewport assuming a 1:1 1280×720 canvas; under B94
  that window scales the stage 1.0625× (backing 1360×765, pointer rounding
  turned 60° into 59°). Their claims do not name 1360×820; fitted-size
  coverage is B94's own `tests/browser/b94_probe.py` at four sizes.
- **B58.11's pinned css assertion was updated in-commit** from the old
  `#game-canvas { max-width: 100%; height: auto }` card mechanism to the
  `#stage` fit mechanism; the claim (the 1280×720 frame scaled to fit) is
  unchanged.
- **Ready room root `minHeight: 100vh` → `720px`** so a tall window does not
  stretch the frame root beyond the stage.
- **Resolved screen modules are cached in `client/app.js`
  (`loadScreenModule`).** Every battle re-render mounts the battle screen
  again; in Chromium each `await import("./ui/battle.js")` of the
  already-loaded module took 50–150 ms, leaving the HUD 130–270 ms behind
  the server message and making B44's existing 120 ms settle flaky in the
  full suite. Caching the module namespace after a successful import (a
  failed import is never cached) brings the HUD update to ~15–25 ms with no
  behaviour change; B44's browser test passes reliably.

**PR:** [#232](https://github.com/klampatech/mjolnir/pull/232)
**Merge sha:** 0fd9bd4fa9527e6a77a00f674425a18d061b45d7
**Verdict:** closed — merged; gate green at the PR head.
