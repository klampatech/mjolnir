// art/src/ui/layout.js — the responsive screen frame.
//
// B40 criterion 10: every screen declares a minimum width and the layout
// carries a breakpoint, and no screen scrolls horizontally at 1280 px.
// The declaration is data on the root element, the styles are palette
// tokens plus lengths, and the breakpoint lives in one media query that
// every screen renders with it.

import {
  makeElement,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "./base.js";

/** The smallest viewport width a screen is laid out for. */
export const SCREEN_MIN_WIDTH = 1024;
/** The layout breakpoint (the 1280x720 target's width). */
export const LAYOUT_BREAKPOINT = 1280;
/** The largest content width; a 1920x1080 viewport centres the frame. */
export const LAYOUT_MAX_WIDTH = 1920;

export const LAYOUT_CSS = [
  `@media (max-width: ${LAYOUT_BREAKPOINT}px) {`,
  `  [data-layout="responsive"] { padding: 8px; }`,
  `  [data-layout-grid] { grid-template-columns: 1fr; }`,
  `}`,
  `[data-layout="responsive"] { box-sizing: border-box; width: 100%; overflow-x: hidden; }`,
].join("\n");

/**
 * Apply the shared screen layout to a root element and append its style
 * rule. The root never overflows 1280 px horizontally: width is 100%,
 * padding is inside the border box, and overflow-x is hidden.
 */
export function applyScreenLayout(doc, root, options = {}) {
  const {
    namespace = "ui-layout",
    minWidth = SCREEN_MIN_WIDTH,
    breakpoint = LAYOUT_BREAKPOINT,
    maxWidth = LAYOUT_MAX_WIDTH,
  } = options;
  setAttrs(root, {
    "data-layout": "responsive",
    "data-min-width": String(minWidth),
    "data-breakpoint": String(breakpoint),
    "data-max-width": String(maxWidth),
  });
  setStyle(root, "boxSizing", "border-box");
  setStyle(root, "width", "100%");
  setStyle(root, "minWidth", `${minWidth}px`);
  setStyle(root, "maxWidth", `${maxWidth}px`);
  setStyle(root, "marginLeft", "auto");
  setStyle(root, "marginRight", "auto");
  setStyle(root, "padding", "12px");
  setStyle(root, "overflowX", "hidden");
  setTokenStyle(root, "backgroundColor", "fill.near");
  setTokenStyle(root, "color", "sky.sunCore");

  const styleEl = makeElement(doc, "style", `${namespace}-layout-style`, LAYOUT_CSS);
  setAttrs(styleEl, {
    "data-layout-style": "true",
    "data-breakpoint": String(breakpoint),
  });
  root.appendChild(styleEl);
  return root;
}

/** The width a screen actually occupies at a viewport width. */
export function layoutWidthAt(viewportWidth, options = {}) {
  const minWidth = options.minWidth ?? SCREEN_MIN_WIDTH;
  const maxWidth = options.maxWidth ?? LAYOUT_MAX_WIDTH;
  return Math.min(Math.max(viewportWidth, minWidth), maxWidth);
}

export default {
  SCREEN_MIN_WIDTH,
  LAYOUT_BREAKPOINT,
  LAYOUT_MAX_WIDTH,
  LAYOUT_CSS,
  applyScreenLayout,
  layoutWidthAt,
};
