// client/stage.js — the full-window stage (B94).
//
// The game is laid out in one fixed coordinate space: the 1280 × 720 design
// stage every screen, the HUD and the canvas share. The page around it IS
// the viewport: html, body and #app fill the window with no scrollbar, the
// stage scales to FIT (contain, never cover) so the 16:9 frame is centred at
// every window size, and the menu background (the design's gradient and
// pattern) is hoisted to a viewport-level layer so the area around the frame
// is the same scene rather than a gutter.
//
// The pure fit math is exported separately from the DOM wiring so the gate
// can check it without a browser; the backing-store sizing keeps the canvas
// crisp at any devicePixelRatio (including browser zoom, which changes dpr).

export const DESIGN_WIDTH = 1280;
export const DESIGN_HEIGHT = 720;

// The design's menu gradient square is 1520 × 1520 (design §5.6). At the
// design viewport it is already larger than the viewport's diagonal; at
// larger windows it grows so a rotation of the square can never uncover a
// corner.
export const MIN_BACKDROP_SIDE = 1520;

function positive(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * Scale the 1280 × 720 design stage to FIT the viewport (contain, never
 * cover) and centre it. Returns the on-screen box in CSS pixels.
 */
export function fitStage(
  viewportWidth,
  viewportHeight,
  design = { width: DESIGN_WIDTH, height: DESIGN_HEIGHT },
) {
  const vw = Math.max(1, Number.isFinite(Number(viewportWidth)) ? Number(viewportWidth) : design.width);
  const vh = Math.max(1, Number.isFinite(Number(viewportHeight)) ? Number(viewportHeight) : design.height);
  const scale = Math.min(vw / design.width, vh / design.height);
  const width = design.width * scale;
  const height = design.height * scale;
  return {
    scale,
    width,
    height,
    x: (vw - width) / 2,
    y: (vh - height) / 2,
    viewportWidth: vw,
    viewportHeight: vh,
  };
}

/**
 * B131: the in-game screen fills the viewport. Scale the 1280 × 720 design
 * scene to COVER a frame (the opposite of fitStage's contain) so the live
 * canvas has no top/bottom padding and no menu gradient around it; the HUD
 * frame itself stays on the contain fit (fitStage) so its outer panels remain
 * inside the viewport. Returns the uniform cover scale and offsets (in the
 * frame's pixels) used to map the 1280 × 720 design space onto the frame.
 */
export function coverTransform(
  frameWidth,
  frameHeight,
  design = { width: DESIGN_WIDTH, height: DESIGN_HEIGHT },
) {
  const fw = Math.max(1, Number.isFinite(Number(frameWidth)) ? Number(frameWidth) : design.width);
  const fh = Math.max(1, Number.isFinite(Number(frameHeight)) ? Number(frameHeight) : design.height);
  const scale = Math.max(fw / design.width, fh / design.height);
  return {
    scale,
    offsetX: (fw - design.width * scale) / 2,
    offsetY: (fh - design.height * scale) / 2,
    width: design.width * scale,
    height: design.height * scale,
    frameWidth: fw,
    frameHeight: fh,
  };
}

/**
 * The canvas backing store for a viewport: the canvas's on-screen CSS width
 * × the devicePixelRatio, so one backing pixel is one device pixel. A resize
 * or a dpr (zoom) change changes it, and the caller re-rasterises.
 */
export function backingStoreSize(
  viewportWidth,
  viewportHeight,
  devicePixelRatio = 1,
  design = { width: DESIGN_WIDTH, height: DESIGN_HEIGHT },
) {
  const fit = fitStage(viewportWidth, viewportHeight, design);
  const dpr = positive(devicePixelRatio, 1);
  const cssWidth = fit.width;
  const cssHeight = fit.height;
  return {
    scale: fit.scale,
    dpr,
    cssWidth,
    cssHeight,
    width: Math.max(1, Math.round(cssWidth * dpr)),
    height: Math.max(1, Math.round(cssHeight * dpr)),
  };
}

/** B131: the canvas draws the full frame (the viewport in battle), so its
 * backing store is the frame's CSS size × devicePixelRatio. */
export function frameBackingStoreSize(
  frameWidth,
  frameHeight,
  devicePixelRatio = 1,
) {
  const fw = Math.max(1, Number.isFinite(Number(frameWidth)) ? Number(frameWidth) : DESIGN_WIDTH);
  const fh = Math.max(1, Number.isFinite(Number(frameHeight)) ? Number(frameHeight) : DESIGN_HEIGHT);
  const dpr = positive(devicePixelRatio, 1);
  return {
    dpr,
    cssWidth: fw,
    cssHeight: fh,
    width: Math.max(1, Math.round(fw * dpr)),
    height: Math.max(1, Math.round(fh * dpr)),
  };
}

/**
 * The menu gradient square's box, centred on the viewport and large enough
 * that its full rotation leaves every corner of the window painted.
 */
export function backdropBounds(viewportWidth, viewportHeight, minSide = MIN_BACKDROP_SIDE) {
  const vw = positive(viewportWidth, DESIGN_WIDTH);
  const vh = positive(viewportHeight, DESIGN_HEIGHT);
  const side = Math.max(minSide, Math.ceil(Math.hypot(vw, vh)));
  return {
    side,
    left: (vw - side) / 2,
    top: (vh - side) / 2,
  };
}

/**
 * Ensure the page has the full-window structure:
 *   #app > #menu-backdrop + #stage > (#battle-stage > canvas + #battle-overlay)
 *                                        + #room-mount + #hud-mount
 * index.html already carries it; this reuses those nodes and creates any
 * missing one (for a bare document or an older shell).
 */
export function ensureStage(doc, canvas) {
  if (!doc || typeof doc.createElement !== "function") return null;
  const byId = (id) => (typeof doc.getElementById === "function" ? doc.getElementById(id) : null);
  const app = byId("app") ?? doc.body ?? null;
  if (!app) return null;
  const make = (tag, id) => {
    const el = doc.createElement(tag);
    el.setAttribute("id", id);
    return el;
  };

  let backdrop = byId("menu-backdrop");
  if (!backdrop) {
    backdrop = make("div", "menu-backdrop");
    if (typeof app.insertBefore === "function" && app.firstChild) app.insertBefore(backdrop, app.firstChild);
    else app.appendChild(backdrop);
  }
  let stage = byId("stage");
  if (!stage) {
    stage = make("div", "stage");
    app.appendChild(stage);
  }
  let battleStage = byId("battle-stage");
  if (!battleStage) {
    battleStage = make("div", "battle-stage");
    if (typeof stage.insertBefore === "function" && stage.firstChild) stage.insertBefore(battleStage, stage.firstChild);
    else stage.appendChild(battleStage);
  }
  if (canvas && canvas.parentNode !== battleStage) battleStage.appendChild(canvas);
  let overlay = byId("battle-overlay");
  if (!overlay) {
    overlay = make("div", "battle-overlay");
    battleStage.appendChild(overlay);
  }
  let roomMount = byId("room-mount");
  if (!roomMount) {
    roomMount = make("div", "room-mount");
    stage.appendChild(roomMount);
  }
  let hudMount = byId("hud-mount");
  if (!hudMount) {
    hudMount = make("div", "hud-mount");
    stage.appendChild(hudMount);
  }
  if (battleStage.parentNode !== stage) stage.appendChild(battleStage);
  if (roomMount.parentNode !== stage) stage.appendChild(roomMount);
  if (hudMount.parentNode !== stage) stage.appendChild(hudMount);
  if (stage.parentNode !== app) app.appendChild(stage);
  if (backdrop.parentNode !== app) {
    if (typeof app.insertBefore === "function") app.insertBefore(backdrop, app.firstChild);
    else app.appendChild(backdrop);
  }
  return { app, backdrop, stage, battleStage, overlay, roomMount, hudMount };
}

/**
 * Hoist a mounted screen's menu background out of the 1280 × 720 frame into
 * the viewport-level #menu-backdrop, so the design's gradient and pattern
 * cover the whole window. The screen root turns transparent so the one
 * background shows through the frame — no seam, no gutter.
 */
export function adoptMenuBackground(doc, screenElement) {
  if (!screenElement || typeof screenElement.querySelector !== "function") return null;
  const backdrop = typeof doc?.getElementById === "function" ? doc.getElementById("menu-backdrop") : null;
  if (!backdrop) return null;
  const own = screenElement.querySelector('[data-family="menuBackground"]');
  if (!own) return null;
  if (screenElement.style) {
    screenElement.style.backgroundColor = "transparent";
    screenElement.style.backgroundImage = "none";
  }
  const existing = typeof backdrop.querySelector === "function"
    ? backdrop.querySelector('[data-family="menuBackground"]')
    : null;
  let target = own;
  if (
    existing &&
    existing !== own &&
    existing.getAttribute?.("data-icon") === own.getAttribute?.("data-icon") &&
    existing.getAttribute?.("data-motion") === own.getAttribute?.("data-motion")
  ) {
    if (typeof own.remove === "function") own.remove();
    target = existing;
  } else if (typeof backdrop.replaceChildren === "function") {
    backdrop.replaceChildren(own);
  } else {
    backdrop.appendChild?.(own);
  }
  // B96: the screen's tint (the ready room's picked-mobile accent) rides as
  // two custom properties on the PERSISTENT background element, so changing
  // the pick (a re-mount that reuses this background) animates the tint
  // layer's CSS transition instead of snapping.
  const tintColor = screenElement.getAttribute?.("data-tint-color") ?? "";
  const tintStrength = screenElement.getAttribute?.("data-tint-strength") ?? "0";
  if (target?.style) {
    if (typeof target.style.setProperty === "function") {
      target.style.setProperty("--mjolnir-tint-color", tintColor || "transparent");
      target.style.setProperty("--mjolnir-tint-strength", tintStrength || "0");
    } else {
      target.style["--mjolnir-tint-color"] = tintColor || "transparent";
      target.style["--mjolnir-tint-strength"] = tintStrength || "0";
    }
  }
  return target;
}

/**
 * Wire the stage to the window: fit on boot, on every resize, and whenever
 * the devicePixelRatio changes (browser zoom). The canvas backing store is
 * updated to cssWidth × dpr and `onResize` lets the caller re-rasterise.
 */
export function attachStage(options = {}) {
  const { document: doc, window: win, canvas, onResize } = options;
  const nodes = ensureStage(doc, canvas);
  if (!nodes) return null;
  const { stage, backdrop } = nodes;
  let last = null;
  // B131: in battle the scene fills the viewport (cover) while the HUD frame
  // stays on the contain fit; menu screens keep the contain stage unchanged.
  let battleMode = false;

  const viewport = () => {
    const vw =
      Number(win?.innerWidth) ||
      Number(doc?.documentElement?.clientWidth) ||
      DESIGN_WIDTH;
    const vh =
      Number(win?.innerHeight) ||
      Number(doc?.documentElement?.clientHeight) ||
      DESIGN_HEIGHT;
    return { vw, vh };
  };

  function fit() {
    const { vw, vh } = viewport();
    const fitResult = fitStage(vw, vh);
    const dpr = positive(win?.devicePixelRatio, 1);
    const backing = battleMode
      ? frameBackingStoreSize(vw, vh, dpr)
      : backingStoreSize(vw, vh, dpr);

    if (stage.style) {
      if (typeof stage.style.setProperty === "function") {
        stage.style.setProperty("--mjolnir-stage-scale", String(fitResult.scale));
        // B131: the HUD frame's contain fit (used to scale the battle overlay
        // and the overlay mount inside the full-viewport battle stage).
        stage.style.setProperty("--mjolnir-fit-scale", String(fitResult.scale));
        stage.style.setProperty("--mjolnir-fit-x", `${fitResult.x}px`);
        stage.style.setProperty("--mjolnir-fit-y", `${fitResult.y}px`);
      }
    }
    stage.setAttribute?.("data-battle", battleMode ? "true" : "false");
    stage.setAttribute?.("data-stage-scale", String(Number(fitResult.scale.toFixed(6))));
    stage.setAttribute?.("data-stage-width", String(Number(fitResult.width.toFixed(3))));
    stage.setAttribute?.("data-stage-height", String(Number(fitResult.height.toFixed(3))));

    const gradient =
      typeof backdrop.querySelector === "function"
        ? backdrop.querySelector('[data-layer="gradient"]')
        : null;
    if (gradient && gradient.style) {
      const bounds = backdropBounds(vw, vh);
      gradient.style.left = `${bounds.left}px`;
      gradient.style.top = `${bounds.top}px`;
      gradient.style.width = `${bounds.side}px`;
      gradient.style.height = `${bounds.side}px`;
    }

    let canvasChanged = false;
    if (canvas) {
      if (canvas.width !== backing.width) {
        canvas.width = backing.width;
        canvasChanged = true;
      }
      if (canvas.height !== backing.height) {
        canvas.height = backing.height;
        canvasChanged = true;
      }
    }

    last = {
      ...fitResult,
      battleMode,
      dpr,
      cssWidth: backing.cssWidth,
      cssHeight: backing.cssHeight,
      backingWidth: backing.width,
      backingHeight: backing.height,
      canvasWidth: canvas?.width ?? backing.width,
      canvasHeight: canvas?.height ?? backing.height,
      canvasChanged,
    };
    if (typeof onResize === "function") onResize(last, canvasChanged);
    return last;
  }

  // B131: enter/leave the full-viewport battle frame (refits the canvas
  // backing store and the stage's fit/cover CSS variables).
  function setBattleMode(on) {
    const next = Boolean(on);
    if (battleMode === next) return last;
    battleMode = next;
    return fit();
  }

  const onWindowResize = () => fit();
  if (win && typeof win.addEventListener === "function") {
    win.addEventListener("resize", onWindowResize);
  }

  // Zoom changes devicePixelRatio without necessarily a plain resize; watch
  // the resolution media query and re-arm it each time the ratio moves.
  let mq = null;
  let onResolutionChange = null;
  function watchDpr() {
    if (!win || typeof win.matchMedia !== "function") return;
    if (mq && typeof mq.removeEventListener === "function" && onResolutionChange) {
      mq.removeEventListener("change", onResolutionChange);
    }
    const dpr = positive(win.devicePixelRatio, 1);
    mq = win.matchMedia(`(resolution: ${dpr}dppx)`);
    onResolutionChange = () => {
      fit();
      watchDpr();
    };
    if (mq && typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onResolutionChange);
    }
  }
  watchDpr();

  fit();

  return {
    nodes,
    fit,
    setBattleMode,
    getLast: () => last,
    destroy() {
      if (win && typeof win.removeEventListener === "function") {
        win.removeEventListener("resize", onWindowResize);
      }
      if (mq && onResolutionChange && typeof mq.removeEventListener === "function") {
        mq.removeEventListener("change", onResolutionChange);
      }
    },
  };
}

export default {
  DESIGN_WIDTH,
  DESIGN_HEIGHT,
  MIN_BACKDROP_SIDE,
  fitStage,
  coverTransform,
  backingStoreSize,
  frameBackingStoreSize,
  backdropBounds,
  ensureStage,
  adoptMenuBackground,
  attachStage,
};
